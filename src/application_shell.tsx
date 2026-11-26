// application_shell.tsx - production-owned persistent Ribbon and content boundary.

import { useNavigate } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import {
  createEffect,
  createMemo,
  createSignal,
  Errored,
  For,
  latest,
  Show,
  type Accessor,
} from "solid-js";

import { useApplicationApi } from "./api/application_api";
import { useSessionBootstrap } from "./auth/session_context";
import { PageFrame } from "./components/page_frame/page_frame";
import type { CourseThemeRouteData } from "./appearance/theme_context";
import { AppearanceOwner } from "./appearance/appearance_owner";
import { useAppearance } from "./appearance/appearance_context";
import { AvatarVisual } from "./features/profile_avatar/provided_avatar_picker";
import { RibbonAccountAvatar } from "./features/profile_avatar/ribbon_account_avatar";
import { AppRibbon, SignedOutRibbonAvatar } from "./ribbon/app_ribbon";
import { routeContractForPathname } from "./route_contract";
import type {
  RibbonBreadcrumbModel,
  RibbonContextLabels,
  RibbonContextNavigation,
  RibbonModel,
} from "./ribbon/ribbon_contract";
import {
  loadStudentRibbonNavigation,
  type StudentRibbonNavigation,
} from "./ribbon/student_ribbon_navigation";
import {
  RouteScopeProvider,
  useRouteScopeLabels,
  useRouteScopeNavigation,
  useRouteScopeData,
} from "./ribbon/route_scope_context";

export interface ApplicationShellProps {
  readonly pathname: Accessor<string>;
  readonly historyState?: Accessor<unknown>;
  readonly ribbonModel: (
    routeData: CourseThemeRouteData | undefined,
    publishedLabels: RibbonContextLabels,
    studentNavigation: StudentRibbonNavigation | undefined,
    publishedNavigation: RibbonContextNavigation,
  ) => RibbonModel | undefined;
  readonly content: (pathname: string) => JSX.Element;
}

function isRibbonSignOutAction(
  value: unknown,
): value is { readonly id: "signOut"; readonly kind: "action" } {
  if (value === null || typeof value !== "object" || !("id" in value) || !("kind" in value)) {
    return false;
  }
  return value.id === "signOut" && value.kind === "action";
}

function courseBreadcrumbNeedsCompactLabel(nav: HTMLElement): boolean {
  const list = nav.querySelector("ol");
  const visibleLabel = nav.querySelector("[data-course-breadcrumb-visible]");
  const measuredLabel = nav.querySelector("[data-course-breadcrumb-measure]");
  if (
    !(list instanceof HTMLOListElement) ||
    !(visibleLabel instanceof HTMLElement) ||
    !(measuredLabel instanceof HTMLElement)
  ) {
    return false;
  }
  const fullTrailWidth =
    list.getBoundingClientRect().width +
    measuredLabel.getBoundingClientRect().width -
    visibleLabel.getBoundingClientRect().width;
  return fullTrailWidth > nav.clientWidth;
}

interface ContentErrorProps {
  readonly reset: () => void;
}

function AppearanceRibbon(props: {
  readonly model: RibbonModel;
  readonly renderProfileAvatar: () => JSX.Element;
  readonly onNavigate: (href: string, state: unknown) => void;
}): JSX.Element {
  const appearance = useAppearance();
  const switchDisplayMode = (): void => {
    const next = appearance.appearance().mode === "light" ? "dark" : "light";
    void appearance.updateDisplayModePreference(next).catch(() => undefined);
  };
  return (
    <AppRibbon
      model={props.model}
      onNavigate={props.onNavigate}
      displayMode={appearance.appearance().mode}
      displayModeBusy={appearance.busy()}
      onSwitchDisplayMode={switchDisplayMode}
      renderProfileAvatar={props.renderProfileAvatar}
    />
  );
}

/** Holds authenticated Course chrome until its authoritative appearance is ready to paint. */
function AppearanceReadyShell(props: { readonly children: JSX.Element }): JSX.Element {
  const appearance = useAppearance();
  return (
    <Show
      when={appearance.initialAppearanceReady()}
      fallback={
        <span class="sr-only" role="status" aria-live="polite" aria-busy="true">
          Preparing your learning space
        </span>
      }
    >
      {props.children}
    </Show>
  );
}

