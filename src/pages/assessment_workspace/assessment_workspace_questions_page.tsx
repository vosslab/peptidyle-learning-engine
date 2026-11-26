import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, onSettled, untrack } from "solid-js";

import type { AssessmentEntry } from "../../../generated/api/AssessmentEntry";
import type { AssessmentEntryId } from "../../../generated/api/AssessmentEntryId";
import type { QuestionPoolView } from "../../../generated/api/QuestionPoolView";
import type { BloomClassificationView } from "../../../generated/api/BloomClassificationView";
import type { PublishedQuestionRevisionTuple } from "../../../generated/api/PublishedQuestionRevisionTuple";
import type { AssessmentBlueprintUpdateReview } from "../../api/assessment_release";
import { assessmentPointValueDraft } from "../../assessment_point_value";
import { ApiRequestError } from "../../api/http_client/error";
import { useApplicationApi } from "../../api/application_api";
import { createQuestionLibraryRepository } from "../../api/question_library_repository";
import { LiveAssessmentWorkspaceConflictError } from "../../api/http_client/assessment_release";
import type { LibrarySearchRow } from "../../api/question_library_projection";
import type { AssessmentContentPickerSelection } from "../../features/assessment_content_picker";
import { useAssessmentWorkspace } from "./assessment_workspace_live_page";
import {
  appendAvailableFixedQuestion,
  deliveredAssessmentQuestionCount,
  hasUnsavedQuestionChanges,
  moveAssessmentEntry,
  questionSaveInput,
  questionRevisionKey,
  removeAssessmentEntry,
  sortAssessmentEntriesByBloom,
} from "./assessment_workspace_questions_model";
import { resolveQuestionIdBatch, type QuestionIdPin } from "./assessment_question_id_batch";
import { AssessmentWorkspaceQuestionsView } from "./assessment_workspace_questions_view";

const MAX_ASSIGNMENT_ENTRIES = 1024;
const MAX_ASSESSMENT_QUESTIONS = 250;

function entryId(): AssessmentEntryId {
  return crypto.randomUUID();
}

