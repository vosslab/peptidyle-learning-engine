// app_ribbon.tsx - fixed-geometry, route-owned application Ribbon presentation.

import {
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  For,
  onCleanup,
  onSettled,
  Show,
  type Accessor,
} from "solid-js";
import type { JSX } from "@solidjs/web";

import "./app_ribbon.css";
import "./ribbon_surfaces.css";
import "./ribbon_tier_one.css";
import "./ribbon_tier_two.css";
import "./app_ribbon_density.css";
import "./ribbon_content_surface.css";

import type {
  RibbonActionDescriptor,
  RibbonContextControlModel,
  RibbonControlModel,
  RibbonModel,
  RibbonTaskAreaModel,
} from "./ribbon_contract";
import type { RibbonDestinationId, RibbonStudentCourseId } from "./ribbon_catalog";
import {
  ribbonGlyphForContext,
  ribbonGlyphForDestination,
  type RibbonGlyphId,
} from "./ribbon_icons";
import { RibbonIcon } from "./ribbon_icon";
import {
  createRibbonPendingNavigation,
  type RibbonPendingNavigation,
} from "./ribbon_pending_navigation";
import {
  RibbonSelectedTabVisibilityController,
  type RibbonRowScrollport,
} from "./ribbon_selected_tab_visibility";
import type { DisplayMode } from "../../generated/api/DisplayMode";
import { DisplayModeToggle } from "../appearance/display_mode_toggle";

export interface AppRibbonProps {
  /** The complete synchronous presentation model; shell ownership stays outside this component. */
  readonly model: RibbonModel;
  readonly onNavigate?: (href: string, state: unknown) => void;
  /** Shell-owned navigation progress; absent in static and SSR presentation. */
  readonly routingInFlight?: Accessor<boolean>;
  /** User motion preference injected by the future shell; absent means ordinary motion. */
  readonly reducedMotion?: Accessor<boolean>;
  /** Optional selected-avatar presentation; the shared control falls back to the generic user glyph. */
  readonly renderProfileAvatar?: () => JSX.Element;
  /** Application-owned appearance input; omitted by standalone Ribbon fixtures. */
  readonly displayMode?: DisplayMode;
  readonly displayModeBusy?: boolean;
  readonly onSwitchDisplayMode?: () => void;
}

/** Public account endcap with the same visual geometry as the signed-in Profile control. */
export function SignedOutRibbonAvatar(): JSX.Element {
  return (
    <span
      class="ple-app-ribbon__profile"
      role="img"
      aria-label="Not signed in"
      title="Not signed in"
    >
      <RibbonIcon glyph={ribbonGlyphForContext("profile")} />
    </span>
  );
}

function visibleControl<Id extends RibbonDestinationId | RibbonStudentCourseId>(
  control: RibbonControlModel<Id>,
): control is RibbonControlModel<Id> & { href: string } {
  return control.availability === "Available" && control.href !== undefined;
}

function glyphForControl(control: RibbonControlModel): RibbonGlyphId | undefined {
  if (!control.iconBearing || control.id.startsWith("studentCourse:")) return undefined;
  return ribbonGlyphForDestination(control.id as RibbonDestinationId);
}

function visibleAccountControl(
  control: RibbonContextControlModel,
): control is RibbonContextControlModel & { href: string } {
  return control.availability === "Available" && control.href !== undefined;
}

function isUnmodifiedPrimaryActivation(event: MouseEvent): boolean {
  return (
    event.button === 0 &&
    !event.defaultPrevented &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey
  );
}

