// scenarios_student.ts - Student course, invitation, delivery, and denial survey.
// Selector contract: shared Course and Assessment actions live in visible_workflows.ts:47; Student
// Course page identity comes from the Ribbon and breadcrumbs;
// other Student headings and controls are owned by src/pages/student_coursework/student_courses_page.tsx:29,
// src/pages/student_coursework/student_course_invitation_page.tsx:42, src/pages/assessment_overview/assessment_overview_page.tsx,
// src/pages/assessment_attempt/assessment_attempt_page.tsx, and src/pages/assessment_attempt/assessment_attempt_summary_page.tsx.

import type { Locator } from "playwright";

import type { CaptureSession, ScenarioRuntime } from "./runtime";
import { catalogScreenshotFilename } from "./filenames";
import {
  directViewportCaptures,
  viewportCoverage,
  type ScenarioDefinition,
} from "./scenario_types";
import {
  ASSESSMENT_ENTRY_BUTTON,
  ASSESSMENT_TYPE_LABEL,
  attemptQuestionCount,
  waitForAttemptPosition,
  ASSIGNMENT_TITLE,
  COURSE_TITLE,
  choosePersona,
  courseCard,
  courseworkRow,
  enterInstructor,
  followCaptureLink,
  openAllStudentCoursework,
  openStudentAssignment,
  openStudentCourse,
  openStudentCourseList,
  resumeStudentAssignmentAttempt,
  scrollTop,
  type SeededPersona,
} from "./visible_workflows";

const INVITATION_COURSE_SHORT_NAME = "Corpus Invite";
const INVITATION_COURSE_LONG_NAME = "Screenshot Corpus Invitation Course";

async function captureCheckpoint(
  runtime: ScenarioRuntime,
  checkpoint: string,
  session: CaptureSession,
  top = true,
): Promise<void> {
  if (top) await scrollTop(session.page);
  await runtime.captureCheckpoint(session, checkpoint);
}

async function studentCoursesNavigation(runtime: ScenarioRuntime): Promise<void> {
  for (const checkpoint of [
    "course_list_laptop",
    "course_list_tablet",
    "course_list_phone",
    "course_list_square",
  ] as const) {
    const session = await runtime.open(checkpoint);
    try {
      await choosePersona(session.page, "Mary Okafor");
      await openStudentCourseList(session.page);
      const card = courseCard(session.page);
      await card.waitFor();
      await session.page
        .getByRole("navigation", { name: "Ribbon tasks", exact: true })
        .getByRole("link", { name: "BCHM 355", exact: true })
        .waitFor();
      await captureCheckpoint(runtime, checkpoint, session);
      await openStudentCourse(session.page);
      await session.page.getByRole("main", { name: COURSE_TITLE, exact: true }).waitFor();
      await session.page.getByRole("link", { name: "Course Progress", exact: true }).waitFor();
      await courseworkRow(session.page, ASSIGNMENT_TITLE).waitFor();
      await captureCheckpoint(
        runtime,
        checkpoint.replace("course_list", "course_landing"),
        session,
      );
    } finally {
      await runtime.close(session);
    }
  }
}

async function studentScores(runtime: ScenarioRuntime): Promise<void> {
  for (const checkpoint of [
    "scores_laptop",
    "scores_tablet",
    "scores_phone",
    "scores_square",
  ] as const) {
    const session = await runtime.open(checkpoint);
    try {
      await choosePersona(session.page, "Mary Okafor");
      await openStudentCourse(session.page);
      await session.page
        .getByRole("navigation", { name: "Ribbon tabs", exact: true })
        .getByRole("link", { name: "Grades", exact: true })
        .click();
      await session.page.locator('[data-route-surface="studentScores"]').waitFor();
      await session.page.getByRole("main", { name: "Scores", exact: true }).waitFor();
      await session.page
        .getByText("Loading Courses...", { exact: true })
        .waitFor({ state: "hidden" });
      await session.page
        .getByRole("table", { name: "Scores across Courses", exact: true })
        .or(session.page.getByText("No released Scores are available yet.", { exact: true }))
        .first()
        .waitFor();
      await captureCheckpoint(runtime, checkpoint, session);
    } finally {
      await runtime.close(session);
    }
  }
}

