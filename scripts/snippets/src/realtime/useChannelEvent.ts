import { createChannelEventHooks } from "@priemskiyyy/simulcast-react";
import type { Events } from "src/realtime/Events";

export const { useChannelEvent } = createChannelEventHooks<Events>();
