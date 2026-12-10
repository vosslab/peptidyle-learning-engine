// Signed-in Account control for adding a WebAuthn passkey.

import { Match, Show, Switch, createSignal, onSettled } from "solid-js";
import type { JSX } from "@solidjs/web";

import { useApplicationApi } from "../../api/application_api";
import { ApiRequestError } from "../../api/http_client/error";
import { registerPasskey, passkeysSupported } from "./passkey_browser";

type PasskeyRegistrationState =
  | "checking"
  | "ready"
  | "unavailable"
  | "unsupported"
  | "registering"
  | "cancelled"
  | "error"
  | "complete";

function wasCancelled(error: unknown): boolean {
  return error instanceof DOMException && ["AbortError", "NotAllowedError"].includes(error.name);
}

/** Adds a second or later passkey without making credential-management claims. */
export function PasskeyRegistrationControl(): JSX.Element {
  const runtime = useApplicationApi();
  const [state, setState] = createSignal<PasskeyRegistrationState>("checking");

  onSettled(() => {
    if (!passkeysSupported()) {
      setState("unsupported");
      return;
    }
    void runtime.client.passkeysAvailable().then(
      () => setState("ready"),
      (error: unknown) =>
        setState(
          error instanceof ApiRequestError && error.status === 404 ? "unavailable" : "error",
        ),
    );
  });

  async function addPasskey(): Promise<void> {
    if (state() !== "ready") return;
    setState("registering");
    try {
      await registerPasskey(runtime.client);
      setState("complete");
    } catch (error: unknown) {
      setState(wasCancelled(error) ? "cancelled" : "error");
    }
  }

  return (
    <Show when={state() !== "unavailable"}>
      <section aria-labelledby="profile-passkey-heading">
        <h2 id="profile-passkey-heading">Passkeys</h2>
        <Switch>
          <Match when={state() === "checking"}>
            <p class="calm-status" role="status">
              Checking passkey availability...
            </p>
          </Match>
          <Match when={state() === "ready" || state() === "registering"}>
            <p>Use a device passkey to sign in without a password.</p>
            <button
              class="primary-action"
              type="button"
              disabled={state() === "registering"}
              onClick={() => void addPasskey()}
            >
              {state() === "registering" ? "Adding passkey..." : "Add passkey"}
            </button>
          </Match>
          <Match when={state() === "complete"}>
            <p class="calm-status" role="status">
              Your passkey is ready to use.
            </p>
          </Match>
          <Match when={state() === "cancelled"}>
            <p class="calm-status" role="status">
              The passkey prompt was cancelled.
            </p>
            <button class="quiet-action" type="button" onClick={() => setState("ready")}>
              Try again
            </button>
          </Match>
          <Match when={state() === "unsupported"}>
            <p class="calm-status">
              This browser cannot create passkeys. Use another current browser or device.
            </p>
          </Match>
          <Match when={state() === "error"}>
            <p class="inline-error" role="alert">
              Your passkey could not be added. Try again in a moment.
            </p>
            <button class="quiet-action" type="button" onClick={() => setState("ready")}>
              Try again
            </button>
          </Match>
        </Switch>
      </section>
    </Show>
  );
}
