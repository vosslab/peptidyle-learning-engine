import { createEffect, createMemo, createSignal, onCleanup, type Accessor } from "solid-js";

type CollectionSnapshot<Key, Value> = {
  readonly key: Key;
  readonly value: Value | undefined;
  readonly loading: boolean;
  readonly error?: unknown;
};

type KeyedCollectionRead<Key, Value> = {
  readonly value: Accessor<Value | undefined>;
  readonly loading: Accessor<boolean>;
  readonly error: Accessor<unknown>;
  readonly reload: () => Promise<Value | undefined>;
  readonly update: (key: Key, apply: (value: Value | undefined) => Value | undefined) => void;
};

/** Delivers the current collection and keeps its last value during same-key refreshes. */
export function createKeyedCollectionRead<Key, Value>(
  key: Accessor<Key | undefined>,
  load: (key: Key) => Promise<Value>,
): KeyedCollectionRead<Key, Value> {
  const [snapshot, setSnapshot] = createSignal<CollectionSnapshot<Key, Value>>();
  let generation = 0;
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });

  async function loadSelection(selected: Key): Promise<Value | undefined> {
    if (disposed) return undefined;
    const request = ++generation;
    const currentRequest = (): boolean => !disposed && request === generation && key() === selected;
    setSnapshot((previous) => ({
      key: selected,
      value: previous?.key === selected ? previous.value : undefined,
      loading: true,
    }));
    let value: Value;
    try {
      value = await load(selected);
    } catch (error) {
      if (currentRequest()) {
        setSnapshot((previous) => ({
          key: selected,
          value: previous?.key === selected ? previous.value : undefined,
          loading: false,
          error: error ?? new Error("Could not load collection."),
        }));
      }
      return undefined;
    }
    if (!currentRequest()) return undefined;
    setSnapshot({ key: selected, value, loading: false });
    return value;
  }

  createEffect(key, (selected) => {
    if (selected === undefined) setSnapshot(undefined);
    else void loadSelection(selected);
    return (): void => {
      generation++;
    };
  });

  const current = createMemo(() => {
    const selected = key();
    const delivered = snapshot();
    return delivered?.key === selected ? delivered : undefined;
  });
  return {
    value: () => current()?.value,
    loading: () => key() !== undefined && (current()?.loading ?? true),
    error: () => current()?.error,
    async reload(): Promise<Value | undefined> {
      const selected = key();
      return selected === undefined ? undefined : loadSelection(selected);
    },
    update(selected, apply): void {
      if (disposed || selected === undefined || selected !== key()) return;
      generation++;
      setSnapshot((previous) => ({
        key: selected,
        value: apply(previous?.key === selected ? previous.value : undefined),
        loading: false,
      }));
    },
  };
}
