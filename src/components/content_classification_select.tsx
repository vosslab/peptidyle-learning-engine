// One controlled vocabulary selector shared by publication and bulk metadata editing.

import { type JSX } from "@solidjs/web";
import { For, Show } from "solid-js";
import { createKeyedCollectionRead } from "./search_block/keyed_collection_read";
import { selectChange } from "./controlled_form_change";
import "./content_classification_select.css";

type VocabularyItem = { readonly uuid: string; readonly name: string; readonly isRetired: boolean };

export function ContentClassificationSelect(props: {
  readonly label: string;
  readonly value: string | null;
  readonly parentUuid?: string | null;
  readonly required?: boolean;
  readonly disabled?: boolean;
  /** Discovery filters may intentionally select retired values; authoring cannot. */
  readonly allowRetired?: boolean;
  readonly load: (parentUuid: string) => Promise<ReadonlyArray<VocabularyItem>>;
  readonly onChange: (uuid: string | null) => void;
  /** Bumps the choice request after a vocabulary row is created or accepted. */
  readonly reloadToken?: number;
}): JSX.Element {
  const items = createKeyedCollectionRead(
    () => {
      const parent = props.parentUuid === undefined ? "root" : props.parentUuid;
      return parent === null ? undefined : `${parent}#${props.reloadToken ?? 0}`;
    },
    (key) => props.load(key.slice(0, key.lastIndexOf("#"))),
  );
  const failed = (): boolean => items.error() !== undefined;
  const choices = (): ReadonlyArray<VocabularyItem> | undefined =>
    items.loading() || failed() ? undefined : items.value();
  return (
    <label class="content-classification-select">
      <span>
        {props.label}
        {props.required ? " (required)" : " (optional)"}
      </span>
      <select
        value={props.value ?? ""}
        required={props.required}
        disabled={props.disabled || items.loading() || failed() || props.parentUuid === null}
        onChange={(event) =>
          selectChange(event.currentTarget, props.value ?? "", (value) =>
            props.onChange(value || null),
          )
        }
      >
        <option value="">{items.loading() ? "Loading..." : `Select ${props.label}`}</option>
        <For each={choices()}>
          {(item) => (
            // Apply the current UUID when async choices arrive, even if it has not changed.
            <option
              value={item.uuid}
              selected={props.value === item.uuid}
              disabled={item.isRetired && !props.allowRetired && props.value !== item.uuid}
            >
              {item.name}
              {item.isRetired ? " (retired)" : ""}
            </option>
          )}
        </For>
      </select>
      <Show when={failed()}>
        <span role="status">{props.label} choices could not be loaded.</span>
        <button type="button" disabled={props.disabled} onClick={() => void items.reload()}>
          Retry {props.label} choices
        </button>
      </Show>
      <Show when={choices()?.length === 0}>
        <span>No {props.label} choices are available.</span>
      </Show>
    </label>
  );
}
