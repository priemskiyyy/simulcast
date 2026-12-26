import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

// Compiles every `ts` and `tsx` fence in the documentation and the skills
// against the built packages, so an example cannot drift from the API it
// shows. Run `pnpm build` first. Intent's validator cannot do this: it compiles
// each package's `src` without the `src/*` paths, so every export it sees is
// `any`.
//
// - The fence properties are Intent's: `no-check` skips a fence, and
//   `expect-error` or `expect-error=TS2339` requires it to fail with those
//   codes. `<!-- snippet: check -->` on the line before a `no-check` fence
//   keeps it checked here, for code Intent rejects only because it reads the
//   library as `any`.
// - Each fence compiles on its own, as Intent compiles it. A fence that names
//   its file, with a `// src/realtime.ts` first line or a `[src/Room.tsx]`
//   title, is written under that name, so later fences of the page import it.
// - A page that imports one of the application's modules without writing it
//   gets the stand-in under `scripts/snippets`. The stand-in client is
//   registered with every binding, as the framework skills tell the
//   application to do.
// - Names the documentation uses without declaring them are in
//   `snippets.ambient.d.ts`; skills must import everything they use.

const workspace = fileURLToPath(new URL("..", import.meta.url));
const output = path.join(workspace, ".artifacts", "snippets");
const standIns = path.join(workspace, "scripts", "snippets");
const CHECK = "<!-- snippet: check -->";

const entryName = (packageName, subpath) => {
  if (subpath === ".") {
    return packageName;
  }

  return `${packageName}/${subpath.slice("./".length)}`;
};

const packageDirectories = ["packages", "packages/adapters"].flatMap((group) =>
  readdirSync(path.join(workspace, group))
    .map((directory) => path.join(group, directory))
    .filter((directory) =>
      existsSync(path.join(workspace, directory, "package.json")),
    ),
);

// Every published entry, read from each package's own `exports`, so a new
// package is checked without being listed here.
const entries = packageDirectories.flatMap((directory) => {
  const manifest = JSON.parse(
    readFileSync(path.join(workspace, directory, "package.json"), "utf8"),
  );

  return Object.entries(manifest.exports ?? {}).flatMap(([subpath, target]) => {
    if (typeof target?.types !== "string") {
      return [];
    }

    return [
      [
        entryName(manifest.name, subpath),
        [path.join(workspace, directory, target.types)],
      ],
    ];
  });
});

// Libraries the examples import that only one workspace project installs, at
// the version that project builds against.
const projectDependencies = [
  ["zod", "packages/devtools"],
  ["@tanstack/devtools", "packages/devtools"],
  ["@tanstack/react-devtools", "packages/devtools"],
  ["react-native", "examples/expo"],
].map(([name, project]) => [
  name,
  [path.join(workspace, project, "node_modules", name)],
]);

const paths = Object.fromEntries([...entries, ...projectDependencies]);

if (!existsSync(paths["@priemskiyyy/simulcast"][0])) {
  process.stderr.write(
    "The packages are not built: run `pnpm build` first, so the snippets compile against their declarations.\n",
  );
  process.exit(1);
}

const listMarkdown = (directory) =>
  readdirSync(path.join(workspace, directory), { withFileTypes: true }).flatMap(
    (entry) => {
      const relative = path.join(directory, entry.name);

      if (entry.isDirectory()) {
        const skipped = ["node_modules", "dist", ".vitepress", ".artifacts"];

        return skipped.includes(entry.name) ? [] : listMarkdown(relative);
      }

      return entry.name.endsWith(".md") ? [relative] : [];
    },
  );

const isSkill = (file) => file.split(path.sep).includes("skills");

const files = [
  "README.md",
  ...listMarkdown("docs"),
  ...packageDirectories.flatMap((directory) => {
    const readme = path.join(directory, "README.md");
    const skills = path.join(directory, "skills");

    return [
      ...(existsSync(path.join(workspace, readme)) ? [readme] : []),
      ...(existsSync(path.join(workspace, skills)) ? listMarkdown(skills) : []),
    ];
  }),
];

const readName = (title, body) => {
  const named = /^(?:src|scripts)\/[\w./-]+\.tsx?$/;
  const header = /^\/\/ (\S+)$/.exec(body[0] ?? "")?.[1];

  if (header !== undefined && named.test(header)) {
    return header;
  }

  return title !== undefined && named.test(title) ? title : null;
};