/** Edits the complete normalized content owned by the current Assessment. */
export function AssessmentWorkspaceQuestionsPage(): JSX.Element {
  const workspace = useAssessmentWorkspace();
  const applicationApi = useApplicationApi();
  // Seed the local draft once; explicit reloads adopt the latest server state.
  const initial = untrack(() => workspace.assessment().workspace);
  const [entries, setEntries] = createSignal<ReadonlyArray<AssessmentEntry>>(initial.entries);
  const [title, setTitle] = createSignal(initial.title);
  const [pickedFacts, setPickedFacts] = createSignal<
    ReadonlyMap<
      string,
      {
        readonly questionTitle: string;
        readonly description: string;
        readonly bloom: BloomClassificationView | null;
      }
    >
  >(new Map());
  const [busy, setBusy] = createSignal(false);
  const [message, setMessage] = createSignal("");
  const [needsReload, setNeedsReload] = createSignal(false);
  const [savedContent, setSavedContent] = createSignal({
    title: initial.title,
    entries: initial.entries,
  });
  const dirty = createMemo(() =>
    hasUnsavedQuestionChanges({ title: title(), entries: entries() }, savedContent()),
  );
  const [blueprintReview, setBlueprintReview] = createSignal<AssessmentBlueprintUpdateReview>();
  const [poolDetails, setPoolDetails] = createSignal<
    ReadonlyMap<AssessmentEntryId, QuestionPoolView>
  >(new Map());
  const [poolDetailLoadFailed, setPoolDetailLoadFailed] = createSignal(false);
  const questionLibrary = createQuestionLibraryRepository(applicationApi.client);
  let poolDetailLoadRequest = 0;

  const descriptions = createMemo(() => {
    const known = new Map<string, string>();
    for (const question of workspace.assessment().workspace.questions)
      known.set(questionRevisionKey(question.publishedQuestionRevisionTuple), question.description);
    for (const [key, fact] of pickedFacts()) known.set(key, fact.description);
    return known;
  });
  const questionTitles = createMemo(() => {
    const known = new Map<string, string>();
    for (const question of workspace.assessment().workspace.questions) {
      known.set(
        questionRevisionKey(question.publishedQuestionRevisionTuple),
        question.questionTitle,
      );
    }
    for (const [key, fact] of pickedFacts()) known.set(key, fact.questionTitle);
    return known;
  });
  const fixedBlooms = createMemo(() => {
    const known = new Map<string, BloomClassificationView>();
    for (const question of workspace.assessment().workspace.questions) {
      if (question.bloom !== null)
        known.set(questionRevisionKey(question.publishedQuestionRevisionTuple), question.bloom);
    }
    for (const [key, fact] of pickedFacts()) {
      if (fact.bloom !== null) known.set(key, fact.bloom);
    }
    return known;
  });
  const entryBlooms = createMemo(() => {
    const known = new Map<AssessmentEntryId, BloomClassificationView>();
    for (const entry of entries()) {
      const bloom =
        entry.kind === "fixedQuestion"
          ? fixedBlooms().get(questionRevisionKey(entry.publishedQuestionRevisionTuple))
          : poolDetails().get(entry.id)?.bloom;
      if (bloom !== undefined && bloom !== null) known.set(entry.id, bloom);
    }
    return known;
  });
  const bloomSortUnavailableReason = createMemo(() => {
    const missingPool = entries().some(
      (entry) => entry.kind === "questionPool" && !poolDetails().has(entry.id),
    );
    if (missingPool && poolDetailLoadFailed()) {
      return "Current Question Pool detail could not load. Reload the latest Assessment.";
    }
    if (missingPool) return "Loading current Bloom Classification for referenced Question Pools.";
    return undefined;
  });
  const remainingQuestionCapacity = createMemo(() => {
    const questionCount = deliveredAssessmentQuestionCount(entries());
    return Math.max(
      0,
      Math.min(MAX_ASSIGNMENT_ENTRIES - entries().length, MAX_ASSESSMENT_QUESTIONS - questionCount),
    );
  });

  onSettled(() => {
    void loadPoolDetails(entries());
  });

  async function loadPoolDetails(
    currentEntries: ReadonlyArray<AssessmentEntry>,
  ): Promise<"loaded" | "failed" | "superseded"> {
    const request = ++poolDetailLoadRequest;
    setPoolDetailLoadFailed(false);
    const poolEntries = currentEntries.filter(
      (entry): entry is Extract<AssessmentEntry, { readonly kind: "questionPool" }> =>
        entry.kind === "questionPool",
    );
    try {
      const loaded = await Promise.all(
        poolEntries.map(
          async (entry) =>
            [entry.id, await applicationApi.client.getQuestionPool(entry.questionPoolId)] as const,
        ),
      );
      if (request !== poolDetailLoadRequest) return "superseded";
      setPoolDetails(new Map(loaded));
      setPoolDetailLoadFailed(false);
      return "loaded";
    } catch {
      if (request !== poolDetailLoadRequest) return "superseded";
      setPoolDetailLoadFailed(true);
      return "failed";
    }
  }

  function description(publishedQuestionRevisionTuple: PublishedQuestionRevisionTuple): string {
    return (
      descriptions().get(questionRevisionKey(publishedQuestionRevisionTuple)) ??
      "Published Question"
    );
  }

  function questionTitle(publishedQuestionRevisionTuple: PublishedQuestionRevisionTuple): string {
    return questionTitles().get(questionRevisionKey(publishedQuestionRevisionTuple)) ?? "Question";
  }

  function poolTitle(questionPoolId: string): string {
    for (const pool of poolDetails().values()) {
      if (pool.questionPoolId === questionPoolId) return pool.metadata.title;
    }
    return "Question Pool";
  }

  function move(entryId: AssessmentEntryId, destinationEntryId: AssessmentEntryId): void {
    if (busy()) return;
    if (needsReload()) {
      setMessage("Reload the latest Assessment before changing its entry order.");
      return;
    }
    setEntries((current) => moveAssessmentEntry(current, entryId, destinationEntryId));
    setMessage("Entry order changed. Save Questions when ready.");
  }

  function sortByBloomClassification(): void {
    if (busy() || needsReload()) return;
    const current = entries();
    const sorted = sortAssessmentEntriesByBloom(current, entryBlooms());
    if (sorted === current) {
      setMessage("Entries already follow Bloom Classification guide order. No changes were made.");
      return;
    }
    setEntries(sorted);
    setMessage("Entries sorted by Bloom Classification. Save Questions when ready.");
  }

  function remove(entryId: AssessmentEntryId): void {
    if (busy()) return;
    if (needsReload()) {
      setMessage("Reload the latest Assessment before removing an entry.");
      return;
    }
    if (entries().find((entry) => entry.id === entryId)?.availability !== "available") {
      setMessage("Retained unavailable Entries remain read-only evidence and cannot be removed.");
      return;
    }
    setEntries((current) => removeAssessmentEntry(current, entryId));
    setMessage("Entry removed. Save Questions when ready.");
  }

  function included(row: LibrarySearchRow): boolean {
    return entries().some((entry) =>
      row.kind === "question"
        ? entry.kind === "fixedQuestion" &&
          questionRevisionKey(entry.publishedQuestionRevisionTuple) ===
            questionRevisionKey(row.publishedQuestionRevisionTuple)
        : entry.kind === "questionPool" && entry.questionPoolId === row.displayId,
    );
  }

  function duplicateAllowed(row: LibrarySearchRow): boolean {
    return row.kind === "pool";
  }

  function addDisabled(row: LibrarySearchRow): boolean {
    return (
      remainingQuestionCapacity() === 0 ||
      (!duplicateAllowed(row) && included(row)) ||
      (row.kind === "pool" && row.memberCount < 1)
    );
  }

  function listedIds(ids: ReadonlyArray<string>): string {
    const shown = ids.slice(0, 8).join(", ");
    return ids.length > 8 ? `${shown}, and ${ids.length - 8} more` : shown;
  }

  function addQuestionPins(pins: ReadonlyArray<QuestionIdPin>): number | "already" | "capacity" {
    const candidates = pins.filter(
      (pin) =>
        !entries().some(
          (entry) =>
            entry.kind === "fixedQuestion" &&
            questionRevisionKey(entry.publishedQuestionRevisionTuple) ===
              questionRevisionKey(pin.publishedQuestionRevisionTuple),
        ),
    );
    if (candidates.length === 0) return "already";
    if (candidates.length > remainingQuestionCapacity()) return "capacity";
    setPickedFacts((current) => {
      const next = new Map(current);
      for (const pin of candidates) {
        next.set(questionRevisionKey(pin.publishedQuestionRevisionTuple), {
          questionTitle: pin.questionTitle,
          description: pin.description,
          bloom: pin.bloom,
        });
      }
      return next;
    });
    setEntries((current) => {
      let next = current;
      for (const pin of candidates) {
        next = appendAvailableFixedQuestion(next, pin.publishedQuestionRevisionTuple, entryId());
      }
      return next;
    });
    return candidates.length;
  }

  function describeAddedQuestions(added: number, withheld: ReadonlyArray<string>): void {
    if (withheld.length === 0) {
      setMessage(
        added === 1
          ? "Available published Question added with its exact revision pin. Save Questions when ready."
          : `${added} published Questions added with their exact Revision pins. Save Questions when ready.`,
      );
      return;
    }
    setMessage(
      `Added ${added} published ${added === 1 ? "Question" : "Questions"}. These Question IDs were not available: ${listedIds(withheld)}. Save Questions when ready.`,
    );
  }

  async function addQuestionsById(value: string): Promise<boolean> {
    if (busy()) return false;
    if (needsReload()) {
      setMessage("Reload the latest Assessment before adding an entry.");
      return false;
    }
    setBusy(true);
    try {
      const batch = await resolveQuestionIdBatch(
        value,
        remainingQuestionCapacity(),
        async (questionId) => {
          try {
            const summary = await applicationApi.client.resolveQuestion(questionId);
            if (summary.availability.availability !== "available") return "unavailable";
            return {
              questionId: summary.questionId,
              publishedQuestionRevisionTuple: summary.publishedQuestionRevisionTuple,
              questionTitle: summary.metadata.questionTitle,
              description: summary.metadata.questionDescription,
              bloom: summary.bloom,
            };
          } catch (error: unknown) {
            if (error instanceof ApiRequestError && error.status === 404) return "missing";
            throw error;
          }
        },
      );
      if (batch.kind === "empty") {
        setMessage("Enter one or more Question IDs.");
        return false;
      }
      if (batch.kind === "invalid") {
        setMessage(
          `These Question IDs are not canonical: ${listedIds(batch.invalidTokens)}. No Questions were added.`,
        );
        return false;
      }
      if (batch.kind === "overCapacity") {
        setMessage(
          "An Assessment may deliver at most 250 Questions, counting each Pool's selected Questions. No Questions were added.",
        );
        return false;
      }
      const withheld = [...batch.missing, ...batch.unavailable];
      const added = addQuestionPins(batch.pins);
      if (added === "capacity") {
        setMessage(
          "An Assessment may deliver at most 250 Questions, counting each Pool's selected Questions. No Questions were added.",
        );
        return false;
      }
      if (added === "already") {
        setMessage(
          withheld.length === 0
            ? "Those published Questions are already on this Assessment. No Questions were added."
            : `No Questions were added. These Question IDs were not available: ${listedIds(withheld)}.`,
        );
        return false;
      }
      describeAddedQuestions(added, withheld);
      return true;
    } catch {
      setMessage("Question IDs were not added. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save(): Promise<boolean> {
    setBlueprintReview(undefined);
    if (needsReload()) {
      setMessage("Reload the latest assessment before saving. Your current Entries remain here.");
      return false;
    }
    // ASVS 2.2.1: retain invalid typed points in the draft and validate before persistence.
    if (
      entries().some(
        (entry) =>
          entry.kind === "questionPool" &&
          entry.availability === "available" &&
          assessmentPointValueDraft(entry.pointsPerItem) === undefined,
      )
    ) {
      setMessage("Enter a valid point value for each selected Question before saving.");
      return false;
    }
    setBusy(true);
    try {
      const saved = await workspace.save(
        questionSaveInput(workspace.assessment().workspace, title(), entries()),
      );
      setEntries(saved.workspace.entries);
      setTitle(saved.workspace.title);
      setSavedContent({ title: saved.workspace.title, entries: saved.workspace.entries });
      setMessage("Questions and order saved. Review Assessment Properties when you are ready.");
      return true;
    } catch (error: unknown) {
      const conflict = error instanceof LiveAssessmentWorkspaceConflictError;
      setNeedsReload(conflict);
      setMessage(
        conflict
          ? "This assessment changed elsewhere. Reload latest assessment before saving; your current Entries remain here."
          : "Questions were not saved. Try again.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function reload(discardLocalChanges = false): Promise<void> {
    setBlueprintReview(undefined);
    if (dirty() && !discardLocalChanges) {
      setMessage(
        "Your unsaved Assessment changes remain here. Discard them explicitly before reloading.",
      );
      return;
    }
    setBusy(true);
    try {
      const latest = await workspace.reloadAssessment();
      setEntries(latest.workspace.entries);
      setTitle(latest.workspace.title);
      setSavedContent({ title: latest.workspace.title, entries: latest.workspace.entries });
      if ((await loadPoolDetails(latest.workspace.entries)) === "loaded") {
        setNeedsReload(false);
        setMessage("Latest assessment loaded. Review its complete ordered Entries.");
      } else {
        setNeedsReload(true);
        setMessage(
          "Latest Assessment loaded, but current Question Pool details could not load. Reload again.",
        );
      }
    } catch {
      setMessage("The latest assessment could not load. Your current Entries remain here.");
    } finally {
      setBusy(false);
    }
  }

  async function reviewBlueprintUpdate(): Promise<void> {
    if (busy() || dirty() || needsReload()) return;
    setBusy(true);
    setBlueprintReview(undefined);
    setMessage("Loading Blueprint update review...");
    try {
      const review = await applicationApi.client.getAssessmentBlueprintUpdateReview(
        workspace.courseInstanceId,
        workspace.assessmentId,
      );
      setBlueprintReview(review);
      setMessage(
        "Review the saved current content and proposed Blueprint content before applying.",
      );
    } catch {
      setMessage(
        "Blueprint update review is unavailable. Your Assessment has not changed. Try reviewing again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function applyBlueprintUpdate(): Promise<void> {
    const review = blueprintReview();
    if (
      busy() ||
      dirty() ||
      review === undefined ||
      review.cannotApplyReason !== null ||
      review.proposed === null
    )
      return;
    setBusy(true);
    try {
      // ASVS 2.3.1: apply only the source Revision and saved Edit Number explicitly reviewed.
      await applicationApi.client.applyAssessmentBlueprintUpdate(
        workspace.courseInstanceId,
        workspace.assessmentId,
        {
          expectedSourceBlueprintCourseRevisionTuple: review.sourceBlueprintCourseRevisionTuple,
          expectedAssessmentEditNumber: review.assessment.assessmentEditNumber,
        },
      );
      setBlueprintReview(undefined);
      await refreshAfterAssessmentSave(
        "Blueprint update applied. Dates, release status, and existing Student Work were preserved.",
      );
    } catch (error: unknown) {
      const stale =
        error instanceof ApiRequestError && (error.status === 409 || error.status === 412);
      setBlueprintReview(undefined);
      setMessage(
        stale
          ? "The Assessment or parent Blueprint changed after this review. Review the Blueprint update again before applying. Nothing was applied."
          : "Blueprint update could not be applied. Review the update again before retrying. Your current Assessment remains here.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function refreshAfterAssessmentSave(success: string): Promise<void> {
    try {
      const latest = await workspace.reloadAssessment();
      setEntries(latest.workspace.entries);
      setTitle(latest.workspace.title);
      setSavedContent({ title: latest.workspace.title, entries: latest.workspace.entries });
      if ((await loadPoolDetails(latest.workspace.entries)) === "loaded") {
        setNeedsReload(false);
        setMessage(success);
      } else {
        setNeedsReload(true);
        setMessage(
          `${success} It was committed, but current Question Pool details could not load. Reload again.`,
        );
      }
    } catch {
      setNeedsReload(true);
      setMessage(
        `${success} It was committed, but the latest Assessment could not load. Reload again.`,
      );
    }
  }

  function updatePoolEntry(
    entryId: AssessmentEntryId,
    changes: Partial<
      Pick<
        Extract<AssessmentEntry, { readonly kind: "questionPool" }>,
        "selectionCount" | "pointsPerItem" | "scoringRule"
      >
    >,
  ): void {
    if (needsReload() || busy()) return;
    const entry = entries().find((current) => current.id === entryId);
    if (entry?.kind !== "questionPool" || entry.availability !== "available") return;
    // ASVS 2.2.1: validate the local Pool configuration against the current draft and domain.
    if (changes.selectionCount !== undefined) {
      const pool = poolDetails().get(entry.id);
      if (
        pool === undefined ||
        !Number.isSafeInteger(changes.selectionCount) ||
        changes.selectionCount < 1 ||
        changes.selectionCount > pool.members.length ||
        changes.selectionCount - entry.selectionCount > remainingQuestionCapacity()
      ) {
        setMessage(
          "Choose a selection count within the Pool's member count and this Assessment's remaining capacity.",
        );
        return;
      }
    }
    if (
      changes.scoringRule !== undefined &&
      !["normal", "fullCredit", "extraCredit", "excluded"].includes(changes.scoringRule)
    )
      return;
    setEntries((current) =>
      current.map((currentEntry) =>
        currentEntry.id === entry.id ? { ...entry, ...changes } : currentEntry,
      ),
    );
    setMessage(
      changes.pointsPerItem !== undefined &&
        assessmentPointValueDraft(changes.pointsPerItem) === undefined
        ? "Enter a valid point value for each selected Question before saving."
        : "Pool configuration changed for this Assessment. Save Questions when ready.",
    );
  }

  function chooseAssessmentContent(selection: AssessmentContentPickerSelection): void {
    if (selection.kind === "pool") {
      addPool(selection);
      return;
    }
    if (busy()) return;
    if (needsReload()) {
      setMessage("Reload the latest Assessment before adding an entry.");
      return;
    }
    const added = addQuestionPins(
      selection.questions.map((question) => ({
        questionId: question.publishedQuestionRevisionTuple.publishedQuestionId,
        publishedQuestionRevisionTuple: question.publishedQuestionRevisionTuple,
        questionTitle: question.title,
        description: "Published Question",
        bloom: null,
      })),
    );
    if (added === "already") {
      setMessage(
        "Those published Questions are already on this Assessment. No Questions were added.",
      );
      return;
    }
    if (added === "capacity") {
      setMessage(
        "An Assessment may deliver at most 250 Questions, counting each Pool's selected Questions. No Questions were added.",
      );
      return;
    }
    describeAddedQuestions(added, []);
  }

  function addPool(
    source: Extract<AssessmentContentPickerSelection, { readonly kind: "pool" }>,
  ): void {
    if (busy() || needsReload()) return;
    const selectionCount = 1;
    if (source.memberCount < selectionCount) {
      setMessage("Choose a Question Pool with at least one published Question.");
      return;
    }
    if (selectionCount > remainingQuestionCapacity()) {
      setMessage(
        "An Assessment may deliver at most 250 Questions, counting each Pool's selected Questions. No Pool reference was added.",
      );
      return;
    }
    const currentEntries = entries();
    const addedEntry: AssessmentEntry = {
      kind: "questionPool",
      id: entryId(),
      questionPoolId: source.questionPoolId,
      questionPoolEditNumber: source.questionPoolEditNumber,
      availability: "available",
      scoringRule: "normal",
      selectionCount,
      pointsPerItem: "1",
      questionAttemptLimit: { maxAttempts: null },
      questionAttemptTimeLimit: { kind: "unlimited" },
    };
    setEntries([...currentEntries, addedEntry]);
    setMessage("Reusable Question Pool reference added. Save Questions when ready.");
    void loadPoolDetails([...currentEntries, addedEntry]);
  }

  return AssessmentWorkspaceQuestionsView({
    workspace,
    dirty,
    save,
    message,
    setMessage,
    busy,
    needsReload,
    reload,
    reviewBlueprintUpdate,
    applyBlueprintUpdate,
    blueprintReview,
    setBlueprintReview,
    title,
    setTitle,
    entries,
    bloomSortUnavailableReason,
    sortByBloomClassification,
    description,
    questionTitle,
    poolTitle,
    entryBlooms,
    move,
    remove,
    poolDetails,
    poolDetailLoadFailed,
    assessmentContentRepository: questionLibrary,
    classificationClient: applicationApi.client,
    included,
    addDisabled,
    duplicateAllowed,
    updatePoolEntry,
    remainingQuestionCapacity,
    chooseAssessmentContent,
    addQuestionsById,
  });
}
