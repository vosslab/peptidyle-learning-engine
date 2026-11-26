import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

// The Node export renders server HTML and does not run client effects.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(
      specifier,
      specifier === "solid-js"
        ? { ...context, conditions: [...context.conditions, "browser"] }
        : context,
    );
  },
});
const { createRoot, createSignal, flush } = await import("solid-js");
const { createKeyedCollectionRead } =
  await import("../src/components/search_block/keyed_collection_read.ts");
hooks.deregister();

test("a stale collection response cannot replace the current key or an authoritative edit", async () => {
  const requests = [];
  const setup = createRoot((dispose) => {
    const [key, setKey] = createSignal("first");
    const read = createKeyedCollectionRead(key, (requested) => {
      const response = Promise.withResolvers();
      requests.push({ requested, ...response });
      return response.promise;
    });
    return { dispose, setKey, read };
  });
  const { dispose, setKey, read } = setup;
  try {
    flush();
    assert.equal(read.loading(), true);
    setKey("second");
    flush();
    assert.deepEqual(
      requests.map(({ requested }) => requested),
      ["first", "second"],
    );

    requests[1].resolve(["second"]);
    await requests[1].promise;
    flush();
    assert.deepEqual(read.value(), ["second"]);

    requests[0].resolve(["stale first"]);
    await requests[0].promise;
    flush();
    assert.deepEqual(read.value(), ["second"]);

    const reload = read.reload();
    flush();
    assert.equal(read.loading(), true);
    assert.deepEqual(read.value(), ["second"]);
    read.update("second", (current) => [...current, "edited"]);
    requests[2].resolve(["stale second"]);
    assert.equal(await reload, undefined);
    flush();
    assert.deepEqual(read.value(), ["second", "edited"]);
    assert.equal(read.loading(), false);
  } finally {
    dispose();
  }
});
