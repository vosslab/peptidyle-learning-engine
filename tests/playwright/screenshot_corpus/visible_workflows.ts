// visible_workflows.ts - reusable visible application actions for browser tests and captures.

import type { QuestionSummary } from "../../../generated/api/QuestionSummary";
import { decodeLibraryObjectSearchPage } from "../../../src/api/decoders/question_library";
import type { Dialog, Locator, Page } from "playwright";
import { decodeLiveStudentAssessmentLandings } from "../../../src/api/decoders/live_student_course_landing";
import { assessmentTypePresentation } from "../../../src/assessment_type_presentation";

import { localDemoAuthenticationCode } from "./local_demo_authenticator";

import {
  chooseSeededIdentityAtSignIn,
  courseChoice,
  restoreViewportOrigin,
} from "../e2e/real_stack_ui";

export const COURSE_TITLE = "Biochemistry";
// The imported catalog determines the representative released Assessment.
export let ASSIGNMENT_TITLE = "";
let assignmentId = "";
let assignmentCourseId = "";
// Card links and the overview entry button use the imported Assessment Type label.
export let ASSESSMENT_TYPE_LABEL = "Unit Review Assignment";

export type SeededPersona =
  "Elena" | "Priya Shah" | "Mary Okafor" | "Jack Nguyen" | "Avery Thompson" | "Morgan Delgado";

export async function choosePersona(page: Page, persona: SeededPersona): Promise<void> {
  await chooseSeededIdentityAtSignIn(page, new RegExp(persona, "u"));
}

export async function scrollTop(page: Page): Promise<void> {
  await restoreViewportOrigin(page);
}

export function courseCard(page: Page, title: string = COURSE_TITLE): Locator {
  return courseChoice(page, title);
}

export function assignmentCard(page: Page, title: string = ASSIGNMENT_TITLE): Locator {
  const row = courseworkRow(page, title);
  if (title !== ASSIGNMENT_TITLE || assignmentId === "") return row;
  const recordId =
    new URL(page.url()).pathname === "/student"
      ? `${assignmentCourseId}:${assignmentId}`
      : assignmentId;
  return row.and(page.locator(`[data-record-id="${recordId}"]`));
}

export function courseworkRow(page: Page, title: string = ASSIGNMENT_TITLE): Locator {
  return page.locator("tr[data-record-id], .record-list__row[data-record-id]").filter({
    has: page.getByText(title, { exact: true }),
  });
}

/**
 * Traverses a rendered capture link. Record-list entries open in a separate tab in the product;
 * capture reuses its dedicated Page after verifying the rendered same-origin, noopener destination.
 * This records navigation to the UI-provided URL, not a click or new-tab behavior assertion.
 * RecordList and Question Library browser lanes own that interaction behavior.
 */
export async function followCaptureLink(page: Page, link: Locator): Promise<void> {
  await link.waitFor();
  const [href, target, rel] = await Promise.all([
    link.getAttribute("href"),
    link.getAttribute("target"),
    link.getAttribute("rel"),
  ]);
  if (href === null || href.length === 0) throw new Error("Capture link has no rendered href.");
  if (target !== "_blank") {
    await link.click();
    return;
  }
  if (rel !== "noopener") throw new Error("Capture new-tab link must use rel=noopener.");
  const destination = new URL(href, page.url());
  if (destination.origin !== new URL(page.url()).origin) {
    throw new Error("Capture new-tab link must stay on the Live Demo origin.");
  }
  let unexpectedDialog = false;
  const allowCaptureExit = (dialog: Dialog): void => {
    if (dialog.type() === "beforeunload") void dialog.accept();
    else {
      unexpectedDialog = true;
      void dialog.dismiss();
    }
  };
  // Capture traversal deliberately leaves this page; normal new-tab clicks do not.
  page.on("dialog", allowCaptureExit);
  try {
    await page.goto(destination.href, { waitUntil: "commit" });
  } finally {
    page.off("dialog", allowCaptureExit);
  }
  if (unexpectedDialog) throw new Error("Unexpected dialog during capture traversal.");
}

export async function openAllStudentCoursework(page: Page): Promise<void> {
  await page
    .getByRole("navigation", { name: "Ribbon tabs", exact: true })
    .getByRole("link", { name: "Coursework", exact: true })
    .click();
  await page.locator('[data-route-surface="studentHome"]').waitFor();
  await courseworkRow(page).waitFor();
}

