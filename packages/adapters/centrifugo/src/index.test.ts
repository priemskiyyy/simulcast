import * as api from "src/index";
import { expect, test } from "vitest";

test("the entry exposes the adapter factory", () => {
  expect(Object.keys(api)).toEqual(["centrifugo"]);
});
