// Names a documentation example may use without declaring them. They stand
// for the reader's own application: its client, its event map, the values a
// component already has and the credentials it reads. Skills do not see them,
// since a skill imports everything it uses.
import type { QueryClient } from "@tanstack/react-query";
import type { Centrifuge, PublicationContext, Subscription } from "centrifuge";
import type { ReactNode } from "react";
import type {
  ChannelEventConfiguration,
  RealtimeAdapter,
  RealtimeClient,
} from "@priemskiyyy/simulcast";
import type {
  MockConnection,
  MockSubscription,
} from "@priemskiyyy/simulcast/mock";
import type { centrifugo } from "@priemskiyyy/simulcast-centrifugo";
import type { pusher } from "@priemskiyyy/simulcast-pusher";
import type { useMessageCreated as useApplicationMessageCreated } from "src/hooks/generated/useMessageCreated";
import type { Events as ApplicationEvents } from "src/realtime/Events";
import type {
  Message as ApplicationMessage,
  MessageSchema as ApplicationMessageSchema,
} from "src/realtime/MessageSchema";
import type { useChannelEvent as useApplicationChannelEvent } from "src/realtime/useChannelEvent";

type ClientOf<TAdapter> = TAdapter extends (
  ...options: never[]
) => RealtimeAdapter<infer TConnection, infer TPublication, infer TSubscription>
  ? RealtimeClient<TConnection, TPublication, TSubscription>
  : never;

declare global {
  type Message = ApplicationMessage;
  type Events = ApplicationEvents;

  const realtime: RealtimeClient<Centrifuge, PublicationContext, Subscription>;
  const pusherRealtime: ClientOf<typeof pusher>;
  const centrifugoRealtime: ClientOf<typeof centrifugo>;
  const adapter: ReturnType<typeof centrifugo>;
  const transport: string;
  const MessageSchema: typeof ApplicationMessageSchema;
  const decode: NonNullable<ChannelEventConfiguration["decode"]>;
  const useChannelEvent: typeof useApplicationChannelEvent;
  const useMessageCreated: typeof useApplicationMessageCreated;
  const queryClient: QueryClient;

  const accountId: string;
  const isAuthenticated: boolean;
  const roomId: string;
  const isRoomOpen: boolean;
  const text: string;
  /** A Solid accessor or a Vue getter of the channel name. */
  const channel: () => string;
  const onMessage: (message: Message) => void;
  const handleJoin: () => void;
  const report: (error: unknown) => void;

  const PUSHER_KEY: string;
  const SUPABASE_ANON_KEY: string;
  const token: string;
  const username: string;
  const password: string;
  const readToken: () => string;
  const channelToken: (channel: string) => string;
  const getAccessToken: () => Promise<string>;
  const fetchConnectionToken: () => Promise<string>;
  const fetchSubscriptionToken: (channel: string) => Promise<string>;

  // A component that renders nothing is a component in React and in Solid.
  const App: () => null;
  const Room: (props: { roomId: string }) => null;
  const LegacyFeature: () => ReactNode;
  const MigratedFeature: () => ReactNode;

  // What the first example of docs/testing.md created, which its later
  // examples keep using.
  const connections: MockConnection[];
  const connection: MockConnection;
  const subscription: MockSubscription;
  const unmount: () => void;
}
