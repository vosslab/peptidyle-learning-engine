// scenarios_sysadmin.ts - Sysadmin home and Instructor Account lifecycle states.
// Selector contract: role navigation is shared through visible_workflows.ts; Sysadmin surfaces are
// owned by src/pages/role_home_pages.tsx and src/pages/administration/instructor_accounts_page.tsx.

import type { Locator, Page } from "playwright";

import { decodeCreatedInstructorAccount } from "../../../src/api/decoders/instructor_account";
import type { CaptureSession, ScenarioRuntime } from "./runtime";
import { viewportCoverage, type ScenarioDefinition } from "./scenario_types";
import { enterSysadmin, followCaptureLink, scrollTop } from "./visible_workflows";

// Unique per run so replays on the same stack can create a fresh Account.
const CREATED_EMAIL = `screenshot.instructor.${String(Date.now())}@live-demo.invalid`;

async function captureCheckpoint(
  runtime: ScenarioRuntime,
  checkpoint: string,
  session: CaptureSession,
): Promise<void> {
  await scrollTop(session.page);
  await runtime.captureCheckpoint(session, checkpoint);
}

async function sysadminCourses(runtime: ScenarioRuntime): Promise<void> {
  const session = await runtime.open("course_list");
  try {
    await enterSysadmin(session.page);
    await captureCheckpoint(runtime, "course_list", session);
  } finally {
    await runtime.close(session);
  }
}

async function sysadminStudentDataConfirmation(runtime: ScenarioRuntime): Promise<void> {
  const session = await runtime.open("student_data_confirmation");
  const page = session.page;
  try {
    await enterSysadmin(page);
    await page.getByRole("link", { name: "Find Courses", exact: true }).click();
    await page.getByRole("main", { name: "Courses", exact: true }).waitFor();
    const courseLink = page
      .getByRole("table", { name: "Installation Courses", exact: true })
      .locator("tr[data-record-id]")
      .filter({
        has: page.getByText("Biochemistry", { exact: true }),
      })
      .getByRole("link", { name: "Inspect", exact: true });
    await followCaptureLink(page, courseLink);
    await page
      .getByRole("heading", { name: "Access one Student roster record", exact: true })
      .waitFor();

    const studentDataRequests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/student-data")) studentDataRequests.push(request.method());
    });
    await page.getByLabel("Student roster ID", { exact: true }).fill("screenshot-preview-only");
    await page
      .getByLabel("I confirm this access is needed for administrative work.", { exact: true })
      .check();
    await captureCheckpoint(runtime, "student_data_confirmation", session);
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    if (studentDataRequests.length !== 0) {
      throw new Error(
        "Cancel issued a Student-data request before Sysadmin confirmation submission.",
      );
    }
    if ((await page.getByLabel("Student roster ID", { exact: true }).inputValue()) !== "") {
      throw new Error("Cancel did not clear the pending Student-data lookup.");
    }
  } finally {
    await runtime.close(session);
  }
}

async function openInstructorAccounts(page: Page): Promise<void> {
  await page
    .getByRole("navigation", { name: "Ribbon tabs", exact: true })
    .getByRole("link", { name: "Instructor Accounts", exact: true })
    .click();
  await page.getByRole("main", { name: "Instructor Accounts", exact: true }).waitFor();
  await page
    .getByText("Loading Instructor Accounts...", { exact: true })
    .waitFor({ state: "hidden" });
}

function instructorAccount(page: Page, accountId: string): Locator {
  return page
    .getByRole("table", { name: "Instructor Accounts", exact: true })
    .locator(`tr[data-record-id="${accountId}"]`)
    .filter({ has: page.getByText(accountId, { exact: true }) });
}

async function reloadInstructorAccounts(page: Page): Promise<void> {
  await page.reload({ waitUntil: "commit" });
  await page.getByRole("main", { name: "Instructor Accounts", exact: true }).waitFor();
  await page
    .getByText("Loading Instructor Accounts...", { exact: true })
    .waitFor({ state: "hidden" });
}

