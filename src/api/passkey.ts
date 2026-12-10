// Browser wire contracts for WebAuthn registration and authentication ceremonies.

import { decodeField, decodeRecord, decodeTrue, decodeUuid } from "./decoder";
import { requireOnlyFields } from "./decoders/shared";

export interface StartedPasskeyCeremony {
  readonly ceremonyId: string;
  /** Server-generated WebAuthn JSON options for the native browser API. */
  readonly publicKey: Record<string, unknown>;
}

export interface CompletedPasskeyCeremony {
  readonly completed: true;
}

export interface PasskeyClient {
  readonly passkeysAvailable: () => Promise<true>;
  readonly startPasskeyRegistration: () => Promise<StartedPasskeyCeremony>;
  readonly completePasskeyRegistration: (
    ceremonyId: string,
    credential: Record<string, unknown>,
  ) => Promise<CompletedPasskeyCeremony>;
  readonly startPasskeyAuthentication: () => Promise<StartedPasskeyCeremony>;
  readonly completePasskeyAuthentication: (
    ceremonyId: string,
    credential: Record<string, unknown>,
  ) => Promise<CompletedPasskeyCeremony>;
}

function closedRecord(
  value: unknown,
  path: string,
  fields: ReadonlyArray<string>,
): Record<string, unknown> {
  const record = decodeRecord(value, path);
  requireOnlyFields(record, path, fields);
  for (const field of fields) decodeField(record, field, path);
  return record;
}

export function decodePasskeysAvailable(value: unknown, path = "response"): true {
  const record = closedRecord(value, path, ["available"]);
  return decodeTrue(record.available, `${path}.available`);
}

export function decodeStartedPasskeyCeremony(
  value: unknown,
  path = "response",
): StartedPasskeyCeremony {
  const record = closedRecord(value, path, ["ceremonyId", "publicKey"]);
  return {
    ceremonyId: decodeUuid(record.ceremonyId, `${path}.ceremonyId`),
    publicKey: decodeRecord(record.publicKey, `${path}.publicKey`),
  };
}

export function decodeCompletedPasskeyCeremony(
  value: unknown,
  path = "response",
): CompletedPasskeyCeremony {
  const record = closedRecord(value, path, ["completed"]);
  return { completed: decodeTrue(record.completed, `${path}.completed`) };
}
