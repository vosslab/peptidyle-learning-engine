// Self-only Watch control for a single Published Question detail surface.

import type { JSX } from "@solidjs/web";
import { createSignal, Show } from "solid-js";

import type { PublishedQuestionId } from "../../generated/api/PublishedQuestionId";
import { createKeyedCollectionRead } from "./search_block/keyed_collection_read";
import { useApplicationApi } from "../api/application_api";

export interface QuestionWatchControlProps {
  readonly questionId: PublishedQuestionId;
}

/** Shows only the current active Instructor's Watch state for this Question. */
export function QuestionWatchControl(props: QuestionWatchControlProps): JSX.Element {
  const applicationApi = useApplicationApi();
  const watch = createKeyedCollectionRead(
    () => props.questionId,
    (questionId) => applicationApi.client.getQuestionWatch(questionId),
  );
  const [saving, setSaving] = createSignal(false);
  const [saveError, setSaveError] = createSignal(false);

  async function toggleWatch(): Promise<void> {
    const current = watch.value();
    if (current === undefined || saving()) return;
    const id = props.questionId;
    setSaving(true);
    setSaveError(false);
    try {
      const updated = await applicationApi.client.setQuestionWatch(id, !current.watching);
      watch.update(id, () => updated);
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Show
      when={watch.error() === undefined && watch.value()}
      fallback={
        <Show when={watch.error() !== undefined}>
          <p role="alert">Your Watch setting could not load.</p>
          <button type="button" onClick={() => void watch.reload()}>
            Retry Question Watch
          </button>
        </Show>
      }
    >
      {(projection) => (
        <section class="question-watch-control" aria-label="Question Watch">
          <button
            type="button"
            class={{ "question-preference-control": true, selected: projection().watching }}
            aria-pressed={projection().watching ? "true" : "false"}
            disabled={saving()}
            onClick={() => void toggleWatch()}
          >
            {projection().watching ? "Unwatch question" : "Watch question"}
          </button>
          <Show when={saveError()}>
            <p role="alert">Your Watch setting could not be saved. Try again.</p>
          </Show>
        </section>
      )}
    </Show>
  );
}
