// UI-first seeded-session and authorization-boundary proof against the used-Course baseline.
//
// Selector contract:
// - src/pages/authentication/sign_in_page.tsx owns seeded-demo entry.
// - src/pages/course/course_list_page.tsx owns role-scoped populated and empty Course Instance states.
// - src/route_access_boundary.tsx owns User Role denial before a protected route reads data.
// - src/application_shell.tsx owns the named main region, current breadcrumb, and skip-link focus.
// - src/pages/student_coursework/student_course_progress_page.tsx owns the Course Progress records.

import { expect, test, type BrowserContext, type Page, type Route } from "@playwright/test";

import { decodeStudentCourseProgress } from "../../../src/api/decoders/live_student_course_landing";

import {
  chooseSeededIdentity,
  chooseSeededIdentityAtSignIn,
  courseChoice,
  enterStudentCourse,
  observeContextOrigins,
  signOutVisible,
  writeOriginReceipt,
} from "./real_stack_ui";

async function expectUsedCourse(page: Page, heading: string, openLinkName: string): Promise<void> {
  await expect(page.getByRole("main", { name: heading, exact: true })).toBeVisible();
  const currentBreadcrumb = page
    .getByRole("navigation", { name: "Breadcrumb" })
    .locator('[aria-current="page"]');
  await expect(currentBreadcrumb).toHaveCount(1);
  await expect(currentBreadcrumb).toHaveText(heading);
  await expect(page.locator(".page-frame h1")).toHaveCount(0);
  const course = courseChoice(page, "Biochemistry");
  await expect(course).toBeVisible();
  await expect(course.getByRole("link", { name: openLinkName, exact: true })).toBeVisible();
}

async function enterThenReenterUsedCourse(page: Page, name: RegExp): Promise<Page> {
  await page.goto("/sign-in");
  await chooseSeededIdentityAtSignIn(page, name);
  let coursePage = await enterStudentCourse(page, "Biochemistry");
  await expect(coursePage.getByRole("link", { name: "Your Courses", exact: true })).toBeVisible();
  await signOutVisible(coursePage);
  await chooseSeededIdentityAtSignIn(coursePage, name);
  coursePage = await enterStudentCourse(coursePage, "Biochemistry");
  await expect(coursePage.getByRole("link", { name: "Your Courses", exact: true })).toBeVisible();
  return coursePage;
}

