import { RealtimeClient } from "@priemskiyyy/simulcast";
import { ably } from "@priemskiyyy/simulcast-ably";
import { expect, onTestFinished, test, vi } from "vitest";
import { ablyFixture } from "./ablyFixture";

const suspend = async (provider: Awaited<ReturnType<typeof ablyFixture>>) => {
  await expect.poll(() => provider.client.connection.get()).toBe("connected");
  await provider.stop();
  await expect
    .poll(() => provider.client.native.get()?.connection.state)
    .toBe("suspended");
};

test("Ably: a channel demanded while the connection is suspended attaches once it is back", async () => {
  const provider = await ablyFixture();
  const room = provider.client.channel("room");
  const handleMessage = vi.fn();
  onTestFinished(provider.client.connect());
  await suspend(provider);
  onTestFinished(room.subscribe(({ data }) => handleMessage(data)));

  expect(room.status.get().state).toBe("subscribing");
  await provider.start();
  await expect.poll(() => room.status.get().state).toBe("subscribed");
  await expect.poll(() => handleMessage.mock.calls).toEqual([["room"]]);
  expect(provider.attached).toEqual(["room"]);
});

test("Ably: a channel that was left while the connection was suspended stays away", async () => {
  const provider = await ablyFixture();
  onTestFinished(provider.client.connect());
  await suspend(provider);
  provider.client.channel("left").subscribe(vi.fn())();
  onTestFinished(provider.client.channel("room").subscribe(vi.fn()));
  await provider.start();
  await expect
    .poll(() => provider.client.channel("room").status.get().state)
    .toBe("subscribed");

  expect(provider.attached).toEqual(["room"]);
});

test("Ably: a channel that must not attach on its own is not attached after a gap", async () => {
  const provider = await ablyFixture({
    getChannelOptions: (name) => ({ attachOnSubscribe: name !== "manual" }),
  });
  onTestFinished(provider.client.connect());
  await suspend(provider);
  onTestFinished(provider.client.channel("manual").subscribe(vi.fn()));
  onTestFinished(provider.client.channel("room").subscribe(vi.fn()));
  await provider.start();
  await expect
    .poll(() => provider.client.channel("room").status.get().state)
    .toBe("subscribed");

  expect(provider.attached).toEqual(["room"]);
});

test("Ably: a denied channel can be subscribed again, and says so when it is denied again", async () => {
  const provider = await ablyFixture();
  const room = provider.client.channel("room");
  provider.allow(false);
  const leave = room.subscribe(vi.fn());
  onTestFinished(provider.client.connect());
  await expect.poll(() => room.status.get().state).toBe("unsubscribed");
  leave();

  const leaveAgain = room.subscribe(vi.fn());
  await expect.poll(() => room.status.get().state).toBe("unsubscribed");
  expect(room.status.get().error).toMatchObject({ error: { code: 40_160 } });
  leaveAgain();

  provider.allow(true);
  const handleMessage = vi.fn();
  onTestFinished(room.subscribe(handleMessage));
  await expect.poll(() => room.status.get().state).toBe("subscribed");
  await expect.poll(() => handleMessage.mock.calls.length).toBe(1);
  expect(room.status.get().error).toBeNull();
});

test("Ably: a denied channel that must not attach on its own waits for the application", async () => {
  const provider = await ablyFixture({
    getChannelOptions: () => ({ attachOnSubscribe: false }),
  });
  const room = provider.client.channel("room");
  onTestFinished(provider.client.connect());
  await expect.poll(() => provider.client.connection.get()).toBe("connected");
  provider.allow(false);
  const leave = room.subscribe(vi.fn());
  await expect(room.native.get()?.attach()).rejects.toMatchObject({
    code: 40_160,
  });
  leave();

  provider.allow(true);
  const handleMessage = vi.fn();
  onTestFinished(room.subscribe(({ data }) => handleMessage(data)));
  onTestFinished(provider.client.channel("other").subscribe(vi.fn()));
  // The answer for another channel comes after anything that was sent for this one.
  await provider.client.channel("other").native.get()?.attach();
  expect(provider.attached).toEqual(["other"]);
  expect(room.status.get().state).toBe("unsubscribed");

  await room.native.get()?.attach();
  await expect.poll(() => handleMessage.mock.calls).toEqual([["room"]]);
  expect(room.status.get().state).toBe("subscribed");
  expect(provider.attached).toEqual(["other", "room"]);
});

test("Ably: a channel demanded after the connection failed is unsubscribed", async () => {
  const client = new RealtimeClient({
    adapter: ably({
      options: {
        authCallback: (_parameters, answer) =>
          answer(
            { name: "", code: 40_300, statusCode: 403, message: "no" },
            null,
          ),
        logLevel: 0,
      },
    }),
  });
  const early = client.channel("early");
  const late = client.channel("late");
  onTestFinished(early.subscribe(vi.fn()));
  onTestFinished(client.connect());
  // Ably says `connecting` a moment after it was asked, so the first answer is no answer.
  await expect.poll(() => client.native.get()?.connection.state).toBe("failed");
  onTestFinished(late.subscribe(vi.fn()));

  expect(early.status.get().state).toBe("unsubscribed");
  expect(late.status.get().state).toBe("unsubscribed");
});
