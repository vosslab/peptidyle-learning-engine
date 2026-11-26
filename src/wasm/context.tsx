// context.tsx - application-owned WASM startup, fallback, and consumer context.

import type { JSX } from "@solidjs/web";
import { createContext, createMemo, Loading, Show, useContext } from "solid-js";

import {
  loadWasmFacade,
  type CapabilityValidator,
  type FormatValidator,
  type TimerEvaluator,
  type WasmFacade,
} from "./index";

const WasmFacadeContext = createContext<WasmFacade>();

export interface WasmRuntimeProviderProps {
  readonly formatFallback: FormatValidator;
  readonly timerFallback: TimerEvaluator;
  readonly capabilityFallback: CapabilityValidator;
  readonly children: JSX.Element;
}

/** Initializes one shared module before any Question Response Control renders. */
export function WasmRuntimeProvider(props: WasmRuntimeProviderProps): JSX.Element {
  const facade = createMemo(() =>
    loadWasmFacade(props.formatFallback, props.timerFallback, props.capabilityFallback),
  );

  return (
    <Loading
      fallback={
        <main class="startup" aria-busy="true">
          <h1>Preparing your workspace...</h1>
        </main>
      }
    >
      <Show when={facade()} keyed>
        {(readyFacade) => (
          <WasmFacadeContext value={readyFacade}>
            <Show
              when={readyFacade.mode === "wasm"}
              fallback={
                <div
                  class="degraded-banner"
                  role="status"
                  aria-label="Response tools runtime: server fallback"
                  data-runtime-mode="serverFallback"
                >
                  Some instant checks will use the server and may take a little longer. You can keep
                  working normally.
                </div>
              }
            >
              <span hidden aria-hidden="true" data-runtime-mode="wasm" />
            </Show>
            {props.children}
          </WasmFacadeContext>
        )}
      </Show>
    </Loading>
  );
}

/** Supplies an already installed facade. The browser entry uses WasmRuntimeProvider instead. */
export function InstalledWasmFacadeProvider(props: {
  readonly facade: WasmFacade;
  readonly children: JSX.Element;
}): JSX.Element {
  return <WasmFacadeContext value={props.facade}>{props.children}</WasmFacadeContext>;
}

/** Reads the app-owned key-free domain-tools facade. */
export function useWasmFacade(): WasmFacade {
  return useContext(WasmFacadeContext);
}
