// Self-only Watch control for one exact Published Question Pool.

import type { JSX } from "@solidjs/web";
import { Show, createSignal } from "solid-js";

import type { QuestionPoolId } from "../../generated/api/QuestionPoolId";
import { createKeyedCollectionRead } from "./search_block/keyed_collection_read";
import { useApplicationApi } from "../api/application_api";
import "./question_pool_watch_control.css";

export interface QuestionPoolWatchControlProps {
  readonly poolId: QuestionPoolId;
}

/** Shows only the current active Instructor's Watch state for this Pool. */
export function QuestionPoolWatchControl(props: QuestionPoolWatchControlProps): JSX.Element {
  const applicationApi = useApplicationApi();
  const watch = createKeyedCollectionRead(
    () => props.poolId,
    (poolId) => applicationApi.client.getQuestionPoolWatch(poolId),
  );
  const [saving, setSaving] = createSignal(false);
  const [saveError, setSaveError] = createSignal(false);

  async function toggleWatch(): Promise<void> {
    const current = watch.value();
    if (current === undefined || saving()) return;
    const id = props.poolId;
    setSaving(true);
    setSaveError(false);
    try {
      const updated = await applicationApi.client.setQuestionPoolWatch(id, !current.watching);
      watch.update(id, () => updated);
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      class="library-pool-watch-control"
      aria-label="Question Pool Watch"
      aria-busy={saving() || watch.loading() ? "true" : "false"}
    >
      <Show when={watch.loading()}>
        <p role="status">Loading private Pool Watch state...</p>
      </Show>
      <Show when={watch.error() !== undefined}>
        <p role="alert">Your Pool Watch state could not load. Try again.</p>
        <button type="button" onClick={() => void watch.reload()}>
          Retry Pool Watch
        </button>
      </Show>
      <Show when={watch.error() === undefined ? watch.value() : undefined}>
        {(projection) => (
          <button
            type="button"
            class={{ selected: projection().watching }}
            aria-pressed={projection().watching ? "true" : "false"}
            aria-disabled={saving() ? "true" : "false"}
            onClick={() => void toggleWatch()}
          >
            {projection().watching ? "Unwatch Pool" : "Watch Pool"}
          </button>
        )}
      </Show>
      <Show when={saveError()}>
        <p role="alert">Your Pool Watch setting could not be saved. Try again.</p>
      </Show>
    </section>
  );
}