async function prepareStudentInvitation(
  runtime: ScenarioRuntime,
  checkpoint: string,
): Promise<void> {
  const setup = await runtime.open(checkpoint);
  const page = setup.page;
  try {
    await enterInstructor(page);
    await page
      .getByRole("navigation", { name: "Ribbon tabs", exact: true })
      .getByRole("link", { name: "Courses", exact: true })
      .click();
    await page.getByRole("main", { name: "My Active Courses", exact: true }).waitFor();
    // Create Course Instance is a disclosure that auto-expands only for an empty list; the
    // seeded Instructor already teaches one Course, so expand it when still collapsed.
    const createDisclosure = page.getByRole("button", {
      name: "Create Course Instance",
      exact: true,
    });
    await page.getByText("Loading Course Instances...").waitFor({ state: "hidden" });
    // Replays on the same stack reuse the invitation Course and its pending invitation.
    const created = courseCard(page, INVITATION_COURSE_LONG_NAME);
    if ((await created.count()) === 0) {
      if ((await createDisclosure.getAttribute("aria-expanded")) !== "true") {
        await createDisclosure.click();
      }
      const createForm = page.locator("form#create-course-instance-form");
      await createForm.waitFor();
      await page.getByRole("combobox", { name: "Start with", exact: true }).selectOption("adopted");
      const blueprintSource = page
        .getByRole("table", { name: "Active Blueprint sources", exact: true })
        .locator("tr[data-record-id]")
        .filter({ has: page.getByText(COURSE_TITLE, { exact: true }) });
      await blueprintSource.getByRole("button", { name: "Choose Blueprint", exact: true }).click();
      await page
        .getByRole("combobox", { name: "Discipline (required)", exact: true })
        .selectOption({ label: "Biology" });
      await page.getByLabel("Course short name").fill(INVITATION_COURSE_SHORT_NAME);
      await page.getByLabel("Course long name").fill(INVITATION_COURSE_LONG_NAME);
      await page.getByLabel("Course Term start date").fill("2026-09-01");
      await page.getByLabel("Course Term end date").fill("2026-12-18");
      await createForm.getByRole("button", { name: "Create Course Instance", exact: true }).click();
      await created.waitFor();
    }
    await followCaptureLink(page, created.getByRole("link", { name: "Open Course", exact: true }));
    await page.getByRole("link", { name: "Open Students", exact: true }).click();
    await page.getByRole("main", { name: "Students", exact: true }).waitFor();
    await page.getByText("Loading", { exact: false }).first().waitFor({ state: "hidden" });
    const invitationRosterRow = page.locator('tr[data-record-id="screenshot-invitation"]');
    let createPendingInvitation = (await invitationRosterRow.count()) === 0;
    if (
      !createPendingInvitation &&
      (await invitationRosterRow.getByText("Active Student", { exact: true }).count()) > 0
    ) {
      await invitationRosterRow
        .getByRole("button", { name: "Remove course access", exact: true })
        .click();
      await page
        .getByRole("dialog", {
          name: "Remove course access for Synthetic Invitation Student?",
          exact: true,
        })
        .getByRole("button", { name: "Revoke course access", exact: true })
        .click();
      await invitationRosterRow.waitFor({ state: "detached" });
      createPendingInvitation = true;
    }
    if (createPendingInvitation) {
      await page.getByText("Roster tools", { exact: true }).click();
      await page
        .getByLabel("Email, roster ID, Course roster name")
        .fill(
          "mary.okafor@biology.roosevelt.edu,screenshot-invitation,Synthetic Invitation Student",
        );
      await page.getByRole("button", { name: "Import roster", exact: true }).click();
      await invitationRosterRow.waitFor({ state: "visible" });
      await invitationRosterRow.getByText("Invitation pending", { exact: true }).waitFor();
    } else if (
      (await invitationRosterRow.getByText("Invitation pending", { exact: true }).count()) === 0
    ) {
      throw new Error("The screenshot invitation roster row has an unknown enrollment state.");
    }
  } finally {
    await runtime.close(setup);
  }
}

