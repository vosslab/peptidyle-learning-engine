// instructor_profile_page.tsx - signed-in view of one active Instructor Profile.

import { useParams } from "@solidjs/router";
import { Errored, Loading, Show, createMemo } from "solid-js";
import type { JSX } from "@solidjs/web";

import { useApplicationApi } from "../../api/application_api";
import { InstructorProfileLink } from "../../components/instructor_profile_link";
import { PageFrame } from "../../components/page_frame/page_frame";
import { validateCanonicalPublicId } from "../../question_id";

/** The URL identifies an Instructor; the API independently authorizes the signed-in viewer. */
export function InstructorProfilePage(): JSX.Element {
  const params = useParams();
  const accountId = (): string | undefined =>
    validateCanonicalPublicId("account", params.accountId ?? "") ?? undefined;
  return (
    <PageFrame routeSurface="instructor-profile">
      <Show
        when={accountId()}
        keyed
        fallback={<p role="alert">This Instructor Profile address is invalid.</p>}
      >
        {(id) => (
          <Errored
            fallback={(_error) => <p role="alert">This Instructor Profile is unavailable.</p>}
          >
            <Loading
              fallback={
                <p class="calm-status" role="status">
                  Loading Instructor Profile...
                </p>
              }
            >
              <InstructorProfile accountId={id} />
            </Loading>
          </Errored>
        )}
      </Show>
    </PageFrame>
  );
}

function InstructorProfile(props: { readonly accountId: string }): JSX.Element {
  const applicationApi = useApplicationApi();
  const profile = createMemo(() => applicationApi.client.getInstructorProfile(props.accountId));
  return (
    <InstructorProfileLink
      accountId={props.accountId}
      avatar={profile().avatar}
      displayName={profile().displayName}
    />
  );
}
