// Actual enrolled Student delivery; preparation uses the ordinary Instructor workspace.

import type { Locator, Page } from "playwright";
import { expect } from "@playwright/test";

import type { QuestionSummary } from "../../../generated/api/QuestionSummary";
import type { QuestionType } from "../../../generated/api/QuestionType";
import { decodeLibraryObjectSearchPage } from "../../../src/api/decoders/question_library";
import { decodeStudentAssessmentAttemptPresentation } from "../../../src/api/decoders/assessment_attempt_navigation";
import type { StudentAssessmentAttemptPresentation } from "../../../src/api/assessment_attempt_navigation";
import { catalogScreenshotFilename } from "./filenames";
import type { CaptureSession, ScenarioRuntime } from "./runtime";
import {
  viewportCoverage,
  type CaptureDeclaration,
  type ScenarioDefinition,
} from "./scenario_types";
import { authorHotspot, exerciseHotspot } from "./hotspot_workflow";
import {
  assignmentCard,
  choosePersona,
  enterInstructor,
  findCurrentBpwQuestion,
  followCaptureLink,
  openAllStudentCoursework,
  openInstructorCourse,
  openStudentCourse,
  scrollTop,
} from "./visible_workflows";

const SCENARIO = "student_question_types";
const ASSESSMENT_TITLE = "Cell biology response practice";
const PRACTICE_LABEL = "Unit Review Assignment";
const EXPECTED_QUESTION_COUNT = 9;

type ExampleSlug =
  "mc" | "ma" | "fib" | "multi_fib" | "num" | "match" | "order" | "hotspot" | "webwork";

interface Example {
  readonly slug: ExampleSlug;
  /** Authored fallback metadata. Imported examples resolve their current title from the Library. */
  readonly title?: string;
  readonly type: QuestionType;
  readonly backend: "ple" | "webwork";
  readonly format?: string;
  readonly prompt?: string;
  readonly state: string;
  readonly caption: string;
}

// Native formats without an imported counterpart are authored only for this capture. Imported
// examples resolve their current published title and ID from the Library rather than preserving
// source snapshots here.
const EXAMPLES: ReadonlyArray<Example> = [
  {
    slug: "mc",
    type: "multipleChoice",
    backend: "ple",
    state: "unanswered MC question",
    caption: "Student MC response controls",
  },
  {
    slug: "ma",
    title: "Cell biology: membrane components",
    type: "multipleAnswer",
    backend: "ple",
    format: "multipleAnswer",
    prompt: "Select all components commonly found in a plasma membrane.",
    state: "unanswered MA question",
    caption: "Student MA response controls",
  },
  {
    slug: "fib",
    title: "Cell biology: copying DNA",
    type: "fillInBlank",
    backend: "ple",
    format: "fillIn",
    prompt: "What process copies a cell's DNA before division? Enter the process name.",
    state: "unanswered FIB question",
    caption: "Student FIB response controls",
  },
  {
    slug: "multi_fib",
    title: "Cell biology: gene expression steps",
    type: "multipleFillInBlank",
    backend: "ple",
    format: "multiFillIn",
    prompt:
      "Name the process that produces RNA from DNA, then the process that produces a polypeptide from an RNA template.",
    state: "unanswered MULTI-FIB question",
    caption: "Student MULTI-FIB response controls",
  },
  {
    slug: "num",
    title: "Cell biology: dilution calculation",
    type: "numeric",
    backend: "ple",
    format: "numeric",
    prompt:
      "Dilute 2 mL of a 10 mM solution to a final volume of 20 mL. What is the final concentration in mM?",
    state: "unanswered NUM question",
    caption: "Student NUM response controls",
  },
  {
    slug: "match",
    type: "matching",
    backend: "ple",
    state: "unanswered MATCH question",
    caption: "Student MATCH response controls",
  },
  {
    slug: "order",
    title: "Cell biology: mitotic stages",
    type: "ordering",
    backend: "ple",
    format: "ordering",
    prompt: "Arrange these stages of mitosis from earliest to latest.",
    state: "unanswered ORDER question",
    caption: "Student ORDER response controls",
  },
  {
    slug: "hotspot",
    title: "Image region practice: one dot",
    type: "hotspot",
    backend: "ple",
    format: "hotspot",
    prompt: "Click the dot.",
    state: "unanswered HOTSPOT question",
    caption: "Student HOTSPOT uploaded-image response controls",
  },
  {
    slug: "webwork",
    type: "multipleChoice",
    backend: "webwork",
    state: "unanswered WeBWorK question",
    caption: "Student WeBWorK response controls",
  },
];