async function studentInvitation(runtime: ScenarioRuntime): Promise<void> {
  await prepareStudentInvitation(runtime, "invitation_index_laptop");
  for (const viewport of ["laptop", "tablet", "phone", "square"] as const) {
    const session = await runtime.open(`invitation_index_${viewport}`);
    const page = session.page;
    try {
      await choosePersona(page, "Mary Okafor");
      await openStudentCourseList(page);
      await page.getByRole("link", { name: "Course invitations", exact: true }).click();
      await page.getByRole("main", { name: "Course Invitations", exact: true }).waitFor();
      await page
        .getByText("Loading course invitations...", { exact: true })
        .waitFor({ state: "hidden" });
      const invitation = page
        .getByRole("table", { name: "Course invitations", exact: true })
        .locator("tr[data-record-id]")
        .filter({ has: page.getByText(INVITATION_COURSE_LONG_NAME, { exact: true }) });
      await invitation.waitFor();
      await captureCheckpoint(runtime, `invitation_index_${viewport}`, session);
      await followCaptureLink(
        page,
        invitation.getByRole("link", { name: "Review invitation", exact: true }),
      );
      await page
        .getByRole("heading", { level: 2, name: INVITATION_COURSE_LONG_NAME, exact: true })
        .waitFor();
      await page.getByRole("button", { name: "Accept invitation", exact: true }).waitFor();
      // The invited Student never joins, so this scenario stays stable across replays.
      await captureCheckpoint(runtime, `invitation_detail_${viewport}`, session);
    } finally {
      await runtime.close(session);
    }
  }
}

async function studentTwoCourseList(runtime: ScenarioRuntime): Promise<void> {
  for (const viewport of ["laptop", "tablet", "phone", "square"] as const) {
    const checkpoint = `two_course_list_${viewport}`;
    const session = await runtime.open(checkpoint);
    try {
      const page = session.page;
      await choosePersona(page, "Mary Okafor");
      await openStudentCourseList(page);
      await page.getByRole("main", { name: "Courses", exact: true }).waitFor();
      const courseCards = page
        .getByRole("table", { name: "Your courses", exact: true })
        .locator("tr[data-record-id]");
      await courseCards.first().waitFor();
      const invitationCourseCard = courseCards.filter({
        has: page.getByText(INVITATION_COURSE_LONG_NAME, { exact: true }),
      });
      if ((await invitationCourseCard.count()) === 0) {
        await page.getByRole("link", { name: "Course invitations", exact: true }).click();
        const invitation = page
          .getByRole("table", { name: "Course invitations", exact: true })
          .locator("tr[data-record-id]")
          .filter({ has: page.getByText(INVITATION_COURSE_LONG_NAME, { exact: true }) });
        await followCaptureLink(
          page,
          invitation.getByRole("link", { name: "Review invitation", exact: true }),
        );
        await page.getByRole("button", { name: "Accept invitation", exact: true }).click();
        await page.getByRole("status").getByText("Invitation accepted.", { exact: true }).waitFor();
        await openStudentCourseList(page);
        await page.getByRole("main", { name: "Courses", exact: true }).waitFor();
        await courseCards.nth(1).waitFor();
      }
      if ((await courseCards.count()) < 2) {
        throw new Error("The Student Course list did not show two active Courses.");
      }
      const courseTasks = page.getByRole("navigation", { name: "Ribbon tasks", exact: true });
      await courseTasks.getByRole("link", { name: "BCHM 355", exact: true }).waitFor();
      const invitationCourse = courseTasks.getByRole("link", {
        name: INVITATION_COURSE_SHORT_NAME,
        exact: true,
      });
      await invitationCourse.waitFor({ state: "attached" });
      await invitationCourse.evaluate((link) => {
        link.scrollIntoView({ block: "nearest", inline: "nearest" });
      });
      await invitationCourse.waitFor();
      await captureCheckpoint(runtime, checkpoint, session);
    } finally {
      await runtime.close(session);
    }
  }
}

type StudentPersona = Extract<SeededPersona, "Mary Okafor" | "Jack Nguyen" | "Avery Thompson">;

