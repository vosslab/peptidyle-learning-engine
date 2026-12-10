// profile_page.tsx - role-neutral authenticated-self Profile surface.

import { For, Match, Show, Switch, createEffect, createMemo, createSignal } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { AccountId } from "../../../generated/api/AccountId";

import { useApplicationApi } from "../../api/application_api";
import { useAppearance } from "../../appearance/appearance_context";
import { ProfileAppearance } from "../../appearance/profile_appearance";
import { PageFrame } from "../../components/page_frame/page_frame";
import type { ProfileAvatarView } from "../../api/profile_avatar";
import { useSessionBootstrap } from "../../auth/session_context";
import { PROVIDED_AVATAR_CATALOG } from "../../features/profile_avatar/avatar_catalog_generated";
import {
  AvatarVisual,
  ProvidedAvatarPicker,
} from "../../features/profile_avatar/provided_avatar_picker";
import { dispatchProfileAvatarChanged } from "../../features/profile_avatar/ribbon_account_avatar";
import { profileRoleMayManageImage } from "../../features/profile_avatar/profile_avatar_role";
import { StaffAvatarSettings } from "../../features/profile_avatar/staff_avatar_settings";
import { ProfileAccountId } from "./profile_account_id";
import { PasskeyRegistrationControl } from "../authentication/passkey_registration_control";

type ProfileAvatarLoad =
  | { readonly kind: "ready"; readonly accountId: AccountId; readonly avatar: ProfileAvatarView }
  | { readonly kind: "error"; readonly accountId: AccountId };

/**
 * The common Profile destination identifies the signed-in Account and owns
 * self-avatar selection. The server remains authoritative for both the
 * session role and the permissible avatar lifecycle.
 */