type QuestionViewport = "laptop" | "tablet" | "phone" | "square";

function checkpoint(slug: ExampleSlug, viewport: QuestionViewport): string {
  return `question_unanswered_${slug}_${viewport}`;
}

function answeredCheckpoint(slug: ExampleSlug, viewport: QuestionViewport): string {
  return `question_answered_${slug}_${viewport}`;
}

async function questionLibrary(page: Page): Promise<void> {
  await page
    .getByRole("navigation", { name: "Ribbon tabs", exact: true })
    .getByRole("link", { name: "Questions", exact: true })
    .click();
  const libraryHeading = page.getByRole("main", { name: "Question Library", exact: true });
  await libraryHeading.waitFor();
}

/** Observe answer-free metadata from a real visible search; no API writes or private-source reads. */
async function discover(page: Page, example: Example): Promise<QuestionSummary | undefined> {
  await questionLibrary(page);
  if (example.title === undefined) {
    return findCurrentBpwQuestion(page, { backend: example.backend, questionType: example.type });
  }
  const query = example.title;
  const initialSearchLoaded = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.origin === new URL(page.url()).origin &&
      url.pathname === "/api/library-objects/search" &&
      url.searchParams.get("text") === query
    );
  });
  await page.getByLabel("Search Question Library").fill(query);
  await page.getByLabel("Search Question Library").press("Enter");
  let response = await initialSearchLoaded;
  if (!response.ok()) throw new Error(`Question search failed: HTTP ${response.status()}`);
  // Search filters become visible after the initial search. Include Questions already assigned
  // to a Pool so earlier preparation in this same run cannot hide an installed example.
  const searchFilters = page.locator("details.library-search-filters");
  const openedSearchFilters = !(await searchFilters.evaluate(
    (element) => (element as HTMLDetailsElement).open,
  ));
  if (openedSearchFilters) await searchFilters.locator(":scope > summary").click();
  try {
    const questionsFilter = page.getByRole("combobox", {
      name: "Question membership",
      exact: true,
    });
    if ((await questionsFilter.inputValue()) !== "all") {
      const allQuestionsLoaded = page.waitForResponse((result) => {
        const url = new URL(result.url());
        return (
          url.origin === new URL(page.url()).origin &&
          url.pathname === "/api/library-objects/search" &&
          url.searchParams.get("text") === query &&
          url.searchParams.get("questions") === "all"
        );
      });
      await questionsFilter.selectOption("all");
      response = await allQuestionsLoaded;
      if (!response.ok()) throw new Error(`Question search failed: HTTP ${response.status()}`);
    }
    const search = decodeLibraryObjectSearchPage(await response.json());
    const matches = search.items
      .flatMap((item) => (item.kind === "question" ? [item.question.summary] : []))
      .filter(
        (summary) =>
          summary.metadata.questionTitle === example.title &&
          summary.backend === example.backend &&
          summary.questionType === example.type &&
          summary.availability.availability === "available",
      );
    if (matches.length > 1) throw new Error(`Ambiguous published example: ${example.title}`);
    const summary = matches[0];
    if (summary !== undefined) {
      await page
        .locator(`tr[data-record-id="${summary.questionId}"]`)
        .filter({ has: page.getByText(example.title, { exact: true }) })
        .waitFor();
    }
    return summary;
  } finally {
    if (openedSearchFilters) await searchFilters.locator(":scope > summary").click();
  }
}

