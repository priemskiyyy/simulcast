import { refetchAfterGap } from "src/refetchAfterGap";
import { expect, test } from "vitest";

test("it is there", () => {
  expect(typeof refetchAfterGap).toBe("function");
});
