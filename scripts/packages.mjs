import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const workspace = fileURLToPath(new URL("..", import.meta.url));

export const packages = ["packages", "packages/adapters"].flatMap((group) =>
  readdirSync(path.join(workspace, group)).flatMap((name) => {
    const directory = path.join(group, name);
    const file = path.join(workspace, directory, "package.json");

    if (!existsSync(file)) {
      return [];
    }

    return [
      { group, directory, manifest: JSON.parse(readFileSync(file, "utf8")) },
    ];
  }),
);
