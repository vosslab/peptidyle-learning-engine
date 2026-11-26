// Closed Star control and display-name list for one Published Question.

import type { JSX } from "@solidjs/web";
import { createSignal, Show } from "solid-js";

import type { PublishedQuestionId } from "../../generated/api/PublishedQuestionId";
import { useApplicationApi } from "../api/application_api";
import type { QuestionStarredInstructor } from "../api/question_star";
import {
  createLocalCompleteSearch,
  type LocalCompleteSource,
} from "./search_block/local_complete_search_state";
import { createKeyedCollectionRead } from "./search_block/keyed_collection_read";
import { SearchBlock } from "./search_block/search_block";
import { SearchControls } from "./search_block/search_controls";
import { InstructorProfileLink } from "./instructor_profile_link";
import type { RecordField } from "./data_sheet/data_sheet_fields";

const instructorFields: ReadonlyArray<RecordField<QuestionStarredInstructor, "name", "name">> = [
  {
    id: "name",
    label: "Instructor",
    role: "identity",
    sortKey: "name",
    filterKey: "name",
    value: (row) => row.displayName,
    defaultColumn: { priority: 0, width: "18rem" },
  },
  {
    id: "profile",
    label: "Profile",
    value: () => "Profile",
    render: (row) => <InstructorProfileLink accountId={row.accountId} displayName="Profile" />,
    defaultColumn: { priority: 0, width: "10rem" },
  },
];

export interface QuestionStarControlProps {
  readonly questionId: PublishedQuestionId;
}

export interface QuestionStarredInstructorListProps {
  readonly source: LocalCompleteSource<QuestionStarredInstructor>;
}

/** Instructor-only Star list with links to active Instructors' public Profiles. */
export function QuestionStarredInstructorList(
  props: QuestionStarredInstructorListProps,
): JSX.Element {
  const search = createLocalCompleteSearch(props.source, {
    fields: instructorFields,
    rowId: (row) => row.accountId,
    keyword: (row) => row.displayName,
    // ASVS 1.2.1: shared content renders the projected name as text.
    content: (row) => ({
      title: row.displayName,
      details: [{ kind: "instructorProfile", accountId: row.accountId, displayName: "Profile" }],
      actions: [],
    }),
  });
  return (
    <section aria-label="Instructors who starred this question">
      <h2>Starred by</h2>
      <SearchBlock
        layout="above"
        controls={<SearchControls state={search.state} textLabel="Instructor name" />}
        state={search.state}
        collection={{
          ariaLabel: "Instructors who starred this question",
          ...search.collection,
          emptyState: { title: "No matching Instructor Stars." },
        }}
      />
    </section>
  );
}

/**
 * Renders the active Instructor identities supplied by the Instructor-only
 * Star endpoint. Each record links to the ordinary signed-in Profile surface.
 */
export function QuestionStarControl(props: QuestionStarControlProps): JSX.Element {
  const applicationApi = useApplicationApi();
  const star = createKeyedCollectionRead(
    () => props.questionId,
    (questionId) => applicationApi.client.getQuestionStar(questionId),
  );
  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal(false);

  async function toggleStar(): Promise<void> {
    const current = star.value();
    if (current === undefined || saving()) return;
    const id = props.questionId;
    setSaving(true);
    setError(false);
    try {
      const updated = await applicationApi.client.setQuestionStar(id, !current.viewerHasStarred);
      star.update(id, () => updated);
    } catch {
      // ASVS 16.5.1: show a generic failure without exposing request details.
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section class="question-star-control" aria-label="Question Star">
      <Show when={star.error() === undefined && star.value()}>
        {(projection) => (
          <>
            <button
              type="button"
              class={{
                "question-preference-control": true,
                selected: projection().viewerHasStarred,
              }}
              aria-pressed={projection().viewerHasStarred ? "true" : "false"}
              disabled={saving()}
              onClick={() => void toggleStar()}
            >
              {projection().viewerHasStarred ? "Unstar question" : "Star question"}
            </button>
            <Show when={error()}>
              <p role="alert">Your Star preference could not be saved. Try again.</p>
            </Show>
            <p aria-live="polite">
              {projection().starCount}{" "}
              {projection().starCount === 1 ? "Instructor has" : "Instructors have"} starred this
              question.
            </p>
          </>
        )}
      </Show>
      <QuestionStarredInstructorList
        source={{
          rows: () => star.value()?.starredInstructors,
          loading: star.loading,
          error: star.error,
          refetchSource: star.reload,
        }}
      />
    </section>
  );
}