async function fillItems(fields: Locator, values: ReadonlyArray<string>): Promise<void> {
  if ((await fields.count()) !== values.length)
    throw new Error("Authoring item count did not match the visible example.");
  for (const [index, value] of values.entries()) await fields.nth(index).fill(value);
}

async function authorResponse(page: Page, example: Example): Promise<void> {
  switch (example.slug) {
    case "hotspot":
      await authorHotspot(page);
      break;
    case "ma":
      await fillItems(page.getByLabel("Choice text", { exact: true }), [
        "Phospholipids",
        "Membrane proteins",
        "Chromosomal DNA",
      ]);
      await page.getByLabel("Correct answer", { exact: true }).nth(1).check();
      break;
    case "fib":
      await page.getByLabel("Accepted answer 1", { exact: true }).fill("replication");
      break;
    case "multi_fib":
      await page.getByLabel("Visible blank label", { exact: true }).fill("DNA to RNA");
      await page.getByLabel("Accepted answer 1 for blank 1", { exact: true }).fill("transcription");
      await page.getByRole("button", { name: "Add blank", exact: true }).click();
      await page
        .getByLabel("Visible blank label", { exact: true })
        .nth(1)
        .fill("RNA to polypeptide");
      await page.getByLabel("Accepted answer 1 for blank 2", { exact: true }).fill("translation");
      break;
    case "num":
      await page.getByLabel("Accepted numeric value", { exact: true }).fill("1");
      await page.getByLabel("Unit (optional)").fill("mM");
      break;
    case "order":
      await fillItems(page.getByLabel("Ordering Item text", { exact: true }), [
        "Prophase",
        "Metaphase",
        "Anaphase",
      ]);
      break;
    default:
      throw new Error("Existing published examples must not be reauthored.");
  }
}

