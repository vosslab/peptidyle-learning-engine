// Student-owned pending course invitation index.

import type { JSX } from "@solidjs/web";
import { createKeyedCollectionRead } from "../../components/search_block/keyed_collection_read";

import type { LiveStudentCourseInvitationSummary } from "../../api/live_student_course_landing";
import { useApplicationApi } from "../../api/application_api";
import { PageFrame } from "../../components/page_frame/page_frame";
import { SearchBlock } from "../../components/search_block/search_block";
import { SearchControls } from "../../components/search_block/search_controls";
import { createLocalCompleteSearch } from "../../components/search_block/local_complete_search_state";
import { byStudentCourseNameThenId, studentInvitationFields } from "./student_collection_fields";
import type { RecordContent } from "../../components/data_sheet/record_content";
function invitationContent(invitation: LiveStudentCourseInvitationSummary): RecordContent {
  return {
    title: invitation.longName,
    details: [
      { kind: "text", label: "Instructor", value: invitation.instructorDisplayName },
      {
        kind: "time",
        label: "Term starts",
        value: invitation.term.startDate,
        dateTime: invitation.term.startDate,
      },
      {
        kind: "time",
        label: "Term ends",
        value: invitation.term.endDate,
        dateTime: invitation.term.endDate,
      },
    ],
    actions: [
      {
        id: "review-invitation",
        kind: "link",
        label: "Review invitation",
        href: `/courses/${invitation.id}/invitation`,
        primary: true,
      },
    ],
  };
}

/** Lists only pending course invitations addressed to the signed-in Student. */
export function StudentCourseInvitationsPage(): JSX.Element {
  const applicationApi = useApplicationApi();
  const invitations = createKeyedCollectionRead(
    () => true,
    async () =>
      byStudentCourseNameThenId(
        await applicationApi.client.listPendingLiveStudentCourseInvitations(),
      ),
  );
  const invitationSearch = createLocalCompleteSearch(
    {
      rows: invitations.value,
      loading: invitations.loading,
      error: invitations.error,
      refetchSource: invitations.reload,
    },
    {
      fields: studentInvitationFields,
      rowId: (invitation) => invitation.id,
      keyword: (invitation) =>
        `${invitation.longName} ${invitation.shortName} ${invitation.instructorDisplayName}`,
      content: invitationContent,
    },
  );

  return (
    <PageFrame routeSurface="studentCourseInvitations">
      <a class="quiet-link" href="/student/courses">
        Your courses
      </a>
      <SearchBlock
        layout="above"
        controls={
          <SearchControls state={invitationSearch.state} textLabel="Search course invitations" />
        }
        state={invitationSearch.state}
        collection={{
          ariaLabel: "Course invitations",
          ...invitationSearch.collection,
          get emptyState() {
            return {
              title:
                invitationSearch.state.query().text || invitationSearch.state.query().filters.size
                  ? "No course invitations match your search."
                  : "You do not have any pending course invitations.",
            };
          },
        }}
      />
    </PageFrame>
  );
}