export async function openInstructorCourse(
  page: Page,
  title: string = COURSE_TITLE,
): Promise<void> {
  const courses = page
    .getByRole("navigation", { name: "Ribbon tabs", exact: true })
    .getByRole("link", { name: "Courses", exact: true });
  await courses.click();
  await page.getByRole("main", { name: "My Active Courses", exact: true }).waitFor();
  const card = courseCard(page, title);
  await followCaptureLink(page, card.getByRole("link", { name: "Open Course", exact: true }));
  await page.getByRole("main", { name: title, exact: true }).waitFor();
}

export async function openStudentCourse(page: Page, title: string = COURSE_TITLE): Promise<void> {
  if (
    await studentCourseHeading(page, title)
      .isVisible()
      .catch(() => false)
  )
    return;
  await openStudentCourseList(page);
  const card = courseCard(page, title);
  await card.waitFor();
  const landingValue = page
    .waitForResponse(
      (response) =>
        response.request().method() === "GET" &&
        new URL(response.url()).pathname.endsWith("/assessment-landing"),
    )
    .then(async (response): Promise<unknown> => {
      if (!response.ok()) throw new Error("The Student Assessment landing could not be loaded.");
      // Read the body while its document is current; later navigation releases browser responses.
      return (await response.json()) as unknown;
    });
  await followCaptureLink(page, card.getByRole("link", { name: "Open Course", exact: true }));
  await studentCourseHeading(page, title).waitFor();
  await rememberDemoAssessment(page, landingValue);
}

/** Opens the fixed Student Courses destination through Tier 1 navigation. */
export async function openStudentCourseList(page: Page): Promise<void> {
  await page
    .getByRole("navigation", { name: "Ribbon tabs", exact: true })
    .getByRole("link", { name: "Courses", exact: true })
    .click();
  await page.waitForURL((url) => url.pathname === "/student/courses");
  await studentCourseListHeading(page).waitFor();
}

function studentCourseHeading(page: Page, title: string): Locator {
  return page.getByRole("main", { name: title, exact: true });
}

function studentCourseListHeading(page: Page): Locator {
  return page.getByRole("main", { name: "Courses", exact: true });
}

/** Matches the overview's entry button whether the Attempt is new or resumable. */
export let ASSESSMENT_ENTRY_BUTTON = new RegExp(`^(Start|Resume) ${ASSESSMENT_TYPE_LABEL}$`, "u");

/** Read the same answer-free landing response used by the visible Student Course. */
async function rememberDemoAssessment(page: Page, landingValue: Promise<unknown>): Promise<void> {
  const assessments = decodeLiveStudentAssessmentLandings(await landingValue);
  // The importer releases regular Assignments. The browser-authored practice Assignments
  // share this Course and have their own journeys.
  const journeyAssessments = assessments.filter(
    (item) => item.assessmentType === "regular_assignment",
  );
  const selected =
    ASSIGNMENT_TITLE === ""
      ? (journeyAssessments.find((item) => item.assessmentAttemptNumber !== null) ??
        journeyAssessments[0])
      : journeyAssessments.find((item) => item.id === assignmentId);
  if (selected === undefined) throw new Error("The released Live Demo Assessment is unavailable.");
  ASSIGNMENT_TITLE = selected.title;
  assignmentId = selected.id;
  const courseId = /^\/student\/courses\/([^/]+)$/u.exec(new URL(page.url()).pathname)?.[1];
  if (courseId === undefined) throw new Error("The selected Student Course has no Course ID.");
  assignmentCourseId = decodeURIComponent(courseId);
  ASSESSMENT_TYPE_LABEL = assessmentTypePresentation(selected.assessmentType).label;
  ASSESSMENT_ENTRY_BUTTON = new RegExp(`^(Start|Resume) ${ASSESSMENT_TYPE_LABEL}$`, "u");
  await page
    .locator("[data-record-id]")
    .filter({ has: page.getByText(ASSIGNMENT_TITLE, { exact: true }) })
    .and(page.locator(`[data-record-id="${selected.id}"]`))
    .waitFor();
}