async function publish(page: Page, example: Example): Promise<void> {
  if (example.title === undefined || example.format === undefined || example.prompt === undefined)
    throw new Error(`Installed publication missing: ${example.title}`);
  const { format, prompt, title } = example;
  await page.getByRole("link", { name: "My Drafts", exact: true }).click();
  const draftHeading = page.getByRole("main", { name: "My Drafts", exact: true });
  await draftHeading.waitFor();
  await page.getByLabel("Question source format").selectOption("pleQuestionJson");
  await page.getByRole("button", { name: "Create Draft Question", exact: true }).click();
  await page.getByLabel("Question Title", { exact: true }).fill(title);
  await page.getByLabel("Student-facing prompt", { exact: true }).fill(prompt);
  await page.getByLabel("Question License").selectOption("CC-BY-4.0");
  await page.getByLabel("Question format").selectOption(format);
  // Resize the visible list to the three membrane options before writing their text.
  if (example.slug === "ma") {
    while ((await page.getByLabel("Choice text", { exact: true }).count()) > 3) {
      await page
        .getByRole("group", { name: "Multiple-answer choices", exact: true })
        .getByRole("button", { name: "Remove", exact: true })
        .last()
        .click();
    }
    while ((await page.getByLabel("Choice text", { exact: true }).count()) < 3) {
      await page.getByRole("button", { name: "Add choice", exact: true }).click();
    }
  }
  await authorResponse(page, example);
  await page.getByLabel("Question Description for Instructors", { exact: true }).fill(title);
  const saveMetadata = page.getByRole("button", { name: "Save Question metadata", exact: true });
  await saveMetadata.click();
  await page
    .getByRole("status", { name: "Private draft status", exact: true })
    .getByText("Private draft saved. It is not published.", { exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Review publication changes", exact: true }).click();
  await page.getByLabel("Question Authors").fill("Live Demo Instructor");
  await page
    .getByRole("combobox", { name: "Discipline (required)", exact: true })
    .selectOption({ label: "Biology" });
  await page
    .getByRole("combobox", { name: "Subject (required)", exact: true })
    .selectOption({ label: "Biochemistry" });
  const confirm = page.getByRole("button", { name: "Confirm and publish", exact: true });
  await confirm.click();
  await page.getByRole("heading", { name: "Published", exact: true }).waitFor();
}

async function waitForPublishedHotspotImage(page: Page, summary: QuestionSummary): Promise<void> {
  const open = page
    .locator(`tr[data-record-id="${summary.questionId}"]`)
    .getByRole("link", { name: "Open", exact: true });
  await followCaptureLink(page, open);
  const image = page.locator(".question-preview-hotspot img");
  await image.waitFor({ state: "attached" });
  const imagePath = await image.getAttribute("src");
  if (imagePath === null || new URL(imagePath, page.url()).origin !== new URL(page.url()).origin) {
    throw new Error("The published Hotspot image did not use the demo origin.");
  }
  console.log("Waiting for public Hotspot image delivery before Assessment preparation.");
  await expect
    .poll(
      () =>
        page.evaluate(async (url) => {
          const response = await fetch(url, { cache: "no-store" });
          return (
            response.ok &&
            response.headers.get("content-type")?.startsWith("image/") === true &&
            (await response.arrayBuffer()).byteLength > 0
          );
        }, imagePath),
      { timeout: 600_000, intervals: [1_000, 2_000, 5_000] },
    )
    .toBe(true);
}

async function prepare(
  runtime: ScenarioRuntime,
  assessmentTitle: string = ASSESSMENT_TITLE,
): Promise<ReadonlyMap<string, Example>> {
  // Preparation is a separate uncaptured session, so private authoring responses never enter a
  // Student capture's privacy monitor. ASVS 8.2.1: all writes remain role-gated visible actions.
  const session = await runtime.open(checkpoint("mc", "laptop"));
  const selected: Array<{ readonly example: Example; readonly summary: QuestionSummary }> = [];
  try {
    const page = session.page;
    await enterInstructor(page);
    for (const example of EXAMPLES) {
      let summary = await discover(page, example);
      if (summary === undefined) {
        await publish(page, example);
        summary = await discover(page, example);
      }
      if (summary === undefined)
        throw new Error("Authored publication did not become discoverable.");
      if (example.slug === "hotspot") await waitForPublishedHotspotImage(page, summary);
      selected.push({ example, summary });
    }
    await page
      .getByRole("navigation", { name: "Ribbon tabs", exact: true })
      .getByRole("link", { name: "Courses", exact: true })
      .click();
    const courseListHeading = page.getByRole("main", { name: "My Active Courses", exact: true });
    await courseListHeading.waitFor();
    await openInstructorCourse(page);
    const assessmentList = page.getByRole("table", { name: "Assessments", exact: true });
    await assessmentList.waitFor();
    const existingAssessment = assessmentList.locator("tr[data-record-id]").filter({
      has: page.getByText(assessmentTitle, { exact: true }),
    });
    const existingCount = await existingAssessment.count();
    if (existingCount > 1) {
      throw new Error(`Expected at most one Course Assessment titled ${assessmentTitle}.`);
    }
    if (existingCount === 1) {
      const recordId = await existingAssessment.getAttribute("data-record-id");
      if (recordId === null || recordId.length === 0) {
        throw new Error(`Existing Assessment ${assessmentTitle} has no stable record ID.`);
      }
      await existingAssessment.getByText("Released", { exact: true }).waitFor();
      await existingAssessment
        .getByRole("link", { name: "Edit Assessment", exact: true })
        .waitFor();
      return new Map(
        selected.map(({ example, summary }) => [
          `${summary.questionId}:${summary.publishedQuestionRevisionTuple.revisionNumber}`,
          example,
        ]),
      );
    }
    await page.getByRole("link", { name: "Create Assessment", exact: true }).click();
    await page.getByRole("main", { name: "New Assessment", exact: true }).waitFor();
    await page.getByLabel("Assessment title", { exact: true }).fill(assessmentTitle);
    await page
      .getByRole("combobox", { name: /^Assessment Type/u })
      .selectOption("practice_question_assignment");
    await page.getByRole("button", { name: "Create Assessment", exact: true }).click();
    await page.getByRole("main", { name: "Questions", exact: true }).waitFor();
    const available = page.getByRole("region", {
      name: "Available Assessment content",
      exact: true,
    });
    await available.getByRole("combobox", { name: "Show", exact: true }).selectOption("questions");
    await available
      .getByRole("combobox", { name: "Question membership", exact: true })
      .selectOption("all");
    for (const { summary } of selected) {
      const title = summary.metadata.questionTitle;
      await available
        .getByLabel("Search published Assessment content", { exact: true })
        .fill(`"${title}"`);
      await available.getByRole("button", { name: "Search", exact: true }).click();
      await available
        .locator(`[data-record-id="${summary.questionId}"]`)
        .getByRole("button", { name: "Add", exact: true })
        .click();
      await page
        .getByRole("region", { name: "Assessment contents", exact: true })
        .getByText(title, { exact: true })
        .waitFor();
    }
    await page.getByRole("button", { name: "Save Questions and order", exact: true }).click();
    await page
      .getByText("Questions and order saved. Review Assessment Properties when you are ready.")
      .waitFor();
    await page.getByRole("link", { name: "Review Assessment Properties", exact: true }).click();
    await page.getByRole("main", { name: "Properties", exact: true }).waitFor();
    await page
      .getByRole("group", { name: "Due date and time", exact: true })
      .locator('input[type="date"]')
      .fill("2026-12-01");
    await page.getByLabel("Due time").fill("12:00");
    await page.getByText("Saved", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Check release readiness", exact: true }).click();
    await page.getByRole("heading", { name: "Ready to release", exact: true }).waitFor();
    await page.getByRole("button", { name: "Release assessment", exact: true }).click();
    await page.getByText(/^Assessment released\. Current edit number: [1-9][0-9]*\.$/u).waitFor();
    return new Map(
      selected.map(({ example, summary }) => [
        `${summary.questionId}:${summary.publishedQuestionRevisionTuple.revisionNumber}`,
        example,
      ]),
    );
  } finally {
    await runtime.close(session);
  }
}

async function readQuestion(
  page: Page,
  action: () => Promise<unknown>,
  expectedPosition?: number,
): Promise<StudentAssessmentAttemptPresentation> {
  const delivered = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.origin === new URL(page.url()).origin &&
      /^\/api\/assessment-attempts\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/student-question$/u.test(
        url.pathname,
      ) &&
      (expectedPosition === undefined ||
        url.searchParams.get("position") === String(expectedPosition))
    );
  });
  const entered = action().then((result) => {
    if (result === false)
      throw new Error("The selected practice Assessment must have an active Attempt.");
  });
  const [response] = await Promise.all([delivered, entered]);
  if (!response.ok())
    throw new Error(`Student Question delivery failed: HTTP ${response.status()}.`);
  return decodeStudentAssessmentAttemptPresentation(await response.json());
}