function RibbonLink(props: {
  readonly control: RibbonControlModel;
  readonly pendingNavigation: RibbonPendingNavigation;
  readonly onNavigate?: AppRibbonProps["onNavigate"];
}): JSX.Element {
  // The closed map supplies a glyph only after the presentation model has
  // explicitly declared that this particular control earns one. This keeps a
  // model revision from acquiring a plausible-but-undeclared visual meaning.
  const glyph = (): RibbonGlyphId | undefined => glyphForControl(props.control);
  const iconOnlySafe = (): boolean =>
    props.control.iconBearing && props.control.iconOnlySafe && glyph() !== undefined;
  const pending = (): boolean =>
    props.control.href !== undefined && props.pendingNavigation.isPending(props.control.href);
  return (
    <a
      class={`ple-app-ribbon__link ple-app-ribbon__link--${props.control.presentation}`}
      href={props.control.href ?? ""}
      aria-current={props.control.selected ? "page" : "false"}
      aria-busy={pending() ? "true" : undefined}
      aria-label={iconOnlySafe() ? props.control.label : undefined}
      title={iconOnlySafe() ? props.control.label : undefined}
      data-ribbon-control={props.control.id}
      data-ribbon-control-id={props.control.id}
      data-ribbon-presentation={props.control.presentation}
      data-ribbon-icon-only-safe={iconOnlySafe() ? "true" : undefined}
      data-ribbon-pending={pending() ? "true" : undefined}
      onClick={(event) => {
        if (props.control.href !== undefined && isUnmodifiedPrimaryActivation(event)) {
          props.pendingNavigation.activate(props.control.href);
          if (props.control.state !== undefined && props.onNavigate !== undefined) {
            event.preventDefault();
            props.onNavigate(props.control.href, props.control.state);
          }
        }
      }}
    >
      <Show when={glyph()}>{(id) => <RibbonIcon glyph={id()} />}</Show>
      <span class="ple-app-ribbon__control-label" data-ribbon-label={props.control.label}>
        {props.control.label}
      </span>
    </a>
  );
}

function UnavailableRibbonChoice(props: { readonly control: RibbonControlModel }): JSX.Element {
  const glyph = (): RibbonGlyphId | undefined => glyphForControl(props.control);
  const status = (): string => {
    if (props.control.availability === "Checking") return "Checking availability";
    return "Unavailable";
  };
  return (
    <span
      class={`ple-app-ribbon__link ple-app-ribbon__link--${props.control.presentation} ple-app-ribbon__link--unavailable`}
      aria-disabled="true"
      data-ribbon-control={props.control.id}
      data-ribbon-control-id={props.control.id}
      data-ribbon-presentation={props.control.presentation}
      data-ribbon-availability="unavailable"
    >
      <Show when={glyph()}>{(id) => <RibbonIcon glyph={id()} />}</Show>
      <span class="ple-app-ribbon__control-label" data-ribbon-label={props.control.label}>
        {props.control.label}
      </span>
      <span class="sr-only">{status()}</span>
    </span>
  );
}

function emitRibbonAction(event: MouseEvent, action: RibbonActionDescriptor): void {
  const target = event.currentTarget as HTMLButtonElement;
  target.dispatchEvent(
    new CustomEvent("ple-ribbon-action", {
      bubbles: true,
      composed: true,
      detail: { id: action.id, kind: action.kind },
    }),
  );
}

interface RibbonOverflowCueState {
  readonly atEnd: Accessor<boolean>;
  readonly atStart: Accessor<boolean>;
  /** Changes for observed layout mutations/resizes, including cue-stable resizes. */
  readonly geometryRevision: Accessor<number>;
  readonly setRow: (element: HTMLElement) => void;
  readonly scroll: (direction: -1 | 1) => void;
}

/**
 * Each permanent Ribbon row owns its overflow affordance. The state observes
 * only the row's own layout and scroll position, so neither route content nor
 * model data can change its geometry.
 */
