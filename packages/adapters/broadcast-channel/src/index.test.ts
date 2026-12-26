import * as api from "src/index";
import { expect, test } from "vitest";

test("the package exposes the adapter factory", () => {
  expect(Object.keys(api)).toEqual(["broadcastChannel"]);
});