/** Follows the visible Student Course action without guessing from intermediate route timing. */
async function openOrResumePracticeAssignment(page: Page, card: Locator): Promise<boolean> {
  const action = card.getByRole("link", {
    name: /^(Open|Resume|Review) Unit Review Assignment$/u,
  });
  const open = card.getByRole("link", { name: `Open ${PRACTICE_LABEL}`, exact: true });
  const resume = card.getByRole("link", { name: `Resume ${PRACTICE_LABEL}`, exact: true });
  const review = card.getByRole("link", { name: `Review ${PRACTICE_LABEL}`, exact: true });
  await action.first().waitFor();
  const [canOpen, canResume, canReview] = await Promise.all([
    open.isVisible(),
    resume.isVisible(),
    review.isVisible(),
  ]);
  if (Number(canOpen) + Number(canResume) + Number(canReview) !== 1) {
    throw new Error("Student Course card must expose exactly one Open or Resume action.");
  }
  if (canOpen) {
    await followCaptureLink(page, open);
    await page.locator('[data-route-surface="assessmentOverview"]').waitFor();
    await page.getByRole("button", { name: `Start ${PRACTICE_LABEL}`, exact: true }).click();
  } else {
    if (canResume) {
      await followCaptureLink(page, resume);
    } else {
      await followCaptureLink(page, review);
      await page.locator('[data-route-surface="assessmentOverview"]').waitFor();
      return false;
    }
  }
  await page.locator('[data-route-surface="assessmentAttempt"]').waitFor();
  return true;
}

