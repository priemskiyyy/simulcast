import type { Action, Inside, Moment, Story } from "src/laws/World.fixture";

const ACTIONS: Action[] = [
  "connect",
  "disconnect",
  "disconnect older",
  "listen",
  "leave",
  "leave last",
  "watch",
  "unwatch",
  "publish",
  "subscribed",
  "refused",
  "connected",
  "late",
];

const MOMENTS: Moment[] = [
  "publication",
  "status",
  "connection",
  "native",
  "native subscription",
  "diagnostic of the connection",
  "diagnostic of the channel",
  "diagnostic of the runtime",
  "opening connection",
  "closing connection",
  "opening subscription",
  "closing subscription",
];

/** Here a provider can throw. */
const PROVIDER_MOMENTS = MOMENTS.filter((moment) =>
  /^(?:opening|closing) /.test(moment),
);

const FAILURES: Inside[] = PROVIDER_MOMENTS.map((moment) => ({
  moment,
  actions: "fail",
}));

function* listSteps(length: number): Generator<Action[], void, undefined> {
  if (length === 0) {
    yield [];
    return;
  }

  for (const steps of listSteps(length - 1)) {
    for (const action of ACTIONS) {
      yield [...steps, action];
    }
  }
}

/**
 * Every story of so many steps after the given start: alone, with a provider
 * that throws, and with every so many actions inside of every callback.
 */
export function* listStories({
  length,
  inside,
  start = [],
}: {
  length: number;
  inside: number;
  start?: Action[];
}): Generator<Story, void, undefined> {
  const reactions: Inside[] = MOMENTS.flatMap((moment) =>
    [...listSteps(inside)].map((actions) => ({ moment, actions })),
  );

  for (const next of listSteps(length)) {
    const steps = [...start, ...next];
    yield { steps, inside: null };

    for (const reaction of [...reactions, ...FAILURES]) {
      yield { steps, inside: reaction };
    }
  }
}
