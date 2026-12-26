import { differs, oracleProperty, pass, violation } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import fc from "fast-check";
import { CHANNELS, foldStory } from "src/laws/foldStory.fixture";
import type { ChannelStep, Moment, Step } from "src/laws/foldStory.fixture";
import { liveStory } from "src/laws/liveStory.fixture";
import type { ConnectionState } from "src/types/ConnectionState";

/*
 * Long stories of three channels, compared with a list of who listens and one
 * session or none. `orders.test.ts` plays every short story of one channel and
 * calls back into the library. This one asks what that cannot: that channels
 * leave each other alone, over many sessions, also when a provider refuses.
 */
const LAWS = {
  held: "the provider holds one subscription for each channel somebody listens to while there is a session, and nothing else",
  status:
    "each channel and the connection say what their provider said last, and a closed one says nothing of before",
  heard: "a publication reaches everybody who listens to its channel, in order",
};

const step: fc.Arbitrary<Step> = fc.oneof(
  {
    weight: 3,
    arbitrary: fc.record({ do: fc.constant<"connect">("connect") }),
  },
  {
    weight: 1,
    arbitrary: fc.record({ do: fc.constant<"disconnect">("disconnect") }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      do: fc.constant<"report">("report"),
      state: fc.constantFrom<ConnectionState[]>(
        "connecting",
        "connected",
        "disconnected",
      ),
    }),
  },
  {
    weight: 14,
    arbitrary: fc.record({
      do: fc.constantFrom<ChannelStep["do"][]>(
        "listen",
        "listen",
        "listen",
        "leave",
        "leave",
        "watch",
        "publish",
        "publish",
        "subscribed",
        "unsubscribed",
        "error",
        "refuse",
      ),
      channel: fc.constantFrom(...CHANNELS),
    }),
  },
);

const LONGEST = 40;

/** Something that random stories enter too rarely, and then whatever was drawn. */
const startWith =
  (...start: Step[]) =>
  (steps: Step[]) => [...start, ...steps.slice(0, LONGEST - start.length)];

const isMoment = (value: unknown): value is Moment =>
  typeof value === "object" && value !== null && "held" in value;

const changeLast = (
  trace: readonly Observation[],
  change: (moment: Moment) => Moment,
) =>
  trace.map((observation, index) => {
    if (index !== trace.length - 1 || !isMoment(observation.value)) {
      return observation;
    }

    return { ...observation, value: change(observation.value) };
  });

oracleProperty({
  id: "simulcast/stories",
  law: {
    statement:
      "For every story of three channels, what the application sees and what the provider holds follow from who listens and whether there is a session.",
    authority:
      "docs/client.md; docs/sessions.md; docs/internals/architecture.md",
    limits:
      "Nothing is called from inside of a callback, and the provider reports only when the story says so.",
  },
  owns: ["src/utils/RealtimeChannels.ts", "src/utils/RealtimeClient.ts"],
  histories: {
    arbitrary: fc.array(step, {
      minLength: 1,
      maxLength: LONGEST,
      size: "max",
    }),
    runs: 300,
    fixedSeeds: [20_261_226],
    states: [
      "two channels held at once",
      "a publication heard by two",
      "a refused subscription",
      "a session replaced while channels are held",
    ],
    constructed: [
      {
        name: "two channels move to the next session",
        enters: [
          "two channels held at once",
          "a session replaced while channels are held",
        ],
        build: startWith(
          { do: "connect" },
          { do: "listen", channel: "one" },
          { do: "listen", channel: "two" },
          { do: "connect" },
        ),
      },
      {
        name: "two hear one publication",
        enters: ["a publication heard by two"],
        build: startWith(
          { do: "listen", channel: "one" },
          { do: "listen", channel: "one" },
          { do: "connect" },
          { do: "publish", channel: "one" },
        ),
      },
      {
        name: "the provider refuses one of two channels",
        enters: ["a refused subscription"],
        build: startWith(
          { do: "connect" },
          { do: "listen", channel: "one" },
          { do: "refuse", channel: "two" },
          { do: "listen", channel: "two" },
        ),
      },
    ],
  },
  model: (steps) => foldStory(steps),
  reached: (steps, _trace, expected) => [
    ...(expected.some(({ held }) => held.length > 1)
      ? ["two channels held at once"]
      : []),
    ...(expected.some(({ heard }) => heard.length > 1)
      ? ["a publication heard by two"]
      : []),
    ...(expected.some(({ isRefused }) => isRefused)
      ? ["a refused subscription"]
      : []),
    ...(steps.some(
      (one, index) =>
        one.do === "connect" && (expected[index - 1]?.held.length ?? 0) > 0,
    )
      ? ["a session replaced while channels are held"]
      : []),
  ],
  driver: (steps, observe) => {
    for (const moment of liveStory(steps)) {
      observe("moment", moment);
    }
  },
  check: (_steps, trace, expected) => {
    for (const [index, { value }] of trace.entries()) {
      const truth = expected[index];

      if (!isMoment(value) || truth === undefined) {
        return violation(`step ${index}`, "nothing was observed", LAWS.held);
      }

      const at = `step ${index}`;
      const broken =
        differs(
          at,
          LAWS.held,
          { held: value.held, isRefused: value.isRefused },
          { held: truth.held, isRefused: truth.isRefused },
        ) ??
        differs(
          at,
          LAWS.status,
          { connection: value.connection, statuses: value.statuses },
          { connection: truth.connection, statuses: truth.statuses },
        ) ??
        differs(at, LAWS.heard, value.heard, truth.heard);

      if (broken) {
        return broken;
      }
    }

    return pass;
  },
  calibrations: [
    {
      name: "a channel is held twice",
      law: LAWS.held,
      history: { constructed: "two channels move to the next session" },
      corrupt: (trace) =>
        changeLast(trace, (moment) => ({
          ...moment,
          held: [...moment.held, "one"],
        })),
    },
    {
      name: "a closed channel keeps its error",
      law: LAWS.status,
      history: { constructed: "the provider refuses one of two channels" },
      corrupt: (trace) =>
        changeLast(trace, (moment) => ({
          ...moment,
          statuses: moment.statuses.map((status) => ({
            ...status,
            error: { error: "old" },
          })),
        })),
    },
    {
      name: "a publication is heard twice",
      law: LAWS.heard,
      history: { constructed: "two hear one publication" },
      corrupt: (trace) =>
        changeLast(trace, (moment) => ({
          ...moment,
          heard: [...moment.heard, 0],
        })),
    },
  ],
});