/** The issued Attempt's visible position label supplies its complete Question count. */
export async function attemptQuestionCount(page: Page): Promise<number> {
  const label = page.getByText(/^Question [1-9][0-9]* of [1-9][0-9]*$/u);
  await label.waitFor();
  const count = / of ([1-9][0-9]*)$/u.exec(await label.innerText())?.[1];
  if (count === undefined) throw new Error("The issued Attempt has no Question count.");
  return Number(count);
}

/** Select a current imported Question through the same answer-free catalog as the Library. */
export async function findCurrentBpwQuestion(
  page: Page,
  criteria: Pick<QuestionSummary, "backend" | "questionType"> &
    Partial<Pick<QuestionSummary, "questionFormat">>,
): Promise<QuestionSummary> {
  for (let pageNumber = 1; ; pageNumber++) {
    const value: unknown = await page.evaluate(
      async ({ backend, questionType, pageNumber }) => {
        const query = new URLSearchParams({
          kind: "questions",
          questions: "all",
          authorship: "any",
          backends: backend,
          question_types: questionType,
          page_number: String(pageNumber),
          page_size: "50",
          sort: "titleAscending",
        });
        const response = await fetch(`/api/library-objects/search?${query.toString()}`);
        if (!response.ok)
          throw new Error(`Imported Question search failed: HTTP ${response.status}`);
        return (await response.json()) as unknown;
      },
      { ...criteria, pageNumber },
    );
    const result = decodeLibraryObjectSearchPage(value);
    const summary = result.items.find(
      (item) =>
        item.kind === "question" &&
        item.question.summary.backend === criteria.backend &&
        item.question.summary.questionType === criteria.questionType &&
        (criteria.questionFormat === undefined ||
          item.question.summary.questionFormat === criteria.questionFormat) &&
        item.question.summary.availability.availability === "available" &&
        item.question.summary.metadata.questionCitation?.startsWith(
          "https://github.com/vosslab/biology-problems-website/blob/main/site_docs/",
        ) === true,
    );
    if (summary?.kind === "question") return summary.question.summary;
    if (result.pageNumber * result.pageSize >= result.totalCount) break;
  }
  throw new Error(`No available BPW Question matched ${JSON.stringify(criteria)}.`);
}

/** Select ordinary available Native MC content from the current Library, then show its search. */
export async function searchNativeMcLibraryQuestion(page: Page): Promise<QuestionSummary> {
  const summary = await findCurrentBpwQuestion(page, {
    backend: "ple",
    questionType: "multipleChoice",
  });
  await page
    .getByLabel("Search Question Library", { exact: true })
    .fill(summary.metadata.questionTitle);
  await page.getByLabel("Search Question Library", { exact: true }).press("Enter");
  const searchFilters = page.locator("details.library-search-filters");
  const openedSearchFilters = !(await searchFilters.evaluate(
    (element) => (element as HTMLDetailsElement).open,
  ));
  if (openedSearchFilters) await searchFilters.locator(":scope > summary").click();
  try {
    const membership = page.getByRole("combobox", {
      name: "Question membership",
      exact: true,
    });
    await membership.selectOption("all");
    await page
      .locator("[data-record-id]")
      .filter({ has: page.getByText(summary.metadata.questionTitle, { exact: true }) })
      .filter({ has: page.getByRole("link", { name: "Open", exact: true }) })
      .first()
      .waitFor();
  } finally {
    if (openedSearchFilters) await searchFilters.locator(":scope > summary").click();
  }
  return summary;
}

export async function waitForAttemptPosition(page: Page, position: number): Promise<void> {
  await page.getByText(new RegExp(`^Question ${position} of [1-9][0-9]*$`, "u")).waitFor();
}

export async function openStudentAssignment(page: Page): Promise<void> {
  const card = assignmentCard(page);
  // The card verb is Open, Resume, or Review depending on prior replays; the link is the same.
  await followCaptureLink(page, card.getByRole("link").first());
  await page.locator('[data-route-surface="assessmentOverview"]').waitFor();
  await page.getByRole("button", { name: ASSESSMENT_ENTRY_BUTTON }).waitFor();
}

/** Opens the active Attempt through its Student Course landing and Assignment card. */
export async function resumeStudentAssignmentAttempt(page: Page): Promise<void> {
  const card = assignmentCard(page);
  // The overview auto-resumes an active Attempt when its activeAttemptId loads, so the landing
  // action leads to the Attempt surface without requiring a transient overview button.
  await followCaptureLink(page, card.getByRole("link").first());
  await page.locator('[data-route-surface="assessmentAttempt"]').waitFor();
}

