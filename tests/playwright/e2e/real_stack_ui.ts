// Scenario-neutral visible UI helpers for real production-stack scenarios.
import { expect, type BrowserContext, type Locator, type Page } from "@playwright/test";

import type { BrowserScenarioInputV1 } from "../browser_suite_live_config";

export function relativeIsoDate(offsetDays: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

export function configureContextAndPage(
  context: BrowserContext,
  page: Page,
  timeoutMs: number,
): void {
  context.setDefaultTimeout(timeoutMs);
  context.setDefaultNavigationTimeout(timeoutMs);
  page.setDefaultTimeout(timeoutMs);
  page.setDefaultNavigationTimeout(timeoutMs);
}

export async function chooseSeededIdentity(page: Page, name: RegExp): Promise<void> {
  await page.goto("/sign-in");
  await chooseSeededIdentityAtSignIn(page, name);
  await page.getByRole("link", { name: "Courses", exact: true }).click();
  await expect(
    page.getByRole("main", {
      name: /^(My Active Courses|Courses)$/u,
    }),
  ).toBeVisible();
}

export async function chooseSeededIdentityAtSignIn(page: Page, name: RegExp): Promise<void> {
  await expect(page.getByRole("main", { name: "Learning content", exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: new RegExp(`Assume the role of .*${name.source}`, "i") })
    .click();
  await expect(page.getByRole("button", { name: "Profile", exact: true })).toBeVisible();
}

export function courseChoice(page: Page, title: string): Locator {
  return page.locator("[data-record-id]").filter({ has: page.getByText(title, { exact: true }) });
}

export async function selectVisibleCourse(page: Page, title: string): Promise<Page> {
  const choice = courseChoice(page, title);
  await expect(choice).toHaveCount(1);
  const openedCoursePage = page.waitForEvent("popup");
  await choice.getByRole("link", { name: "Open Course", exact: true }).click();
  const coursePage = await openedCoursePage;
  await expect(coursePage.getByRole("main", { name: title, exact: true })).toBeVisible();
  return coursePage;
}

/** Enter a Student's Course through the always available Courses destination. */
export async function enterStudentCourse(page: Page, title: string): Promise<Page> {
  const currentCourse = page.getByRole("main", { name: title, exact: true });
  if (await currentCourse.isVisible().catch(() => false)) return page;
  await page
    .getByRole("navigation", { name: "Ribbon tabs", exact: true })
    .getByRole("link", { name: "Courses", exact: true })
    .click();
  await expect(page.getByRole("main", { name: "Courses", exact: true })).toBeVisible();
  const choice = courseChoice(page, title);
  await expect(choice).toHaveCount(1);
  const openedCoursePage = page.waitForEvent("popup");
  await choice.getByRole("link", { name: "Open Course", exact: true }).click();
  const coursePage = await openedCoursePage;
  await expect(coursePage.getByRole("main", { name: title, exact: true })).toBeVisible();
  return coursePage;
}

export type RouteDataSurface = "assignmentOverview" | "assignmentAttempt";

export async function waitForRouteDataSurface(
  page: Page,
  surfaceName: RouteDataSurface,
): Promise<Locator> {
  const surface = page.locator(`[data-route-surface="${surfaceName}"]`);
  await surface.waitFor({ state: "visible" });
  return surface;
}

/**
 * Enter the current assignment's authoritative Assignment Attempt.
 *
 * Locator readiness uses the scenario-owned page timeout. Playwright assertions
 * have a separate five-second default, which is not the live-stack operation
 * boundary configured by `configureContextAndPage`.
 */
export async function startOrContinuePractice(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Start or continue practice", exact: true }).click();
  await waitForRouteDataSurface(page, "assignmentAttempt");
}

export async function restoreViewportOrigin(page: Page): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(() => page.evaluate(() => [window.scrollX, window.scrollY])).toEqual([0, 0]);
}

export async function signOutVisible(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Profile", exact: true }).click();
  await page.getByRole("menuitem", { name: "Sign Out", exact: true }).click();
  await expect(page.getByRole("main", { name: "Learning content", exact: true })).toBeVisible();
}

export function requireScenarioInput(
  input: BrowserScenarioInputV1 | undefined,
): BrowserScenarioInputV1 {
  if (input === undefined) throw new Error("connected browser scenario inputs were not configured");
  return input;
}
