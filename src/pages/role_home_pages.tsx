// role_home_pages.tsx - explicit User Role home dashboards and root resolution.

import { useNavigate } from "@solidjs/router";
import { createEffect, Show } from "solid-js";
import type { JSX } from "@solidjs/web";

import { useSessionBootstrap } from "../auth/session_context";
import { userRoleHomePath } from "../route_contract";
import { CourseListPage } from "./course/course_list_page";
import { StudentAllCourseworkPage } from "./student_coursework/student_course_landing_page";
import { useApplicationApi } from "../api/application_api";
import { BlueprintPromotion } from "../features/blueprint_course/blueprint_promotion";
import { SysadminCourseCreation } from "../components/sysadmin_course_creation_form";
import { PageFrame } from "../components/page_frame/page_frame";

/** Resolves the persistent Peptidyle home link to the signed-in role's dashboard. */
export function RoleHomeResolutionPage(): JSX.Element {
  const session = useSessionBootstrap();
  const navigate = useNavigate();

  createEffect(session.state, (state) => {
    if (state.kind === "authenticated") {
      navigate(userRoleHomePath(state.session.account.userRole), { replace: true });
    }
  });

  return (
    <PageFrame routeSurface="roleHomeResolution">
      <Show
        when={session.state().kind === "loading"}
        fallback={
          <Show
            when={session.state().kind === "error"}
            fallback={
              <>
                <a class="primary-link" href="/sign-in">
                  Sign in
                </a>
              </>
            }
          >
            <section class="route-error" role="alert">
              <p>Check your connection, then try again.</p>
              <button class="primary-action" type="button" onClick={() => void session.retry()}>
                Try again
              </button>
            </section>
          </Show>
        }
      >
        <p class="loading-state">Opening your workspace...</p>
      </Show>
    </PageFrame>
  );
}

/** Instructor home keeps Course Instance creation and teaching work together. */
export function InstructorHomePage(): JSX.Element {
  return <CourseListPage />;
}

/** Opens the Student's Coursework across all enrolled Courses. */
export function StudentHomePage(): JSX.Element {
  return <StudentAllCourseworkPage />;
}

/** Sysadmin home presents the backed administration operations. */
export function SysadminHomePage(): JSX.Element {
  const runtime = useApplicationApi();
  return (
    <PageFrame routeSurface="sysadminHome">
      <SysadminCourseCreation />
      <nav class="card-grid" aria-label="System administration tools">
        <article class="course-card">
          <h2>Courses</h2>
          <p>Find and inspect Courses across the installation.</p>
          <a class="primary-link" href="/sysadmin/courses">
            Find Courses
          </a>
        </article>
        <article class="course-card">
          <h2>Disciplines</h2>
          <p>Manage the stable shared content-classification vocabulary.</p>
          <a class="primary-link" href="/sysadmin/disciplines">
            Open Disciplines
          </a>
        </article>
        <article class="course-card">
          <h2>Library activity</h2>
          <p>Read published Library content and manage its improvement activity.</p>
          <a class="primary-link" href="/library">
            Open Library activity
          </a>
        </article>
        <article class="course-card">
          <h2>Instructor Accounts</h2>
          <p>Create and manage Instructor Account access.</p>
          <a class="primary-link" href="/sysadmin/instructor-accounts">
            Open Instructor Accounts
          </a>
        </article>
      </nav>
      <BlueprintPromotion client={runtime.client} />
    </PageFrame>
  );
}
