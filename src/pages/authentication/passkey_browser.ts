// Native browser WebAuthn bridge. Server code owns all cryptographic verification.

import type { PasskeyClient, StartedPasskeyCeremony } from "../../api/passkey";

type WebAuthnJsonCredential = Credential & { toJSON: () => Record<string, unknown> };
type WebAuthnStatic = typeof PublicKeyCredential & {
  parseCreationOptionsFromJSON?: (
    options: Record<string, unknown>,
  ) => PublicKeyCredentialCreationOptions;
  parseRequestOptionsFromJSON?: (
    options: Record<string, unknown>,
  ) => PublicKeyCredentialRequestOptions;
};

function webAuthn(): WebAuthnStatic | undefined {
  return globalThis.PublicKeyCredential as WebAuthnStatic | undefined;
}

export function passkeysSupported(): boolean {
  const credential = webAuthn();
  return (
    globalThis.isSecureContext &&
    credential !== undefined &&
    credential.parseCreationOptionsFromJSON !== undefined &&
    credential.parseRequestOptionsFromJSON !== undefined &&
    typeof globalThis.navigator?.credentials?.create === "function" &&
    typeof globalThis.navigator?.credentials?.get === "function"
  );
}

function jsonCredential(credential: Credential | null): Record<string, unknown> {
  if (
    credential === null ||
    typeof (credential as Partial<WebAuthnJsonCredential>).toJSON !== "function"
  ) {
    throw new Error("This browser cannot serialize a passkey response.");
  }
  return (credential as WebAuthnJsonCredential).toJSON();
}

export async function registerPasskey(client: PasskeyClient): Promise<void> {
  const credentialApi = webAuthn();
  if (credentialApi?.parseCreationOptionsFromJSON === undefined)
    throw new Error("Passkeys are unavailable.");
  const ceremony = await client.startPasskeyRegistration();
  const credential = await navigator.credentials.create({
    publicKey: credentialApi.parseCreationOptionsFromJSON(ceremony.publicKey),
  });
  await client.completePasskeyRegistration(ceremony.ceremonyId, jsonCredential(credential));
}

export async function authenticatePasskey(client: PasskeyClient): Promise<void> {
  const credentialApi = webAuthn();
  if (credentialApi?.parseRequestOptionsFromJSON === undefined)
    throw new Error("Passkeys are unavailable.");
  const ceremony: StartedPasskeyCeremony = await client.startPasskeyAuthentication();
  const credential = await navigator.credentials.get({
    publicKey: credentialApi.parseRequestOptionsFromJSON(ceremony.publicKey),
  });
  await client.completePasskeyAuthentication(ceremony.ceremonyId, jsonCredential(credential));
}
