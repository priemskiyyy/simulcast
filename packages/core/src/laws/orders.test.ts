import { findBrokenLaw } from "src/laws/findBrokenLaw.fixture";
import { listStories } from "src/laws/listStories.fixture";
import type { Action } from "src/laws/World.fixture";
import { expect, test } from "vitest";

/*
 * Every short story of one channel, with something done inside of every
 * callback. SIMULCAST_DEPTH=1 makes each story one step longer. That is the
 * night: thirteen times as many, half a minute each.
 */
const DEPTH = Number.parseInt(process.env.SIMULCAST_DEPTH ?? "0", 10);

const PATIENCE = { timeout: 600_000 };

const play = (sizes: { length: number; inside: number; start?: Action[] }) => {
  let count = 0;

  for (const story of listStories(sizes)) {
    count += 1;
    const broken = findBrokenLaw(story);

    if (broken !== null) {
      expect.fail(`${broken}\n${JSON.stringify(story)}`);
    }
  }

  return count;
};

test("whatever is done inside of a callback, every law holds", PATIENCE, () => {
  const count = play({ length: 3 + DEPTH, inside: 1 });

  // A story that gets lost is lost in silence.
  expect(count).toBe(13 ** (3 + DEPTH) * (1 + 12 * 13 + 4));
});

test("two things done inside of one callback keep every law", PATIENCE, () => {
  const count = play({ length: 2 + DEPTH, inside: 2 });

  expect(count).toBe(13 ** (2 + DEPTH) * (1 + 12 * 13 ** 2 + 4));
});

test("a channel that is in use keeps every law", PATIENCE, () => {
  const count = play({
    start: ["connect", "listen", "listen", "watch", "refused"],
    length: 2 + DEPTH,
    inside: 1,
  });

  expect(count).toBe(13 ** (2 + DEPTH) * (1 + 12 * 13 + 4));
});