const snippets = [];
let skipped = 0;

for (const file of files) {
  const lines = readFileSync(path.join(workspace, file), "utf8").split("\n");
  let open = null;

  for (const [index, line] of lines.entries()) {
    if (open === null) {
      const fence = /^```(tsx?)(?: +(?:\[([^\]]+)\] *)?(\S.*)?)?$/.exec(line);

      if (fence === null) {
        continue;
      }

      const properties = (fence[3] ?? "").split(/\s+/);
      const before = lines
        .slice(0, index)
        .findLast((text) => text.trim() !== "");
      const expectError = properties
        .map((property) =>
          /^expect-error(?:="?(TS\d+(?:,TS\d+)*)"?)?$/.exec(property),
        )
        .find((match) => match !== null);

      open = {
        file,
        line: index + 1,
        extension: fence[1],
        title: fence[2],
        skipped: properties.includes("no-check") && before?.trim() !== CHECK,
        expectedErrors:
          expectError === undefined ? null : (expectError[1]?.split(",") ?? []),
        body: [],
      };
      continue;
    }

    if (line.startsWith("```")) {
      if (open.skipped) {
        skipped += 1;
      } else {
        snippets.push({ ...open, name: readName(open.title, open.body) });
      }

      open = null;
      continue;
    }

    open.body.push(line);
  }
}

const listFiles = (directory) =>
  readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path.relative(directory, path.join(entry.parentPath, entry.name)),
    );

// ESLint bans the interface that declaration merging needs, so the copy of the
// stand-in client carries the registration.
const REGISTRATION = ["react", "vue", "solid", "svelte"]
  .map(
    (binding) => `
declare module "@priemskiyyy/simulcast-${binding}" {
  interface Register {
    client: typeof realtime;
  }
}
`,
  )
  .join("");

const standInFiles = listFiles(standIns).map((name) => {
  const text = readFileSync(path.join(standIns, name), "utf8");

  return {
    name,
    text: name === "src/realtime.ts" ? `${text}${REGISTRATION}` : text,
    origin: { file: path.join("scripts", "snippets", name), line: 0 },
  };
});

const declarations = ["modules", "ambient"].map((kind) => ({
  name: `snippets.${kind}.d.ts`,
  text: readFileSync(
    path.join(workspace, "scripts", `snippets.${kind}.d.ts`),
    "utf8",
  ),
  origin: { file: path.join("scripts", `snippets.${kind}.d.ts`), line: 0 },
}));

// An augmentation alone does not load the module it augments, so every
// program loads the bindings a registration may name.
const bindings = {
  name: "bindings.d.ts",
  text: ["react", "vue", "solid", "svelte"]
    .map(
      (binding) => `import type {} from "@priemskiyyy/simulcast-${binding}";`,
    )
    .join("\n"),
  origin: { file: "scripts/verify-snippets.mjs", line: 0 },
};

// Solid compiles its own JSX, so a fence that imports it needs settings of its
// own.
const isSolid = (snippet) =>
  snippet.body.some((line) =>
    /from "(?:solid-js|@priemskiyyy\/simulcast-solid|[^"]+\/solid)"/.test(line),
  );