function createRibbonOverflowCueState(): RibbonOverflowCueState {
  const [row, setRow] = createSignal<HTMLElement>();
  const [atStart, setAtStart] = createSignal(false);
  const [atEnd, setAtEnd] = createSignal(false);
  const [geometryRevision, setGeometryRevision] = createSignal(0);
  let previousGeometry: string | undefined;

  function updateOverflowCue(geometryChanged = false): void {
    const element = row();
    if (element === undefined) return;
    const overflows = element.scrollWidth > element.clientWidth;
    setAtStart(overflows && element.scrollLeft > 0);
    setAtEnd(overflows && element.scrollLeft + element.clientWidth < element.scrollWidth);
    const geometry = `${element.clientWidth}:${element.scrollWidth}:${element.clientHeight}`;
    if (geometryChanged && geometry !== previousGeometry) {
      previousGeometry = geometry;
      setGeometryRevision((current) => current + 1);
    }
  }

  createEffect(row, (element) => {
    if (element === undefined) return;
    const observer = new ResizeObserver(() => updateOverflowCue(true));
    const contentObserver = new MutationObserver(() => updateOverflowCue(true));
    // Browser text preferences can arrive as a root style/class change before
    // a row-local resize notification. Observe only that presentation seam so
    // selected controls are reconsidered after a real text-scale geometry
    // change, never after a user's ordinary horizontal scroll.
    const rootObserver = new MutationObserver(() => updateOverflowCue(true));
    observer.observe(element);
    contentObserver.observe(element, { childList: true, characterData: true, subtree: true });
    rootObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style"],
    });
    const onScroll = (): void => updateOverflowCue();
    element.addEventListener("scroll", onScroll, { passive: true });
    queueMicrotask(() => updateOverflowCue(true));
    return (): void => {
      observer.disconnect();
      contentObserver.disconnect();
      rootObserver.disconnect();
      element.removeEventListener("scroll", onScroll);
    };
  });

  function scroll(direction: -1 | 1): void {
    const element = row();
    if (element === undefined) return;
    // Advance one readable viewport with overlap so the next choices retain
    // context. Ordinary scrolling never changes the selected destination.
    const inset = Number.parseFloat(getComputedStyle(element).scrollPaddingInlineStart) || 0;
    element.scrollBy({
      left: direction * Math.max(1, element.clientWidth - 2 * inset),
      behavior: "instant",
    });
  }

  return { atEnd, atStart, geometryRevision, setRow, scroll };
}

function RibbonOverflowCues(props: {
  readonly state: RibbonOverflowCueState;
  readonly label: string;
}): JSX.Element {
  return (
    <>
      <button
        type="button"
        class="ple-app-ribbon__overflow-cue ple-app-ribbon__overflow-cue--start"
        aria-label={`Scroll ${props.label} backward`}
        disabled={!props.state.atStart()}
        onClick={() => props.state.scroll(-1)}
        data-ribbon-overflow-cue="start"
        data-ribbon-overflow-active={props.state.atStart() ? "true" : undefined}
      />
      <button
        type="button"
        class="ple-app-ribbon__overflow-cue ple-app-ribbon__overflow-cue--end"
        aria-label={`Scroll ${props.label} forward`}
        disabled={!props.state.atEnd()}
        onClick={() => props.state.scroll(1)}
        data-ribbon-overflow-cue="end"
        data-ribbon-overflow-active={props.state.atEnd() ? "true" : undefined}
      />
    </>
  );
}

function TaskArea(props: {
  readonly area: RibbonTaskAreaModel;
  readonly pendingNavigation: RibbonPendingNavigation;
  readonly onNavigate?: AppRibbonProps["onNavigate"];
  readonly showUnavailable: boolean;
}): JSX.Element {
  const controls = (): ReadonlyArray<RibbonControlModel> =>
    props.showUnavailable ? props.area.controls : props.area.controls.filter(visibleControl);
  return (
    <Show when={controls().length > 0}>
      <span class="ple-app-ribbon__task-area" data-ribbon-task-area={props.area.id}>
        <For each={controls()}>
          {(control) =>
            visibleControl(control) ? (
              <RibbonLink
                control={control}
                pendingNavigation={props.pendingNavigation}
                onNavigate={props.onNavigate}
              />
            ) : (
              <UnavailableRibbonChoice control={control} />
            )
          }
        </For>
      </span>
    </Show>
  );
}

function isRequiredTaskArea(area: RibbonTaskAreaModel): boolean {
  return (
    area.id === "instructorCourses" ||
    area.id === "instructorQuestions" ||
    area.id === "instructorAssessments" ||
    area.id === "studentCourses" ||
    area.id === "studentCoursework" ||
    area.id === "studentGrades"
  );
}

/**
 * A model-only Ribbon with narrow local interaction state. Derivation, labels,
 * admission, and data ownership stay external; this component owns only
 * pending feedback and selected-Tab presentation behavior.
 */