async function captureLanding(
  runtime: ScenarioRuntime,
  checkpoint: string,
  persona: StudentPersona,
): Promise<void> {
  const session = await runtime.open(checkpoint);
  try {
    await choosePersona(session.page, persona);
    await openStudentCourse(session.page);
    await openAllStudentCoursework(session.page);
    const assignment = courseworkRow(session.page);
    await assignment.waitFor();
    if (persona === "Jack Nguyen") {
      const resume = assignment.getByRole("link", {
        name: `Resume ${ASSESSMENT_TYPE_LABEL}`,
        exact: true,
      });
      // Timed Attempts can expire between capture runs. Start another permitted Attempt through
      // the ordinary Student workflow when the landing no longer offers Resume.
      if ((await resume.count()) === 0) {
        await openStudentAssignment(session.page);
        await session.page.getByRole("button", { name: ASSESSMENT_ENTRY_BUTTON }).click();
        await attemptSurface(session).waitFor();
        await waitForAttemptPosition(session.page, 1);
        await saveCurrentResponse(session);
        await openStudentCourse(session.page);
        await openAllStudentCoursework(session.page);
      }
      await resume.waitFor();
    } else if (persona === "Mary Okafor") {
      await assignment
        .getByRole("link", { name: `Review ${ASSESSMENT_TYPE_LABEL}`, exact: true })
        .waitFor();
    } else {
      await assignment
        .getByRole("link", { name: `Open ${ASSESSMENT_TYPE_LABEL}`, exact: true })
        .waitFor();
      await openStudentAssignment(session.page);
      await session.page
        .getByRole("button", { name: `Start ${ASSESSMENT_TYPE_LABEL}`, exact: true })
        .waitFor();
      await openStudentCourse(session.page);
      await openAllStudentCoursework(session.page);
    }
    await captureCheckpoint(runtime, checkpoint, session);
  } finally {
    await runtime.close(session);
  }
}

async function studentLandings(runtime: ScenarioRuntime): Promise<void> {
  for (const [checkpointStem, persona] of [
    ["not_started", "Avery Thompson"],
    ["in_progress", "Jack Nguyen"],
    ["completed", "Mary Okafor"],
  ] as const) {
    for (const viewport of ["laptop", "tablet", "phone", "square"] as const) {
      await captureLanding(runtime, `${checkpointStem}_${viewport}`, persona);
    }
  }
}

async function captureAssignmentOverview(
  runtime: ScenarioRuntime,
  checkpoint: string,
  persona: StudentPersona,
): Promise<void> {
  const session = await runtime.open(checkpoint);
  try {
    await choosePersona(session.page, persona);
    await openStudentCourse(session.page);
    await openAllStudentCoursework(session.page);
    await openStudentAssignment(session.page);
    await session.page
      .getByRole("region", { name: `${ASSESSMENT_TYPE_LABEL} access`, exact: true })
      .waitFor();
    await captureCheckpoint(runtime, checkpoint, session);
  } finally {
    await runtime.close(session);
  }
}

async function studentAssignmentOverviews(runtime: ScenarioRuntime): Promise<void> {
  for (const viewport of ["laptop", "tablet", "phone", "square"] as const) {
    await captureAssignmentOverview(runtime, `unanswered_${viewport}`, "Avery Thompson");
  }
}

async function studentAssignmentHistory(runtime: ScenarioRuntime): Promise<void> {
  for (const viewport of ["laptop", "tablet", "phone", "square"] as const) {
    const session = await runtime.open(`overview_history_${viewport}`);
    try {
      await choosePersona(session.page, "Mary Okafor");
      await openStudentCourse(session.page);
      await openAllStudentCoursework(session.page);
      const assignment = courseworkRow(session.page);
      await followCaptureLink(
        session.page,
        assignment.getByRole("link", { name: `Review ${ASSESSMENT_TYPE_LABEL}`, exact: true }),
      );
      await session.page.locator('[data-route-surface="assessmentOverview"]').waitFor();
      await session.page.getByRole("table", { name: "Previous Attempts", exact: true }).waitFor();
      const latestAttempt = session.page
        .getByRole("button", { name: "Review Attempt", exact: true })
        .first();
      await latestAttempt.waitFor();
      await captureCheckpoint(runtime, `overview_history_${viewport}`, session);
      await latestAttempt.click();
      await session.page.locator('[data-route-surface="assessmentAttemptSummary"]').waitFor();
      await session.page
        .getByRole("heading", { name: "Your recorded work", exact: true })
        .waitFor();
      await captureCheckpoint(runtime, `selected_history_${viewport}`, session);
    } finally {
      await runtime.close(session);
    }
  }
}

function attemptSurface(session: CaptureSession): Locator {
  return session.page.locator('[data-route-surface="assessmentAttempt"]');
}

