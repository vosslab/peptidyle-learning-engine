// Instructor WeBWorK generated-example capture through the published Question Library.
// Selector contract: the search handoff and result rows are owned by library_workspace.tsx; the
// generated-example iframe is owned by question_detail_page.tsx and its document by WeBWorK.

import type { Page } from "playwright";

import type { ScenarioRuntime } from "./runtime";
import { catalogScreenshotFilename } from "./filenames";
import {
  viewportCoverage,
  type CaptureDeclaration,
  type ScenarioDefinition,
} from "./scenario_types";
import { enterInstructor, findCurrentBpwQuestion, followCaptureLink } from "./visible_workflows";

const ANSWER_KEY_TEXT = /answer key|correct answer|correct feedback|private source/iu;

interface GeneratedExample {
  readonly checkpoint: string;
  readonly questionType: "multipleChoice" | "matching";
  readonly format: "webworkPg" | "webworkPgml";
  readonly control: "input[type=radio]" | "select";
  readonly state: string;
  readonly caption: string;
}

const GENERATED_EXAMPLES: ReadonlyArray<GeneratedExample> = [
  {
    checkpoint: "webwork_generated_example",
    questionType: "multipleChoice",
    format: "webworkPgml",
    control: "input[type=radio]",
    state: "current imported PGML multiple-choice example",
    caption: "Answer-free current WeBWorK PGML multiple-choice example",
  },
  {
    checkpoint: "webwork_pgml_matching",
    questionType: "matching",
    format: "webworkPgml",
    control: "select",
    state: "current imported PGML matching example",
    caption: "Answer-free current WeBWorK PGML matching example",
  },
  {
    checkpoint: "webwork_pg_multiple_choice",
    questionType: "multipleChoice",
    format: "webworkPg",
    control: "input[type=radio]",
    state: "current imported PG multiple-choice example",
    caption: "Answer-free current WeBWorK PG multiple-choice example",
  },
];

async function renderedAnswerFreePreview(page: Page, example: GeneratedExample): Promise<void> {
  const preview = page.locator("iframe.question-library-webwork-preview");
  await preview.waitFor();
  await preview.scrollIntoViewIfNeeded();
  const document = preview.contentFrame();
  // A renderer-owned form proves this is a rendered WeBWorK document, not the empty iframe shell.
  await document.locator("form").waitFor();
  await document.locator(example.control).first().waitFor();
  const visibleText = await document.locator("body").innerText();
  if (ANSWER_KEY_TEXT.test(visibleText)) {
    throw new Error("WeBWorK generated example exposed answer-key text");
  }
  if ((await document.locator("input[type=radio]:checked").count()) !== 0) {
    throw new Error("WeBWorK generated example has a selected response");
  }
  const hasSelectedValue = await document
    .locator("select")
    .evaluateAll((controls) =>
      controls.some((control) => (control as HTMLSelectElement).value !== ""),
    );
  if (hasSelectedValue) throw new Error("WeBWorK generated example has a selected response");
}

async function captureGeneratedExample(
  runtime: ScenarioRuntime,
  example: GeneratedExample,
): Promise<void> {
  const session = await runtime.open(example.checkpoint);
  const page = session.page;
  try {
    await enterInstructor(page);
    const match = await findCurrentBpwQuestion(page, {
      backend: "webwork",
      questionType: example.questionType,
      questionFormat: example.format,
    });
    const title = match.metadata.questionTitle;
    const searchPage = new URL("/library", page.url());
    searchPage.search = new URLSearchParams({
      kind: "questions",
      questions: "all",
      search: `"${title}"`,
    }).toString();
    await page.goto(searchPage.href);
    const result = page.locator(`[data-record-id="${match.questionId}"]`);
    await result.getByText(title, { exact: true }).waitFor();
    await followCaptureLink(page, result.getByRole("link", { name: "Open", exact: true }));
    await page.getByRole("main", { name: title, exact: true }).waitFor();
    await page.getByRole("region", { name: "Question prompt", exact: true }).waitFor();
    await renderedAnswerFreePreview(page, example);
    await runtime.captureCheckpoint(session, example.checkpoint);
  } finally {
    await runtime.close(session);
  }
}

async function instructorWebwork(runtime: ScenarioRuntime): Promise<void> {
  for (const example of GENERATED_EXAMPLES) await captureGeneratedExample(runtime, example);
}

function generatedExampleCapture(example: GeneratedExample): CaptureDeclaration {
  return {
    checkpoint: example.checkpoint,
    filenameStem: catalogScreenshotFilename(
      "questions",
      "browseQuestionLibrary",
      example.checkpoint,
    ),
    area: "question library",
    workflow: "generated Question preview",
    state: example.state,
    viewport: "laptop",
    privacyProfile: "instructor_answer_free",
    caption: example.caption,
  };
}

export const INSTRUCTOR_WEBWORK_SCENARIOS: ReadonlyArray<ScenarioDefinition> = [
  {
    id: "instructor_webwork",
    role: "instructor",
    captures: GENERATED_EXAMPLES.map(generatedExampleCapture),
    viewportCoverage: viewportCoverage(["laptop"], {
      tablet: {
        target: "webwork_generated_example",
        reason:
          "webwork_generated_example captures the rendered answer-free WeBWorK preview on the Instructor Question Library detail route as a laptop representative substitution. The tablet layout remains unverified until a tablet replay is captured.",
      },
      phone: {
        target: "webwork_generated_example",
        reason:
          "webwork_generated_example captures the rendered answer-free WeBWorK preview on the Instructor Question Library detail route as a laptop representative substitution. The phone layout remains unverified until a phone replay is captured.",
      },
      square: {
        target: "webwork_generated_example",
        reason:
          "webwork_generated_example captures the rendered answer-free WeBWorK preview on the Instructor Question Library detail route as a laptop representative substitution. The square layout remains unverified until a square replay is captured.",
      },
    }),
    run: instructorWebwork,
  },
];