function BreadcrumbPrelude(props: { readonly model: RibbonModel | undefined }): JSX.Element {
  const breadcrumbs = (): ReadonlyArray<RibbonBreadcrumbModel> => props.model?.breadcrumbs ?? [];
  const [trail, setTrail] = createSignal<HTMLElement>();
  const [compactCourse, setCompactCourse] = createSignal(false);
  const location = createMemo(() =>
    JSON.stringify(
      breadcrumbs().map(({ label, compactLabel, href, current }) => [
        label,
        compactLabel,
        href,
        current,
      ]),
    ),
  );
  let focusRevision = 0;
  createEffect(
    () => [trail(), location()] as const,
    ([element, currentLocation]) => {
      if (element === undefined) return;
      const observer = new ResizeObserver(() => {
        setCompactCourse(courseBreadcrumbNeedsCompactLabel(element));
        if (!element.contains(document.activeElement)) element.scrollLeft = 0;
      });
      observer.observe(element);
      const list = element.querySelector("ol");
      if (list !== null) observer.observe(list);
      const measuredLabel = element.querySelector("[data-course-breadcrumb-measure]");
      if (measuredLabel instanceof HTMLElement) observer.observe(measuredLabel);

      const focusVersion = focusRevision;
      let cancelled = false;
      // Keep the recognizable Home/Course prefix visible while links have no focus.
      if (currentLocation !== "[]") {
        queueMicrotask(() => {
          if (!cancelled && focusVersion === focusRevision && trail() === element) {
            element.scrollLeft = 0;
          }
        });
      }
      return (): void => {
        cancelled = true;
        observer.disconnect();
      };
    },
  );
  return (
    <Show when={props.model !== undefined}>
      <div
        class="ple-shell__breadcrumb-prelude"
        aria-live="polite"
        data-user-role={props.model?.context.productLabel.toLowerCase()}
      >
        <Show
          when={breadcrumbs().length > 0}
          fallback={<span class="sr-only">Loading location</span>}
        >
          <nav
            aria-label="Breadcrumb"
            ref={setTrail}
            onFocusIn={(event) => {
              if (!(event.target instanceof HTMLAnchorElement)) return;
              focusRevision += 1;
              const viewport = event.currentTarget.getBoundingClientRect();
              const link = event.target.getBoundingClientRect();
              const delta =
                link.left < viewport.left
                  ? link.left - viewport.left
                  : link.right > viewport.right
                    ? link.right - viewport.right
                    : 0;
              event.currentTarget.scrollLeft += delta;
            }}
          >
            <ol>
              <For each={breadcrumbs()}>
                {(breadcrumb) => {
                  const hasCompactLabel = breadcrumb.compactLabel !== undefined;
                  return (
                    <li>
                      <a
                        href={breadcrumb.href}
                        state={JSON.stringify(breadcrumb.state)}
                        aria-current={breadcrumb.current ? "page" : "false"}
                      >
                        <span data-course-breadcrumb-visible={hasCompactLabel ? "true" : undefined}>
                          {hasCompactLabel && compactCourse()
                            ? breadcrumb.compactLabel
                            : breadcrumb.label}
                        </span>
                      </a>
                      <Show when={hasCompactLabel}>
                        <span
                          aria-hidden="true"
                          class="ple-shell__breadcrumb-measure"
                          data-course-breadcrumb-measure
                        >
                          {breadcrumb.label}
                        </span>
                      </Show>
                    </li>
                  );
                }}
              </For>
            </ol>
          </nav>
        </Show>
      </div>
    </Show>
  );
}

function ContentError(props: ContentErrorProps): JSX.Element {
  return (
    <div role="alert">
      <PageFrame
        routeSurface="contentError"
        actions={
          <>
            <button class="primary-action" type="button" onClick={props.reset}>
              Try this page again
            </button>
            <a class="quiet-link" href="/">
              Return to courses
            </a>
          </>
        }
      >
        <p>The current page could not load. Your navigation and active Attempt remain available.</p>
      </PageFrame>
    </div>
  );
}

/**
 * The stable application composition. App supplies the only production Ribbon
 * model source; structural evidence may supply an explicit fixture source
 * without changing route admission, authorization, or the capability registry.
 */
