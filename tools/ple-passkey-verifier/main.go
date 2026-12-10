// Command ple-passkey-verifier performs one WebAuthn ceremony operation per
// JSON document. It has no listener, database, or durable state.
package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"

	"github.com/go-webauthn/webauthn/protocol"
	"github.com/go-webauthn/webauthn/protocol/webauthncose"
	"github.com/go-webauthn/webauthn/webauthn"
)

const relyingPartyName = "Peptidyle Learning Engine"

type input struct {
	Operation        string            `json:"operation"`
	Origin           string            `json:"origin"`
	AccountID        string            `json:"accountId"`
	DisplayName      string            `json:"displayName"`
	Credentials      []json.RawMessage `json:"credentials"`
	State            json.RawMessage   `json:"state"`
	Credential       json.RawMessage   `json:"credential"`
	StoredCredential json.RawMessage   `json:"storedCredential"`
}

type output struct {
	PublicKey       any             `json:"publicKey,omitempty"`
	State           json.RawMessage `json:"state,omitempty"`
	CredentialID    string          `json:"credentialId,omitempty"`
	CredentialState json.RawMessage `json:"credentialState,omitempty"`
}

type user struct {
	id          []byte
	name        string
	displayName string
	credentials []webauthn.Credential
}

func (u user) WebAuthnID() []byte                         { return u.id }
func (u user) WebAuthnName() string                       { return u.name }
func (u user) WebAuthnDisplayName() string                { return u.displayName }
func (u user) WebAuthnCredentials() []webauthn.Credential { return u.credentials }

func main() {
	var request input
	decoder := json.NewDecoder(io.LimitReader(os.Stdin, 1024*1024))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&request); err != nil {
		fail(err)
	}
	if err := decoder.Decode(&struct{}{}); err != io.EOF {
		fail(errors.New("input must contain exactly one JSON document"))
	}
	response, err := handle(request)
	if err != nil {
		fail(err)
	}
	if err := writeOutput(response); err != nil {
		fail(err)
	}
}

func handle(request input) (output, error) {
	origin, err := exactHTTPSOrigin(request.Origin)
	if err != nil {
		return output{}, err
	}
	wa, err := newWebAuthn(origin)
	if err != nil {
		return output{}, err
	}
	switch request.Operation {
	case "registrationStart":
		return registrationStart(wa, origin, request)
	case "registrationFinish":
		return registrationFinish(wa, request)
	case "authenticationStart":
		return authenticationStart(wa, origin)
	case "authenticationFinish":
		return authenticationFinish(wa, request)
	default:
		return output{}, errors.New("unsupported passkey operation")
	}
}

func registrationStart(wa *webauthn.WebAuthn, origin string, request input) (output, error) {
	user, err := decodeUser(request.AccountID, request.DisplayName, request.Credentials)
	if err != nil {
		return output{}, err
	}
	creation, session, err := wa.BeginRegistration(user,
		webauthn.WithRegistrationOrigin(origin),
		webauthn.WithExclusions(credentialDescriptors(user.credentials)),
		webauthn.WithAuthenticatorSelection(protocol.AuthenticatorSelection{
			RequireResidentKey: boolPointer(true),
			ResidentKey:        protocol.ResidentKeyRequirementRequired,
			UserVerification:   protocol.VerificationRequired,
		}),
		webauthn.WithConveyancePreference(protocol.PreferNoAttestation),
		webauthn.WithCredentialParameters(preferredAlgorithms()),
	)
	if err != nil {
		return output{}, err
	}
	state, err := json.Marshal(session)
	if err != nil {
		return output{}, err
	}
	return output{PublicKey: creation.Response, State: state}, nil
}

func credentialDescriptors(credentials []webauthn.Credential) []protocol.CredentialDescriptor {
	descriptors := make([]protocol.CredentialDescriptor, 0, len(credentials))
	for _, credential := range credentials {
		descriptors = append(descriptors, credential.Descriptor())
	}
	return descriptors
}

func registrationFinish(wa *webauthn.WebAuthn, request input) (output, error) {
	account, err := opaqueAccountID(request.AccountID)
	if err != nil {
		return output{}, err
	}
	user := user{id: account, name: "PLE account", displayName: "PLE account"}
	var session webauthn.SessionData
	if err := json.Unmarshal(request.State, &session); err != nil {
		return output{}, errors.New("invalid registration state")
	}
	parsed, err := protocol.ParseCredentialCreationResponseBytes(request.Credential)
	if err != nil {
		return output{}, err
	}
	credential, err := wa.CreateCredential(user, session, parsed)
	if err != nil {
		return output{}, err
	}
	return storedCredentialOutput(credential)
}

