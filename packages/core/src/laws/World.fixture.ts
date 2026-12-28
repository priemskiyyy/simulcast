import { createMockAdapter } from "src/mock/createMockAdapter";
import type {
  MockConnection,
  MockSubscription,
} from "src/mock/createMockAdapter";
import type { ChannelStatus } from "src/types/ChannelStatus";
import type { ConnectionState } from "src/types/ConnectionState";
import type { RealtimeAdapter } from "src/types/RealtimeAdapter";
import { assertUnreachable } from "src/utils/internal/assertUnreachable";
import { RealtimeClient } from "src/utils/RealtimeClient";

export const CHANNEL = "room";

/** What an application or a provider can do. */
export type Action =
  | "connect"
  | "disconnect"
  | "disconnect older"
  | "listen"
  | "leave"
  | "leave last"
  | "watch"
  | "unwatch"
  | "publish"
  | "subscribed"
  | "refused"
  | "connected"
  | "late";

/** Where the library calls somebody, who can act before it goes on. */
export type Moment =
  | "publication"
  | "status"
  | "connection"
  | "native"
  | "native subscription"
  | "diagnostic of the connection"
  | "diagnostic of the channel"
  | "diagnostic of the runtime"
  | "opening connection"
  | "closing connection"
  | "opening subscription"
  | "closing subscription";

/** What happens inside of a callback, the first time that it is called. `fail` is a provider that throws there. */
export type Inside = {
  moment: Moment;
  actions: readonly Action[] | "fail";
};

export type Story = { steps: readonly Action[]; inside: Inside | null };

type Session = {
  isEnded: boolean;
  connection: MockConnection | null;
  state: ConnectionState;
  /** Null until `connect` has answered: nobody can end a session before. */
  disconnect: (() => void) | null;
};

type Listener = {
  number: number;
  hasLeft: boolean;
  /** Null until `subscribe` has answered. */
  leave: (() => void) | null;
};

/** A native subscription. While it is closing, the provider still holds it, and nobody hears it any more. */
type Told = {
  connection: MockConnection;
  subscription: MockSubscription;
  phase: "open" | "closing" | "closed";
  status: ChannelStatus;
};

type Publication = {
  number: number;
  expected: Listener[];
  delivered: Listener[];
  told: Told;
};

const DETACHED: ChannelStatus = {
  state: "detached",
  error: null,
  recovered: false,
};

const REFUSED = { error: "refused" };

class PlannedFailure extends Error {}

/**
 * Plays a story on a client and writes down two things apart from each other:
 * what the application and the provider did, and what the adapter was asked
 * for. The laws compare the two. Nothing here reads the state of the client.
 */
export class World {
  client: RealtimeClient<MockConnection, unknown, MockSubscription>;
  sessions: Session[] = [];
  listeners: Listener[] = [];
  watchers: (() => void)[] = [];
  told: Told[] = [];
  openConnections: MockConnection[] = [];
  publications: Publication[] = [];
  /** Laws that can be broken in the middle of a story, and look right at its end. */
  broken: string[] = [];
  connections: MockConnection[];
  #inside: Inside | null;

