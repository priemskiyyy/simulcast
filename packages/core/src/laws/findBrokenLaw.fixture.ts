import type { Story } from "src/laws/World.fixture";
import { World, CHANNEL } from "src/laws/World.fixture";

const isSame = (left: unknown, right: unknown) =>
  JSON.stringify(left) === JSON.stringify(right);

/** Plays a story and names the first promise of the docs that it broke, or answers null. */
export const findBrokenLaw = ({ steps, inside }: Story) => {
  const world = new World(inside);

  for (const step of steps) {
    world.play(step);
    const broken = world.broken.at(0) ?? findBrokenNow(world);

    if (broken !== null) {
      return broken;
    }
  }

  return null;
};

const findBrokenNow = (world: World) => {
  const session = world.getSession();
  const isDemanded = session !== null && world.getListeners().length > 0;
  const { client } = world;

  if (world.getOpen().length !== (isDemanded ? 1 : 0)) {
    return `somebody listens and there is a session: one native subscription, otherwise none. There are ${world.getOpen().length}`;
  }

  if (world.openConnections.length !== (session === null ? 0 : 1)) {
    return `one connection for a session, otherwise none. There are ${world.openConnections.length}`;
  }

  const [connection] = world.openConnections;
  const wrongConnection = world.connections.find(
    (one) => one.disposeCount !== (one === connection ? 0 : 1),
  );

  if (wrongConnection !== undefined) {
    return `every connection is closed once, and this one ${wrongConnection.disposeCount} times`;
  }

  const wrongSubscription = world.told.find(
    ({ phase, subscription }) =>
      subscription.disposeCount !== (phase === "open" ? 0 : 1),
  );

  if (wrongSubscription !== undefined) {
    return `every subscription is closed once, and this one ${wrongSubscription.subscription.disposeCount} times`;
  }

  if (client.connection.get() !== (session?.state ?? "disconnected")) {
    return `the connection says what the provider of this session said last: ${session?.state ?? "disconnected"}, and not ${client.connection.get()}`;
  }

  if (client.native.get() !== (connection ?? null)) {
    return "native is the client of this session, or null";
  }

  const channel = client.channel(CHANNEL);

  if (!isSame(channel.status.get(), world.getStatus())) {
    return `the channel says what its provider said last, and a closed one is detached without an old error: ${JSON.stringify(world.getStatus())}, and not ${JSON.stringify(channel.status.get())}`;
  }

  if (channel.native.get() !== (world.getOpen().at(0)?.subscription ?? null)) {
    return "the native subscription of a channel is the open one, or null";
  }

  return null;
};
