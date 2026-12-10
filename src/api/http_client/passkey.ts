// Same-origin browser transport for native WebAuthn ceremonies.

import type { PasskeyClient } from "../passkey";
import {
  decodeCompletedPasskeyCeremony,
  decodePasskeysAvailable,
  decodeStartedPasskeyCeremony,
} from "../passkey";
import { encodedId, requestJson, type ApiFetch } from "./request";

const PASSKEY_PATH = "/api/auth/passkeys";

export function createPasskeyClient(
  fetchImplementation: ApiFetch,
  basePath: string,
): PasskeyClient {
  return {
    passkeysAvailable: () =>
      requestJson(
        fetchImplementation,
        basePath,
        `${PASSKEY_PATH}/availability`,
        decodePasskeysAvailable,
      ),
    startPasskeyRegistration: () =>
      requestJson(
        fetchImplementation,
        basePath,
        `${PASSKEY_PATH}/registration/start`,
        decodeStartedPasskeyCeremony,
        { method: "POST" },
      ),
    completePasskeyRegistration: (ceremonyId, credential) =>
      requestJson(
        fetchImplementation,
        basePath,
        `${PASSKEY_PATH}/registration/complete/${encodedId(ceremonyId)}`,
        decodeCompletedPasskeyCeremony,
        { method: "POST", body: credential },
      ),
    startPasskeyAuthentication: () =>
      requestJson(
        fetchImplementation,
        basePath,
        `${PASSKEY_PATH}/authentication/start`,
        decodeStartedPasskeyCeremony,
        { method: "POST" },
      ),
    completePasskeyAuthentication: (ceremonyId, credential) =>
      requestJson(
        fetchImplementation,
        basePath,
        `${PASSKEY_PATH}/authentication/complete/${encodedId(ceremonyId)}`,
        decodeCompletedPasskeyCeremony,
        { method: "POST", body: credential },
      ),
  };
}
