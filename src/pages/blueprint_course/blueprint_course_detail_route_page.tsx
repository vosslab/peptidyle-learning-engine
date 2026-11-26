// blueprint_course_detail_route_page.tsx - route-owned composition boundary for one Blueprint Course.

import type { JSX } from "@solidjs/web";
import { PageFrame } from "../../components/page_frame/page_frame";

import type { BlueprintCourseClient } from "../../api/blueprint_course";
import type {
  QuestionPickerSource,
  QuestionPickerSourceRepository,
} from "../../features/question_picker";
import {
  BlueprintCourseDetailWorkspace,
  type BlueprintCourseDetailWorkspaceProps,
} from "../../features/blueprint_course";

export type BlueprintCourseDetailRoutePageProps = BlueprintCourseDetailWorkspaceProps;

/** Integrators pass the BP-* route parameter after ordinary route decoding. */
export function BlueprintCourseDetailRoutePage(
  props: BlueprintCourseDetailRoutePageProps,
): JSX.Element {
  return (
    <PageFrame routeSurface="blueprintCourseDetail">
      <BlueprintCourseDetailWorkspace {...props} />
    </PageFrame>
  );
}

export type { BlueprintCourseClient, QuestionPickerSource, QuestionPickerSourceRepository };
