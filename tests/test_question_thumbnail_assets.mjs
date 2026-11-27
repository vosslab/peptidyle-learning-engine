import assert from "node:assert/strict";
import test from "node:test";

import { safeCaptureAssetPath } from "../question_thumbnail_renderer/src/contracts.js";

test("thumbnail capture permits only the reviewed RDKit runtime assets", () => {
  for (const pathname of [
    "/api/author-content-dependencies/rdkit/RDKit_minimal.js",
    "/api/author-content-dependencies/rdkit/RDKit_minimal.wasm",
  ]) {
    assert.equal(safeCaptureAssetPath(pathname), true);
  }

  for (const pathname of [
    "/api/author-content-dependencies/rdkit/RDKit_minimal.js?next=1",
    "/api/author-content-dependencies/rdkit/RDKit_minimal.wasm/",
    "/api/author-content-dependencies/rdkit/RDKit_minimal.data",
    "/api/author-content-dependencies/rdkit/other.js",
  ]) {
    assert.equal(safeCaptureAssetPath(pathname), false);
  }
});
