import { useParams } from "@solidjs/router";
import { createEffect, createMemo, createSignal, Errored, Loading, Show } from "solid-js";
import type { JSX } from "@solidjs/web";

import { useApplicationApi } from "../../api/application_api";
import { PageFrame } from "../../components/page_frame/page_frame";
import { parseCourseInstanceId } from "../../navigation/public_route";

/** Student-owned acceptance of one exact course invitation. */
export function StudentCourseInvitationPage(): JSX.Element {
  const runtime = useApplicationApi();
  const params = useParams();
  function course(): ReturnType<typeof parseCourseInstanceId> {
    return parseCourseInstanceId(params["courseInstanceId"] ?? "");
  }
  const invitation = createMemo(async () => {
    const courseInstanceId = course();
    if (courseInstanceId === null) return null;
    const invitations = await runtime.client.listPendingLiveStudentCourseInvitations();
    return invitations.find((candidate) => candidate.id === courseInstanceId) ?? null;
  });
  const [busy, setBusy] = createSignal(false);
  const [message, setMessage] = createSignal("");
  const [acceptedCourse, setAcceptedCourse] =
    createSignal<ReturnType<typeof parseCourseInstanceId>>(null);
  let claimGeneration = 0;

  createEffect(course, () => {
    claimGeneration += 1;
    setBusy(false);
    setMessage("");
    setAcceptedCourse(null);
    return (): void => {
      claimGeneration += 1;
    };
  });

  async function claim(invitationCourseId: string): Promise<void> {
    const courseInstanceId = course();
    if (courseInstanceId === null || courseInstanceId !== invitationCourseId || busy()) return;
    const generation = ++claimGeneration;
    setBusy(true);
    setMessage("");
    setAcceptedCourse(null);
    try {
      const result = await runtime.client.claimLiveCourseInvitation(courseInstanceId);
      if (generation !== claimGeneration || course() !== courseInstanceId) return;
      setAcceptedCourse(result.activeStudentMembership ? courseInstanceId : null);
      setMessage(
        result.activeStudentMembership
          ? "Invitation accepted."
          : "Invitation could not be accepted.",
      );
    } catch {
      if (generation !== claimGeneration || course() !== courseInstanceId) return;
      setMessage("This invitation could not be accepted.");
    } finally {
      if (generation === claimGeneration) setBusy(false);
    }
  }

  const unavailable = (): JSX.Element => (
    <>
      <h2>Course invitation unavailable</h2>
      <p>This invitation is not available.</p>
      <a class="quiet-link" href="/student/course-invitations">
        Your course invitations
      </a>
    </>
  );

  return (
    <PageFrame routeSurface="studentCourseInvitation">
      <Show
        when={acceptedCourse() === course() ? acceptedCourse() : null}
        fallback={
          <Errored fallback={unavailable()}>
            <Loading on={course()} fallback={<p role="status">Loading course invitation...</p>}>
              <Show
                when={invitation()?.id === course() ? invitation() : null}
                fallback={unavailable()}
              >
                {(context) => (
                  <>
                    <h2>{context().longName}</h2>
                    <p>Instructor: {context().instructorDisplayName}</p>
                    <p>
                      Term:{" "}
                      <time datetime={context().term.startDate}>{context().term.startDate}</time>
                      {" to "}
                      <time datetime={context().term.endDate}>{context().term.endDate}</time>
                    </p>
                    <p>Accept this invitation to join the course.</p>
                    <Show when={message()}>{(value) => <p role="status">{value()}</p>}</Show>
                    <button
                      class="primary-action"
                      type="button"
                      disabled={busy()}
                      onClick={() => void claim(context().id)}
                    >
                      Accept invitation
                    </button>
                  </>
                )}
              </Show>
            </Loading>
          </Errored>
        }
      >
        {(courseInstanceId) => (
          <>
            <p role="status">Invitation accepted.</p>
            <p>You can now open the course and assigned work.</p>
            <a class="primary-link" href={`/student/courses/${courseInstanceId()}`}>
              Open course
            </a>
          </>
        )}
      </Show>
    </PageFrame>
  );
}
