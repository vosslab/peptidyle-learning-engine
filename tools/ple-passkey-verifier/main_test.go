package main

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/mldsa"
	"crypto/rand"
	"crypto/sha256"
	"crypto/sha512"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"net/url"
	"testing"

	"github.com/fxamacker/cbor/v2"
	"github.com/go-webauthn/webauthn/protocol"
	"github.com/go-webauthn/webauthn/protocol/webauthncose"
	"github.com/go-webauthn/webauthn/webauthn"
)

func TestRegistrationStartRequestsVerifiedDiscoverableStrongAlgorithms(t *testing.T) {
	const origin = "https://ple.example"
	wa, err := newWebAuthn(origin)
	if err != nil {
		t.Fatal(err)
	}
	response, err := registrationStart(wa, origin, input{AccountID: "U123", DisplayName: "PLE account"})
	if err != nil {
		t.Fatal(err)
	}
	options, ok := response.PublicKey.(protocol.PublicKeyCredentialCreationOptions)
	if !ok {
		t.Fatalf("unexpected public key options type %T", response.PublicKey)
	}
	if options.Parameters[0].Algorithm != -50 || options.Parameters[3].Algorithm != -36 {
		t.Fatalf("unexpected algorithm preference: %#v", options.Parameters)
	}
	if options.AuthenticatorSelection.ResidentKey != protocol.ResidentKeyRequirementRequired || options.AuthenticatorSelection.UserVerification != protocol.VerificationRequired {
		t.Fatalf("discoverable and user-verification policy missing: %#v", options.AuthenticatorSelection)
	}
	if options.User.Name != "PLE account" || options.User.DisplayName != "PLE account" {
		t.Fatalf("native picker identity did not use the approved display name: %#v", options.User)
	}
	if len(response.State) == 0 {
		t.Fatal("missing persisted ceremony state")
	}
}

func TestRegistrationStartExcludesExistingCredential(t *testing.T) {
	const origin = "https://ple.example"
	wa, err := newWebAuthn(origin)
	if err != nil {
		t.Fatal(err)
	}
	state, err := json.Marshal(webauthn.Credential{ID: []byte{1, 2, 3}})
	if err != nil {
		t.Fatal(err)
	}
	response, err := registrationStart(wa, origin, input{AccountID: "U123", DisplayName: "PLE account", Credentials: []json.RawMessage{state}})
	if err != nil {
		t.Fatal(err)
	}
	options := response.PublicKey.(protocol.PublicKeyCredentialCreationOptions)
	if len(options.CredentialExcludeList) != 1 || string(options.CredentialExcludeList[0].CredentialID) != string([]byte{1, 2, 3}) {
		t.Fatalf("existing credential was not excluded: %#v", options.CredentialExcludeList)
	}
}

func TestExactHTTPSOriginRejectsPathsAndInsecureSchemes(t *testing.T) {
	for _, origin := range []string{"http://ple.example", "https://ple.example/", "https://ple.example/path", "https://name@ple.example"} {
		if _, err := exactHTTPSOrigin(origin); err == nil {
			t.Fatalf("accepted invalid origin %q", origin)
		}
	}
}

func TestSignedP521AndMLDSAPasskeysCompleteBothCeremonies(t *testing.T) {
	for _, algorithm := range []testCredential{
		newP521Credential(t),
		newMLDSACredential(t, "ML-DSA-44", mldsa.MLDSA44(), webauthncose.AlgMLDSA44),
		newMLDSACredential(t, "ML-DSA-65", mldsa.MLDSA65(), webauthncose.AlgMLDSA65),
		newMLDSACredential(t, "ML-DSA-87", mldsa.MLDSA87(), webauthncose.AlgMLDSA87),
	} {
		t.Run(algorithm.name, func(t *testing.T) {
			const origin = "https://ple.example"
			const accountID = "U123"
			wa, err := newWebAuthn(origin)
			if err != nil {
				t.Fatal(err)
			}
			started, err := registrationStart(wa, origin, input{AccountID: accountID, DisplayName: "PLE account"})
			if err != nil {
				t.Fatal(err)
			}
			registration, err := registrationFinish(wa, input{
				AccountID: accountID, State: started.State, Credential: algorithm.registrationResponse(t, origin, sessionChallenge(t, started.State)),
			})
			if err != nil {
				t.Fatal(err)
			}
			assertionStart, err := authenticationStart(wa, origin)
			if err != nil {
				t.Fatal(err)
			}
			assertion, err := authenticationFinish(wa, input{
				AccountID: accountID, State: assertionStart.State, StoredCredential: registration.CredentialState,
				Credential: algorithm.authenticationResponse(t, origin, sessionChallenge(t, assertionStart.State), []byte(accountID)),
			})
			if err != nil {
				t.Fatal(err)
			}
			if assertion.CredentialID != registration.CredentialID {
				t.Fatalf("authenticated credential %q differs from registered credential %q", assertion.CredentialID, registration.CredentialID)
			}
			if assertion.CredentialID != encode(algorithm.credentialID) {
				t.Fatalf("unexpected credential ID %q", assertion.CredentialID)
			}
			var updated webauthn.Credential
			if err := json.Unmarshal(assertion.CredentialState, &updated); err != nil {
				t.Fatal(err)
			}
			if updated.Authenticator.SignCount != 1 {
				t.Fatalf("sign count = %d, want 1", updated.Authenticator.SignCount)
			}
		})
	}
}

