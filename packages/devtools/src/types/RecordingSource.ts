import type { Accessor } from "solid-js";
import type { RealtimeClient } from "@priemskiyyy/simulcast";
import type { EventLog } from "src/utils/EventLog";

export type RecordingSource = {
  client: Accessor<RealtimeClient>;
  maxEvents: Accessor<number>;
  log: EventLog;
};
