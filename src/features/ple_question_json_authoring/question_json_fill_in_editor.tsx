// question_json_fill_in_editor.tsx - compact private controls for accepted text responses.

import { type JSX } from "@solidjs/web";
import { For, Show } from "solid-js";

import {
  addFillInAnswer,
  removeFillInAnswer,
  setFillInAnswer,
  setFillInMatchMode,
  setFillInMaxLength,
  validateFillInResponse,
} from "./question_json_fill_in_model";
import type {
  PleQuestionJsonFillInResponse,
  PleQuestionJsonTextResponseMatchRule,
} from "./question_json_source";
import { PLE_QUESTION_JSON_TEXT_RESPONSE_MATCH_MODES } from "./question_json_match_modes";

const MATCH_MODE_HELP: Readonly<Record<PleQuestionJsonTextResponseMatchRule, string>> = {
  exact: "Students must use the same capitalization and spacing.",
  caseInsensitive: "Students may vary capitalization; spelling and spacing still need to match.",
  normalized: "Students may vary capitalization and ordinary spacing.",
  regex:
    "Each listed answer is a regular expression. Patterns match anywhere unless anchored; case behavior comes from the pattern.",
};

function isTextResponseMatchRule(value: string): value is PleQuestionJsonTextResponseMatchRule {
  return (
    value === "exact" || value === "caseInsensitive" || value === "normalized" || value === "regex"
  );
}

export interface PleQuestionJsonFillInEditorProps {
  readonly response: () => PleQuestionJsonFillInResponse;
  readonly onResponseChange: (response: PleQuestionJsonFillInResponse) => void;
  readonly disabled?: boolean;
  readonly fieldErrors?: Readonly<Record<string, string | undefined>>;
}

/** Each row preserves its exact authored text while showing concise, local recovery guidance. */
export function PleQuestionJsonFillInEditor(props: PleQuestionJsonFillInEditorProps): JSX.Element {
  const validation = (): ReturnType<typeof validateFillInResponse> =>
    validateFillInResponse(props.response());
  const errorFor = (field: string): string | undefined =>
    props.fieldErrors?.[`response.${field}`] ??
    props.fieldErrors?.[field] ??
    validation().issues[field];
  return (
    <fieldset class="ple-question-json-authoring__fill-in">
      <legend>Accepted text answers</legend>
      <p class="ple-question-json-authoring__help">
        Add the answer wording you will accept. Students see the prompt and response limit, not this
        list.
      </p>
      <For keyed={false} each={props.response().answers}>
        {(answer, index) => {
          const errorId = `ple-question-json-fill-in-answer-${index}-error`;
          const error = (): string | undefined => errorFor(`answers.${index}`);
          return (
            <div class="ple-question-json-authoring__choice">
              <label class="ple-question-json-authoring__field">
                <span>Accepted answer {index + 1}</span>
                <textarea
                  value={answer()}
                  disabled={props.disabled}
                  aria-invalid={error() !== undefined ? "true" : "false"}
                  aria-describedby={error() === undefined ? undefined : errorId}
                  onInput={(event) =>
                    props.onResponseChange(
                      setFillInAnswer(props.response(), index, event.currentTarget.value),
                    )
                  }
                />
              </label>
              <Show when={error() !== undefined}>
                <p class="ple-question-json-authoring__error" id={errorId} role="alert">
                  {error()}
                </p>
              </Show>
              <button
                type="button"
                class="quiet-action"
                disabled={props.disabled || props.response().answers.length <= 1}
                onClick={() => props.onResponseChange(removeFillInAnswer(props.response(), index))}
              >
                Remove answer
              </button>
            </div>
          );
        }}
      </For>
      <div class="ple-question-json-authoring__actions">
        <button
          type="button"
          class="quiet-action"
          disabled={props.disabled}
          onClick={() => props.onResponseChange(addFillInAnswer(props.response()))}
        >
          Add accepted answer
        </button>
      </div>
      <label class="ple-question-json-authoring__field">
        <span>How should Student text match?</span>
        <select
          value={props.response().matchMode}
          disabled={props.disabled}
          onChange={(event) => {
            const matchMode = event.currentTarget.value;
            if (isTextResponseMatchRule(matchMode)) {
              props.onResponseChange(setFillInMatchMode(props.response(), matchMode));
            }
          }}
        >
          <For each={PLE_QUESTION_JSON_TEXT_RESPONSE_MATCH_MODES}>
            {(mode) => <option value={mode.value}>{mode.label}</option>}
          </For>
        </select>
        <span class="ple-question-json-authoring__help">
          {MATCH_MODE_HELP[props.response().matchMode]}
        </span>
      </label>
      <label class="ple-question-json-authoring__field">
        <span>Maximum Student response length</span>
        <input
          type="number"
          min="1"
          max="16384"
          step="1"
          value={props.response().maxLength}
          disabled={props.disabled}
          aria-invalid={errorFor("maxLength") !== undefined ? "true" : "false"}
          onInput={(event) =>
            props.onResponseChange(
              setFillInMaxLength(props.response(), Number(event.currentTarget.value)),
            )
          }
        />
        <span class="ple-question-json-authoring__help">
          Use the shortest practical limit for the response you expect.
        </span>
      </label>
      <Show when={errorFor("answers") !== undefined}>
        <p class="ple-question-json-authoring__error" role="alert">
          {errorFor("answers")}
        </p>
      </Show>
    </fieldset>
  );
}
