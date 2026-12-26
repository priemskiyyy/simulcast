import { RealtimeClient } from "@priemskiyyy/simulcast";
import { fromPager } from "src/fromPager";
import { refetchAfterGap } from "src/refetchAfterGap";
import { expect, test, vi } from "vitest";
import { FakePager } from "./FakePager";

const start = () => {
  const pagers: FakePager[] = [];

  const createPager = () => {
    const pager = new FakePager();
    pagers.push(pager);

    return pager;
  };

  const client = new RealtimeClient({ adapter: fromPager({ createPager }) });

  const current = () => {
    const pager = pagers.at(-1);

    if (pager === undefined) {
      throw new Error("No pager was created");
    }

    return pager;
  };

  return { client, pagers, current };
};

test("each session has a pager of its own and closes it once", () => {
  const { client, pagers } = start();
  expect(pagers).toHaveLength(0);
  client.connect();
  const disconnect = client.connect();
  expect(pagers.map(({ isClosed }) => isClosed)).toEqual([1, 0]);
  disconnect();
  disconnect();
  expect(pagers.map(({ isClosed }) => isClosed)).toEqual([1, 1]);
});

test("the connection says whether the pager still tries", () => {
  const { client, current } = start();
  client.connect();
  const seen = [client.connection.get()];

  for (const state of ["online", "asleep", "cut off"] as const) {
    current().say(state);
    seen.push(client.connection.get());
  }

  expect(seen).toEqual([
    "connecting",
    "connected",
    "connecting",
    "disconnected",
  ]);
});

test("a ward is joined once, delivers its pages, and is left", () => {
  const { client, current } = start();
  client.connect();
  const ward = client.channel("ward 1");
  const heard = vi.fn();
  const leave = ward.subscribe(heard);
  const leaveToo = ward.subscribe(vi.fn());
  expect(ward.status.get().state).toBe("subscribing");
  expect(current().joins).toEqual(["ward 1"]);
  current().wards.get("ward 1")?.joined({ replayed: false });
  const page = { kind: "alarm", text: "bed 4" } as const;
  current().page("ward 1", page);

  expect(heard).toHaveBeenCalledExactlyOnceWith({
    event: "alarm",
    data: "bed 4",
    native: page,
  });
  leave();
  leaveToo();
  expect(current().wards.size).toBe(0);
});

test("a refused ward has stopped, and says why", () => {
  const { client, current } = start();
  client.connect();
  const ward = client.channel("ward 1");
  ward.subscribe(vi.fn());
  const reason = new Error("not your ward");
  current().wards.get("ward 1")?.refused(reason);

  expect(ward.status.get()).toMatchObject({
    state: "unsubscribed",
    error: { error: reason },
  });
});

test("a lost ward is still coming, and says whether the gap was replayed", () => {
  const { client, current } = start();
  client.connect();
  const ward = client.channel("ward 1");
  ward.subscribe(vi.fn());
  const events = current().wards.get("ward 1");
  events?.joined({ replayed: false });
  events?.lost();
  expect(ward.status.get().state).toBe("subscribing");
  events?.joined({ replayed: true });

  expect(ward.status.get()).toMatchObject({
    state: "subscribed",
    recovered: true,
  });
});

test("a ward asked for after the pager was cut off is not coming", () => {
  const { client, current } = start();
  client.connect();
  current().say("cut off");
  const ward = client.channel("ward 1");
  ward.subscribe(vi.fn());

  expect(ward.status.get().state).toBe("unsubscribed");
});

test("the app loads again after a gap that was not replayed, and only then", () => {
  const { client, current } = start();
  client.connect();
  client.channel("ward 1").subscribe(vi.fn());
  const refetch = vi.fn();
  refetchAfterGap(client, "ward 1", refetch);
  const events = current().wards.get("ward 1");
  events?.joined({ replayed: false });
  expect(refetch).toHaveBeenCalledTimes(0);
  events?.lost();
  events?.joined({ replayed: true });
  expect(refetch).toHaveBeenCalledTimes(0);
  events?.lost();
  expect(refetch).toHaveBeenCalledTimes(0);
  events?.joined({ replayed: false });
  expect(refetch).toHaveBeenCalledTimes(1);
});

test("a gap between two sessions counts too", () => {
  const { client, current } = start();
  client.connect();
  client.channel("ward 1").subscribe(vi.fn());
  const refetch = vi.fn();
  refetchAfterGap(client, "ward 1", refetch);
  current().wards.get("ward 1")?.joined({ replayed: false });
  client.connect();
  expect(refetch).toHaveBeenCalledTimes(0);
  current().wards.get("ward 1")?.joined({ replayed: false });

  expect(refetch).toHaveBeenCalledTimes(1);
});

test("watching for a gap joins nothing, and stops when it is told to", () => {
  const { client, current } = start();
  client.connect();
  const refetch = vi.fn();
  const stop = refetchAfterGap(client, "ward 1", refetch);
  expect(current().joins).toEqual([]);
  client.channel("ward 1").subscribe(vi.fn());
  const events = current().wards.get("ward 1");
  events?.joined({ replayed: false });
  stop();
  events?.lost();
  events?.joined({ replayed: false });

  expect(refetch).toHaveBeenCalledTimes(0);
});