  constructor(inside: Inside | null) {
    const mock = createMockAdapter();
    this.connections = mock.connections;
    this.client = new RealtimeClient({ adapter: this.#observe(mock.adapter) });
    this.#inside = inside;
    this.client.connection.subscribe(() => this.#pass("connection"));
    this.client.native.subscribe(() => this.#pass("native"));
    this.client.diagnostics.events.subscribe(({ source, type }) => {
      // Who joins here still hears the publication, which is nobody's loss.
      if (type === "publication") {
        return;
      }

      this.#pass(`diagnostic of the ${source}`);
    });
  }

  play = (action: Action) => {
    try {
      this.#act(action);
    } catch (error) {
      if (!(error instanceof PlannedFailure)) {
        throw error;
      }
    }
  };

  /** The session that was started last, unless it has ended or never began. */
  getSession = () => {
    const session = this.sessions.at(-1);

    if (session === undefined || session.isEnded) {
      return null;
    }

    return session;
  };

  getListeners = () => this.listeners.filter(({ hasLeft }) => !hasLeft);

  getOpen = () => this.told.filter(({ phase }) => phase === "open");

  getStatus = () => this.getOpen().at(-1)?.status ?? DETACHED;

  #pass = (moment: Moment) => {
    if (this.#inside?.moment !== moment) {
      return;
    }

    const { actions } = this.#inside;
    this.#inside = null;

    if (actions === "fail") {
      throw new PlannedFailure();
    }

    for (const action of actions) {
      this.play(action);
    }
  };

  #observe = (
    adapter: RealtimeAdapter<MockConnection, unknown, MockSubscription>,
  ): RealtimeAdapter<MockConnection, unknown, MockSubscription> => ({
    name: adapter.name,
    connect: (observer) => {
      const session = this.getSession();
      const connection = adapter.connect(observer);

      if (session !== null) {
        session.connection = connection.native;
      }

      this.openConnections.push(connection.native);
      this.#passOpening(
        "opening connection",
        () => {
          // Providers say so at once, while `connect` still runs.
          if (session !== null) {
            session.state = "connecting";
          }

          observer.state("connecting");
        },
        () => {
          this.openConnections = this.openConnections.filter(
            (open) => open !== connection.native,
          );
          connection.dispose();
        },
      );

      return {
        native: connection.native,
        subscribe: (request) => {
          const isTaken = this.told.some(
            (told) =>
              told.connection === connection.native && told.phase !== "closed",
          );

          if (isTaken) {
            this.broken.push("one native subscription at a time");
          }

          const subscription = connection.subscribe(request);
          const told: Told = {
            connection: connection.native,
            subscription: subscription.native,
            phase: "open",
            status: DETACHED,
          };
          this.told.push(told);
          this.#passOpening(
            "opening subscription",
            () => {
              told.status = { ...DETACHED, state: "subscribing" };
              request.observer.state("subscribing");
            },
            () => {
              told.phase = "closed";
              subscription.dispose();
            },
          );

          return {
            native: subscription.native,
            dispose: () => {
              subscription.dispose();
              told.phase = "closing";

              try {
                this.#pass("closing subscription");
              } finally {
                told.phase = "closed";
              }
            },
          };
        },
        dispose: () => {
          connection.dispose();
          this.openConnections = this.openConnections.filter(
            (open) => open !== connection.native,
          );
          this.#pass("closing connection");
        },
      };
    },
  });