func authenticationStart(wa *webauthn.WebAuthn, origin string) (output, error) {
	assertion, session, err := wa.BeginDiscoverableLogin(
		webauthn.WithLoginOrigin(origin),
		webauthn.WithUserVerification(protocol.VerificationRequired),
	)
	if err != nil {
		return output{}, err
	}
	state, err := json.Marshal(session)
	if err != nil {
		return output{}, err
	}
	return output{PublicKey: assertion.Response, State: state}, nil
}

func authenticationFinish(wa *webauthn.WebAuthn, request input) (output, error) {
	stored, err := decodeStoredCredential(request.StoredCredential)
	if err != nil {
		return output{}, err
	}
	account, err := opaqueAccountID(request.AccountID)
	if err != nil {
		return output{}, err
	}
	var session webauthn.SessionData
	if err := json.Unmarshal(request.State, &session); err != nil {
		return output{}, errors.New("invalid authentication state")
	}
	parsed, err := protocol.ParseCredentialRequestResponseBytes(request.Credential)
	if err != nil {
		return output{}, err
	}
	storedUser := user{id: account, name: "PLE account", displayName: "PLE account", credentials: []webauthn.Credential{stored}}
	handler := func(rawID, userHandle []byte) (webauthn.User, error) {
		if !bytes.Equal(rawID, stored.ID) || !bytes.Equal(userHandle, account) {
			return nil, errors.New("credential does not belong to the expected Account")
		}
		return storedUser, nil
	}
	_, credential, err := wa.ValidatePasskeyLogin(handler, session, parsed)
	if err != nil {
		return output{}, err
	}
	if credential.Authenticator.CloneWarning {
		return output{}, errors.New("passkey signature counter regression")
	}
	return storedCredentialOutput(credential)
}

func newWebAuthn(origin string) (*webauthn.WebAuthn, error) {
	parsed, err := url.Parse(origin)
	if err != nil {
		return nil, err
	}
	return webauthn.New(&webauthn.Config{
		RPID: parsed.Hostname(), RPDisplayName: relyingPartyName, RPOrigins: []string{origin},
		RPAllowCrossOrigin: false,
	})
}

func preferredAlgorithms() []protocol.CredentialParameter {
	return []protocol.CredentialParameter{
		{Type: protocol.PublicKeyCredentialType, Algorithm: webauthncose.AlgMLDSA87},
		{Type: protocol.PublicKeyCredentialType, Algorithm: webauthncose.AlgMLDSA65},
		{Type: protocol.PublicKeyCredentialType, Algorithm: webauthncose.AlgMLDSA44},
		{Type: protocol.PublicKeyCredentialType, Algorithm: webauthncose.AlgES512},
		{Type: protocol.PublicKeyCredentialType, Algorithm: webauthncose.AlgES256},
		{Type: protocol.PublicKeyCredentialType, Algorithm: webauthncose.AlgRS256},
	}
}

func decodeUser(accountID, displayName string, states []json.RawMessage) (user, error) {
	id, err := opaqueAccountID(accountID)
	if err != nil {
		return user{}, err
	}
	if displayName == "" {
		return user{}, errors.New("displayName is required")
	}
	credentials := make([]webauthn.Credential, 0, len(states))
	for _, state := range states {
		credential, err := decodeStoredCredential(state)
		if err != nil {
			return user{}, err
		}
		credentials = append(credentials, credential)
	}
	return user{id: id, name: displayName, displayName: displayName, credentials: credentials}, nil
}

func decodeStoredCredential(state json.RawMessage) (webauthn.Credential, error) {
	var credential webauthn.Credential
	if len(state) == 0 || json.Unmarshal(state, &credential) != nil || len(credential.ID) == 0 {
		return webauthn.Credential{}, errors.New("invalid stored credential")
	}
	return credential, nil
}

func storedCredentialOutput(credential *webauthn.Credential) (output, error) {
	state, err := json.Marshal(credential)
	if err != nil {
		return output{}, err
	}
	return output{
		CredentialID: base64.RawURLEncoding.EncodeToString(credential.ID), CredentialState: state,
	}, nil
}

func exactHTTPSOrigin(value string) (string, error) {
	parsed, err := url.Parse(value)
	if err != nil || parsed.Scheme != "https" || parsed.Host == "" || parsed.User != nil || parsed.Path != "" || parsed.RawQuery != "" || parsed.Fragment != "" {
		return "", errors.New("origin must be an exact HTTPS origin without a path, query, or fragment")
	}
	if parsed.String() != value {
		return "", errors.New("origin must use its canonical URL form")
	}
	return value, nil
}

func opaqueAccountID(value string) ([]byte, error) {
	if value == "" || len(value) > 64 {
		return nil, errors.New("accountId must be an opaque WebAuthn user handle of at most 64 bytes")
	}
	return []byte(value), nil
}

func boolPointer(value bool) *bool { return &value }

func writeOutput(response output) error { return json.NewEncoder(os.Stdout).Encode(response) }

func fail(err error) {
	fmt.Fprintln(os.Stderr, err)
	os.Exit(1)
}
