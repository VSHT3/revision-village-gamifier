import * as esbuild from "esbuild";

const watch = process.argv.includes("--watch");

const builds = [
  { entryPoints: ["src/content/index.js"], outfile: "dist/content-script.js", format: "iife" },
  { entryPoints: ["src/background/index.js"], outfile: "dist/background.js", format: "esm" },
  { entryPoints: ["src/pages/state-global.js"], outfile: "dist/rv-core.js", format: "iife" }
].map((options) => ({ ...options, bundle: true, target: "chrome120", logLevel: "info" }));

if (watch) {
  for (const options of builds) {
    const context = await esbuild.context(options);
    await context.watch();
  }
} else {
  await Promise.all(builds.map((options) => esbuild.build(options)));
}
