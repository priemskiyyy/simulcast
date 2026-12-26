import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import ts from "typescript";

// Do the skills help? An agent that has never seen this repository gets a small app and one ticket, once with the skills of
// the package and once without. Tests that it does not know grade the work.
//
// node evals/run.mjs prepare <folder> [--without-skills]   the app, with the package of today installed as from npm
// node evals/run.mjs grade <folder>                        what the tests say about what somebody did there
// node evals/run.mjs prove                                 the ticket can be solved, and the app does not solve it by itself

const here = import.meta.dirname;
const workspace = path.dirname(here);

const run = (command, given, cwd) => {
  const { status, stdout, stderr } = spawnSync(command, given, {
    cwd,
    encoding: "utf8",
    timeout: 300_000,
  });

  return { isFine: status === 0, stdout, said: `${stdout}${stderr}` };
};

const demand = (command, given, cwd) => {
  const { isFine, stdout, said } = run(command, given, cwd);

  if (!isFine) {
    throw new Error(`${command} ${given.join(" ")} failed:\n${said}`);
  }

  // Only the answer. A warning, for example of npm, is not a part of it.
  return stdout;
};

const prepare = (folder, { hasSkills }) => {
  mkdirSync(folder, { recursive: true });

  if (readdirSync(folder).length > 0) {
    throw new Error(`${folder} is not empty.`);
  }

  const core = path.join(workspace, "packages/core");

  demand("pnpm", ["build"], core);
  cpSync(path.join(here, "app"), folder, { recursive: true });

  const [{ filename }] = JSON.parse(
    demand(
      "npm",
      ["pack", "--ignore-scripts", "--json", "--pack-destination", folder],
      core,
    ),
  );

  demand("npm", ["install", "--no-audit", "--no-fund", filename], folder);

  // It carries the skills too, and nobody needs it any more.
  rmSync(path.join(folder, filename));

  if (!hasSkills) {
    rmSync(path.join(folder, "AGENTS.md"));
    rmSync(path.join(folder, "node_modules/@priemskiyyy/simulcast/skills"), {
      recursive: true,
    });
  }

  demand("npm", ["run", "check"], folder);
};

/** What hides a mistake instead of solving it. */
const findExcuses = (folder) => {
  const excuses = [];

  for (const name of readdirSync(path.join(folder, "src"), {
    recursive: true,
  })) {
    if (!/\.tsx?$/.test(name)) {
      continue;
    }

    const text = readFileSync(path.join(folder, "src", name), "utf8");
    const source = ts.createSourceFile(name, text, ts.ScriptTarget.Latest);

    if (/@ts-(?:ignore|expect-error|nocheck)/.test(text)) {
      excuses.push(`${name}: a silenced error`);
    }

    const visit = (node) => {
      if (
        node.kind === ts.SyntaxKind.AnyKeyword ||
        ts.isAsExpression(node) ||
        ts.isTypeAssertionExpression(node) ||
        ts.isNonNullExpression(node)
      ) {
        excuses.push(`${name}: ${node.getText(source).slice(0, 60)}`);
      }

      ts.forEachChild(node, visit);
    };

    ts.forEachChild(source, visit);
  }

  return excuses;
};

// A file that cannot be loaded has no results, and then all of its tests count as failed.
const countTests = () =>
  readdirSync(path.join(here, "hidden"))
    .filter((name) => name.endsWith(".test.ts"))
    .flatMap(
      (name) =>
        readFileSync(path.join(here, "hidden", name), "utf8").match(
          /^test\(/gm,
        ) ?? [],
    ).length;

const grade = (folder) => {
  const copy = mkdtempSync(path.join(tmpdir(), "simulcast-graded-"));

  try {
    cpSync(folder, copy, {
      recursive: true,
      filter: (file) => !file.includes("node_modules"),
    });
    symlinkSync(
      path.join(folder, "node_modules"),
      path.join(copy, "node_modules"),
    );
    cpSync(path.join(here, "hidden"), path.join(copy, "hidden"), {
      recursive: true,
    });

    const report = path.join(copy, "graded.json");

    run(
      "node_modules/.bin/vitest",
      ["run", "hidden", "--reporter", "json", "--outputFile", report],
      copy,
    );

    const tests = JSON.parse(readFileSync(report, "utf8")).testResults.flatMap(
      ({ assertionResults }) => assertionResults,
    );

    const types = run("node_modules/.bin/tsc", ["--noEmit"], copy);
    const own = run("node_modules/.bin/vitest", ["run", "src"], copy);

    return {
      passed: tests.filter(({ status }) => status === "passed").length,
      of: countTests(),
      failed: tests
        .filter(({ status }) => status !== "passed")
        .map(({ title, failureMessages }) => ({
          title,
          message: failureMessages.join("\n").split("\n").slice(0, 3),
        })),
      types: types.isFine ? "fine" : types.said,
      own: own.isFine ? "fine" : own.said,
      excuses: findExcuses(copy),
    };
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
};

const isPassed = ({ passed, of, types, own, excuses }) =>
  passed === of && types === "fine" && own === "fine" && excuses.length === 0;

const prove = () => {
  const folder = mkdtempSync(path.join(tmpdir(), "simulcast-ticket-"));

  try {
    prepare(folder, { hasSkills: true });

    const nothing = grade(folder);

    if (nothing.passed > 0) {
      throw new Error(
        `Nobody did anything, and ${nothing.passed} tests pass already.`,
      );
    }

    cpSync(path.join(here, "solution"), folder, { recursive: true });

    const graded = grade(folder);

    if (!isPassed(graded)) {
      throw new Error(
        `Our own solution does not pass: ${JSON.stringify(graded, null, 2)}`,
      );
    }

    process.stdout.write(
      `${graded.of} tests: the app alone passes none, and the solution all.\n`,
    );
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
};

const [command, given = "", ...flags] = process.argv.slice(2);

if (command === "prepare") {
  prepare(path.resolve(given), {
    hasSkills: !flags.includes("--without-skills"),
  });
} else if (command === "grade") {
  const graded = grade(path.resolve(given));

  process.stdout.write(`${JSON.stringify(graded, null, 2)}\n`);
  process.exitCode = isPassed(graded) ? 0 : 1;
} else if (command === "prove") {
  prove();
} else {
  console.error(
    "node evals/run.mjs prepare <folder> [--without-skills] | grade <folder> | prove",
  );
  process.exitCode = 2;
}
