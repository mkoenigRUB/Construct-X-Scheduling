import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import esbuildPluginPino from "esbuild-plugin-pino";

globalThis.require = createRequire(import.meta.url);

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDir = path.join(packageDir, "dist", "integration-tests");
const outputFile = path.join(outputDir, "projects.integration.test.mjs");
await mkdir(outputDir, { recursive: true });

await build({
  entryPoints: [path.join(packageDir, "src/routes/projects.integration.test.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  outdir: outputDir,
  outbase: path.join(packageDir, "src/routes"),
  outExtension: { ".js": ".mjs" },
  sourcemap: "inline",
  plugins: [esbuildPluginPino({ transports: ["pino-pretty"] })],
  banner: {
    js: `import { createRequire as __bannerCreateRequire } from "node:module"; globalThis.require = __bannerCreateRequire(import.meta.url);`,
  },
});

const result = spawnSync(process.execPath, ["--experimental-strip-types", "--test", outputFile], {
  cwd: packageDir,
  stdio: "inherit",
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