async function sysadminAccounts(runtime: ScenarioRuntime): Promise<void> {
  const session = await runtime.open("accounts_initial");
  const page = session.page;
  try {
    await enterSysadmin(page);
    await openInstructorAccounts(page);
    await captureCheckpoint(runtime, "accounts_initial", session);
    await page.getByLabel("Instructor Authentication Email").fill("xx");
    await page.getByRole("button", { name: "Create Instructor Account", exact: true }).click();
    await page
      .getByText("Enter a normalized Instructor Authentication Email within its allowed length.", {
        exact: true,
      })
      .waitFor();
    await page.getByLabel("Instructor Authentication Email").fill("");
    await captureCheckpoint(runtime, "account_validation", session);
    await page.getByLabel("Instructor Authentication Email").fill(CREATED_EMAIL);
    await page.getByLabel("First name", { exact: true }).fill("Screenshot");
    await page.getByLabel("Last name", { exact: true }).fill("Instructor");
    await page.getByLabel("Affiliation", { exact: true }).fill("PLE Live Demo");
    const createdResponse = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.origin === new URL(page.url()).origin &&
        url.pathname === "/api/instructor-accounts" &&
        response.request().method() === "POST" &&
        response.status() === 201
      );
    });
    await page.getByRole("button", { name: "Create Instructor Account", exact: true }).click();
    await page
      .getByText("Instructor Account created, but setup email could not be sent.", { exact: true })
      .waitFor();
    const accountId = decodeCreatedInstructorAccount(await (await createdResponse).json()).account
      .id;
    let created = instructorAccount(page, accountId);
    await created.waitFor();
    await captureCheckpoint(runtime, "account_created", session);
    await created.getByRole("button", { name: "Deactivate", exact: true }).click();
    const deactivationEditor = page.getByRole("dialog", {
      name: "Deactivate Instructor Account",
      exact: true,
    });
    await deactivationEditor
      .getByLabel("Deactivation reason", { exact: true })
      .fill("Screenshot corpus lifecycle review");
    await deactivationEditor
      .getByRole("button", { name: "Continue to confirmation", exact: true })
      .click();
    await page
      .getByRole("dialog", { name: "Deactivate this Instructor Account?", exact: true })
      .getByRole("button", { name: "Deactivate Instructor Account", exact: true })
      .click();
    await created
      .getByRole("button", { name: "Reactivate Instructor Account", exact: true })
      .waitFor();
    await captureCheckpoint(runtime, "account_deactivated", session);

    // The backend list order is not a UI ordering contract. Verify persistence after capturing the
    // visible lifecycle transitions in the client-owned order.
    await reloadInstructorAccounts(page);
    created = instructorAccount(page, accountId);
    await created
      .getByRole("button", { name: "Reactivate Instructor Account", exact: true })
      .waitFor();
    await created
      .getByRole("button", { name: "Reactivate Instructor Account", exact: true })
      .click();
    await created.getByRole("button", { name: "Deactivate", exact: true }).waitFor();
    await reloadInstructorAccounts(page);
    created = instructorAccount(page, accountId);
    await created.getByRole("button", { name: "Deactivate", exact: true }).waitFor();
  } finally {
    await runtime.close(session);
  }
}

export const SYSADMIN_SCENARIOS: ReadonlyArray<ScenarioDefinition> = [
  {
    id: "sysadmin_student_data_confirmation",
    role: "sysadmin",
    captures: [
      {
        checkpoint: "student_data_confirmation",
        area: "student records",
        workflow: "student data access confirmation",
        state: "administrative work confirmation before access",
        viewport: "laptop",
        privacyProfile: "sysadmin_scoped_roster",
        caption: "Sysadmin confirms an administrative need before accessing one Student record",
      },
    ],
    viewportCoverage: viewportCoverage(["laptop"], {
      tablet: {
        target: "student_data_confirmation",
        reason: "The laptop capture is the representative for this focused confirmation state.",
      },
      phone: {
        target: "student_data_confirmation",
        reason: "The laptop capture is the representative for this focused confirmation state.",
      },
      square: {
        target: "student_data_confirmation",
        reason: "The laptop capture is the representative for this focused confirmation state.",
      },
    }),
    run: sysadminStudentDataConfirmation,
  },
  {
    id: "sysadmin_courses",
    role: "sysadmin",
    captures: [
      {
        checkpoint: "course_list",
        area: "system administration",
        workflow: "system administration",
        state: "system administration home",
        viewport: "laptop",
        privacyProfile: "sysadmin_account",
        caption: "System administration home",
        featured: true,
      },
    ],
    viewportCoverage: viewportCoverage(["laptop"], {
      tablet: {
        target: "course_list",
        reason: "Sysadmin laptop capture is the representative.",
      },
      phone: {
        target: "course_list",
        reason: "Sysadmin laptop capture is the representative.",
      },
      square: {
        target: "course_list",
        reason: "Sysadmin laptop capture is the representative.",
      },
    }),
    run: sysadminCourses,
  },
  {
    id: "sysadmin_accounts",
    role: "sysadmin",
    captures: [
      {
        checkpoint: "accounts_initial",
        area: "accounts",
        workflow: "instructor account lifecycle",
        state: "initial",
        viewport: "laptop",
        privacyProfile: "sysadmin_account",
        caption: "Instructor Accounts",
      },
      {
        checkpoint: "account_created",
        area: "accounts",
        workflow: "instructor account lifecycle",
        state: "created",
        viewport: "laptop",
        privacyProfile: "sysadmin_account",
        caption: "Created Instructor Account",
      },
      {
        checkpoint: "account_deactivated",
        area: "accounts",
        workflow: "instructor account lifecycle",
        state: "deactivated",
        viewport: "laptop",
        privacyProfile: "sysadmin_account",
        caption: "Deactivated Instructor Account",
      },
      {
        checkpoint: "account_validation",
        area: "accounts",
        workflow: "instructor account lifecycle",
        state: "creation validation",
        viewport: "laptop",
        privacyProfile: "sysadmin_account",
        caption: "Instructor Account creation validation",
      },
    ],
    viewportCoverage: viewportCoverage(["laptop"], {
      tablet: {
        target: "accounts_initial",
        reason: "Sysadmin laptop capture is the representative.",
      },
      phone: {
        target: "accounts_initial",
        reason: "Sysadmin laptop capture is the representative.",
      },
      square: {
        target: "accounts_initial",
        reason: "Sysadmin laptop capture is the representative.",
      },
    }),
    run: sysadminAccounts,
  },
];
