/* global window, document, HTMLFormElement, ResizeObserver */

// An opaque backend bridge and opaque preview size reporter share this public file.

(() => {
  "use strict";

  const opaqueDocument = window.origin === "null";
  const parentOrigin = window.location.origin;
  // This is the only opaque document that may exchange the closed backend
  // response record. Recorded, correct-answer, and author previews remain
  // resize-only opaque documents below.
  const opaqueStudentDocument =
    opaqueDocument &&
    /^\/api\/assessment-attempts\/[^/?#]+\/questions\/[1-9][0-9]*\/document$/u.test(
      window.location.pathname,
    );
  if (opaqueDocument) {
    // Stock MathQuill stores only its toolbar presentation preference here.
    // Opaque documents cannot use origin storage, so keep that preference in
    // this document only; it neither persists nor crosses the sandbox boundary.
    const preferences = new Map();
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: {
        getItem(key) {
          return preferences.get(String(key)) ?? null;
        },
        setItem(key, value) {
          preferences.set(String(key), String(value));
        },
      },
    });
  }
  const captureRequestPattern = /^ple\.backendOwned\.capture:([a-f0-9]{16})$/;
  const responseKind = "ple.backendOwned.response";
  const previewResizeKind = "ple.webwork.preview.resize";
  const appearanceKind = "ple.embed.appearance";
  const appearanceVersion = 1;
  const appearancePrefix = `${appearanceKind}:`;
  const previewMinimumHeight = 160;
  const previewMaximumHeight = 1200;
  const hexColor = /^#[0-9a-f]{6}$/i;
  const appearanceColorKeys = [
    "background",
    "foreground",
    "surface",
    "secondary",
    "accent",
    "highlight",
    "muted",
    "border",
    "onAccent",
    "link",
  ];
  const appearanceProperties = [
    ["--ple-document-background", "background"],
    ["--ple-document-foreground", "foreground"],
    ["--ple-document-surface", "surface"],
    ["--ple-document-secondary", "secondary"],
    ["--ple-document-accent", "accent"],
    ["--ple-document-highlight", "highlight"],
    ["--ple-document-muted", "muted"],
    ["--ple-document-border", "border"],
    ["--ple-document-on-accent", "onAccent"],
    ["--ple-document-link", "link"],
    ["--bs-body-bg", "background"],
    ["--bs-body-color", "foreground"],
    ["--bs-secondary-bg", "secondary"],
    ["--bs-tertiary-bg", "secondary"],
    ["--bs-border-color", "border"],
    ["--bs-primary", "accent"],
    ["--bs-link-color", "link"],
    ["--bs-link-hover-color", "link"],
  ];

  function isRecord(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function hasExactKeys(value, keys) {
    const received = Object.keys(value);
    return received.length === keys.length && keys.every((key) => received.includes(key));
  }

  function isAppearanceMessage(value) {
    if (!isRecord(value) || !hasExactKeys(value, ["kind", "version", "mode", "colors"]))
      return false;
    if (value.kind !== appearanceKind || value.version !== appearanceVersion) return false;
    if (value.mode !== "light" && value.mode !== "dark") return false;
    if (!isRecord(value.colors) || !hasExactKeys(value.colors, appearanceColorKeys)) return false;
    return appearanceColorKeys.every(
      (key) => typeof value.colors[key] === "string" && hexColor.test(value.colors[key]),
    );
  }

  function applyAppearance(message) {
    // ASVS 1.2.3/2.2.1: validated colors enter only this fixed property list;
    // no received property name or CSS text is ever interpreted.
    const root = document.documentElement;
    if (root === undefined) return;
    root.style.colorScheme = message.mode;
    for (const [property, color] of appearanceProperties)
      root.style.setProperty(property, message.colors[color]);
  }

  function decodedAppearance(value) {
    if (typeof value !== "string" || !value.startsWith(appearancePrefix)) return undefined;
    try {
      const message = JSON.parse(value.slice(appearancePrefix.length));
      return isAppearanceMessage(message) ? message : undefined;
    } catch {
      return undefined;
    }
  }

  function receiveAppearance(event) {
    // ASVS 3.5.5: require the canonical parent origin, exact parent window,
    // and a closed cosmetic record before altering the isolated document.
    const appearance = decodedAppearance(event.data);
    if (event.origin !== parentOrigin || event.source !== window.parent || appearance === undefined)
      return;
    applyAppearance(appearance);
  }

  window.addEventListener("message", receiveAppearance);

  function visibleBottom(element) {
    if (element.getClientRects().length === 0) return 0;
    return element.getBoundingClientRect().bottom;
  }

  function cssPixels(value) {
    const pixels = Number.parseFloat(value);
    return Number.isFinite(pixels) && pixels >= 0 ? pixels : 0;
  }

  function bodyBottomInset() {
    if (document.body === undefined) return 0;
    const style = window.getComputedStyle(document.body);
    return cssPixels(style.paddingBottom) + cssPixels(style.borderBottomWidth);
  }

  function previewHeight() {
    const form = document.querySelector("form");
    const topLevelContent = Array.from(document.body?.children ?? []);
    const contentBottom = Math.max(
      form instanceof HTMLFormElement ? visibleBottom(form) : 0,
      ...topLevelContent.map(visibleBottom),
    );
    const roundedHeight = Math.ceil(contentBottom + bodyBottomInset());
    const boundedHeight = Math.min(
      previewMaximumHeight,
      Math.max(previewMinimumHeight, roundedHeight),
    );
    return Number.isSafeInteger(boundedHeight) ? boundedHeight : previewMinimumHeight;
  }

  function reportOpaquePreviewHeight() {
    let lastHeight;
    let observer;

    function report() {
      const height = previewHeight();
      if (height === lastHeight) return;
      lastHeight = height;
      // ASVS 3.5.5: an opaque frame publishes only this closed size record to
      // the canonical parent origin; the parent also verifies origin and source.
      window.parent.postMessage({ kind: previewResizeKind, version: 1, height }, parentOrigin);
    }

    function observe() {
      if (observer !== undefined || typeof ResizeObserver !== "function") return;
      observer = new ResizeObserver(report);
      if (document.body !== undefined) observer.observe(document.body);
      const form = document.querySelector("form");
      if (form instanceof HTMLFormElement) observer.observe(form);
    }

    report();
    observe();
    window.addEventListener("load", () => {
      report();
      observe();
    });
  }

  function formPairs(form) {
    return Array.from(new FormData(form), ([name, value]) => [name, String(value)]);
  }

  function captureOpaqueDraftTestResponse(event) {
    const request = event.data;
    if (
      event.origin !== parentOrigin ||
      event.source !== window.parent ||
      !isRecord(request) ||
      !hasExactKeys(request, ["kind", "version", "captureId"]) ||
      request.kind !== "ple.webwork.draft-test.capture" ||
      request.version !== 1 ||
      !isCaptureId(request.captureId)
    )
      return;
    const form = document.querySelector("form");
    if (!(form instanceof HTMLFormElement)) return;
    // The opaque Draft frame has no form-submit or network privilege. The
    // authenticated parent alone decides whether to ask the renderer to grade.
    window.parent.postMessage(
      {
        kind: "ple.webwork.draft-test.response",
        version: 1,
        captureId: request.captureId,
        pairs: formPairs(form),
      },
      parentOrigin,
    );
  }

  if (opaqueDocument && !opaqueStudentDocument) {
    const review = document.querySelector('meta[name="ple-review"]')?.getAttribute("content");
    if (review === "recorded" || review === "prompt") {
      // The server's no-write review route owns this mode. Keep recorded values
      // visible while the opaque sandbox separately prevents submission.
      const makeReadOnly = () => {
        if (review === "prompt" && document.getElementById("ple-review-status") === null) {
          const notice = document.createElement("p");
          notice.id = "ple-review-status";
          notice.setAttribute("role", "status");
          notice.textContent =
            "This is the original Question. Your recorded response could not be displayed. Retry recorded Question to load it.";
          document.body?.prepend(notice);
        }
        for (const control of document.querySelectorAll("input, select, textarea, button")) {
          control.disabled = true;
        }
      };
      makeReadOnly();
      window.addEventListener("load", makeReadOnly);
      document.addEventListener("submit", (event) => event.preventDefault(), true);
    }
    reportOpaquePreviewHeight();
    if (new URLSearchParams(window.location.search).get("draftTest") === "true") {
      window.addEventListener("message", captureOpaqueDraftTestResponse);
    }
    return;
  }

  function isCaptureId(value) {
    return typeof value === "string" && /^[a-f0-9]{16}$/.test(value);
  }

  function send(form, captureId) {
    const pairs = formPairs(form);
    const snapshot = JSON.stringify(pairs);
    if (snapshot !== lastSnapshot) edited = true;
    if (captureId !== undefined && !edited) {
      window.parent.postMessage({ kind: "ple.backendOwned.unchanged", captureId }, parentOrigin);
      return;
    }
    if (captureId === undefined && snapshot === lastSnapshot) return;
    lastSnapshot = snapshot;
    const message = { kind: responseKind, pairs };
    if (captureId !== undefined) message.captureId = captureId;
    window.parent.postMessage(message, parentOrigin);
  }

  function firstForm() {
    return document.querySelector("form");
  }

  let lastSnapshot;
  let edited = false;
  let editTimer;
  function reportEdit(event) {
    const form = event.target?.form;
    if (!(form instanceof HTMLFormElement)) return;
    // Widget handlers may synchronize hidden answer fields later in this event.
    // One queued read coalesces input/change while preserving all form pairs.
    window.clearTimeout(editTimer);
    editTimer = window.setTimeout(() => send(form), 0);
  }
  document.addEventListener("input", reportEdit);
  document.addEventListener("change", reportEdit);

  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    event.preventDefault();
    send(form);
  });

  window.addEventListener("message", (event) => {
    if (event.origin !== parentOrigin || event.source !== window.parent) return;
    if (typeof event.data !== "string") return;
    const match = captureRequestPattern.exec(event.data);
    if (match === null || !isCaptureId(match[1])) return;
    const form = firstForm();
    if (form !== null) send(form, match[1]);
  });

  function ready() {
    const form = firstForm();
    if (!(form instanceof HTMLFormElement)) return;
    lastSnapshot = JSON.stringify(formPairs(form));
    window.parent.postMessage({ kind: "ple.backendOwned.ready" }, parentOrigin);
  }
  if (document.readyState === "complete") ready();
  else window.addEventListener("load", ready, { once: true });
})();
