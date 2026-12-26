import path from "node:path";
import ts from "typescript";
import { packages, workspace } from "./packages.mjs";

// ESLint sees only the written keyword. This fails on every name, written type and answer of a function that TypeScript inferred as `any`.
// Tests are left out: they read what a mock recorded, and Vitest types that as any.

const findings = [];
let count = 0;

// How many type arguments of these are ours. The rest is up to Vue and the DOM: a component without props takes a Record<string, any>, and a MessageEvent holds an any until its data was parsed.
const OWN_ARGUMENTS = { Ref: 1, DefineSetupFnComponent: 0, MessageEvent: 0 };

// What a framework types as any, and nobody here can change. Each entry has to be found, so none outlives its reason.
const FOREIGN = [
  // Vue types what a slot is given as any.
  "packages/vue/src/components/RealtimeProvider.ts: children = slots.default",
  // Effect.gen is a generator, and TypeScript types what `yield` answers there as any. Effect's own `yield*` gives each step its type.
  "packages/codegen/src/utils/watchHooks.ts: function* () {",
  "packages/codegen/src/commands/codegenCommand.ts: function* () {",
];

// Its parameters take the adapter of any provider, and `any` is written there with an ESLint comment. Everything after that follows from it.
const WRITTEN = ["packages/core/src/testing/testRealtimeAdapter.ts"];

const unusedForeign = new Set(FOREIGN);

// The packages share their libraries, and reading those again for each one takes most of the time.
const installed = new Map();

const isForeign = (symbol) =>
  symbol?.declarations?.[0]
    ?.getSourceFile()
    .fileName.includes("/node_modules/") ?? false;

const takeOwn = (symbol, parts) => parts.slice(0, OWN_ARGUMENTS[symbol.name]);

// Vitest types its matchers, such as `expect.any(Number)`, as any.
const isMatcher = (node) =>
  node.initializer?.getText().startsWith("expect.") ?? false;

const isName = (node) =>
  (ts.isParameter(node) ||
    ts.isVariableDeclaration(node) ||
    ts.isPropertyDeclaration(node) ||
    ts.isPropertySignature(node) ||
    ts.isPropertyAssignment(node) ||
    ts.isShorthandPropertyAssignment(node) ||
    ts.isBindingElement(node)) &&
  ts.isIdentifier(node.name) &&
  !isMatcher(node);

// The parts of a template and of a heritage clause are type nodes too, but no types of their own.
const isWrittenType = (node) =>
  ts.isTypeNode(node) &&
  !ts.isExpressionWithTypeArguments(node) &&
  !ts.isTemplateLiteralTypeSpan(node);

for (const { directory } of packages) {
  const root = path.join(workspace, directory);

  const { config } = ts.readConfigFile(
    path.join(root, "tsconfig.json"),
    ts.sys.readFile,
  );

  const { fileNames, options } = ts.parseJsonConfigFileContent(
    config,
    ts.sys,
    root,
  );

  const host = ts.createCompilerHost(options);
  const readSource = host.getSourceFile;

  host.getSourceFile = (fileName, ...rest) => {
    // Only what is installed: every package has a `src` of its own, and reads it with its own options.
    if (!fileName.includes("/node_modules/")) {
      return readSource(fileName, ...rest);
    }

    if (!installed.has(fileName)) {
      installed.set(fileName, readSource(fileName, ...rest));
    }

    return installed.get(fileName);
  };

  const program = ts.createProgram({ rootNames: fileNames, options, host });
  const checker = program.getTypeChecker();

  const holdsAny = (type, seen = new Set()) => {
    if (type.flags & ts.TypeFlags.Any) {
      return true;
    }

    if (seen.has(type)) {
      return false;
    }

    seen.add(type);

    // What is inside `ReactNode` is up to React.
    if (isForeign(type.aliasSymbol)) {
      return takeOwn(type.aliasSymbol, type.aliasTypeArguments ?? []).some(
        (part) => holdsAny(part, seen),
      );
    }

    const isReference = type.objectFlags & ts.ObjectFlags.Reference;
    const typeArguments = isReference ? checker.getTypeArguments(type) : [];

    return [
      ...(type.isUnionOrIntersection() ? type.types : []),
      ...(type.aliasTypeArguments ?? []),
      ...(isForeign(type.symbol)
        ? takeOwn(type.symbol, typeArguments)
        : typeArguments),
    ].some((part) => holdsAny(part, seen));
  };

  // Handed on as `unknown`, so whoever gets it has to look first.
  const isHandedOnAsUnknown = (node) => {
    if (!ts.isPropertyAssignment(node)) {
      return false;
    }

    const expected = checker.getContextualType(node.initializer);

    return expected !== undefined && expected.flags === ts.TypeFlags.Unknown;
  };

  const getAnswers = (node) => {
    const signature = checker.getSignatureFromDeclaration(node);

    if (signature === undefined) {
      return [];
    }

    return [checker.getReturnTypeOfSignature(signature)];
  };

  const getTypes = (node) => {
    if (isHandedOnAsUnknown(node)) {
      return [];
    }

    if (isName(node)) {
      return [checker.getTypeAtLocation(node)];
    }

    if (ts.isFunctionLike(node)) {
      return getAnswers(node);
    }

    if (isWrittenType(node)) {
      return [checker.getTypeFromTypeNode(node)];
    }

    return [];
  };

  for (const source of program.getSourceFiles()) {
    const isOwn = source.fileName.startsWith(path.join(root, "src"));

    // A contract is wrong on purpose.
    if (!isOwn || /\.contracts\.tsx?$/.test(source.fileName)) {
      continue;
    }

    if (/\.test\.tsx?$/.test(source.fileName)) {
      continue;
    }

    if (WRITTEN.includes(path.relative(workspace, source.fileName))) {
      continue;
    }

    const visit = (node) => {
      const types = getTypes(node);

      if (types.length > 0) {
        count += 1;
      }

      if (types.some((type) => holdsAny(type))) {
        const { line } = source.getLineAndCharacterOfPosition(
          node.getStart(source),
        );

        const file = path.relative(workspace, source.fileName);
        const [text] = node.getText(source).split("\n");
        const foreign = `${file}: ${text}`;

        if (FOREIGN.includes(foreign)) {
          unusedForeign.delete(foreign);
        } else {
          findings.push(`${file}:${line + 1}: any in "${text}"`);
        }
      }

      ts.forEachChild(node, visit);
    };

    visit(source);
  }
}

findings.push(
  ...[...unusedForeign].map(
    (entry) => `Not found any more, take it off the list: ${entry}`,
  ),
);

if (findings.length > 0) {
  console.error(findings.join("\n"));
  process.exit(1);
}

console.log(`None of ${count} names, types and answers is any.`);