async function waitForControl(session: CaptureSession, example: Example): Promise<void> {
  const page = session.page;
  if (example.backend === "webwork") {
    const document = page.frameLocator('iframe[title="Question document"]');
    await document.locator("form").first().waitFor();
    await document
      .locator(
        'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([disabled]), select:not([disabled]), textarea:not([disabled])',
      )
      .first()
      .waitFor();
    return;
  }
  const response = page.locator("section.question-response-control");
  await response.waitFor();
  const selector: Record<Exclude<ExampleSlug, "webwork">, string> = {
    mc: 'input[type="radio"]',
    ma: 'input[type="checkbox"]',
    fib: 'input[type="text"], textarea',
    multi_fib: 'input[type="text"], textarea',
    num: "input",
    match: ".matching-bank button",
    order: "button",
    hotspot: ".hotspot-image-region",
  };
  await response
    .locator(selector[example.slug as Exclude<ExampleSlug, "webwork">])
    .first()
    .waitFor();
  if (example.slug === "multi_fib" && (await response.locator(selector.multi_fib).count()) < 2) {
    throw new Error("MULTI-FIB delivery did not provide independently identifiable blanks.");
  }
  if (example.slug === "hotspot") {
    await response.locator(".hotspot-image-surface img").waitFor();
    if ((await response.locator(".hotspot-image-region").count()) !== 1)
      throw new Error("HOTSPOT did not deliver the uploaded dot region.");
  }
}

async function answerCurrentQuestion(session: CaptureSession, example: Example): Promise<void> {
  const page = session.page;
  if (example.backend === "webwork") {
    const editable = page
      .frameLocator('iframe[title="Question document"]')
      .locator(
        'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]), select, textarea',
      )
      .first();
    const tag = await editable.evaluate((element) => element.tagName.toLowerCase());
    const type = await editable.getAttribute("type");
    if (tag === "select") await editable.selectOption({ index: 0 });
    else if (type === "checkbox" || type === "radio") await editable.check();
    else await editable.fill("1");
  } else {
    const response = page.locator("section.question-response-control");
    switch (example.slug) {
      case "mc":
      case "ma":
        await response.locator('input[type="radio"], input[type="checkbox"]').first().check();
        break;
      case "fib":
        await response.locator('input[type="text"], textarea').first().fill("replication");
        break;
      case "multi_fib": {
        const fields = response.locator('input[type="text"], textarea');
        await fields.nth(0).fill("transcription");
        await fields.nth(1).fill("translation");
        break;
      }
      case "num":
        await response.locator('input[type="number"]').fill("1");
        break;
      case "match": {
        const slots = response.locator(".matching-slot[data-prompt-id]:not(:disabled)");
        for (let index = 0; index < (await slots.count()); index += 1) {
          await response
            .locator(".matching-bank button[data-choice-id]:not(:disabled)")
            .first()
            .click();
          await slots.nth(index).click();
          await slots
            .nth(index)
            .getByText("Assign selected choice", { exact: true })
            .waitFor({ state: "detached" });
        }
        break;
      }
      case "order":
        await response.locator('button[data-order-direction="later"]').first().click();
        break;
      case "hotspot":
        await response.locator('input[type="radio"], input[type="checkbox"]').first().check();
        break;
      case "webwork":
        throw new Error("WebWork response handling must stay inside its backend branch.");
    }
  }
  await page.getByRole("button", { name: "Save response", exact: true }).click();
  await page.getByText("Response saved.", { exact: true }).waitFor();
}