function attemptQuestion(session: CaptureSession, name: string): Locator {
  return session.page
    .getByRole("navigation", { name: "Coursework questions", exact: true })
    .getByRole("button", { name, exact: true });
}

async function saveCurrentResponse(session: CaptureSession): Promise<void> {
  const responseControl = attemptSurface(session).locator("section.question-response-control");
  const matchingSlots = responseControl.locator(".matching-slot[data-prompt-id]:not(:disabled)");
  const nativeChoices = responseControl.locator('input[type="radio"], input[type="checkbox"]');
  await responseControl.getByRole("button", { name: "Save response", exact: true }).waitFor();
  if ((await matchingSlots.count()) > 0) {
    const slotCount = await matchingSlots.count();
    for (let index = 0; index < slotCount; index += 1) {
      const choice = responseControl
        .locator(".matching-bank button[data-choice-id]:not(:disabled)")
        .first();
      const slot = matchingSlots.nth(index);
      await choice.click();
      await slot.click();
      await slot
        .getByText("Assign selected choice", { exact: true })
        .waitFor({ state: "detached" });
    }
  } else if ((await nativeChoices.count()) > 0) {
    await nativeChoices.first().check();
  } else {
    throw new Error(
      "The representative Live Demo Question needs an unsupported capture response control.",
    );
  }
  await responseControl.getByRole("button", { name: "Save response", exact: true }).click();
  await session.page.getByText("Response saved.", { exact: true }).waitFor();
}

async function waitForRestoredResponse(session: CaptureSession): Promise<void> {
  const responseControl = attemptSurface(session).locator("section.question-response-control");
  const matchingSlots = responseControl.locator(".matching-slot[data-prompt-id]");
  if ((await matchingSlots.count()) > 0) {
    await matchingSlots
      .first()
      .getByText("Assign selected choice", { exact: true })
      .waitFor({ state: "detached" });
    return;
  }
  await responseControl
    .locator('input[type="radio"]:checked, input[type="checkbox"]:checked')
    .first()
    .waitFor();
}

