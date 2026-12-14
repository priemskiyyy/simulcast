import { RealtimeClient } from "@priemskiyyy/simulcast";
import { centrifugo } from "@priemskiyyy/simulcast-centrifugo";

export const realtime = new RealtimeClient({
  adapter: centrifugo({ transport: "wss://example.com/connection/websocket" }),
});