  // A provider that throws while it opens something has opened nothing.
  #passOpening = (moment: Moment, report: () => void, undo: () => void) => {
    try {
      report();
      this.#pass(moment);
    } catch (error) {
      undo();
      throw error;
    }
  };

  #connect = () => {
    const session: Session = {
      isEnded: false,
      connection: null,
      state: "disconnected",
      disconnect: null,
    };
    this.sessions.push(session);

    try {
      session.disconnect = this.client.connect();
    } catch (error) {
      session.isEnded = true;
      throw error;
    }
  };

  #disconnect = (session: Session | undefined) => {
    if (typeof session?.disconnect !== "function") {
      return;
    }

    session.isEnded = true;
    session.disconnect();
  };

  #listen = () => {
    const listener: Listener = {
      number: this.listeners.length,
      hasLeft: false,
      leave: null,
    };
    this.listeners.push(listener);

    try {
      listener.leave = this.client
        .channel(CHANNEL)
        .subscribe(({ data }) => this.#hear(listener, data));
    } catch (error) {
      listener.hasLeft = true;
      throw error;
    }
  };

  #hear = (listener: Listener, data: unknown) => {
    if (listener.hasLeft) {
      this.broken.push("nobody hears anything after leaving");
    }

    const publication = this.publications.find(({ number }) => number === data);

    if (publication === undefined) {
      this.broken.push("a closed subscription is not heard any more");
      return;
    }

    publication.delivered.push(listener);
    this.#pass("publication");
  };

  #leave = (listener: Listener | undefined) => {
    if (typeof listener?.leave !== "function") {
      return;
    }

    listener.hasLeft = true;
    listener.leave();
  };

  #publish = () => {
    const told = this.getOpen().at(-1);

    if (told === undefined) {
      return;
    }

    // The provider can still be opening a subscription whose session is over. Nobody waits for that one.
    const isWanted = told.connection === this.getSession()?.connection;

    const publication: Publication = {
      number: this.publications.length,
      expected: isWanted ? this.getListeners() : [],
      delivered: [],
      told,
    };
    this.publications.push(publication);
    told.subscription.observer.publication({
      data: publication.number,
      native: null,
    });
    this.#checkDelivery(publication);
  };

  #checkDelivery = ({ expected, delivered, told }: Publication) => {
    const numbers = delivered.map(({ number }) => number);

    // Who left before their turn was skipped. When the channel closed, so was everybody after that.
    const missing = expected.filter(
      (listener) => !listener.hasLeft && !delivered.includes(listener),
    );
    const isOrdered = numbers.every(
      (number, index) => index === 0 || number > (numbers[index - 1] ?? -1),
    );

    if (!isOrdered || delivered.some((one) => !expected.includes(one))) {
      this.broken.push("everybody hears a publication once, in order");
    }

    if (told.phase === "open" && missing.length > 0) {
      this.broken.push("everybody who listens hears a publication");
    }
  };

  #report = (status: "subscribed" | "refused") => {
    const told = this.getOpen().at(-1);

    if (told === undefined) {
      return;
    }

    const { observer } = told.subscription;

    if (status === "subscribed") {
      told.status = { state: "subscribed", error: null, recovered: true };
      observer.state("subscribed", { recovered: true });
      return;
    }

    told.status = { state: "unsubscribed", error: null, recovered: false };
    observer.state("unsubscribed");

    if (this.getOpen().at(-1) !== told) {
      return;
    }

    told.status = { ...told.status, error: REFUSED };
    observer.error(REFUSED);
  };

  #reportLate = () => {
    for (const told of this.told.filter(({ phase }) => phase === "closed")) {
      told.subscription.observer.state("subscribed");
      told.subscription.observer.error(REFUSED);
      told.subscription.observer.publication({ data: "late", native: null });
    }

    const session = this.getSession();

    for (const connection of this.connections) {
      if (connection !== session?.connection) {
        connection.observer.state("connecting");
      }
    }
  };

  #act = (action: Action) => {
    if (action === "connect") {
      this.#connect();
      return;
    }

    if (action === "disconnect") {
      this.#disconnect(this.sessions.at(-1));
      return;
    }

    if (action === "disconnect older") {
      this.#disconnect(this.sessions.at(-2));
      return;
    }

    if (action === "listen") {
      this.#listen();
      return;
    }

    if (action === "leave") {
      this.#leave(this.getListeners().at(0));
      return;
    }

    if (action === "leave last") {
      this.#leave(this.getListeners().at(-1));
      return;
    }

    if (action === "watch") {
      const channel = this.client.channel(CHANNEL);
      const stops = [
        channel.status.subscribe(() => this.#pass("status")),
        channel.native.subscribe(() => this.#pass("native subscription")),
      ];
      this.watchers.push(() => {
        stops.forEach((stop) => stop());
      });
      return;
    }

    if (action === "unwatch") {
      this.watchers.pop()?.();
      return;
    }

    if (action === "publish") {
      this.#publish();
      return;
    }

    if (action === "connected") {
      const session = this.getSession();

      if (session?.connection) {
        session.state = "connected";
        session.connection.observer.state("connected");
      }

      return;
    }

    if (action === "late") {
      this.#reportLate();
      return;
    }

    if (action === "subscribed" || action === "refused") {
      this.#report(action);
      return;
    }

    assertUnreachable(action);
  };
}