async function studentAssignmentAttempt(runtime: ScenarioRuntime): Promise<void> {
  let nextPosition: number;
  const savedSession = await runtime.open("response_selected_laptop");
  try {
    await choosePersona(savedSession.page, "Avery Thompson");
    await openStudentCourse(savedSession.page);
    await openAllStudentCoursework(savedSession.page);
    await openStudentAssignment(savedSession.page);
    await savedSession.page.getByRole("button", { name: ASSESSMENT_ENTRY_BUTTON }).click();
    await attemptSurface(savedSession).waitFor();
    await waitForAttemptPosition(savedSession.page, 1);
    nextPosition = Math.min(2, await attemptQuestionCount(savedSession.page));
    await saveCurrentResponse(savedSession);
    await attemptQuestion(savedSession, "Question 1: Saved, current").waitFor();
    await captureCheckpoint(runtime, "response_selected_laptop", savedSession);
    if (nextPosition > 1) {
      await attemptQuestion(savedSession, `Question ${nextPosition}: Not answered`).click();
      await attemptQuestion(
        savedSession,
        `Question ${nextPosition}: Not answered, current`,
      ).waitFor();
    }
    await waitForAttemptPosition(savedSession.page, nextPosition);
    await captureCheckpoint(runtime, "assessment_navigation_laptop", savedSession);
  } finally {
    await runtime.close(savedSession);
  }

  for (const viewport of ["tablet", "phone", "square"] as const) {
    const session = await runtime.open(`response_selected_${viewport}`);
    try {
      await choosePersona(session.page, "Avery Thompson");
      await openStudentCourse(session.page);
      await openAllStudentCoursework(session.page);
      await resumeStudentAssignmentAttempt(session.page);
      await session.page
        .getByRole("navigation", { name: "Coursework questions", exact: true })
        .getByRole("button", { name: /^Question 1: Saved/u })
        .click();
      await waitForAttemptPosition(session.page, 1);
      await waitForRestoredResponse(session);
      await captureCheckpoint(runtime, `response_selected_${viewport}`, session);
      if (nextPosition > 1) {
        await attemptQuestion(session, `Question ${nextPosition}: Not answered`).click();
        await attemptQuestion(session, `Question ${nextPosition}: Not answered, current`).waitFor();
      }
      await waitForAttemptPosition(session.page, nextPosition);
      await captureCheckpoint(runtime, `assessment_navigation_${viewport}`, session);
    } finally {
      await runtime.close(session);
    }
  }

  for (const viewport of ["laptop", "tablet", "phone", "square"] as const) {
    const resumedSession = await runtime.open(`resume_selected_${viewport}`);
    try {
      await choosePersona(resumedSession.page, "Avery Thompson");
      await openStudentCourse(resumedSession.page);
      await openAllStudentCoursework(resumedSession.page);
      await resumeStudentAssignmentAttempt(resumedSession.page);
      await waitForAttemptPosition(resumedSession.page, nextPosition);
      await attemptSurface(resumedSession).locator("section.question-response-control").waitFor();
      await resumedSession.privacy.settleResponses();
      await resumedSession.page.reload({ waitUntil: "commit" });
      await attemptSurface(resumedSession).waitFor();
      const savedQuestion = resumedSession.page
        .getByRole("navigation", { name: "Coursework questions", exact: true })
        .getByRole("button", { name: /^Question 1: Saved/u });
      await savedQuestion.click();
      await waitForAttemptPosition(resumedSession.page, 1);
      await waitForRestoredResponse(resumedSession);
      await resumedSession.page.getByText("Response saved.", { exact: true }).waitFor();
      await captureCheckpoint(runtime, `resume_selected_${viewport}`, resumedSession);
    } finally {
      await runtime.close(resumedSession);
    }
  }

  const submittedSession = await runtime.open("submitted_laptop");
  try {
    await choosePersona(submittedSession.page, "Avery Thompson");
    await openStudentCourse(submittedSession.page);
    await openAllStudentCoursework(submittedSession.page);
    await resumeStudentAssignmentAttempt(submittedSession.page);
    const count = await attemptQuestionCount(submittedSession.page);
    for (let position = 1; position <= count; position += 1) {
      const question = submittedSession.page
        .getByRole("navigation", { name: "Coursework questions", exact: true })
        .getByRole("button", { name: new RegExp(`^Question ${position}:`, "u") });
      await question.click();
      await waitForAttemptPosition(submittedSession.page, position);
      if ((await question.getAttribute("aria-label"))?.includes("Not answered")) {
        await saveCurrentResponse(submittedSession);
      }
    }
    await submittedSession.page
      .getByRole("button", { name: "Submit Attempt", exact: true })
      .click();
    await submittedSession.page
      .locator('[data-route-surface="assessmentAttemptSummary"]')
      .waitFor();
    await submittedSession.page
      .getByRole("heading", { name: "Your recorded work", exact: true })
      .waitFor();
    await captureCheckpoint(runtime, "submitted_laptop", submittedSession);
  } finally {
    await runtime.close(submittedSession);
  }

  for (const viewport of ["tablet", "phone", "square"] as const) {
    const session = await runtime.open(`submitted_${viewport}`);
    try {
      await choosePersona(session.page, "Avery Thompson");
      await openStudentCourse(session.page);
      await openAllStudentCoursework(session.page);
      const assignment = courseworkRow(session.page);
      await followCaptureLink(
        session.page,
        assignment.getByRole("link", { name: `Review ${ASSESSMENT_TYPE_LABEL}`, exact: true }),
      );
      await session.page.locator('[data-route-surface="assessmentOverview"]').waitFor();
      const previousAttempt = session.page
        .getByRole("button", { name: "Review Attempt", exact: true })
        .first();
      await previousAttempt.waitFor();
      await previousAttempt.click();
      await session.page.locator('[data-route-surface="assessmentAttemptSummary"]').waitFor();
      await session.page
        .getByRole("heading", { name: "Your recorded work", exact: true })
        .waitFor();
      await captureCheckpoint(runtime, `submitted_${viewport}`, session);
    } finally {
      await runtime.close(session);
    }
  }
}

