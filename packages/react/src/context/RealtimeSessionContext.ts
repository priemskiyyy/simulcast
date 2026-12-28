import { createContext } from "react";

/** Whether the session that runs is the one that React shows. */
export const RealtimeSessionContext = createContext<() => boolean>(() => true);