test("authentication and authorization: seeded sessions and role-owned boundaries", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const contexts: BrowserContext[] = [];
  const pageOrigins = new Set<string>();
  const requestOrigins = new Set<string>();
  const contextOptions = { viewport: { width: 1280, height: 800 } };
  try {
    const publicContext = await browser.newContext(contextOptions);
    const elenaContext = await browser.newContext(contextOptions);
    const maryContext = await browser.newContext(contextOptions);
    const morganContext = await browser.newContext(contextOptions);
    contexts.push(publicContext, elenaContext, maryContext, morganContext);
    for (const context of contexts) observeContextOrigins(context, pageOrigins, requestOrigins);
    const publicPage = await publicContext.newPage();
    const elena = await elenaContext.newPage();
    const mary = await maryContext.newPage();
    const morgan = await morganContext.newPage();

    await test.step("A public no-record course path remains outside a signed-out session", async () => {
      await publicPage.goto("/courses/CI7K3M2QAZ");
      await expect(
        publicPage.getByRole("heading", {
          level: 1,
          name: "Your session needs to be renewed",
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        publicPage.getByRole("link", { name: "Open sign-in", exact: true }),
      ).toBeVisible();
    });

    await test.step("Elena enters the seeded Instructor session with its used Course", async () => {
      await chooseSeededIdentity(elena, /Elena/u);
      await expectUsedCourse(elena, "My Active Courses", "Open Course");
      await expect(elena.locator("#main-content")).toBeFocused();
      await elena.getByRole("link", { name: "Skip to learning content", exact: true }).focus();
      await elena.keyboard.press("Enter");
      await expect(elena.locator("#main-content")).toBeFocused();
    });

    const maryCourse =
      await test.step("Mary enters and reenters her enrolled Student session", () =>
        enterThenReenterUsedCourse(mary, /Mary Okafor/u));

    await test.step("Course navigation keeps the shell and accepts only canonical route segments", async () => {
      const courseUrl = new URL(maryCourse.url());
      const courseId = courseUrl.pathname.split("/").at(-1) ?? "";
      await maryCourse.goto(courseUrl.toString());

      const courseLink = maryCourse.getByRole("link", { name: "Your Courses", exact: true });
      await expect(courseLink).toBeVisible();
      const mainContent = maryCourse.locator("#main-content");
      await mainContent.evaluate((element) =>
        element.setAttribute("data-router-probe", "persistent"),
      );
      await courseLink.click();
      await expect(maryCourse).toHaveURL(/\/student\/courses$/u);
      await expect(mainContent).toBeFocused();
      await maryCourse.goBack();
      await expect(maryCourse).toHaveURL(courseUrl.toString());
      await expect(courseLink).toBeVisible();
      await maryCourse.goForward();
      await expect(maryCourse).toHaveURL(/\/student\/courses$/u);
      await expect(mainContent).toHaveAttribute("data-router-probe", "persistent");

      await maryCourse.goto(`/Student/courses/${courseId}`);
      await expect(maryCourse.locator('[data-route-surface="routeAccessDenied"]')).toBeVisible();
      for (const segment of [`%43${courseId.slice(1)}`, "CI%2F7K3M2QAZ"]) {
        await maryCourse.goto(`/student/courses/${segment}`);
        await expect(
          maryCourse.getByRole("heading", { name: "Assigned work unavailable" }),
        ).toBeVisible();
        await expect(courseLink).toHaveCount(0);
      }
      // The HTTPS gateway rejects invalid URL escaping before the SPA can render.
      const malformed = await maryCourse.goto("/student/courses/%ZZ");
      expect(malformed?.status()).toBe(400);
      await expect(courseLink).toHaveCount(0);
      for (const pathname of [
        "/missing%2Fcourse%23",
        "/missing//path",
        "/student//courses",
        "/student///courses",
        "/student/courses//",
      ]) {
        const url = new URL(pathname, courseUrl).toString();
        await maryCourse.goto(url);
        await expect(maryCourse).toHaveURL(url);
        await expect(maryCourse.locator('[data-route-surface="notFound"]')).toContainText(
          `The requested path ${pathname.slice(1)} is unavailable.`,
        );
      }
    });

    await test.step("Morgan's primary selection remains pending and cannot create a Sysadmin session", async () => {
      await morgan.goto("/sign-in");
      await morgan.getByRole("button", { name: /Assume the role of .*Morgan Delgado/u }).click();
      await expect(
        morgan.getByRole("heading", {
          level: 3,
          name: "Verify Morgan Delgado's administrator access",
          exact: true,
        }),
      ).toBeVisible();
      await expect(morgan.context().cookies()).resolves.not.toEqual(
        expect.arrayContaining([expect.objectContaining({ name: "__Host-ple_session" })]),
      );
      await morgan.goto("/courses/CI7K3M2QAZ");
      await expect(
        morgan.getByRole("heading", {
          level: 1,
          name: "Your session needs to be renewed",
          exact: true,
        }),
      ).toBeVisible();
    });

    await test.step("Mary receives User Role denial before a Question Library read", async () => {
      await mary.goto("/library");
      await expect(mary.locator('[data-route-surface="routeAccessDenied"]')).toBeVisible();
      await expect(
        mary.getByRole("link", { name: "Return to courses", exact: true }),
      ).toBeVisible();
    });

    await test.step("A late Course Progress response stays in the signed-out session", async () => {
      const page = await enterStudentCourse(mary, "Biochemistry");
      const courseUrl = new URL(page.url());
      const courseId = courseUrl.pathname.split("/").at(-1);
      const progressUrl = new URL(`/api/student/course-instances/${courseId}/progress`, courseUrl);
      const documentRoot = page.locator("html");
      await documentRoot.evaluate((element) =>
        element.setAttribute("data-session-probe", "active"),
      );
      const pending = Promise.withResolvers<Route>();
      await page.route(progressUrl.href, pending.resolve, { times: 1 });
      await page.getByRole("link", { name: "Course Progress", exact: true }).click();
      const oldRoute = await pending.promise;
      const oldResponse = await oldRoute.fetch();
      try {
        expect(oldResponse.ok()).toBe(true);
        const oldProgress = decodeStudentCourseProgress(await oldResponse.json());

        const aborted = page.waitForEvent(
          "requestfailed",
          (request) => request === oldRoute.request(),
        );
        await Promise.all([aborted, signOutVisible(page)]);
        await chooseSeededIdentityAtSignIn(page, /Avery Thompson/u);
        await page
          .getByRole("navigation", { name: "Ribbon tabs", exact: true })
          .getByRole("link", { name: "Courses", exact: true })
          .click();
        await page
          .getByRole("navigation", { name: "Ribbon tasks", exact: true })
          .locator(`a[href="${courseUrl.pathname}"]`)
          .click();
        await expect(page).toHaveURL(courseUrl.href);
        await expect(documentRoot).toHaveAttribute("data-session-probe", "active");
        const [averyResponse] = await Promise.all([
          page.waitForResponse(progressUrl.href),
          page.getByRole("link", { name: "Course Progress", exact: true }).click(),
        ]);
        expect(averyResponse.ok()).toBe(true);
        const newProgress = decodeStudentCourseProgress(await averyResponse.json());
        const submitted = oldProgress.find(
          (row) =>
            row.submittedAssessmentAttemptCount > 0 &&
            newProgress.some(
              (current) => current.id === row.id && current.assessmentAttemptCount === 0,
            ),
        );
        if (submitted === undefined)
          throw new Error(
            "The seeded Students need distinct Course Progress for the same Assessment.",
          );
        await page.getByRole("button", { name: "List", exact: true }).click();
        const previousWork = page.locator(`[data-record-id="${submitted.id}"]`);
        await expect(previousWork).toContainText("No Attempt has started yet.");
        await oldRoute.fulfill({ response: oldResponse });
        await expect(previousWork).toContainText("No Attempt has started yet.");
      } finally {
        await oldResponse.dispose();
      }
    });
  } finally {
    try {
      await Promise.all(contexts.map((context) => context.close()));
    } finally {
      writeOriginReceipt(pageOrigins, requestOrigins);
    }
  }
});