async function captureDenial(runtime: ScenarioRuntime, checkpoint: string): Promise<void> {
  const session = await runtime.open(checkpoint);
  try {
    const studentCoursesLoaded = session.page.waitForEvent("requestfinished", {
      predicate: (request) => new URL(request.url()).pathname === "/api/student/course-instances",
    });
    await choosePersona(session.page, "Mary Okafor");
    // Drain the completed Student landing responses before navigation can discard their bodies.
    await studentCoursesLoaded;
    await session.privacy.settleResponses();
    await session.page.goto(new URL("/library", runtime.entryUrl).href, { waitUntil: "commit" });
    await session.page.locator('[data-route-surface="routeAccessDenied"]').waitFor();
    await captureCheckpoint(runtime, checkpoint, session);
  } finally {
    await runtime.close(session);
  }
}

async function studentAuthorization(runtime: ScenarioRuntime): Promise<void> {
  for (const viewport of ["laptop", "tablet", "phone", "square"] as const) {
    await captureDenial(runtime, `denial_${viewport}`);
  }
}

export const STUDENT_ENTRY_SCENARIOS: ReadonlyArray<ScenarioDefinition> = [
  {
    id: "student_courses_navigation",
    role: "student",
    captures: [
      ...directViewportCaptures({
        checkpoint: "course_list_laptop",
        area: "courses",
        workflow: "course navigation",
        state: "course list",
        viewport: "laptop",
        privacyProfile: "student_self",
        caption: "Student courses",
        featured: true,
      }),
      ...directViewportCaptures({
        checkpoint: "course_landing_laptop",
        area: "courses",
        workflow: "course navigation",
        state: "Course-specific context",
        viewport: "laptop",
        privacyProfile: "student_self",
        caption: "Course-specific overview",
      }),
    ],
    viewportCoverage: viewportCoverage(["laptop", "tablet", "phone", "square"], {}),
    run: studentCoursesNavigation,
  },
  {
    id: "student_scores",
    role: "student",
    captures: [
      ...directViewportCaptures({
        checkpoint: "scores_laptop",
        filenameStem: catalogScreenshotFilename("grades", "studentScores", "scores"),
        area: "grades",
        workflow: "released Coursework scores",
        state: "self-only grades",
        viewport: "laptop",
        privacyProfile: "student_self",
        caption: "Student Scores",
      }),
    ],
    viewportCoverage: viewportCoverage(["laptop", "tablet", "phone", "square"], {}),
    run: studentScores,
  },
  {
    id: "student_invitation",
    role: "student",
    captures: [
      ...directViewportCaptures({
        checkpoint: "invitation_index_laptop",
        area: "courses",
        workflow: "course invitation",
        state: "pending index",
        viewport: "laptop",
        privacyProfile: "student_self",
        caption: "Pending Course Invitations",
      }),
      ...directViewportCaptures({
        checkpoint: "invitation_detail_laptop",
        area: "courses",
        workflow: "course invitation",
        state: "review",
        viewport: "laptop",
        privacyProfile: "student_self",
        caption: "Course Invitation review",
      }),
    ],
    viewportCoverage: viewportCoverage(["laptop", "tablet", "phone", "square"], {}),
    run: studentInvitation,
  },
  {
    id: "student_two_course_list",
    role: "student",
    captures: [
      ...directViewportCaptures({
        checkpoint: "two_course_list_laptop",
        area: "courses",
        workflow: "Course list",
        state: "two active Courses",
        viewport: "laptop",
        privacyProfile: "student_self",
        caption: "Student with two active Courses",
      }),
    ],
    viewportCoverage: viewportCoverage(["laptop", "tablet", "phone", "square"], {}),
    run: studentTwoCourseList,
  },
];

