// instructor_profile_link.tsx - public-within-PLE Instructor identity link and avatar.

import type { JSX } from "@solidjs/web";
import { Show, createEffect, createMemo, createSignal } from "solid-js";

import { useApplicationApi } from "../api/application_api";
import type { ProfileAvatar } from "../api/profile_avatar";
import { AvatarVisual } from "../features/profile_avatar/provided_avatar_picker";
import {
  fetchSharedProfileAvatarImage,
  getSharedInstructorProfile,
} from "./instructor_profile_requests";
import "./instructor_profile_link.css";

function InstructorAvatar(props: {
  readonly avatar: ProfileAvatar | null | undefined;
}): JSX.Element {
  const applicationApi = useApplicationApi();
  const profileImageId = (): string | undefined =>
    props.avatar?.kind === "profileImage" ? props.avatar.profileImageId : undefined;
  const image = createMemo<{ readonly id: string; readonly blob: Blob } | undefined>(
    async () => {
      const id = profileImageId();
      if (id === undefined) return undefined;
      try {
        return { id, blob: await fetchSharedProfileAvatarImage(applicationApi.client, id) };
      } catch {
        return undefined;
      }
    },
    { loadingValue: undefined },
  );
  const [imageUrl, setImageUrl] = createSignal<string>();

  createEffect(
    () => {
      const loaded = image();
      return loaded?.id === profileImageId() ? loaded?.blob : undefined;
    },
    (blob) => {
      const url = blob === undefined ? undefined : URL.createObjectURL(blob);
      setImageUrl(url);
      return url === undefined ? undefined : (): void => URL.revokeObjectURL(url);
    },
  );

  return (
    <span class="instructor-profile-avatar">
      <Show
        when={imageUrl()}
        fallback={
          <Show
            when={props.avatar?.kind === "provided" ? props.avatar.providedAvatarId : undefined}
            fallback={
              <span aria-label="Instructor avatar unavailable" role="img">
                ?
              </span>
            }
          >
            {(avatarId) => <AvatarVisual avatarId={avatarId()} decorative size={24} />}
          </Show>
        }
      >
        {(url) => <img alt="" src={url()} />}
      </Show>
    </span>
  );
}

/** Links a displayed Instructor name and avatar to the signed-in Profile surface. */
export function InstructorProfileLink(props: {
  readonly accountId: string;
  readonly displayName: string;
  /** Callers with a Profile projection avoid a duplicate read. */
  readonly avatar?: ProfileAvatar | null;
}): JSX.Element {
  const applicationApi = useApplicationApi();
  const profile = createMemo(
    async () => {
      const accountId = props.accountId;
      if (props.avatar !== undefined) return undefined;
      try {
        return {
          accountId,
          value: await getSharedInstructorProfile(applicationApi.client, accountId),
        };
      } catch {
        return undefined;
      }
    },
    { loadingValue: undefined },
  );
  const avatar = (): ProfileAvatar | null | undefined => {
    if (props.avatar !== undefined) return props.avatar;
    const loaded = profile();
    return loaded?.accountId === props.accountId ? loaded.value?.avatar : undefined;
  };

  return (
    <a
      class="instructor-profile-link"
      href={`/instructors/${encodeURIComponent(props.accountId)}`}
      target="_blank"
      rel="noopener"
    >
      <InstructorAvatar avatar={avatar()} />
      {props.displayName}
    </a>
  );
}
