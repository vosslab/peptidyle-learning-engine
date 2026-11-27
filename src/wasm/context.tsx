// context.tsx - required WebAssembly startup and consumer context.

import type { JSX } from "@solidjs/web";
import { createContext, createMemo, Loading, Show, useContext } from "solid-js";

import { log } from "../log";
import { loadWasmFacade, type WasmFacade } from "./index";

const WasmFacadeContext = createContext<WasmFacade>();

/** Initializes the required browser runtime before mounting the application. */
export function WasmRuntimeProvider(props: { readonly children: JSX.Element }): JSX.Element {
  const facade = createMemo(() =>
    loadWasmFacade().catch(() => {
      log.error("wasmStartupFailed");
      return null;
    }),
  );

  return (
    <Loading
      fallback={
        <main class="startup" aria-busy="true">
          <h1>Preparing your workspace...</h1>
        </main>
      }
    >
      <Show
        when={facade()}
        keyed
        fallback={
          <main class="startup">
            <h1>Peptidyle could not start</h1>
            <p role="alert">WebAssembly could not load. Reload the page to try again.</p>
            <button type="button" onClick={() => window.location.reload()}>
              Reload page
            </button>
          </main>
        }
      >
        {(readyFacade) => (
          <WasmFacadeContext value={readyFacade}>{props.children}</WasmFacadeContext>
        )}
      </Show>
    </Loading>
  );
}

/** Reads the app-owned key-free domain-tools facade. */
export function useWasmFacade(): WasmFacade {
  return useContext(WasmFacadeContext);
}