export const STUDENT_SCENARIOS: ReadonlyArray<ScenarioDefinition> = [
  {
    id: "student_landings",
    role: "student",
    captures: [
      ...directViewportCaptures({
        checkpoint: "not_started_laptop",
        area: "coursework",
        workflow: "Coursework and Active Attempt",
        state: "no running Attempt clock; Active Attempt disabled",
        viewport: "laptop",
        privacyProfile: "student_self",
        caption: "Not-started Course landing",
      }),
      ...directViewportCaptures({
        checkpoint: "in_progress_laptop",
        area: "coursework",
        workflow: "Coursework and Active Attempt",
        state: "timed Attempt clock running; Active Attempt enabled",
        viewport: "laptop",
        privacyProfile: "student_self",
        caption: "In-progress Course landing",
      }),
      ...directViewportCaptures({
        checkpoint: "completed_laptop",
        area: "coursework",
        workflow: "seeded assignment progress",
        state: "completed",
        viewport: "laptop",
        privacyProfile: "student_self",
        caption: "Completed Course landing",
        featured: true,
      }),
    ],
    viewportCoverage: viewportCoverage(["laptop", "tablet", "phone", "square"], {}),
    run: studentLandings,
  },
  {
    id: "student_assignment_overviews",
    role: "student",
    captures: [
      ...directViewportCaptures({
        checkpoint: "unanswered_laptop",
        filenameStem: catalogScreenshotFilename("coursework", "assessmentOverview", "unanswered"),
        area: "assignments",
        workflow: "assignment entry",
        state: "unanswered",
        viewport: "laptop",
        privacyProfile: "student_unanswered",
        caption: "Unanswered Assignment overview",
        featured: true,
      }),
    ],
    viewportCoverage: viewportCoverage(["laptop", "tablet", "phone", "square"], {}),
    run: studentAssignmentOverviews,
  },
  {
    id: "student_assignment_history",
    role: "student",
    captures: [
      ...directViewportCaptures({
        checkpoint: "overview_history_laptop",
        filenameStem: catalogScreenshotFilename(
          "coursework",
          "assessmentOverview",
          "overview_history",
        ),
        area: "assignments",
        workflow: "assignment history",
        state: "previous attempts",
        viewport: "laptop",
        privacyProfile: "student_self",
        caption: "Assignment overview with previous attempts",
      }),
      ...directViewportCaptures({
        checkpoint: "selected_history_laptop",
        filenameStem: catalogScreenshotFilename(
          "coursework",
          "assessmentOverview",
          "selected_history",
        ),
        area: "assignments",
        workflow: "assignment history",
        state: "selected latest Attempt review",
        viewport: "laptop",
        privacyProfile: "student_feedback_released",
        caption: "Latest Attempt review from Assignment history",
      }),
    ],
    viewportCoverage: viewportCoverage(["laptop", "tablet", "phone", "square"], {}),
    run: studentAssignmentHistory,
  },
  {
    id: "student_assignment_attempt",
    role: "student",
    captures: [
      ...directViewportCaptures({
        checkpoint: "response_selected_laptop",
        filenameStem: catalogScreenshotFilename("coursework", "activeAttempt", "response_selected"),
        area: "assignments",
        workflow: "assignment attempt",
        state: "saved response",
        viewport: "laptop",
        privacyProfile: "student_selected_response",
        caption: "Saved Student Assignment response",
        featured: true,
      }),
      ...directViewportCaptures({
        checkpoint: "assessment_navigation_laptop",
        filenameStem: catalogScreenshotFilename(
          "coursework",
          "activeAttempt",
          "assessment_navigation",
        ),
        area: "assessments",
        workflow: "assessment navigation and progress",
        state: "current Question with one saved response",
        viewport: "laptop",
        privacyProfile: "student_self",
        caption: "Student Question navigation and saved progress",
      }),
      ...directViewportCaptures({
        checkpoint: "resume_selected_laptop",
        filenameStem: catalogScreenshotFilename("coursework", "activeAttempt", "resume_selected"),
        area: "assignments",
        workflow: "assignment attempt",
        state: "reloaded saved response",
        viewport: "laptop",
        privacyProfile: "student_self",
        caption: "Reloaded Student Assignment response",
      }),
      ...directViewportCaptures({
        checkpoint: "submitted_laptop",
        filenameStem: catalogScreenshotFilename("coursework", "activeAttempt", "submitted"),
        area: "assignments",
        workflow: "assignment attempt",
        state: "submitted",
        viewport: "laptop",
        privacyProfile: "student_feedback_released",
        caption: "Submitted Student Assignment",
      }),
    ],
    viewportCoverage: viewportCoverage(["laptop", "tablet", "phone", "square"], {}),
    run: studentAssignmentAttempt,
  },
  {
    id: "student_authorization",
    role: "student",
    captures: [
      ...directViewportCaptures({
        checkpoint: "denial_laptop",
        area: "authorization",
        workflow: "role denial",
        state: "denied",
        viewport: "laptop",
        privacyProfile: "authorization_denial",
        caption: "Student authorization denial",
      }),
    ],
    viewportCoverage: viewportCoverage(["laptop", "tablet", "phone", "square"], {}),
    run: studentAuthorization,
  },
];
