// route_access_boundary.tsx - fail-closed role boundary for executable product routes.

import { useLocation } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { createMemo, onSettled, Show, type Component } from "solid-js";

import { useSessionBootstrap } from "./auth/session_context";
import { PageFrame } from "./components/page_frame/page_frame";
import {
  userRoleMayAccessRoute,
  routeContractForPathname,
  type RouteContract,
} from "./route_contract";

interface RouteAccessDeniedProps {
  readonly route: RouteContract;
}

function RouteAccessDenied(props: RouteAccessDeniedProps): JSX.Element {
  onSettled(() => {
    document.getElementById("main-content")?.focus();
  });
  return (
    <div role="alert" aria-atomic="true">
      <PageFrame
        // Failure card on the content region. PageFrame still owns the stack.
        contentClass="route-error"
        routeSurface="routeAccessDenied"
        deniedRoute={props.route.id}
      >
        <p>
          This page is not available to this account. Your available account tools remain available.
        </p>
        <a class="primary-link" href="/">
          Return to courses
        </a>
      </PageFrame>
    </div>
  );
}

/** Wraps one route component in the role policy declared by that route's contract row. */
export function withRouteAccessBoundary(
  route: RouteContract,
  ProtectedComponent: Component,
): Component {
  return function RouteAccessBoundary(): JSX.Element {
    const location = useLocation();
    const session = useSessionBootstrap();
    const accessGranted = createMemo((): boolean => {
      const matchedRoute = routeContractForPathname(location.pathname);
      if (matchedRoute?.id !== route.id) {
        return false;
      }
      if (route.requiredUserRoles.length === 0) {
        return true;
      }
      const state = session.state();
      if (state.kind !== "authenticated") {
        return false;
      }
      return userRoleMayAccessRoute(route.id, state.session.account.userRole);
    });
    return (
      <Show when={accessGranted()} fallback={<RouteAccessDenied route={route} />}>
        <ProtectedComponent />
      </Show>
    );
  };
}
