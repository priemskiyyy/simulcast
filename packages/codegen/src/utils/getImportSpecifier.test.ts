import { getImportSpecifier } from "src/utils/getImportSpecifier";
import { expect, test } from "vitest";

test.each([
  ["/app/generated/.realtime/events.ts", "./.realtime/events.js"],
  ["/app/generated/events.ts", "./events.js"],
  ["/app/events.ts", "../events.js"],
])("%s is imported by a relative path", (filename, specifier) => {
  expect(getImportSpecifier("/app/generated", filename, "js")).toBe(specifier);
});
