export type Page = { kind: "call" | "alarm"; text: string };

/**
 * - `dialing`: not connected yet, and trying.
 * - `online`: connected.
 * - `asleep`: the line is gone. The pager wakes up and dials again by itself.
 * - `cut off`: the pager system has ended this pager. It never dials again.
 */
export type PagerState = "dialing" | "online" | "asleep" | "cut off";

export type WardEvents = {
  /** The ward delivers from now on. `replayed` says whether the pages of the gap before are coming again. */
  joined: (details: { replayed: boolean }) => void;
  /** The line is gone. The pager joins the ward again by itself. */
  lost: () => void;
  /** This pager may not hear the ward. It does not ask again. */
  refused: (reason: Error) => void;
  page: (page: Page) => void;
};

/** What the SDK of the pager system hands out. It starts to dial when it is created. */
export type Pager = {
  state: PagerState;
  onState: (listener: (state: PagerState) => void) => () => void;
  /** Joins a ward. Throws when the pager has joined it already. Answers a function that leaves it. */
  join: (ward: string, events: WardEvents) => () => void;
  close: () => void;
};
