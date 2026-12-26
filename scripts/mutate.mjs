import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import path from "node:path";
import { clearTimeout, setTimeout } from "node:timers";
import { mutants } from "./mutants.mjs";
import { workspace } from "./packages.mjs";

// `pnpm test:mutation websocket` runs only the mistakes that say so, or that are in a file with that name.
const [, , wanted = ""] = process.argv;

// Long enough for all tests of a package on a slow machine. Tests that hang on a mistake have noticed it.
const PATIENCE = 60_000;

for (const { file, find, describes } of mutants) {
  const places =
    readFileSync(path.join(workspace, file), "utf8").split(find).length - 1;

  if (places !== 1) {
    console.error(
      `"${describes}" fits ${places} places in ${file}. It has to fit one:\n${find}`,
    );
    process.exit(1);
  }
}

// Vitest writes its report into one file for all runs unless it is told otherwise.
const reports = mkdtempSync(path.join(tmpdir(), "simulcast-mutants-"));

const running = new Set();

// Each run is a process group of its own, so one that hangs would outlive this script.
process.on("exit", () => {
  for (const pid of running) {
    process.kill(-pid, "SIGKILL");
  }

  rmSync(reports, { recursive: true, force: true });
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(1));
}

const countFailures = (report) => {
  try {
    return JSON.parse(readFileSync(report, "utf8")).numFailedTests;
  } catch {
    return null;
  }
};

// A mistake runs the tests of the package it is in. `svelte*` is Svelte and its server render.
const getProject = (file) =>
  `${file.replace("packages/adapters/", "packages/").split("/")[1]}*`;

const run = (project, number) =>
  new Promise((resolve) => {
    const report = path.join(reports, `${project.slice(0, -1)}-${number}.json`);

    const child = spawn(
      "node_modules/.bin/vitest",
      [
        "run",
        "--config",
        "scripts/mutate.config.mjs",
        "--project",
        project,
        "--reporter",
        "json",
        "--outputFile",
        report,
        // What a random story notices today, it can miss tomorrow. A mistake counts only when a fixed test sees it.
        "--exclude",
        "**/*.oracle.property.test.ts",
        "--maxWorkers",
        "1",
      ],
      {
        cwd: workspace,
        env: { ...process.env, SIMULCAST_MUTANT: number },
        stdio: "ignore",
        detached: true,
      },
    );

    running.add(child.pid);

    let hangs = false;

    const timer = setTimeout(() => {
      hangs = true;
      process.kill(-child.pid, "SIGKILL");
    }, PATIENCE);

    child.on("close", (code) => {
      clearTimeout(timer);
      running.delete(child.pid);
      resolve({ code, hangs, failures: countFailures(report) });
    });
  });

const waiting = [...mutants.entries()].filter(([, { file, describes }]) =>
  `${file}: ${describes}`.includes(wanted),
);

const count = waiting.length;

const projects = [...new Set(waiting.map(([, { file }]) => getProject(file)))];

const baselines = await Promise.all(
  projects.map((project) => run(project, undefined)),
);

const red = projects.filter((_, index) => {
  const { code, failures } = baselines[index];

  return code !== 0 || failures !== 0;
});

if (red.length > 0) {
  console.error(
    `These tests are red before any mistake is planted: ${red.join(", ")}. A mutation run against them proves nothing. Without \`pnpm build\` the bindings are always red.`,
  );
  process.exit(1);
}

console.log(`Baseline green. Planting ${count} mistakes.\n`);

const survivors = [];

const work = async () => {
  for (let next = waiting.shift(); next; next = waiting.shift()) {
    const [number, { file, describes }] = next;
    const { hangs, failures } = await run(getProject(file), `${number}`);

    if (hangs) {
      console.log(`caught   ${describes} (the tests hang)`);
      continue;
    }

    // A run also fails when the mistake does not compile, and then no test has noticed it.
    if (failures > 0) {
      console.log(`caught   ${describes} (${failures} tests went red)`);
      continue;
    }

    survivors.push(describes);
    console.log(`SURVIVED ${describes}`);
  }
};

await Promise.all(Array.from({ length: availableParallelism() }, work));

console.log(`\n${count - survivors.length} of ${count} mutants caught.`);

if (survivors.length > 0) {
  console.error(
    `\nSurvivors, each a missing test or dead code:\n  ${survivors.join("\n  ")}`,
  );
  process.exit(1);
}
