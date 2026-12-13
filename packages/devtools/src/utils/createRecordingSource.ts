import { createSignal } from "solid-js";
import type { RealtimeClient } from "@priemskiyyy/simulcast";
import { EventLog } from "src/utils/EventLog";

/** What every presentation renders from. The log belongs to the owner, so recorded events outlive a mount. */
export const createRecordingSource = (
  client: RealtimeClient,
  maxEvents: number,
) => {
  const [currentClient, setClient] = createSignal(client);
  const [currentMaxEvents, setMaxEvents] = createSignal(maxEvents);

  return {
    source: {
      client: currentClient,
      maxEvents: currentMaxEvents,
      log: new EventLog(maxEvents),
    },
    setClient: (next: RealtimeClient) => {
      setClient(() => next);
    },
    setMaxEvents: (next: number) => {
      setMaxEvents(next);
    },
  };
};
