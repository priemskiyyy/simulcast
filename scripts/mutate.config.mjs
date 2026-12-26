import path from "node:path";
import { mergeConfig } from "vitest/config";
import base from "../vitest.config.ts";
import { mutants } from "./mutants.mjs";
import { workspace } from "./packages.mjs";

const { SIMULCAST_MUTANT } = process.env;
const mutant =
  SIMULCAST_MUTANT === undefined ? undefined : mutants[SIMULCAST_MUTANT];

// The mistake exists only in what Vitest loads, so no source changes, not even when a run is stopped, and many can go on at once.
export default mergeConfig(base, {
  root: workspace,
  // The cache does not know about the mistake, and would give out the right code.
  test: { fsModuleCache: false },
  plugins: [
    {
      name: "simulcast-mutant",
      enforce: "pre",
      transform(code, id) {
        if (mutant === undefined) {
          return null;
        }

        const [file] = id.split("?");

        if (file !== path.join(workspace, mutant.file)) {
          return null;
        }

        return {
          code: code.replace(mutant.find, () => mutant.replace),
          map: null,
        };
      },
    },
  ],
});
