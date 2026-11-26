// Student-owned current course index.

import type { JSX } from "@solidjs/web";
import { createKeyedCollectionRead } from "../../components/search_block/keyed_collection_read";

import type { LiveStudentCourseLandingSummary } from "../../api/live_student_course_landing";
import { useApplicationApi } from "../../api/application_api";
import { PageFrame } from "../../components/page_frame/page_frame";
import { SearchBlock } from "../../components/search_block/search_block";
import { SearchControls } from "../../components/search_block/search_controls";
import { createLocalCompleteSearch } from "../../components/search_block/local_complete_search_state";
import { byStudentCourseNameThenId, studentCourseFields } from "./student_collection_fields";
import type { RecordContent } from "../../components/data_sheet/record_content";
function courseContent(course: LiveStudentCourseLandingSummary): RecordContent {
  return {
    title: course.longName,
    details: [],
    actions: [
      {
        id: "open-course",
        kind: "link",
        label: "Open Course",
        href: `/student/courses/${course.id}`,
        primary: true,
      },
    ],
  };
}

/** Lists the signed-in Student's current Courses and invitations. */
export function StudentCoursesPage(): JSX.Element {
  const applicationApi = useApplicationApi();
  const courses = createKeyedCollectionRead(
    () => true,
    async () => byStudentCourseNameThenId(await applicationApi.client.listLiveStudentCourses()),
  );
  const courseSearch = createLocalCompleteSearch(
    {
      rows: courses.value,
      loading: courses.loading,
      error: courses.error,
      refetchSource: courses.reload,
    },
    {
      fields: studentCourseFields,
      rowId: (course) => course.id,
      keyword: (course) => `${course.longName} ${course.shortName}`,
      content: courseContent,
    },
  );

  return (
    <PageFrame
      routeSurface="studentCourses"
      actions={
        <a class="quiet-link" href="/student/course-invitations">
          Course invitations
        </a>
      }
    >
      <SearchBlock
        layout="above"
        controls={<SearchControls state={courseSearch.state} textLabel="Search your courses" />}
        state={courseSearch.state}
        collection={{
          ariaLabel: "Your courses",
          ...courseSearch.collection,
          get emptyState() {
            return {
              title:
                courseSearch.state.query().text || courseSearch.state.query().filters.size
                  ? "No courses match your search."
                  : "You do not have any current courses.",
            };
          },
        }}
      />
    </PageFrame>
  );
}
