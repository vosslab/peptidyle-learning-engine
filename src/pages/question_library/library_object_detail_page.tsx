// library_object_detail_page.tsx - one direct Library URL for Question and Pool detail.

import type { JSX } from "@solidjs/web";
import { useParams } from "@solidjs/router";
import { Show } from "solid-js";

import { useApplicationApi } from "../../api/application_api";
import { createKeyedCollectionRead } from "../../components/search_block/keyed_collection_read";
import { PageFrame } from "../../components/page_frame/page_frame";
import { parseQuestionRouteId } from "../../navigation/public_route";
import { QuestionDetailPage } from "./question_detail_page";
import { QuestionPoolDetail } from "./question_pool_detail";

/** Resolves the authorized Library object kind before rendering its existing detail surface. */
export function LibraryObjectDetailPage(): JSX.Element {
  const applicationApi = useApplicationApi();
  const params = useParams();
  const resolved = createKeyedCollectionRead(
    () => params["questionId"] ?? "",
    async (publicId) => {
      if (parseQuestionRouteId(publicId) === null) {
        throw new Error("The Library object ID address is incomplete.");
      }
      return { publicId, kind: await applicationApi.client.getLibraryObjectKind(publicId) };
    },
  );

  return (
    <Show
      when={resolved.loading()}
      fallback={
        <Show
          when={resolved.error() === undefined && resolved.value()}
          keyed
          fallback={
            <PageFrame routeSurface="questionDetail">
              <section class="route-error" role="alert">
                <h2>Library object unavailable</h2>
                <p>Return to the library and try again.</p>
                <button type="button" onClick={() => void resolved.reload()}>
                  Retry Library detail
                </button>
              </section>
            </PageFrame>
          }
        >
          {(object) => (
            <Show
              when={object.kind.kind === "question"}
              fallback={<QuestionPoolDetail poolId={object.publicId} />}
            >
              <QuestionDetailPage />
            </Show>
          )}
        </Show>
      }
    >
      <PageFrame routeSurface="questionDetail">
        <p class="loading-state" role="status">
          Loading Library detail...
        </p>
      </PageFrame>
    </Show>
  );
}
