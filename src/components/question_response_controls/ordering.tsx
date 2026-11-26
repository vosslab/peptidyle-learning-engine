// ordering.tsx - ordered-response controller with focus-preserving movement.

import { createSignal, For } from "solid-js";
import type { JSX } from "@solidjs/web";

import type { ResponseItemId } from "../../../generated/api/ResponseItemId";
import type { OrderingItem } from "../../../generated/api/OrderingItem";
import type { StudentResponse } from "../../../generated/api/StudentResponse";

import { handleQuestionResponseControlKeyDown } from "./keyboard";
import {
  Actions,
  createResponseController,
  Status,
  textFromBlocks,
  QuestionResponseContent,
  type OrderingResponseFormat,
  type QuestionResponseControlBodyProps,
} from "./common";

function moveItem(
  order: ReadonlyArray<ResponseItemId>,
  from: number,
  to: number,
): ReadonlyArray<ResponseItemId> {
  const next = [...order];
  const movedOrderingItem = next[from];
  if (movedOrderingItem === undefined || to < 0 || to >= next.length) return order;
  next.splice(from, 1);
  next.splice(to, 0, movedOrderingItem);
  return next;
}

function orderingItemById(
  items: ReadonlyArray<OrderingItem>,
  id: ResponseItemId,
): OrderingItem | undefined {
  return items.find((item) => item.id === id);
}

export function OrderingResponse(
  props: QuestionResponseControlBodyProps<OrderingResponseFormat>,
): JSX.Element {
  const initialOrder =
    (props.initialResponse?.kind === "ordering" ? props.initialResponse.order : undefined) ??
    props.responseFormat.items.map((item) => item.id);
  const [order, setOrder] = createSignal<ReadonlyArray<ResponseItemId>>(initialOrder);
  const [movementAnnouncement, setMovementAnnouncement] = createSignal("");
  const controller = createResponseController(props, {
    kind: "ordering",
    order: [...initialOrder],
  });
  const response = (): StudentResponse => ({ kind: "ordering", order: [...order()] });
  function update(next: ReadonlyArray<ResponseItemId>): void {
    setOrder(next);
    void controller.edit({ kind: "ordering", order: [...next] });
  }
  function rowId(id: ResponseItemId): string {
    return `${props.attemptId}-order-${id}`;
  }
  function focusMovedItem(id: ResponseItemId, preferredDirection: "earlier" | "later"): void {
    queueMicrotask(() => {
      const row = document.getElementById(rowId(id));
      const preferred = row?.querySelector<HTMLButtonElement>(
        `[data-order-direction="${preferredDirection}"]:not(:disabled)`,
      );
      const fallback = row?.querySelector<HTMLButtonElement>("button:not(:disabled)");
      (preferred ?? fallback)?.focus();
    });
  }
  function moveOrderItem(
    id: ResponseItemId,
    from: number,
    to: number,
    preferredDirection: "earlier" | "later",
  ): void {
    const next = moveItem(order(), from, to);
    if (next === order()) return;
    update(next);
    const orderingItem = orderingItemById(props.responseFormat.items, id);
    setMovementAnnouncement(
      `${orderingItem === undefined ? "Ordering Item" : textFromBlocks(orderingItem.body)} moved to position ${to + 1}.`,
    );
    focusMovedItem(id, preferredDirection);
  }
  function handleOrderArrow(event: KeyboardEvent, id: ResponseItemId, index: number): void {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    const direction = event.key === "ArrowUp" ? "earlier" : "later";
    const nextIndex = index + (direction === "earlier" ? -1 : 1);
    if (nextIndex < 0 || nextIndex >= order().length) return;
    event.preventDefault();
    moveOrderItem(id, index, nextIndex, direction);
  }
  function save(): void {
    void controller.save(response());
  }
  return (
    <section
      class="question-response-control"
      data-phase={controller.phase().kind}
      onKeyDown={(event) =>
        handleQuestionResponseControlKeyDown(event, props.onEscape, save, controller.canSave)
      }
    >
      <fieldset
        aria-describedby={`${props.attemptId}-order-help ${props.attemptId}-order-movement ${props.attemptId}-format-status`}
        aria-invalid={controller.invalid() ? "true" : "false"}
        disabled={controller.locked()}
      >
        <legend>Put the Ordering Items in order</legend>
        <p class="keyboard-instructions" id={`${props.attemptId}-order-help`}>
          Tab to a move control and press Space to activate it. Shortcut: use the Up or Down Arrow
          key on the focused move control.
        </p>
        <p
          class="visually-hidden"
          id={`${props.attemptId}-order-movement`}
          role="status"
          aria-live="polite"
        >
          {movementAnnouncement()}
        </p>
        <ol class="ordering-list">
          <For each={order()}>
            {(id, index) => {
              return (
                <li class="ordering-row" id={rowId(id)}>
                  <QuestionResponseContent
                    blocks={
                      orderingItemById(props.responseFormat.items, id)?.body ?? [
                        { kind: "text", markdown: "Unavailable Ordering Item" },
                      ]
                    }
                    context={props}
                  />
                  <button
                    class="order-action"
                    type="button"
                    data-order-direction="earlier"
                    disabled={index() === 0 || controller.locked()}
                    onClick={() => moveOrderItem(id, index(), index() - 1, "earlier")}
                    onKeyDown={(event) => handleOrderArrow(event, id, index())}
                    aria-label={`Move Ordering Item ${index() + 1} earlier`}
                  >
                    Up
                  </button>
                  <button
                    class="order-action"
                    type="button"
                    data-order-direction="later"
                    disabled={index() === order().length - 1 || controller.locked()}
                    onClick={() => moveOrderItem(id, index(), index() + 1, "later")}
                    onKeyDown={(event) => handleOrderArrow(event, id, index())}
                    aria-label={`Move Ordering Item ${index() + 1} later`}
                  >
                    Down
                  </button>
                </li>
              );
            }}
          </For>
        </ol>
      </fieldset>
      <Status attemptId={props.attemptId} controller={controller} />
      <Actions
        disabled={!controller.canSave() || controller.locked()}
        onSave={save}
        saveLabel={props.saveLabel}
        onEscape={props.onEscape}
      />
    </section>
  );
}
