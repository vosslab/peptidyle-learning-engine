// Browser-owned lifecycle for one authorized same-origin course banner Blob.

import { createEffect, createSignal, type Accessor } from "solid-js";

import type { CourseBannerId } from "../../../generated/api/CourseBannerId";
import type { ApiClient } from "../../api/client";

/** Creates one ephemeral object URL and revokes it on replacement or unmount. */
export function createCourseBannerUrl(
  bannerId: Accessor<CourseBannerId | null>,
  client: Pick<ApiClient, "fetchCourseBanner">,
): Accessor<string | undefined> {
  const [delivery, setDelivery] = createSignal<{ id: CourseBannerId; url: string }>();

  createEffect(bannerId, (id) => {
    setDelivery(undefined);
    if (id === null) return;
    let active = true;
    let url: string | undefined;
    void client.fetchCourseBanner(id).then(
      (blob) => {
        if (!active || bannerId() !== id) return;
        url = URL.createObjectURL(blob);
        setDelivery({ id, url });
      },
      () => {
        // Artwork is optional. An unavailable banner leaves the entry page usable.
      },
    );
    return (): void => {
      active = false;
      if (url !== undefined) URL.revokeObjectURL(url);
    };
  });
  return () => {
    const current = delivery();
    return current?.id === bannerId() ? current?.url : undefined;
  };
}