async function captureTypes(runtime: ScenarioRuntime): Promise<void> {
  const provenance = await prepare(runtime);
  const viewports = ["laptop", "tablet", "phone", "square"] as const;

  // Capture every unanswered view before saving a response to the shared Student Attempt.
  for (const viewport of viewports) {
    const session = await runtime.open(checkpoint("mc", viewport));
    try {
      const page = session.page;
      // Avery has an enrolled Student account with no Attempt for this Course Assessment. Keeping
      // unanswered captures on Avery means prior replays do not turn these screenshots into
      // answered states.
      await choosePersona(page, "Avery Thompson");
      await openStudentCourse(page);
      await openAllStudentCoursework(page);
      const card = assignmentCard(page, ASSESSMENT_TITLE);
      let question = await readQuestion(page, () => openOrResumePracticeAssignment(page, card));
      const navigation = page.getByRole("navigation", {
        name: "Coursework questions",
        exact: true,
      });
      const covered = new Set<ExampleSlug>();
      const first = navigation.getByRole("button", { name: /^Question 1:/u });
      if (question.position !== 1) question = await readQuestion(page, () => first.click(), 1);
      else await first.click();
      for (let position = 1; position <= EXPECTED_QUESTION_COUNT; position += 1) {
        if (position > 1) {
          question = await readQuestion(
            page,
            () => navigation.getByRole("button", { name: "Next question", exact: true }).click(),
            position,
          );
        }
        if (question.position !== position) {
          throw new Error(
            `Student navigation at ${viewport} requested Question ${String(position)} but ` +
              `delivered Question ${String(question.position)}.`,
          );
        }
        await page
          .getByText(`Question ${position} of ${EXPECTED_QUESTION_COUNT}`, { exact: true })
          .waitFor();
        const pin = question.presentation.publishedQuestionRevisionTuple;
        const example = provenance.get(`${pin.publishedQuestionId}:${pin.revisionNumber}`);
        if (example === undefined || covered.has(example.slug))
          throw new Error(
            "Student delivery did not match the exact selected published Revision set.",
          );
        await waitForControl(session, example);
        await scrollTop(page);
        await runtime.captureCheckpoint(session, checkpoint(example.slug, viewport));
        covered.add(example.slug);
      }
      if (
        covered.size !== EXPECTED_QUESTION_COUNT ||
        EXAMPLES.some((example) => !covered.has(example.slug))
      )
        throw new Error("Student delivery type coverage is incomplete.");
    } finally {
      await runtime.close(session);
    }
  }

  // The shared Attempt now has saved responses for the selected-response views.
  for (const viewport of viewports) {
    const session = await runtime.open(checkpoint("mc", viewport));
    try {
      const page = session.page;
      await choosePersona(page, "Mary Okafor");
      await openStudentCourse(page);
      await openAllStudentCoursework(page);
      const card = assignmentCard(page, ASSESSMENT_TITLE);
      let question = await readQuestion(page, () => openOrResumePracticeAssignment(page, card));
      const navigation = page.getByRole("navigation", {
        name: "Coursework questions",
        exact: true,
      });
      const covered = new Set<ExampleSlug>();
      const first = navigation.getByRole("button", { name: /^Question 1:/u });
      if (question.position !== 1) question = await readQuestion(page, () => first.click(), 1);
      else await first.click();
      for (let position = 1; position <= EXPECTED_QUESTION_COUNT; position += 1) {
        if (position > 1) {
          question = await readQuestion(
            page,
            () => navigation.getByRole("button", { name: "Next question", exact: true }).click(),
            position,
          );
        }
        if (question.position !== position) {
          throw new Error(
            `Student navigation at ${viewport} requested Question ${String(position)} but ` +
              `delivered Question ${String(question.position)}.`,
          );
        }
        await page
          .getByText(`Question ${position} of ${EXPECTED_QUESTION_COUNT}`, { exact: true })
          .waitFor();
        const pin = question.presentation.publishedQuestionRevisionTuple;
        const example = provenance.get(`${pin.publishedQuestionId}:${pin.revisionNumber}`);
        if (example === undefined) {
          throw new Error(
            "Student delivery did not match the exact selected published Revision set.",
          );
        }
        await waitForControl(session, example);
        // Earlier viewport captures persist the same response on the shared Attempt. The Student
        // question projection identifies that saved state, so later viewport captures can render
        // it without trying to enter controls that are already consumed (for example matching).
        if (question.savedResponse === null) {
          await answerCurrentQuestion(session, example);
        }
        await scrollTop(page);
        await runtime.captureCheckpoint(session, answeredCheckpoint(example.slug, viewport));
        covered.add(example.slug);
      }
      if (
        covered.size !== EXPECTED_QUESTION_COUNT ||
        EXAMPLES.some((example) => !covered.has(example.slug))
      ) {
        throw new Error("Student answered-question type coverage is incomplete.");
      }
    } finally {
      await runtime.close(session);
    }
  }
  // The saved-answer captures above consume the main Assessment's HOTSPOT response. Use one
  // disposable Assessment per interaction so each uncaptured workflow still starts unanswered
  // and proves its own pointer/keyboard, reload, submission, and grading path.
  for (const input of ["pointer", "keyboard"] as const) {
    const workflowTitle = `HOTSPOT ${input} workflow`;
    await prepare(runtime, workflowTitle);
    const session = await runtime.open(checkpoint("hotspot", "laptop"));
    try {
      await choosePersona(session.page, "Mary Okafor");
      await openStudentCourse(session.page);
      await openAllStudentCoursework(session.page);
      if (
        await openOrResumePracticeAssignment(
          session.page,
          assignmentCard(session.page, workflowTitle),
        )
      ) {
        await exerciseHotspot(session.page, input);
      }
    } finally {
      await runtime.close(session);
    }
  }
}

