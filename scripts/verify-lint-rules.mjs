import assert from "node:assert/strict";
import { ESLint } from "eslint";

// A rule that never fires looks the same as code that follows it. This writes one wrong line for each rule.
const eslint = new ESLint();

const TYPESCRIPT = [
  "packages/core/src/utils/lint-probe.ts",
  "packages/core/src/utils/lint-probe.test.ts",
  "packages/adapters/ably/src/lint-probe.ts",
  "packages/react/src/hooks/lint-probe.ts",
  "packages/svelte/src/lint-probe.svelte.ts",
  "examples/react/src/lint-probe.ts",
  "tests/providers/src/lint-probe.ts",
];

const REACT = [
  "packages/react/src/hooks/lint-probe.ts",
  "packages/devtools/src/react.ts",
  "packages/adapters/centrifugo/src/hooks/lint-probe.ts",
  "examples/react/src/lint-probe.ts",
  "examples/expo/lint-probe.ts",
];

const syntax = [
  ["enum State { Ready }", "no-restricted-syntax"],
  ["switch (1) { default: break; }", "no-restricted-syntax"],
  ["void Promise.resolve();", "no-restricted-syntax"],
  [
    "interface Value { key: string }",
    "@typescript-eslint/consistent-type-definitions",
  ],
  ["const value: any = 1;", "@typescript-eslint/no-explicit-any"],
  [
    'import { Value } from "src/value";\n\ntype Copy = Value;',
    "@typescript-eslint/consistent-type-imports",
  ],
  ["const value = 1;", "@typescript-eslint/no-unused-vars"],
];

const conditionalHook =
  'import { useState } from "react";\n\nexport const useValue = (flag: boolean) => {\n  if (flag) {\n    useState(1);\n  }\n};';

const missingDependency =
  'import { useEffect } from "react";\n\nexport const useValue = (value: string) => {\n  useEffect(() => {\n    console.log(value);\n  }, []);\n};';

const probes = [
  ...TYPESCRIPT.flatMap((file) =>
    syntax.map(([code, rule]) => [code, rule, file]),
  ),
  ...REACT.flatMap((file) => [
    [conditionalHook, "react-hooks/rules-of-hooks", file],
    [missingDependency, "react-hooks/exhaustive-deps", file],
  ]),
  [
    '<script lang="ts">\n  enum State { Ready }\n</script>\n\n<p>{State.Ready}</p>\n',
    "no-restricted-syntax",
    "examples/svelte/src/components/LintProbe.svelte",
  ],
  ["missing();", "no-undef", "scripts/lint-probe.mjs"],
];

const allowed = [
  [
    'import type { Value } from "src/value";\n\nexport type Copy = Value;',
    TYPESCRIPT[0],
  ],
  // Solid shares the names and the file extension, and none of React's rules.
  [
    conditionalHook.replace('"react"', '"src/state"'),
    "packages/solid/src/lint-probe.ts",
  ],
];

// ESLint finds nothing in a file it ignores, and answers with a warning that has no rule.
const getRuleIds = async (code, filePath) => {
  const [result] = await eslint.lintText(code, { filePath });

  return result.messages.map(
    (message) => message.ruleId ?? `no rule: ${message.message}`,
  );
};

for (const [code, rule, filePath] of probes) {
  const ruleIds = await getRuleIds(code, filePath);

  assert(
    ruleIds.includes(rule),
    `Missing lint rejection: ${rule} in ${filePath}: ${code}\nFound: ${ruleIds.join(", ")}`,
  );
}

for (const [code, filePath] of allowed) {
  const ruleIds = await getRuleIds(code, filePath);

  assert.deepEqual(
    ruleIds,
    [],
    `Unexpected lint report ${ruleIds.join(", ")} in ${filePath}: ${code}`,
  );
}

console.log(
  `Verified ${probes.length} rejections and ${allowed.length} allowed forms.`,
);