type testCredential struct {
	name         string
	publicKey    []byte
	sign         func([]byte) []byte
	credentialID []byte
}

func newP521Credential(t *testing.T) testCredential {
	t.Helper()
	private, err := ecdsa.GenerateKey(elliptic.P521(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	publicKey, err := cbor.Marshal(map[int]any{1: 2, 3: -36, -1: 3, -2: fixedWidth(private.X.Bytes(), 66), -3: fixedWidth(private.Y.Bytes(), 66)})
	if err != nil {
		t.Fatal(err)
	}
	return testCredential{
		name: "P-521", publicKey: publicKey, credentialID: []byte("p521-test-credential"),
		sign: func(data []byte) []byte {
			digest := sha512.Sum512(data)
			signature, err := ecdsa.SignASN1(rand.Reader, private, digest[:])
			if err != nil {
				t.Fatal(err)
			}
			return signature
		},
	}
}

func newMLDSACredential(t *testing.T, name string, parameters mldsa.Parameters, algorithm webauthncose.COSEAlgorithmIdentifier) testCredential {
	t.Helper()
	private, err := mldsa.GenerateKey(parameters)
	if err != nil {
		t.Fatal(err)
	}
	publicKey, err := cbor.Marshal(map[int]any{1: int(webauthncose.AKP), 3: int(algorithm), -1: private.PublicKey().Bytes()})
	if err != nil {
		t.Fatal(err)
	}
	return testCredential{
		name: name, publicKey: publicKey, credentialID: []byte("mldsa-test-credential-" + name),
		sign: func(data []byte) []byte {
			signature, err := private.Sign(nil, data, &mldsa.Options{})
			if err != nil {
				t.Fatal(err)
			}
			return signature
		},
	}
}

func (credential testCredential) registrationResponse(t *testing.T, origin, challenge string) json.RawMessage {
	t.Helper()
	clientData := clientData(t, "webauthn.create", origin, challenge)
	authData := registrationAuthenticatorData(t, origin, credential.credentialID, credential.publicKey)
	attestation, err := cbor.Marshal(map[string]any{"fmt": "none", "attStmt": map[string]any{}, "authData": authData})
	if err != nil {
		t.Fatal(err)
	}
	return browserCredential(t, credential.credentialID, map[string]string{
		"clientDataJSON": encode(clientData), "attestationObject": encode(attestation),
	})
}

func (credential testCredential) authenticationResponse(t *testing.T, origin, challenge string, accountID []byte) json.RawMessage {
	t.Helper()
	clientData := clientData(t, "webauthn.get", origin, challenge)
	authData := assertionAuthenticatorData(t, origin, 1)
	hash := sha256.Sum256(clientData)
	verificationData := append(append([]byte{}, authData...), hash[:]...)
	return browserCredential(t, credential.credentialID, map[string]string{
		"clientDataJSON": encode(clientData), "authenticatorData": encode(authData), "signature": encode(credential.sign(verificationData)), "userHandle": encode(accountID),
	})
}

func browserCredential(t *testing.T, credentialID []byte, response map[string]string) json.RawMessage {
	t.Helper()
	body, err := json.Marshal(map[string]any{"id": encode(credentialID), "rawId": encode(credentialID), "type": "public-key", "response": response})
	if err != nil {
		t.Fatal(err)
	}
	return body
}

func registrationAuthenticatorData(t *testing.T, origin string, credentialID, publicKey []byte) []byte {
	t.Helper()
	data := append(assertionAuthenticatorData(t, origin, 0)[:32], byte(0x45), 0, 0, 0, 0)
	data = append(data, make([]byte, 16)...)
	var length [2]byte
	binary.BigEndian.PutUint16(length[:], uint16(len(credentialID)))
	data = append(data, length[:]...)
	return append(append(data, credentialID...), publicKey...)
}

func assertionAuthenticatorData(t *testing.T, origin string, count uint32) []byte {
	t.Helper()
	parsed, err := url.Parse(origin)
	if err != nil {
		t.Fatal(err)
	}
	rpHash := sha256.Sum256([]byte(parsed.Hostname()))
	data := append([]byte{}, rpHash[:]...)
	data = append(data, byte(0x05), 0, 0, 0, 0)
	binary.BigEndian.PutUint32(data[len(data)-4:], count)
	return data
}

func clientData(t *testing.T, ceremonyType, origin, challenge string) []byte {
	t.Helper()
	data, err := json.Marshal(map[string]any{"type": ceremonyType, "challenge": challenge, "origin": origin, "crossOrigin": false})
	if err != nil {
		t.Fatal(err)
	}
	return data
}

func sessionChallenge(t *testing.T, state json.RawMessage) string {
	t.Helper()
	var session webauthn.SessionData
	if err := json.Unmarshal(state, &session); err != nil {
		t.Fatal(err)
	}
	return session.Challenge
}

func encode(value []byte) string { return base64.RawURLEncoding.EncodeToString(value) }

func fixedWidth(value []byte, length int) []byte {
	result := make([]byte, length)
	copy(result[length-len(value):], value)
	return result
}
