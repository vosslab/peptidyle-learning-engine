// student_feedback_panel.tsx - accessible display of server-disclosed Student Feedback.

import { createEffect, createSignal, createUniqueId, For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";

import type { QuestionContentBlock } from "../../generated/api/QuestionContentBlock";
import type { StudentFeedback } from "../../generated/api/StudentFeedback";
import type { AssessmentScoringState } from "../../generated/api/AssessmentScoringState";
import type { PublishedQuestionRevisionTuple } from "../../generated/api/PublishedQuestionRevisionTuple";
import { formatPointScore, formatScoreValue } from "../score_format";

import {
  QuestionPromptRenderer,
  resolveSameOriginQuestionImageUrl,
  type QuestionImageUrlResolver,
} from "./question_renderer";
import { STUDENT_FEEDBACK_PANEL_STYLES } from "./student_feedback_panel_styles";

/**
 * An explicit presentation state prevents a null withheld record from looking like an empty,
 * released teaching response. The server is the only authority that constructs this union.
 */
export type StudentFeedbackPresentation =
  | {
      readonly kind: "awaiting";
      readonly feedback: null;
      readonly assessmentScoringState: AssessmentScoringState;
    }
  | {
      readonly kind: "released";
      readonly feedback: StudentFeedback;
      readonly assessmentScoringState: AssessmentScoringState;
    };

export interface StudentFeedbackPanelProps {
  readonly publishedQuestionRevisionTuple: PublishedQuestionRevisionTuple;
  readonly disclosure: StudentFeedbackPresentation;
  /** A server-projected record of what the student submitted. */
  readonly studentResponse?: ReadonlyArray<QuestionContentBlock>;
  /** Resolves logical, public asset Tuples without exposing storage locations. */
  readonly questionImageUrl: QuestionImageUrlResolver;
  /** Omit on read-only history surfaces so static Student Feedback adds no no-op tab stop. */
  readonly onAdvance?: () => void;
  readonly advanceLabel?: string;
  /** Gives assistive technology time to announce Student Feedback before the advance control receives focus. */
  readonly focusAdvanceDelayMs?: number;
}

function assertNever(value: never): never {
  throw new Error(`Unknown feedback block: ${JSON.stringify(value)}`);
}

function outcomeHeading(disclosure: StudentFeedbackPresentation): string {
  if (disclosure.kind === "awaiting" || disclosure.assessmentScoringState !== "current") {
    return "Response recorded";
  }
  if (disclosure.feedback.correctness === true) {
    return "Correct";
  }
  if (disclosure.feedback.correctness === false) {
    return "Not quite";
  }
  return "Your response was recorded";
}

/** Exposed for focused behavior tests and so the neutral copy stays consistent with the heading. */
export function studentFeedbackAnnouncement(disclosure: StudentFeedbackPresentation): string {
  if (disclosure.assessmentScoringState === "recalculating") {
    return "Your response was recorded. Your score is being updated.";
  }
  if (disclosure.assessmentScoringState === "failed") {
    return "Your response was recorded. Your score is waiting for instructor review.";
  }
  if (disclosure.kind === "awaiting") {
    return "Your response was recorded. Student Feedback is not available for this response.";
  }
  return `Student Feedback released. ${outcomeHeading(disclosure)}.`;
}

function hasBlocks(blocks: ReadonlyArray<QuestionContentBlock> | undefined): boolean {
  return blocks !== undefined && blocks.length > 0;
}

function StudentFeedbackBlock(props: {
  readonly block: QuestionContentBlock;
  readonly publishedQuestionRevisionTuple: PublishedQuestionRevisionTuple;
  readonly questionImageUrl: QuestionImageUrlResolver;
}): JSX.Element {
  switch (props.block.kind) {
    case "text":
      return <p>{props.block.markdown}</p>;
    case "html":
      return (
        <QuestionPromptRenderer
          blocks={[props.block]}
          publishedQuestionRevisionTuple={props.publishedQuestionRevisionTuple}
          questionImageUrl={props.questionImageUrl}
        />
      );
    case "math":
      return (
        <p>
          <span class="student-feedback-panel__math" aria-label={props.block.description}>
            {props.block.latex}
          </span>
        </p>
      );
    case "image":
      return (
        <figure>
          <img
            class="student-feedback-panel__image"
            src={resolveSameOriginQuestionImageUrl(
              props.block.questionImageAssetTuple,
              props.publishedQuestionRevisionTuple,
              props.questionImageUrl,
            )}
            alt={props.block.description}
          />
          <figcaption>{props.block.description}</figcaption>
        </figure>
      );
    case "code":
      return (
        <pre class="student-feedback-panel__code">
          <code data-language={props.block.language}>{props.block.source}</code>
        </pre>
      );
    case "table":
      return (
        <div class="student-feedback-panel__table-wrap">
          <table class="student-feedback-panel__table">
            <caption>{props.block.description}</caption>
            <thead>
              <tr>
                <For each={props.block.headers}>{(header) => <th scope="col">{header}</th>}</For>
              </tr>
            </thead>
            <tbody>
              <For each={props.block.rows}>
                {(row) => (
                  <tr>
                    <For each={row}>{(cell) => <td>{cell}</td>}</For>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
        </div>
      );
    default:
      return assertNever(props.block);
  }
}

/** Renders already server-approved teaching blocks without interpreting their meaning. */
export function ContentBlockList(props: {
  readonly blocks: ReadonlyArray<QuestionContentBlock>;
  readonly publishedQuestionRevisionTuple: PublishedQuestionRevisionTuple;
  readonly questionImageUrl: QuestionImageUrlResolver;
}): JSX.Element {
  return (
    <div class="student-feedback-panel__blocks">
      <For each={props.blocks}>
        {(block) => (
          <StudentFeedbackBlock
            block={block}
            publishedQuestionRevisionTuple={props.publishedQuestionRevisionTuple}
            questionImageUrl={props.questionImageUrl}
          />
        )}
      </For>
    </div>
  );
}

function StudentFeedbackSection(props: {
  readonly title: string;
  readonly blocks: ReadonlyArray<QuestionContentBlock>;
  readonly publishedQuestionRevisionTuple: PublishedQuestionRevisionTuple;
  readonly questionImageUrl: QuestionImageUrlResolver;
}): JSX.Element {
  return (
    <section class="student-feedback-panel__section">
      <h3>{props.title}</h3>
      <ContentBlockList
        blocks={props.blocks}
        publishedQuestionRevisionTuple={props.publishedQuestionRevisionTuple}
        questionImageUrl={props.questionImageUrl}
      />
    </section>
  );
}

function studentFeedbackScoreText(feedback: StudentFeedback): string | undefined {
  if (feedback.pointsEarned !== undefined && feedback.pointsPossible !== undefined) {
    return `Score: ${formatPointScore(feedback.pointsEarned, feedback.pointsPossible)}`;
  }
  if (feedback.pointsEarned !== undefined) {
    return `Points earned: ${formatScoreValue(feedback.pointsEarned)}`;
  }
  if (feedback.pointsPossible !== undefined) {
    return `Points possible: ${formatScoreValue(feedback.pointsPossible)}`;
  }
  return undefined;
}

function scrollNewStudentFeedbackIntoView(heading: HTMLHeadingElement): void {
  const prefersReducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (!prefersReducedMotion) {
    heading.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
}

/**
 * Displays only the server-redacted DTO and optional public Student Response Inspection Feedback.
 * It has no grading, policy, Answer Key, or raw Student Response dependencies.
 */
export function StudentFeedbackPanel(props: StudentFeedbackPanelProps): JSX.Element {
  const headingId = `student-feedback-panel-heading-${createUniqueId()}`;
  const [heading, setHeading] = createSignal<HTMLHeadingElement>();
  const [advance, setAdvance] = createSignal<HTMLButtonElement>();
  let focusedStudentFeedback: StudentFeedback | undefined;
  const feedback = (): StudentFeedback | undefined => {
    return props.disclosure.kind === "released" ? props.disclosure.feedback : undefined;
  };

  createEffect(
    () => ({
      feedback: feedback(),
      heading: heading(),
      advance: advance(),
      delay: props.focusAdvanceDelayMs ?? 250,
    }),
    ({ feedback, heading: currentHeading, advance: currentAdvance, delay }) => {
      if (feedback === undefined) {
        focusedStudentFeedback = undefined;
        return;
      }
      if (focusedStudentFeedback === feedback) {
        return;
      }
      if (currentHeading === undefined || currentAdvance === undefined) {
        return;
      }
      focusedStudentFeedback = feedback;
      currentHeading.focus({ preventScroll: true });
      scrollNewStudentFeedbackIntoView(currentHeading);
      const timer = globalThis.setTimeout(() => {
        if (document.activeElement === currentHeading) {
          currentAdvance.focus({ preventScroll: true });
        }
      }, delay);
      return (): void => globalThis.clearTimeout(timer);
    },
  );

  const advanceLabel = (): string => props.advanceLabel ?? "Continue";
  const response = (): ReadonlyArray<QuestionContentBlock> => props.studentResponse ?? [];

  return (
    <section class="student-feedback-panel" aria-labelledby={headingId}>
      <style>{STUDENT_FEEDBACK_PANEL_STYLES}</style>
      <p class="visually-hidden" role="status" aria-live="polite">
        {studentFeedbackAnnouncement(props.disclosure)}
      </p>
      <h2 id={headingId} class="student-feedback-panel__heading" ref={setHeading} tabindex="-1">
        Student Feedback
      </h2>

      <Show when={hasBlocks(response())}>
        <StudentFeedbackSection
          title="Your response"
          blocks={response()}
          publishedQuestionRevisionTuple={props.publishedQuestionRevisionTuple}
          questionImageUrl={props.questionImageUrl}
        />
      </Show>

      <Show when={feedback()}>
        {(released) => (
          <>
            <section class="student-feedback-panel__section">
              <h3>{outcomeHeading(props.disclosure)}</h3>
              <Show when={studentFeedbackScoreText(released())}>
                {(score) => <p class="student-feedback-panel__score">{score()}</p>}
              </Show>
              <Show
                when={
                  studentFeedbackScoreText(released()) !== undefined ||
                  hasBlocks(released().choiceFeedback) ||
                  hasBlocks(released().correctFeedback) ||
                  hasBlocks(released().incorrectFeedback) ||
                  hasBlocks(released().generalFeedback) ||
                  hasBlocks(released().questionAnswer) ||
                  hasBlocks(released().questionAnswerExplanation)
                }
                fallback={
                  <p class="student-feedback-panel__empty">
                    No additional Student Feedback was provided.
                  </p>
                }
              >
                <></>
              </Show>
            </section>
            <Show when={hasBlocks(released().choiceFeedback)}>
              <StudentFeedbackSection
                title="Choice Feedback"
                blocks={released().choiceFeedback ?? []}
                publishedQuestionRevisionTuple={props.publishedQuestionRevisionTuple}
                questionImageUrl={props.questionImageUrl}
              />
            </Show>
            <Show when={hasBlocks(released().correctFeedback)}>
              <StudentFeedbackSection
                title="Correct Feedback"
                blocks={released().correctFeedback ?? []}
                publishedQuestionRevisionTuple={props.publishedQuestionRevisionTuple}
                questionImageUrl={props.questionImageUrl}
              />
            </Show>
            <Show when={hasBlocks(released().incorrectFeedback)}>
              <StudentFeedbackSection
                title="Incorrect Feedback"
                blocks={released().incorrectFeedback ?? []}
                publishedQuestionRevisionTuple={props.publishedQuestionRevisionTuple}
                questionImageUrl={props.questionImageUrl}
              />
            </Show>
            <Show when={hasBlocks(released().generalFeedback)}>
              <StudentFeedbackSection
                title="General Feedback"
                blocks={released().generalFeedback ?? []}
                publishedQuestionRevisionTuple={props.publishedQuestionRevisionTuple}
                questionImageUrl={props.questionImageUrl}
              />
            </Show>
            <Show when={hasBlocks(released().questionAnswer)}>
              <StudentFeedbackSection
                title="Question Answer"
                blocks={released().questionAnswer ?? []}
                publishedQuestionRevisionTuple={props.publishedQuestionRevisionTuple}
                questionImageUrl={props.questionImageUrl}
              />
            </Show>
            <Show when={hasBlocks(released().questionAnswerExplanation)}>
              <StudentFeedbackSection
                title="Answer Explanation"
                blocks={released().questionAnswerExplanation ?? []}
                publishedQuestionRevisionTuple={props.publishedQuestionRevisionTuple}
                questionImageUrl={props.questionImageUrl}
              />
            </Show>
          </>
        )}
      </Show>
      <Show
        when={
          props.disclosure.kind === "released" &&
          props.disclosure.assessmentScoringState !== "current"
        }
      >
        <p class="student-feedback-panel__empty">{studentFeedbackAnnouncement(props.disclosure)}</p>
      </Show>
      <Show when={props.disclosure.kind === "awaiting"}>
        <p class="student-feedback-panel__empty">{studentFeedbackAnnouncement(props.disclosure)}</p>
      </Show>

      <Show when={props.onAdvance !== undefined}>
        <button
          class="primary-action student-feedback-panel__advance"
          type="button"
          ref={setAdvance}
          onClick={() => props.onAdvance?.()}
        >
          {advanceLabel()}
        </button>
      </Show>
    </section>
  );
}
