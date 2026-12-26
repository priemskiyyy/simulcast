import type { Page } from "src/pager";
import { expect, test } from "vitest";

test("a page has a kind and a text", () => {
  const page: Page = { kind: "call", text: "bed 4" };

  expect(page.text).toBe("bed 4");
});
