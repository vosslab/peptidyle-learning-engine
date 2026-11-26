// assessments_due_soon_page.tsx - Instructor cross-Course Assessment deadline index.

import { Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { createKeyedCollectionRead } from "../../components/search_block/keyed_collection_read";

import type { DueSoonAssessmentSummary } from "../../api/assessment_release";
import { useApplicationApi } from "../../api/application_api";
import { PageFrame } from "../../components/page_frame/page_frame";
import type { RecordContent } from "../../components/data_sheet/record_content";
import { SearchBlock } from "../../components/search_block/search_block";
import { SearchControls } from "../../components/search_block/search_controls";
import { createLocalCompleteSearch } from "../../components/search_block/local_complete_search_state";
import { assessmentRouteId, courseInstanceRouteId } from "../../navigation/public_route";
import { useSelectedDisplayDateTimeFormatter } from "../../selected_display_zone";
import {
  assessmentsDueSoonSearchFields,
  assessmentStatusLabel,
  type DueSoonSortKey,
} from "./assessments_due_soon_search_fields";

function dueSoonContent(
  formatDueTime: (dueAtMillis: number) => string,
): (assessment: DueSoonAssessmentSummary) => RecordContent {
  return (assessment): RecordContent => {
    const courseInstanceId = courseInstanceRouteId(assessment.courseInstanceId);
    const assessmentId = assessmentRouteId(assessment.assessmentId);
    const assessmentPath = `/instructor/courses/${courseInstanceId}/assessments/${assessmentId}`;
    return {
      title: assessment.assessmentTitle,
      details: [
        { kind: "assessmentType", value: assessment.assessmentType },
        {
          kind: "text",
          label: "Status:",
          value: assessmentStatusLabel(assessment.assessmentStatus),
        },
        {
          kind: "time",
          label: "Due:",
          value: formatDueTime(assessment.dueAtMillis),
          dateTime: new Date(assessment.dueAtMillis).toISOString(),
        },
        {
          kind: "link",
          label: assessment.courseLongName,
          href: `/courses/${courseInstanceId}`,
        },
      ],
      actions: [
        {
          id: "open-assessment",
          kind: "link",
          label: "Open Assessment",
          href: assessmentPath,
          primary: true,
        },
      ],
    };
  };
}

/** Shows the signed-in Instructor's server-bounded upcoming Assessment deadlines. */
export function AssessmentsDueSoonPage(): JSX.Element {
  const applicationApi = useApplicationApi();
  const formatInAccountZone = useSelectedDisplayDateTimeFormatter();
  const formatDueTime = (dueAtMillis: number): string => formatInAccountZone()(dueAtMillis);
  const fields = assessmentsDueSoonSearchFields(formatDueTime);
  const assessments = createKeyedCollectionRead(
    () => true,
    async () => (await applicationApi.client.listAssessmentsDueSoon()).items,
  );
  const recordContent = (assessment: DueSoonAssessmentSummary): RecordContent =>
    dueSoonContent(formatDueTime)(assessment);
  const dueSoonSearch = createLocalCompleteSearch(
    {
      rows: assessments.value,
      loading: assessments.loading,
      error: assessments.error,
      refetchSource: assessments.reload,
    },
    {
      fields,
      rowId: (assessment) => `${assessment.courseInstanceId}:${assessment.assessmentId}`,
      keyword: (assessment) =>
        `${assessment.assessmentTitle} ${assessment.courseLongName} ${assessment.assessmentType}`,
      compare: (key: DueSoonSortKey, left, right) =>
        key === "dueAt" ? left.dueAtMillis - right.dueAtMillis : undefined,
      content: recordContent,
    },
  );

  return (
    <PageFrame routeSurface="assessmentsDueSoon">
      <SearchBlock
        layout="above"
        controls={
          <SearchControls state={dueSoonSearch.state} textLabel="Search Assessments due soon" />
        }
        state={dueSoonSearch.state}
        collection={{
          ariaLabel: "Assessments due in the next 7 days",
          ...dueSoonSearch.collection,
          get emptyState() {
            return {
              title:
                dueSoonSearch.state.query().text.length > 0 ||
                dueSoonSearch.state.query().filters.size > 0
                  ? "No Assessments match these filters"
                  : "No Assessments are due in the next 7 days.",
            };
          },
        }}
      />
      <Show
        when={
          !assessments.loading() &&
          assessments.error() === undefined &&
          assessments.value()?.length === 0
        }
      >
        <a class="primary-link assessments-due-soon__empty-action" href="/instructor">
          Manage Coursework
        </a>
      </Show>
    </PageFrame>
  );
}