export async function enterInstructor(page: Page): Promise<void> {
  await choosePersona(page, "Elena");
  await page.getByRole("main", { name: "Question Library", exact: true }).waitFor();
}

export async function openInstructorLibraryBrowse(page: Page): Promise<void> {
  const clear = page.getByRole("button", { name: "Clear all", exact: true });
  if (await clear.isVisible()) await clear.click();
  await page
    .getByRole("navigation", { name: "Ribbon tabs", exact: true })
    .getByRole("link", { name: "Questions", exact: true })
    .click();
  await page
    .getByRole("navigation", { name: "Ribbon tasks", exact: true })
    .getByRole("link", { name: "Browse Question Library", exact: true })
    .click();
  await page.getByRole("main", { name: "Browse Question Library", exact: true }).waitFor();
  const discipline = page.getByRole("region", { name: "Discipline", exact: true });
  await discipline.waitFor();
  await discipline.getByRole("button", { name: /^Biology\s+[1-9][0-9]*$/u }).waitFor();
}

/** Narrows Browse results to Multiple choice Questions through the shared Record filters. */
export async function filterBrowseToMultipleChoice(page: Page): Promise<void> {
  const options = page.locator("details.data-sheet-controls__options");
  const openedOptions = !(await options.evaluate(
    (element) => (element as HTMLDetailsElement).open,
  ));
  if (openedOptions) await options.locator(":scope > summary").click();

  const disclosure = page.locator("details.record-filters__disclosure");
  const openedFilters = !(await disclosure.evaluate(
    (element) => (element as HTMLDetailsElement).open,
  ));
  if (openedFilters) await disclosure.locator(":scope > summary").click();

  const filters = page.getByRole("group", { name: "Record filters", exact: true });
  await filters.getByRole("button", { name: /^Filter Question Type/u }).click();
  const dialog = page.getByRole("dialog", { name: "Filter Question Type", exact: true });
  await dialog.getByRole("checkbox", { name: /^multipleChoice(?:\s+\d+)?$/u }).check();
  await dialog.getByRole("button", { name: "Close filter", exact: true }).click();

  if (openedFilters) await disclosure.locator(":scope > summary").click();
  if (openedOptions) await options.locator(":scope > summary").click();
}

export async function enterSysadmin(page: Page): Promise<void> {
  const setupFile = process.env["PLE_LOCAL_DEMO_TOTP_SETUP_FILE"];
  if (setupFile === undefined && !process.argv.includes("--headed")) {
    throw new Error("Headless Sysadmin capture requires the owned local CLI authenticator path.");
  }
  if (setupFile !== undefined) {
    const entry = new URL(page.url());
    // ASVS 6.3.4, 14.2.3: this authenticator is only for the local demo entry.
    if (
      entry.protocol !== "https:" ||
      entry.hostname !== "localhost" ||
      entry.pathname !== "/sign-in" ||
      entry.search ||
      entry.hash ||
      entry.username ||
      entry.password
    ) {
      throw new Error("Automated demonstration MFA requires the local HTTPS sign-in entry.");
    }
  }
  const home = page.getByRole("main", { name: "Courses", exact: true });
  const mfa = page.getByRole("heading", {
    level: 3,
    name: "Verify Morgan Delgado's administrator access",
    exact: true,
  });
  await page.getByRole("button", { name: /Assume the role of .*Morgan Delgado/u }).click();
  await Promise.race([home.waitFor(), mfa.waitFor()]);
  if (await home.isVisible()) return;
  if (setupFile !== undefined) {
    const code = await localDemoAuthenticationCode(setupFile);
    try {
      await page.getByLabel("Authentication code", { exact: true }).fill(code);
      await page
        .getByRole("button", {
          name: "Verify and open administrator tools",
          exact: true,
        })
        .click();
      await home.waitFor();
    } catch {
      // Playwright fill diagnostics may include a code; publish only this safe failure.
      throw new Error("Morgan's ordinary MFA form did not reach administrator tools.");
    }
    return;
  }
  try {
    await home.waitFor({ timeout: 120_000 });
  } catch {
    throw new Error(
      "Sysadmin screenshots require --headed and a prepared local authenticator; " +
        "enter the current Authentication code in the visible Morgan Delgado MFA form.",
    );
  }
}