function typeCapture(example: Example, viewport: QuestionViewport): CaptureDeclaration {
  return {
    checkpoint: checkpoint(example.slug, viewport),
    filenameStem: catalogScreenshotFilename(
      "coursework",
      "activeAttempt",
      `q_unanswered_${example.slug}`,
    ),
    area: "assessments",
    workflow: "native and WeBWorK response practice",
    state: example.state,
    viewport,
    privacyProfile: "student_unanswered",
    caption: `${example.caption} on a ${viewport}`,
  };
}

function answeredTypeCapture(example: Example, viewport: QuestionViewport): CaptureDeclaration {
  return {
    checkpoint: answeredCheckpoint(example.slug, viewport),
    filenameStem: catalogScreenshotFilename(
      "coursework",
      "activeAttempt",
      `q_answered_${example.slug}`,
    ),
    area: "assessments",
    workflow: "native and WeBWorK response practice",
    state: `answered ${example.slug.toUpperCase()} question`,
    viewport,
    privacyProfile: "student_self",
    caption: `${example.caption} after saving a response on a ${viewport}`,
  };
}

export const STUDENT_TYPE_SCENARIOS: ReadonlyArray<ScenarioDefinition> = [
  {
    id: SCENARIO,
    role: "student",
    captures: EXAMPLES.flatMap((example) =>
      (["laptop", "tablet", "phone", "square"] as const).flatMap((viewport) => [
        typeCapture(example, viewport),
        answeredTypeCapture(example, viewport),
      ]),
    ),
    viewportCoverage: viewportCoverage(["laptop", "tablet", "phone", "square"], {}),
    run: captureTypes,
  },
];
