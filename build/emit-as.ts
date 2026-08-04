import type { Plugin } from "vite";
import {
  existsSync,
  readdirSync,
  renameSync,
  rmSync,
} from "node:fs";
import { resolve } from "node:path";

/**
 * Renames the generated standalone HTML regardless of where Vite emitted it.
 */
export function emitAs(
  outDir: string,
  from: string,
  to: string,
): Plugin {
  return {
    name: "emit-standalone-as",
    enforce: "post",

    closeBundle() {
      const expected = resolve(outDir, from);

      let source = expected;

      // If the expected file wasn't generated, find the only HTML file.
      if (!existsSync(source)) {
        const htmlFiles = readdirSync(outDir, {
          recursive: true,
        })
          .map(String)
          .filter((file) => file.endsWith(".html"));

        if (htmlFiles.length !== 1) {
          throw new Error(
            `emitAs: Could not locate "${from}". Found HTML files: ${htmlFiles.join(", ")}`
          );
        }

        source = resolve(outDir, htmlFiles[0]);
      }

      renameSync(source, resolve(outDir, to));

      const folder = from.split("/")[0];

      if (folder && folder !== ".") {
        rmSync(resolve(outDir, folder), {
          recursive: true,
          force: true,
        });
      }
    },
  };
}