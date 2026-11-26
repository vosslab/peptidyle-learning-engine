// ribbon_account_avatar.tsx - role-neutral self-avatar projection for the persistent Ribbon.

import { Show, createMemo, createSignal, onSettled } from "solid-js";
import type { JSX } from "@solidjs/web";

import type { ApiClient } from "../../api/client";
import type { ProfileAvatarView } from "../../api/profile_avatar";
import { RibbonIcon } from "../../ribbon/ribbon_icon";
import {
  PROFILE_AVATAR_CHANGED_EVENT,
  createProfileAvatarImage,
  dispatchProfileAvatarChanged,
  observeProfileAvatarChanges,
  profileAvatarProjectionState,
} from "./profile_avatar_projection_state";

export { PROFILE_AVATAR_CHANGED_EVENT, dispatchProfileAvatarChanged };

type RibbonAccountAvatarClient = Pick<ApiClient, "fetchProfileAvatarImage" | "getProfileAvatar">;

/** Supplies the closed visual catalog when that catalog has an authoritative browser source. */
export type ProvidedAvatarRenderer = (providedAvatarId: string) => JSX.Element | undefined;

export interface RibbonAccountAvatarProps {
  readonly client: RibbonAccountAvatarClient;
  /**
   * Intentionally optional until the PLE-provided avatar catalog has one authoritative source.
   * A selected provided avatar is visibly pending rather than being represented as the generic icon.
   */
  readonly renderProvidedAvatar?: ProvidedAvatarRenderer;
}

/**
 * Projects the authenticated Account's selected avatar into the shared Ribbon control.
 * The self-only API remains the authority for both avatar state and protected image delivery.
 */
export function RibbonAccountAvatar(props: RibbonAccountAvatarProps): JSX.Element {
  const [avatar, setAvatar] = createSignal<ProfileAvatarView>();
  const profileImageId = (): string | undefined => {
    const selected = avatar()?.avatar;
    return selected?.kind === "profileImage" ? selected.profileImageId : undefined;
  };
  const { url: imageUrl } = createProfileAvatarImage(profileImageId, (id) =>
    props.client.fetchProfileAvatarImage(id),
  );

  onSettled(() => {
    let revision = 0;
    function loadAvatar(): void {
      const request = ++revision;
      void props.client.getProfileAvatar().then(
        (view) => {
          if (request === revision) setAvatar(view);
        },
        () => {
          if (request === revision) setAvatar(undefined);
        },
      );
    }
    const stopObservingAvatarChanges = observeProfileAvatarChanges(window, loadAvatar);
    loadAvatar();
    return (): void => {
      revision += 1;
      stopObservingAvatarChanges();
    };
  });

  const providedAvatar = createMemo((): JSX.Element | undefined => {
    const selected = avatar()?.avatar;
    if (selected?.kind !== "provided") return undefined;
    return props.renderProvidedAvatar?.(selected.providedAvatarId);
  });
  const selectedProvidedAvatarIsPending = (): boolean => {
    return (
      profileAvatarProjectionState(avatar()?.avatar, providedAvatar() !== undefined) ===
      "providedPending"
    );
  };

  return (
    <Show
      when={imageUrl()}
      fallback={
        providedAvatar() ?? (
          <Show
            when={selectedProvidedAvatarIsPending()}
            fallback={<RibbonIcon glyph="circle-user" />}
          >
            <span aria-label="Selected provided avatar is awaiting its catalog" role="img">
              ?
            </span>
          </Show>
        )
      }
    >
      {(url) => <img src={url()} alt="" />}
    </Show>
  );
}