export function ProfilePage(): JSX.Element {
  const applicationApi = useApplicationApi();
  const session = useSessionBootstrap();
  const appearance = useAppearance();
  const [avatarLoad, setAvatarLoad] = createSignal<ProfileAvatarLoad>();
  let avatarRequest = 0;
  const [avatarSaving, setAvatarSaving] = createSignal(false);
  const [avatarMessage, setAvatarMessage] = createSignal("");
  const [timeZoneDraft, setTimeZoneDraft] = createSignal<string>();
  const [timeZoneSaving, setTimeZoneSaving] = createSignal(false);
  const [timeZoneMessage, setTimeZoneMessage] = createSignal("");
  const authenticatedAccountId = createMemo(() => {
    const state = session.state();
    return state.kind === "authenticated" ? state.session.account.id : undefined;
  });
  const selectedTimeZone = (): string =>
    timeZoneDraft() ?? appearance.settings()?.timeZone ?? "UTC";
  createEffect(authenticatedAccountId, (accountId) => {
    const request = ++avatarRequest;
    setTimeZoneDraft(undefined);
    setTimeZoneSaving(false);
    setTimeZoneMessage("");
    setAvatarLoad(undefined);
    setAvatarSaving(false);
    setAvatarMessage("");
    if (accountId === undefined) return;
    void applicationApi.client.getProfileAvatar().then(
      (avatar) => {
        if (request === avatarRequest && authenticatedAccountId() === accountId) {
          setAvatarLoad({ kind: "ready", accountId, avatar });
        }
      },
      () => {
        if (request === avatarRequest && authenticatedAccountId() === accountId) {
          setAvatarLoad({ kind: "error", accountId });
        }
      },
    );
    return (): void => {
      avatarRequest += 1;
    };
  });
  const currentAvatarLoad = createMemo(() => {
    const load = avatarLoad();
    return load?.accountId === authenticatedAccountId() ? load : undefined;
  });
  const avatar = (): ProfileAvatarView | undefined => {
    const load = currentAvatarLoad();
    return load?.kind === "ready" ? load.avatar : undefined;
  };
  const timeZones = (): readonly string[] => {
    const intl = Intl as typeof Intl & {
      readonly supportedValuesOf?: (key: "timeZone") => readonly string[];
    };
    const supported = intl.supportedValuesOf?.("timeZone") ?? [];
    return [...new Set([...supported, "UTC", selectedTimeZone()])].sort((left, right) =>
      left.localeCompare(right),
    );
  };
  const canManageProfileImage = (): boolean => {
    const state = session.state();
    return (
      state.kind === "authenticated" && profileRoleMayManageImage(state.session.account.userRole)
    );
  };
  const mayAddPasskey = (): boolean => {
    const state = session.state();
    return (
      state.kind === "authenticated" &&
      (state.session.account.userRole === "student" ||
        state.session.account.userRole === "instructor")
    );
  };
  const selectedProvidedAvatarId = (): string | undefined => {
    const selected = avatar()?.avatar;
    return selected?.kind === "provided" ? selected.providedAvatarId : undefined;
  };
  const hasRetiredProvidedAvatar = (): boolean => {
    const selected = selectedProvidedAvatarId();
    return (
      selected !== undefined &&
      PROVIDED_AVATAR_CATALOG.some((entry) => entry.id === selected && !entry.isSelectable)
    );
  };
  function recordAvatarChange(accountId: AccountId, nextAvatar: ProfileAvatarView): void {
    if (authenticatedAccountId() !== accountId) return;
    avatarRequest += 1;
    setAvatarLoad({ kind: "ready", accountId, avatar: nextAvatar });
    dispatchProfileAvatarChanged();
  }

  async function saveTimeZone(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (timeZoneSaving()) return;
    const accountId = authenticatedAccountId();
    if (accountId === undefined) return;
    setTimeZoneSaving(true);
    setTimeZoneMessage("");
    try {
      await appearance.updateTimeZone(selectedTimeZone());
      if (authenticatedAccountId() !== accountId) return;
      setTimeZoneDraft(appearance.settings()?.timeZone);
      setTimeZoneMessage("Your time zone was saved.");
    } catch {
      if (authenticatedAccountId() === accountId)
        setTimeZoneMessage("Your time zone could not be saved. Try again.");
    } finally {
      if (authenticatedAccountId() === accountId) setTimeZoneSaving(false);
    }
  }

  async function selectProvidedAvatar(providedAvatarId: string): Promise<void> {
    const accountId = authenticatedAccountId();
    if (
      accountId === undefined ||
      avatarSaving() ||
      selectedProvidedAvatarId() === providedAvatarId
    )
      return;
    setAvatarSaving(true);
    setAvatarMessage("");
    try {
      await applicationApi.client.selectProvidedProfileAvatar({ providedAvatarId });
      if (authenticatedAccountId() !== accountId) return;
      recordAvatarChange(accountId, { avatar: { kind: "provided", providedAvatarId } });
      setAvatarMessage("Your provided avatar was saved.");
    } catch {
      if (authenticatedAccountId() === accountId)
        setAvatarMessage("Your provided avatar could not be saved. Try again.");
    } finally {
      if (authenticatedAccountId() === accountId) setAvatarSaving(false);
    }
  }

  return (
    <PageFrame routeSurface="profile">
      <Show when={authenticatedAccountId()} keyed>
        {(accountId) => <ProfileAccountId accountId={accountId} />}
      </Show>
      <section aria-labelledby="profile-time-zone-heading">
        <h2 id="profile-time-zone-heading">Time zone</h2>
        <Switch>
          <Match when={appearance.settingsState() === "loading"}>
            <p class="calm-status" role="status">
              Loading your time zone...
            </p>
          </Match>
          <Match when={appearance.settingsState() === "error"}>
            <p role="alert">Your time zone is unavailable. Refresh to try again.</p>
          </Match>
          <Match when={appearance.settingsState() === "ready" && appearance.settings()}>
            {(settings) => (
              <form
                aria-busy={timeZoneSaving() ? "true" : "false"}
                onSubmit={(event) => void saveTimeZone(event)}
              >
                <label for="profile-time-zone">
                  Time zone
                  <select
                    id="profile-time-zone"
                    value={timeZoneDraft() ?? settings().timeZone}
                    disabled={timeZoneSaving()}
                    onInput={(event) => setTimeZoneDraft(event.currentTarget.value)}
                  >
                    <For each={timeZones()}>
                      {(timeZone) => <option value={timeZone}>{timeZone}</option>}
                    </For>
                  </select>
                </label>
                <button class="primary-action" type="submit" disabled={timeZoneSaving()}>
                  {timeZoneSaving() ? "Saving..." : "Save time zone"}
                </button>
              </form>
            )}
          </Match>
        </Switch>
        <Show when={timeZoneSaving() || timeZoneMessage()}>
          <p class="calm-status" role="status" aria-live="polite">
            {timeZoneSaving() ? "Saving your time zone..." : timeZoneMessage()}
          </p>
        </Show>
      </section>
      <ProfileAppearance />
      <Show when={mayAddPasskey()}>
        <PasskeyRegistrationControl />
      </Show>
      <section aria-labelledby="profile-avatar-heading">
        <h2 id="profile-avatar-heading">Avatar Gallery</h2>
        <Switch>
          <Match when={currentAvatarLoad() === undefined}>
            <p class="calm-status" role="status">
              Loading your avatar choices...
            </p>
          </Match>
          <Match when={currentAvatarLoad()?.kind === "error"}>
            <p role="alert">Your avatar choices are unavailable. Refresh to try again.</p>
          </Match>
          <Match when={avatar()}>
            <Show when={hasRetiredProvidedAvatar()}>
              <div aria-label="Your current provided avatar">
                <p>Your current provided avatar is no longer available for new selections.</p>
                <AvatarVisual avatarId={selectedProvidedAvatarId()!} size={64} />
              </div>
            </Show>
            <ProvidedAvatarPicker
              currentAvatarId={selectedProvidedAvatarId()}
              disabled={avatarSaving()}
              onSelect={(providedAvatarId) => void selectProvidedAvatar(providedAvatarId)}
            />
            <Show when={canManageProfileImage() && avatar()?.avatar?.kind === "profileImage"}>
              <p class="calm-status">
                Choosing a provided avatar removes your current profile image from this Account.
              </p>
            </Show>
            <Show when={avatarSaving() || avatarMessage()}>
              <p class="calm-status" role="status" aria-live="polite">
                {avatarSaving() ? "Saving your provided avatar..." : avatarMessage()}
              </p>
            </Show>
          </Match>
        </Switch>
      </section>
      <Show when={canManageProfileImage() ? authenticatedAccountId() : undefined} keyed>
        {(accountId) => (
          <StaffAvatarSettings
            avatar={avatar}
            client={applicationApi.client}
            onAvatarChanged={(changedAvatar) => recordAvatarChange(accountId, changedAvatar)}
          />
        )}
      </Show>
      <a class="quiet-link" href="/">
        Return to your dashboard
      </a>
    </PageFrame>
  );
}