export function AppRibbon(props: AppRibbonProps): JSX.Element {
  const routingInFlight = (): boolean => props.routingInFlight?.() ?? false;
  const reducedMotion = (): boolean => props.reducedMotion?.() ?? false;
  const pendingNavigation = createRibbonPendingNavigation({ routingInFlight });
  const selectedTabVisibility = new RibbonSelectedTabVisibilityController();
  const selectedTaskVisibility = new RibbonSelectedTabVisibilityController();
  const tabScrollport: { current: HTMLElement | undefined } = { current: undefined };
  const taskScrollport: { current: HTMLElement | undefined } = { current: undefined };
  const topOverflow = createRibbonOverflowCueState();
  const taskOverflow = createRibbonOverflowCueState();
  let observationVersion = 0;
  let taskObservationVersion = 0;
  let disposed = false;
  const [profileMenuOpen, setProfileMenuOpen] = createSignal(false);
  const profileMenuId = `ple-profile-menu-${createUniqueId()}`;
  let topRow: HTMLElement | undefined;
  let tabRow: HTMLElement | undefined;
  onSettled(() => {
    if (taskScrollport.current !== undefined) taskOverflow.setRow(taskScrollport.current);
    const query = window.matchMedia("(max-width: 40rem)");
    const update = (): void => {
      const row = query.matches ? tabRow : topRow;
      if (row === undefined) return;
      tabScrollport.current = row;
      topOverflow.setRow(row);
    };
    update();
    query.addEventListener("change", update);
    return (): void => query.removeEventListener("change", update);
  });
  let profileTrigger: HTMLButtonElement | undefined;
  let profileMenu: HTMLDivElement | undefined;
  let profileKeyboardEntry: "first" | "last" | undefined;
  const visibleTabs = (): ReadonlyArray<RibbonControlModel & { href: string }> =>
    props.model.tabs.filter(visibleControl);
  const selectedTab = createMemo(() => visibleTabs().find((control) => control.selected));
  const selectedTask = createMemo(() =>
    props.model.taskAreas
      .flatMap((area) => area.controls)
      .filter(visibleControl)
      .find((control) => control.selected),
  );
  const profileLink = createMemo(() =>
    props.model.context.accountControls.find(visibleAccountControl),
  );

  function menuItems(): ReadonlyArray<HTMLElement> {
    return [...(profileMenu?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
  }

  function focusProfileMenuItem(entry: "first" | "last"): void {
    const items = menuItems();
    (entry === "first" ? items[0] : items[items.length - 1])?.focus();
  }

  function closeProfileMenu(restoreFocus = false): void {
    if (restoreFocus) profileTrigger?.focus();
    profileMenu?.hidePopover();
  }

  function handleProfileTriggerClick(event: MouseEvent): void {
    if (profileMenu?.matches(":popover-open")) return;
    if (event.detail === 0) profileKeyboardEntry ??= "first";
    // Pointer activation does not focus buttons in every browser.
    profileTrigger?.focus({ preventScroll: true });
  }

  function handleProfileMenuToggle(event: ToggleEvent): void {
    const open = event.newState === "open";
    setProfileMenuOpen(open);
    if (open && profileKeyboardEntry !== undefined) focusProfileMenuItem(profileKeyboardEntry);
    profileKeyboardEntry = undefined;
  }

  function handleProfileTriggerKeyDown(event: KeyboardEvent): void {
    if (event.key === "Tab") {
      closeProfileMenu();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const entry = event.key === "ArrowDown" ? "first" : "last";
    if (profileMenu?.matches(":popover-open")) {
      focusProfileMenuItem(entry);
      return;
    }
    profileKeyboardEntry = entry;
    profileTrigger?.click();
  }

  function handleProfileMenuKeyDown(event: KeyboardEvent): void {
    if (event.key === "Tab") {
      // Start sequential navigation from the trigger after hiding the items.
      closeProfileMenu(true);
      return;
    }
    if (
      event.key === "ArrowDown" ||
      event.key === "ArrowUp" ||
      event.key === "Home" ||
      event.key === "End"
    ) {
      event.preventDefault();
      const items = menuItems();
      if (items.length === 0) return;
      const currentIndex = items.findIndex((item) => item === document.activeElement);
      const nextIndex =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? items.length - 1
            : event.key === "ArrowDown"
              ? (currentIndex + 1 + items.length) % items.length
              : (currentIndex - 1 + items.length) % items.length;
      items[nextIndex]?.focus();
    }
  }

  function handleProfileFocusOut(event: FocusEvent): void {
    const target = event.relatedTarget;
    if (!(target instanceof Node)) return;
    if (profileTrigger?.contains(target) || profileMenu?.contains(target)) return;
    closeProfileMenu();
  }

  function cueSafeViewport(
    scrollport: HTMLElement | undefined,
    explicitCueSafeScroll = false,
  ): RibbonRowScrollport | undefined {
    if (scrollport === undefined) return undefined;
    return {
      getBoundingClientRect: (): { readonly left: number; readonly right: number } => {
        const bounds = scrollport.getBoundingClientRect();
        const style = getComputedStyle(scrollport);
        const overflows = scrollport.scrollWidth > scrollport.clientWidth;
        const startInset = overflows ? Number.parseFloat(style.scrollPaddingInlineStart) || 0 : 0;
        const endInset = overflows ? Number.parseFloat(style.scrollPaddingInlineEnd) || 0 : 0;
        return { left: bounds.left + startInset, right: bounds.right - endInset };
      },
      ...(explicitCueSafeScroll
        ? { scrollBy: (options: ScrollToOptions): void => scrollport.scrollBy(options) }
        : {}),
    };
  }

  // Solid writes the keyed Tab DOM before this queued observation runs. A new
  // model revision invalidates its predecessor, so a rapid Tab change cannot
  // reveal a stale destination after the current selection has moved on.
  createEffect(
    () => [selectedTab()?.id, topOverflow.geometryRevision()] as const,
    ([selectedKey]) => {
      const version = ++observationVersion;
      queueMicrotask(() => {
        if (disposed || version !== observationVersion || selectedTab()?.id !== selectedKey) {
          return;
        }
        const tab = [
          ...(tabScrollport.current?.querySelectorAll("[data-ribbon-control]") ?? []),
        ].find((element) => element.getAttribute("data-ribbon-control") === selectedKey);
        const scrollport = tabScrollport.current;
        selectedTabVisibility.observe(
          selectedKey,
          tab instanceof HTMLAnchorElement ? tab : undefined,
          cueSafeViewport(scrollport, true),
          reducedMotion,
        );
      });
      return (): void => {
        if (version === observationVersion) observationVersion += 1;
      };
    },
  );

  // Task selection receives the same cue-safe reveal guarantee as Tabs. The
  // overflow revision is intentionally observed so a 200% text setting or a
  // viewport resize can reveal a now-clipped selected task without changing
  // model state or any Ribbon box geometry.
  createEffect(
    () => [selectedTask()?.id, taskOverflow.geometryRevision()] as const,
    ([selectedKey]) => {
      const version = ++taskObservationVersion;
      queueMicrotask(() => {
        if (disposed || version !== taskObservationVersion || selectedTask()?.id !== selectedKey) {
          return;
        }
        const task = [
          ...(taskScrollport.current?.querySelectorAll("[data-ribbon-control]") ?? []),
        ].find((element) => element.getAttribute("data-ribbon-control") === selectedKey);
        selectedTaskVisibility.observe(
          selectedKey,
          task instanceof HTMLAnchorElement ? task : undefined,
          cueSafeViewport(taskScrollport.current, true),
          reducedMotion,
        );
      });
      return (): void => {
        if (version === taskObservationVersion) taskObservationVersion += 1;
      };
    },
  );

  onCleanup(() => {
    disposed = true;
    observationVersion += 1;
    taskObservationVersion += 1;
    tabScrollport.current = undefined;
    taskScrollport.current = undefined;
  });

  return (
    <section
      class="ple-app-ribbon"
      aria-label="PLE application Ribbon"
      data-ribbon-user-role={props.model.context.productLabel.toLowerCase()}
      data-ribbon-scope={props.model.scope}
    >
      <section class="ple-app-ribbon__row-frame" data-ribbon-row-frame="top">
        <section
          class="ple-app-ribbon__row ple-app-ribbon__top-bar"
          aria-label="Ribbon navigation"
          data-ribbon-row="top"
          ref={(element) => {
            topRow = element;
          }}
        >
          <div class="ple-app-ribbon__context-identity">
            <a class="ple-app-ribbon__brand" href="/" aria-label="Peptidyle home">
              <span class="ple-app-ribbon__brand-mark" aria-hidden="true">
                P
              </span>
              <span class="ple-app-ribbon__brand-word">Peptidyle</span>
            </a>
            <span
              class="ple-app-ribbon__user-role"
              data-user-role={props.model.context.productLabel.toLowerCase()}
            >
              {props.model.context.productLabel}
            </span>
          </div>
          <div class="ple-app-ribbon__tabs-frame">
            <nav
              class="ple-app-ribbon__tabs"
              aria-label="Ribbon tabs"
              ref={(element) => {
                tabRow = element;
              }}
            >
              <For each={visibleTabs()}>
                {(control) => (
                  <RibbonLink
                    control={control}
                    pendingNavigation={pendingNavigation}
                    onNavigate={props.onNavigate}
                  />
                )}
              </For>
            </nav>
            <RibbonOverflowCues state={topOverflow} label="Ribbon tabs" />
          </div>
        </section>
        <RibbonOverflowCues state={topOverflow} label="Ribbon tabs" />
      </section>
      <span class="ple-app-ribbon__profile-endcap">
        <Show when={props.displayMode !== undefined && props.onSwitchDisplayMode !== undefined}>
          <DisplayModeToggle
            mode={props.displayMode!}
            disabled={props.displayModeBusy ?? false}
            onSwitch={props.onSwitchDisplayMode!}
          />
        </Show>
        <button
          class="ple-app-ribbon__profile"
          type="button"
          aria-label="Profile"
          title="Profile"
          aria-haspopup="menu"
          aria-expanded={profileMenuOpen() ? "true" : "false"}
          aria-controls={profileMenuId}
          commandfor={profileMenuId}
          command="toggle-popover"
          data-ribbon-context-control="profile"
          data-ribbon-profile-avatar={
            props.renderProfileAvatar === undefined ? "generic" : "selected"
          }
          ref={(element): void => {
            profileTrigger = element;
          }}
          onClick={handleProfileTriggerClick}
          onFocusOut={handleProfileFocusOut}
          onKeyDown={handleProfileTriggerKeyDown}
        >
          {props.renderProfileAvatar?.() ?? <RibbonIcon glyph={ribbonGlyphForContext("profile")} />}
        </button>
        <div
          id={profileMenuId}
          popover="auto"
          class="ple-app-ribbon__profile-menu"
          role="menu"
          aria-label="Profile menu"
          ref={(element): void => {
            profileMenu = element;
          }}
          onToggle={handleProfileMenuToggle}
          onFocusOut={handleProfileFocusOut}
          onKeyDown={handleProfileMenuKeyDown}
        >
          <Show when={profileLink()}>
            {(control) => (
              <a
                class="ple-app-ribbon__profile-menu-item"
                role="menuitem"
                tabindex={-1}
                href={control().href}
                onClick={() => closeProfileMenu(true)}
              >
                {control().label}
              </a>
            )}
          </Show>
          <button
            class="ple-app-ribbon__profile-menu-item"
            type="button"
            role="menuitem"
            tabindex={-1}
            data-ribbon-action={props.model.context.signOutAction.id}
            onClick={(event) => {
              closeProfileMenu(true);
              emitRibbonAction(event, props.model.context.signOutAction);
            }}
          >
            <RibbonIcon glyph={ribbonGlyphForContext("signOut")} />
            {props.model.context.signOutAction.label}
          </button>
        </div>
      </span>
      {/* taskAreasFor derives task areas from route topology, not admission state;
          server authorization remains the trusted layer (ASVS 8.3.1). */}
      <section class="ple-app-ribbon__row-frame" data-ribbon-row-frame="tasks">
        <nav
          class="ple-app-ribbon__row ple-app-ribbon__tasks"
          aria-label="Ribbon tasks"
          data-ribbon-row="tasks"
          ref={(element): void => {
            taskScrollport.current = element;
          }}
        >
          <For each={props.model.taskAreas}>
            {(area) => (
              <TaskArea
                area={area}
                pendingNavigation={pendingNavigation}
                onNavigate={props.onNavigate}
                showUnavailable={isRequiredTaskArea(area)}
              />
            )}
          </For>
        </nav>
        <RibbonOverflowCues state={taskOverflow} label="Ribbon sections" />
      </section>
    </section>
  );
}
