// Render vocabulary names. A missing name stays a label and never the UUID.
import { createMemo, Loading, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { CourseClassification } from "../../generated/api/CourseClassification";
import type { ContentClassificationItem } from "../api/content_classification";
import { useApplicationApi } from "../api/application_api";
import "./course_classification.css";

export function CourseClassificationSummary(props: {
  readonly value: CourseClassification;
}): JSX.Element {
  const api = useApplicationApi();
  const disciplines = createMemo(() =>
    api.client.listDisciplinesIncludingRetired().catch(() => undefined),
  );
  const subjects = createMemo(() =>
    api.client.listSubjects(props.value.disciplineUuid).catch(() => undefined),
  );
  const topics = createMemo(() => {
    const uuid = props.value.subjectUuid;
    return uuid ? api.client.listTopics(uuid).catch(() => undefined) : undefined;
  });
  const subtopics = createMemo(() => {
    const uuid = props.value.topicUuid;
    return uuid ? api.client.listSubtopics(uuid).catch(() => undefined) : undefined;
  });
  function vocabularyName(
    items: ReadonlyArray<ContentClassificationItem> | undefined,
    uuid: string,
  ): string {
    const item = items?.find((candidate) => candidate.uuid === uuid);
    // ASVS 1.2.1: names stay escaped text. A missing name is not the UUID.
    if (item === undefined) return "Name unavailable";
    return item.isRetired ? `${item.name} (retired)` : item.name;
  }
  return (
    <p class="course-classification-summary">
      Discipline:{" "}
      <Loading fallback="Name unavailable">
        {vocabularyName(disciplines(), props.value.disciplineUuid)}
      </Loading>
      <Show when={props.value.subjectUuid}>
        {(uuid) => (
          <>
            ; Subject:{" "}
            <Loading fallback="Name unavailable">{vocabularyName(subjects(), uuid())}</Loading>
          </>
        )}
      </Show>
      <Show when={props.value.topicUuid}>
        {(uuid) => (
          <>
            ; Topic:{" "}
            <Loading fallback="Name unavailable">{vocabularyName(topics(), uuid())}</Loading>
          </>
        )}
      </Show>
      <Show when={props.value.subtopicUuid}>
        {(uuid) => (
          <>
            ; Subtopic:{" "}
            <Loading fallback="Name unavailable">{vocabularyName(subtopics(), uuid())}</Loading>
          </>
        )}
      </Show>
      <Show when={props.value.tags.length > 0}>; Tags: {props.value.tags.join(", ")}</Show>
    </p>
  );
}
