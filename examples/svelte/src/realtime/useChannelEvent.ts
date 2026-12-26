import { createChannelEventHooks } from "@priemskiyyy/simulcast-svelte";
import { decodeEnvelope } from "example-shared";
import type { Events } from "src/realtime/Events";

export const { useChannelEvent } = createChannelEventHooks<Events>({
  decode: decodeEnvelope,
});