const baseOptions = {
  target: ts.ScriptTarget.ES2022,
  lib: ["lib.es2022.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  jsx: ts.JsxEmit.ReactJSX,
  strict: true,
  noUncheckedIndexedAccess: true,
  exactOptionalPropertyTypes: true,
  verbatimModuleSyntax: true,
  skipLibCheck: true,
  noEmit: true,
  types: ["node", "vite/client"],
  paths,
};

// Every program reads the same libraries and built declarations, so they are
// parsed once.
const host = ts.createCompilerHost(baseOptions);
const sourceFiles = new Map();
const readSourceFile = host.getSourceFile.bind(host);

host.getSourceFile = (fileName, ...rest) => {
  if (!sourceFiles.has(fileName)) {
    sourceFiles.set(fileName, readSourceFile(fileName, ...rest));
  }

  return sourceFiles.get(fileName);
};

rmSync(output, { recursive: true, force: true });

const slug = (text) => text.replace(/[^a-z0-9]+/gi, "_");
const failures = [];
let previous;

for (const snippet of snippets) {
  const directory = path.join(
    output,
    `${slug(snippet.file)}__L${snippet.line}`,
  );
  // An unnamed fence is a module of the application, so its relative imports
  // resolve from `src`.
  const own = snippet.name ?? path.join("src", `snippet.${snippet.extension}`);
  const earlier = snippets
    .filter(
      (candidate) =>
        candidate.file === snippet.file &&
        candidate.line < snippet.line &&
        candidate.name !== null &&
        candidate.expectedErrors === null,
    )
    .map((candidate) => ({
      name: candidate.name,
      text: candidate.body.join("\n"),
      origin: { file: candidate.file, line: candidate.line },
    }));

  // The latest version of each file wins: the page's over the stand-in, and
  // the fence's own over both.
  const program = new Map(
    [
      ...standInFiles,
      ...earlier,
      bindings,
      ...declarations.filter(
        ({ name }) =>
          name !== "snippets.ambient.d.ts" || !isSkill(snippet.file),
      ),
      {
        name: own,
        text: `${snippet.body.join("\n")}\nexport {};\n`,
        origin: { file: snippet.file, line: snippet.line },
      },
    ].map((source) => [path.join(directory, source.name), source]),
  );

  for (const [fileName, { text }] of program) {
    mkdirSync(path.dirname(fileName), { recursive: true });
    writeFileSync(fileName, text);
  }

  const ownPath = path.join(directory, own);
  const realtimePath = path.join(directory, "src/realtime.ts");
  // A fence that creates or registers a client of its own is its own
  // application, so the stand-in client and its registration stay out.
  const isOwnApplication = snippet.body.some(
    (line) =>
      line.includes("new RealtimeClient(") ||
      line.includes("interface Register"),
  );

  previous = ts.createProgram({
    rootNames: [
      ownPath,
      ...(isOwnApplication || ownPath === realtimePath ? [] : [realtimePath]),
      ...[...program.keys()].filter((fileName) => fileName.endsWith(".d.ts")),
    ],
    options: {
      ...baseOptions,
      ...(isSolid(snippet)
        ? { jsx: ts.JsxEmit.Preserve, jsxImportSource: "solid-js" }
        : {}),
      paths: { ...paths, "src/*": [path.join(directory, "src/*")] },
    },
    host,
    oldProgram: previous,
  });

  const diagnostics = ts
    .getPreEmitDiagnostics(previous)
    .filter(
      (diagnostic) =>
        diagnostic.file === undefined || program.has(diagnostic.file.fileName),
    );

  const locate = (diagnostic) => {
    if (diagnostic.file === undefined) {
      return "tsc";
    }

    const { origin } = program.get(diagnostic.file.fileName);
    const { line } = diagnostic.file.getLineAndCharacterOfPosition(
      diagnostic.start ?? 0,
    );

    // A fence's first line is the one after its opening backticks.
    return `${origin.file}:${origin.line + line + 1}`;
  };

  const describe = (diagnostic) =>
    `${locate(diagnostic)}: TS${diagnostic.code} ${ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")}`;

  if (snippet.expectedErrors === null) {
    failures.push(...diagnostics.map(describe));
    continue;
  }

  const reported = new Set(
    diagnostics
      .filter((diagnostic) => diagnostic.file?.fileName === ownPath)
      .map((diagnostic) => `TS${diagnostic.code}`),
  );
  const isExpected =
    reported.size > 0 &&
    snippet.expectedErrors.every((code) => reported.has(code));

  if (!isExpected) {
    failures.push(
      `${snippet.file}:${snippet.line}: expected ${snippet.expectedErrors.join(", ") || "an error"}, but got ${[...reported].join(", ") || "none"}`,
    );
  }
}

// A page file that later fences import reports its errors once per program.
const unique = [...new Set(failures)];

if (unique.length > 0) {
  process.stderr.write(`${unique.join("\n")}\n`);
  process.stderr.write(
    `\nSome of the ${snippets.length} snippets do not compile as marked.\n`,
  );
  process.exit(1);
}

process.stdout.write(
  `${snippets.length} snippets compile as marked across ${files.length} files. ${skipped} marked no-check skipped.\n`,
);
