// app.tsx - persistent application shell and route-level error boundary.

import { useLocation, type RouteSectionProps } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";

import { ApplicationShell } from "./application_shell";
import { useSessionBootstrap, type SessionBootstrapState } from "./auth/session_context";
import { PageFrame } from "./components/page_frame/page_frame";
import { courseRouteView, type CourseThemeRouteData } from "./appearance/theme_context";
import { routeParams, type RouteParams } from "./navigation/route_params";
import { routeContractForPathname, type RouteContract } from "./route_contract";
import {
  deriveRibbonModel,
  type RibbonContextLabels,
  type RibbonContextNavigation,
  type RibbonModel,
} from "./ribbon/ribbon_contract";
import type { StudentRibbonNavigation } from "./ribbon/student_ribbon_navigation";

interface ScopedRouteSectionProps {
  readonly children?: JSX.Element;
  readonly pathname: string;
}

function isPublicAccountRoute(pathname: string): boolean {
  const routeId = routeContractForPathname(pathname)?.id;
  return routeId === "signIn";
}

function ribbonLabelsFor(
  routeData: CourseThemeRouteData | undefined,
  publishedLabels: RibbonContextLabels,
): RibbonContextLabels {
  if (routeData === undefined) return publishedLabels;

  if (routeData.kind === "assessmentAttempt") {
    const { context } = routeData;
    return {
      ...publishedLabels,
      courseShortName: context.course.shortName,
      courseLongName: context.course.longName,
      assessmentAttemptTitle: context.assessment.title,
    };
  }
  if (routeData.kind === "assessmentAttemptHistory") {
    const { history } = routeData;
    return {
      ...publishedLabels,
      courseShortName: history.course.shortName,
      courseLongName: history.course.longName,
      assessmentAttemptTitle: history.assessment.title,
    };
  }
  const course = courseRouteView(routeData);
  return {
    ...publishedLabels,
    courseShortName: course.summary.shortName,
    courseLongName: course.summary.longName,
    courseLifecycleState: course.summary.lifecycleState,
  };
}

/**
 * Adds the public Assessment context already resolved for the active Attempt
 * screen. Pending and rejected scopes retain only their URL-declared Attempt
 * ID, so dependent Ribbon controls stay unavailable.
 */
export function ribbonParamsFor(
  route: RouteContract,
  pathname: string,
  routeData: CourseThemeRouteData | undefined,
  historyState?: unknown,
): RouteParams {
  const params = routeParams(route, pathname, historyState);
  if (params === undefined) return undefined;
  if (routeData?.kind !== "assessmentAttempt" && routeData?.kind !== "assessmentAttemptHistory") {
    return params;
  }
  if (route.id !== "assessmentAttempt" && route.id !== "assessmentAttemptSummary") return params;
  const assessmentContext =
    routeData.kind === "assessmentAttempt"
      ? routeData.context
      : { course: routeData.history.course, assessment: routeData.history.assessment };
  return Object.freeze({
    ...params,
    courseInstanceId: assessmentContext.course.id,
    assessmentId: assessmentContext.assessment.id,
  });
}

function SessionContent(props: ScopedRouteSectionProps): JSX.Element {
  const session = useSessionBootstrap();
  const state = session.state;

  return (
    <Show
      when={state().kind === "authenticated"}
      fallback={
        <Show when={state()} keyed>
          {(currentState) => <SessionRecovery state={currentState} retry={session.retry} />}
        </Show>
      }
    >
      {props.children}
    </Show>
  );
}

function RouteContent(props: ScopedRouteSectionProps): JSX.Element {
  return isPublicAccountRoute(props.pathname) ? props.children : <SessionContent {...props} />;
}

interface SessionRecoveryProps {
  readonly state: SessionBootstrapState;
  readonly retry: () => Promise<void>;
}

function SessionRecovery(props: SessionRecoveryProps): JSX.Element {
  if (props.state.kind === "authenticated") {
    return <></>;
  }
  if (props.state.kind === "loading") {
    return (
      <div data-session-state="loading" aria-live="polite">
        <PageFrame>
          <p role="status">We are confirming your signed-in learning space.</p>
        </PageFrame>
      </div>
    );
  }

  const needsSignIn = props.state.kind === "expired" || props.state.kind === "signedOut";
  const title =
    props.state.kind === "signedOut"
      ? "You are signed out"
      : props.state.kind === "expired"
        ? "Your session needs to be renewed"
        : "We could not restore your session";
  const description =
    props.state.kind === "signedOut"
      ? "This browser no longer has access to your account or course session."
      : props.state.kind === "expired"
        ? "Return to your sign-in page, then continue where you left off."
        : "Check your connection, then try opening your learning space again.";

  return (
    <section class="route-error" data-session-state={props.state.kind} aria-live="polite">
      <h1>{title}</h1>
      <p>{description}</p>
      <Show when={needsSignIn}>
        <p>
          <a href="/sign-in">Open sign-in</a>
        </p>
      </Show>
      <div class="action-row">
        <button class="primary-action" type="button" onClick={() => void props.retry()}>
          Try again
        </button>
      </div>
    </section>
  );
}

export function App(props: Pick<RouteSectionProps, "children">): JSX.Element {
  const location = useLocation();
  const session = useSessionBootstrap();
  const pathname = (): string => location.pathname;
  function ribbonModel(
    routeData: CourseThemeRouteData | undefined,
    publishedLabels: RibbonContextLabels,
    studentNavigation: StudentRibbonNavigation | undefined,
    publishedNavigation: RibbonContextNavigation,
  ): RibbonModel | undefined {
    const currentPathname = pathname();
    if (isPublicAccountRoute(currentPathname)) return undefined;

    const route = routeContractForPathname(currentPathname);
    const state = session.state();
    if (route === undefined || state.kind !== "authenticated") return undefined;
    // `routeParams` deliberately preserves raw declared segments. That lets a
    // matched malformed scoped URL retain its declared Ribbon schema while the
    // scope provider rejects resolution. `deriveRibbonModel` cannot turn those
    // raw values into navigation URLs, so the model remains data-free and all
    // affected route controls stay unavailable.
    const params = ribbonParamsFor(route, currentPathname, routeData, location.state);
    if (params === undefined) return undefined;
    return deriveRibbonModel(
      {
        route,
        params,
        studentCourses: studentNavigation?.studentCourses,
        activeAttemptId: studentNavigation?.activeAttemptId,
        activeAttemptCourseInstanceId: studentNavigation?.activeAttemptCourseInstanceId,
        latestFeedbackAttemptId: studentNavigation?.latestFeedbackAttemptId,
        latestFeedbackCourseInstanceId: studentNavigation?.latestFeedbackCourseInstanceId,
      },
      { userRole: state.session.account.userRole },
      ribbonLabelsFor(routeData, publishedLabels),
      publishedNavigation,
    );
  }

  return (
    <ApplicationShell
      pathname={pathname}
      historyState={() => location.state}
      ribbonModel={ribbonModel}
      content={(currentPathname) => (
        <RouteContent pathname={currentPathname}>{props.children}</RouteContent>
      )}
    />
  );
}
