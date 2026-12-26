import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ESLint } from "eslint";
import { workspace } from "./packages.mjs";

// Canon is a private package, so its rules come from a checkout of the owner: ASSAY_CANON=~/canon pnpm lint:canon

const checkout = process.env.ASSAY_CANON;

if (checkout === undefined) {
  console.error(
    "Set ASSAY_CANON to a built checkout of priemskiyyy/canon, for example ASSAY_CANON=~/canon pnpm lint:canon",
  );
  process.exit(1);
}

const entry = path.join(checkout, "packages/eslint-config/dist/configs.js");

if (!existsSync(entry)) {
  console.error(`${entry} does not exist. Build Canon first: pnpm build`);
  process.exit(1);
}

const { base, formatting, library, node, typeChecked, typescript } =
  await import(pathToFileURL(entry).href);

const sources = ["packages/**/src/**/*.{ts,tsx}"];

// Only layout. The other fixes of Canon can change what a function says about itself, or what it does.
const LAYOUT = [
  "@typescript-eslint/array-type",
  "curly",
  "import-x/no-duplicates",
  "import-x/order",
  "object-shorthand",
];

const eslint = new ESLint({
  cwd: workspace,
  fix:
    process.argv.includes("--fix") && (({ ruleId }) => LAYOUT.includes(ruleId)),
  overrideConfigFile: true,
  overrideConfig: [
    {
      ignores: [
        "**/dist/**",
        "**/node_modules/**",
        "**/.svelte-kit/**",
        ".artifacts/**",
        "docs/.vitepress/**",
        "**/generated/**",
        "**/.expo/**",
        "examples/expo/src/uniwind-types.d.ts",
        "scripts/snippets.*.d.ts",
        // Wrong on purpose.
        "**/*.contracts.{ts,tsx}",
      ],
    },
    ...base,
    ...typescript(),
    ...typeChecked({ tsconfigRootDir: workspace, files: sources }),
    ...library({
      files: sources,
      entryPoints: [
        "packages/*/src/index.ts",
        "packages/adapters/*/src/index.ts",
        "packages/core/src/{mock,testing}.ts",
      ],
    }),
    ...node({
      files: [
        "scripts/**/*.mjs",
        "evals/run.mjs",
        "tests/browser/server.mjs",
        "examples/expo/metro.config.js",
        "*.config.js",
      ],
    }),
    formatting,
    {
      // The ESLint of the repository owns these comments, and Canon has other rules for the same places.
      linterOptions: { reportUnusedDisableDirectives: "off" },
      rules: { "@eslint-community/eslint-comments/require-description": "off" },
    },
    {
      // They print what they found.
      files: ["scripts/**/*.mjs", "evals/run.mjs", "tests/browser/server.mjs"],
      rules: { "no-console": "off" },
    },
    {
      rules: {
        // A union ends in assertUnreachable, where the last member is known already. And an adapter in JavaScript, or a callback that runs in between, can answer what the types rule out.
        "@typescript-eslint/no-unnecessary-condition": "off",
        // A public type says what it is, and does not lean on the default of another one.
        "@typescript-eslint/no-unnecessary-type-arguments": "off",
        // The public hooks and the parts of an adapter say what they take and return, or the packed types follow the code.
        "canon/no-unnecessary-type-annotations": "off",
        // `Native | null` tells the reader of a declaration about the null, also where nobody registered a client and the native type is unknown.
        "@typescript-eslint/no-redundant-type-constituents": "off",
        // The names were there before Canon, and `enabled`, `disposed` or `released` read well without a prefix.
        "@typescript-eslint/naming-convention": "off",
        // A timer in a promise answers with an id that nobody reads.
        "no-promise-executor-return": "off",
      },
    },
    {
      // A mock stands in for the provider that it replaces, and claims its native types. The array it changes is its own record.
      files: ["packages/core/src/mock/createMockAdapter.ts"],
      rules: {
        "@typescript-eslint/no-unsafe-type-assertion": "off",
        "canon/no-double-type-assertion": "off",
        "canon/no-array-mutation": "off",
      },
    },
    {
      // Without a parser the data has the type that the caller named. The docs say so.
      files: ["packages/*/src/**/useChannel{,.svelte}.ts"],
      rules: { "@typescript-eslint/no-unsafe-type-assertion": "off" },
    },
    {
      // The harness may reject once its transport is gone, which the test expects.
      files: ["packages/core/src/testing/testRealtimeAdapter.ts"],
      rules: {
        "canon/no-promise-resolve-call": "off",
        "canon/no-swallowed-errors": "off",
      },
    },
    {
      // It reads the value again through the function that it was given. The type parameter ties nothing else together, and names the value.
      files: ["packages/core/src/utils/internal/notifyOnChange.ts"],
      rules: { "@typescript-eslint/no-unnecessary-type-parameters": "off" },
    },
    {
      // Declaration merging needs an interface.
      files: ["packages/*/src/types/Register.ts"],
      rules: { "canon/no-interfaces": "off" },
    },
    {
      // A listener of the application may be async. The store observes its rejection.
      files: ["packages/react/src/hooks/internal/useObservableValue.ts"],
      rules: { "@typescript-eslint/no-misused-promises": "off" },
    },
    {
      // The functions of ts.sys do not read `this`.
      files: ["packages/codegen/src/utils/*.ts"],
      rules: { "@typescript-eslint/unbound-method": "off" },
    },
    {
      // Its pattern is published as part of config.schema.json, and the same names have to pass as before.
      files: [
        "packages/codegen/src/schemas/CodegenConfigurationSchema.ts",
        "packages/codegen/src/utils/getHookNames.ts",
      ],
      rules: { "regexp/prefer-w": "off", "regexp/use-ignore-case": "off" },
    },
    {
      // Private helpers with one caller each.
      files: [
        "packages/codegen/src/utils/writeGeneratedFiles.ts",
        "packages/devtools/src/**/*.{ts,tsx}",
      ],
      rules: { "canon/no-boolean-parameters": "off" },
    },
    {
      // The inspector shows whatever a provider sent. It also has to work where the storage is blocked.
      files: [
        "packages/devtools/src/formatting/formatContextSummary.ts",
        "packages/devtools/src/hooks/useStoredValue.ts",
        "packages/devtools/src/utils/inspectContext.ts",
      ],
      rules: {
        "@typescript-eslint/no-unnecessary-type-conversion": "off",
        "@typescript-eslint/no-unsafe-assignment": "off",
        "canon/no-swallowed-errors": "off",
        "no-useless-return": "off",
        "regexp/no-unused-capturing-group": "off",
      },
    },
    {
      // The three letters are the name of the package.
      files: ["scripts/verify-snippets.mjs"],
      rules: { "regexp/prefer-quantifier": "off" },
    },
    {
      // A phone without haptics is no failure, and neither is a server that is not up yet.
      files: [
        "examples/expo/src/utils/haptic.ts",
        "tests/browser/server.mjs",
        "tests/pusher/src/setup.ts",
      ],
      rules: { "canon/no-swallowed-errors": "off" },
    },
    {
      files: ["**/*.test.{ts,tsx}", "**/*.fixture.ts"],
      rules: {
        // What a mock recorded is any, and what a provider sends has no type.
        "@typescript-eslint/no-base-to-string": "off",
        "@typescript-eslint/no-unsafe-argument": "off",
        "@typescript-eslint/no-unsafe-assignment": "off",
        "@typescript-eslint/no-unsafe-call": "off",
        "@typescript-eslint/no-unsafe-member-access": "off",
        "@typescript-eslint/no-unsafe-return": "off",
        "@typescript-eslint/restrict-template-expressions": "off",
        "@typescript-eslint/unbound-method": "off",
        // An application may throw anything, and hand over an async callback.
        "@typescript-eslint/only-throw-error": "off",
        "@typescript-eslint/require-await": "off",
        // They sort lists of their own, and swallow what is not under test.
        "canon/no-array-mutation": "off",
        "canon/no-swallowed-errors": "off",
        // The fake has the signature of the provider.
        "canon/no-boolean-parameters": "off",
      },
    },
  ],
});

const results = await eslint.lintFiles(["."]);

await ESLint.outputFixes(results);

const { format } = await eslint.loadFormatter("stylish");
const output = await format(results);

if (output !== "") {
  console.log(output);
}

if (
  results.some(
    ({ errorCount, warningCount }) => errorCount > 0 || warningCount > 0,
  )
) {
  process.exit(1);
}

console.log(`${results.length} files follow Canon.`);
