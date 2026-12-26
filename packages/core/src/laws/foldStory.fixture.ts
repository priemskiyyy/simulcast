import type { ChannelStatus } from "src/types/ChannelStatus";
import type { ConnectionState } from "src/types/ConnectionState";
import { assertUnreachable } from "src/utils/internal/assertUnreachable";

export type ChannelName = "one" | "two" | "three";

export const CHANNELS: ChannelName[] = ["one", "two", "three"];

export type ChannelStep = {
  do:
    | "listen"
    | "leave"
    | "watch"
    | "publish"
    | "subscribed"
    | "unsubscribed"
    | "error"
    | "refuse";
  channel: ChannelName;
};

export type Step =
  | { do: "connect" }
  | { do: "disconnect" }
  | { do: "report"; state: ConnectionState }
  | ChannelStep;

/** What an application can see after a step, and what the provider holds. */
export type Moment = {
  connection: ConnectionState;
  statuses: ChannelStatus[];
  /** The channels the provider holds a subscription for, by name. */
  held: string[];
  /** Who heard the publication of this step, in order. */
  heard: number[];
  isRefused: boolean;
};

type Truth = {
  connection: ConnectionState | null;
  listeners: { channel: ChannelName; number: number }[];
  held: Map<ChannelName, ChannelStatus>;
  /** The provider refuses this one the next time. One at a time, because nobody promises the order in which a session asks for its channels. */
  refusing: ChannelName | null;
  count: number;
};

const DETACHED: ChannelStatus = {
  state: "detached",
  error: null,
  recovered: false,
};

const isDemanded = (truth: Truth, channel: ChannelName) =>
  truth.listeners.some((listener) => listener.channel === channel);

/** Opens what is demanded and not held. Answers whether the provider refused. */
const openDemanded = (truth: Truth) => {
  if (truth.connection === null) {
    return false;
  }

  for (const channel of CHANNELS) {
    if (!isDemanded(truth, channel) || truth.held.has(channel)) {
      continue;
    }

    if (truth.refusing === channel) {
      truth.refusing = null;
      return true;
    }

    truth.held.set(channel, DETACHED);
  }

  return false;
};

const endSession = (truth: Truth) => {
  truth.connection = null;
  truth.held.clear();
};

const changeStatus = (
  truth: Truth,
  channel: ChannelName,
  change: (status: ChannelStatus) => ChannelStatus,
) => {
  const status = truth.held.get(channel);

  if (status !== undefined) {
    truth.held.set(channel, change(status));
  }
};

const takeStep = (
  truth: Truth,
  step: Step,
): Pick<Moment, "heard" | "isRefused"> => {
  const quiet = { heard: [], isRefused: false };

  if (step.do === "connect") {
    endSession(truth);
    truth.connection = "disconnected";

    if (openDemanded(truth)) {
      endSession(truth);
      return { heard: [], isRefused: true };
    }

    return quiet;
  }

  if (step.do === "disconnect") {
    endSession(truth);
    return quiet;
  }

  if (step.do === "report") {
    if (truth.connection !== null) {
      truth.connection = step.state;
    }

    return quiet;
  }

  const { channel } = step;

  if (step.do === "listen") {
    const listener = { channel, number: truth.count };
    truth.count += 1;
    truth.listeners.push(listener);

    if (openDemanded(truth)) {
      truth.listeners.pop();
      return { heard: [], isRefused: true };
    }

    return quiet;
  }

  if (step.do === "leave") {
    const index = truth.listeners.findIndex((one) => one.channel === channel);

    if (index !== -1) {
      truth.listeners.splice(index, 1);
    }

    if (!isDemanded(truth, channel)) {
      truth.held.delete(channel);
    }

    return quiet;
  }

  if (step.do === "publish") {
    if (!truth.held.has(channel)) {
      return quiet;
    }

    return {
      heard: truth.listeners
        .filter((one) => one.channel === channel)
        .map(({ number }) => number),
      isRefused: false,
    };
  }

  if (step.do === "refuse") {
    truth.refusing = channel;
    return quiet;
  }

  if (step.do === "subscribed") {
    changeStatus(truth, channel, () => ({
      state: "subscribed",
      error: null,
      recovered: true,
    }));
    return quiet;
  }

  if (step.do === "unsubscribed") {
    changeStatus(truth, channel, ({ error }) => ({
      state: "unsubscribed",
      error,
      recovered: false,
    }));
    return quiet;
  }

  if (step.do === "error") {
    changeStatus(truth, channel, (status) => ({
      ...status,
      error: { error: "refused" },
    }));
    return quiet;
  }

  // Watching changes nothing, which is a promise too.
  if (step.do === "watch") {
    return quiet;
  }

  return assertUnreachable(step.do);
};

/**
 * The simple truth, written from docs/client.md and docs/sessions.md: a list
 * of who listens to which channel, and one session or none. It never looks at
 * the library.
 */
export const foldStory = (steps: readonly Step[]): Moment[] => {
  const truth: Truth = {
    connection: null,
    listeners: [],
    held: new Map<ChannelName, ChannelStatus>(),
    refusing: null,
    count: 0,
  };

  return steps.map((step) => {
    const { heard, isRefused } = takeStep(truth, step);

    return {
      connection: truth.connection ?? "disconnected",
      statuses: CHANNELS.map((channel) => truth.held.get(channel) ?? DETACHED),
      held: CHANNELS.filter((channel) => truth.held.has(channel)),
      heard,
      isRefused,
    };
  });
};