export function ApplicationShell(props: ApplicationShellProps): JSX.Element {
  const navigate = useNavigate();
  const session = useSessionBootstrap();
  const [signOutBusy, setSignOutBusy] = createSignal(false);
  const [signOutError, setSignOutError] = createSignal("");
  let mainContent: HTMLElement | undefined;

  function focusMainContent(): void {
    mainContent?.focus();
  }

  async function signOut(): Promise<void> {
    setSignOutBusy(true);
    setSignOutError("");
    const confirmed = await session.signOut();
    setSignOutBusy(false);
    if (confirmed) {
      navigate("/sign-in");
      return;
    }
    setSignOutError("Sign-out could not be confirmed. Your session is still open; please retry.");
  }

  function handleRibbonAction(event: Event): void {
    if (!(event instanceof CustomEvent)) return;
    if (!isRibbonSignOutAction(event.detail) || signOutBusy()) return;
    void signOut();
  }

  createEffect(props.pathname, () => queueMicrotask(focusMainContent), { defer: true });

  function ShellInterior(): JSX.Element {
    const applicationApi = useApplicationApi();
    // Read route scope data from a memo owned by the persistent shell. Calling
    // the hook at component construction would capture its initial (often
    // unresolved) value and prevent later cache resolution from reaching the
    // Ribbon model.
    const routeData = useRouteScopeData();
    const publishedLabels = useRouteScopeLabels();
    const publishedNavigation = useRouteScopeNavigation();
    const studentNavigationPath = createMemo(() => {
      const identity = session.state();
      if (identity.kind !== "authenticated" || identity.session.account.userRole !== "student") {
        return undefined;
      }
      const route = routeContractForPathname(props.pathname());
      if (
        route?.requiredUserRoles.includes("student") !== true ||
        !["coursework", "grades", "courses"].includes(route.ribbon.tierOneArea)
      ) {
        return undefined;
      }
      return props.pathname();
    });
    const studentNavigationLookup = createMemo<StudentRibbonNavigation | undefined>(
      () =>
        studentNavigationPath() === undefined
          ? undefined
          : loadStudentRibbonNavigation(applicationApi.client).catch(() => undefined),
      { loadingValue: undefined },
    );
    const ribbonModel = createMemo(() =>
      props.ribbonModel(
        routeData(),
        publishedLabels(),
        studentNavigationPath() === undefined ? undefined : latest(studentNavigationLookup),
        publishedNavigation(),
      ),
    );
    const currentBreadcrumbLabel = createMemo(() => {
      const breadcrumbs = ribbonModel()?.breadcrumbs;
      return breadcrumbs?.[breadcrumbs.length - 1]?.label ?? "Learning content";
    });
    function ContentRegion(): JSX.Element {
      return (
        <main class="shell" aria-label={currentBreadcrumbLabel()}>
          <BreadcrumbPrelude model={ribbonModel()} />
          <section
            id="main-content"
            tabindex="-1"
            ref={(element: HTMLElement) => {
              mainContent = element;
            }}
          >
            <Show when={props.pathname()} keyed>
              {(currentPathname) => (
                <Errored fallback={(_error, reset) => <ContentError reset={reset} />}>
                  <div data-current-path={currentPathname}>{props.content(currentPathname)}</div>
                </Errored>
              )}
            </Show>
          </section>
        </main>
      );
    }

    return (
      <AppearanceOwner>
        <AppearanceReadyShell>
          <a
            class="skip-link"
            href="#main-content"
            aria-current="false"
            onClick={(event) => {
              // Keep the current Attempt's history state when moving focus within a page.
              event.preventDefault();
              focusMainContent();
            }}
          >
            Skip to learning content
          </a>
          <span class="sr-only" role="status" aria-live="polite">
            {signOutError()}
          </span>
          <div
            class={["ple-shell-frame", { "ple-ribbon-shell-grid": ribbonModel() !== undefined }]}
            data-ribbon-user-role={ribbonModel()?.context.productLabel.toLowerCase()}
          >
            <Show
              when={ribbonModel()}
              fallback={
                <header class="site-header">
                  <a class="brand" href="/" aria-label="Peptidyle home">
                    <span class="brand-mark" aria-hidden="true">
                      P
                    </span>
                    <span>Peptidyle</span>
                  </a>
                  <Show
                    when={session.state().kind === "authenticated"}
                    fallback={<SignedOutRibbonAvatar />}
                  >
                    <a
                      class="ple-app-ribbon__profile"
                      href="/profile"
                      aria-label="Profile"
                      title="Profile"
                    >
                      <RibbonAccountAvatar
                        client={applicationApi.client}
                        renderProvidedAvatar={(providedAvatarId) => (
                          <AvatarVisual avatarId={providedAvatarId} decorative size={24} />
                        )}
                      />
                    </a>
                  </Show>
                </header>
              }
            >
              {(model) => (
                <div
                  ref={(element) =>
                    element.addEventListener("ple-ribbon-action", handleRibbonAction)
                  }
                >
                  <AppearanceRibbon
                    model={model()}
                    onNavigate={(href, state) => navigate(href, { state })}
                    renderProfileAvatar={(): JSX.Element => (
                      <RibbonAccountAvatar
                        client={applicationApi.client}
                        renderProvidedAvatar={(providedAvatarId) => (
                          <AvatarVisual avatarId={providedAvatarId} decorative size={24} />
                        )}
                      />
                    )}
                  />
                </div>
              )}
            </Show>
            <ContentRegion />
          </div>
        </AppearanceReadyShell>
      </AppearanceOwner>
    );
  }

  return (
    <RouteScopeProvider
      pathname={props.pathname}
      historyState={props.historyState}
      sessionBoundary={session.state}
    >
      <ShellInterior />
    </RouteScopeProvider>
  );
}
