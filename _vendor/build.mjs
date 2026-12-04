// Builds the third-party code of the homepage into js/vendor/ (run: npm install && npm
// run build, in this folder; needed only to upgrade globe.gl or three.js, or when the
// flock needs another three.js class, see globe.gl.js):
//   js/vendor/globe.gl.js   globe.gl, its dependencies and three.js, one ES module
//   js/vendor/LICENSES.txt  the licences of everything in js/vendor/
// It also sets the ?v= of every import of the bundle in js/*.js to the bundle's content
// hash: one URL everywhere (one copy of three.js), and browsers refetch it when it changes.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const jsDir = path.join(here, "..", "js");
const vendorDir = path.join(jsDir, "vendor");
const bundleName = "globe.gl.js";

const result = await esbuild.build({
  entryPoints: [path.join(here, "globe.gl.js")],
  outfile: path.join(vendorDir, bundleName),
  bundle: true,
  format: "esm",
  target: "es2020",
  minify: true,
  legalComments: "none",
  banner: { js: "/*! Third-party code: globe.gl, three.js and their dependencies. Licences: LICENSES.txt */" },
  define: { "process.env.NODE_ENV": '"production"' },
  metafile: true,
  logLevel: "warning"
});
const [output] = Object.values(result.metafile.outputs);

// The packages in the bundle, from the files esbuild used.
const packages = new Map();
for (const file of Object.keys(result.metafile.inputs)) {
  let dir = path.dirname(path.resolve(here, file));
  while (dir.includes("node_modules") && !fs.existsSync(path.join(dir, "package.json"))) dir = path.dirname(dir);
  if (!dir.includes("node_modules") || packages.has(dir)) continue;
  const { name, version, license } = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  // A nested package.json without a name (three's examples) belongs to its parent.
  if (!name) continue;
  const licenseFile = fs.readdirSync(dir).find(entry => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(entry));
  packages.set(dir, { name, version, license, text: licenseFile && fs.readFileSync(path.join(dir, licenseFile), "utf8").trim() });
}
const bundled = [...packages.values()].sort((a, b) => a.name.localeCompare(b.name));

// The prebuilt files next to the bundle carry their licence in their first comment.
const prebuilt = fs.readdirSync(vendorDir)
  .filter(file => file.endsWith(".js") && file !== bundleName)
  .sort()
  .map(file => {
    const head = fs.readFileSync(path.join(vendorDir, file), "utf8").slice(0, 600);
    const comment = head.match(/^\/\*[\s\S]*?\*\/|^(\/\/.*\n?)+/)?.[0] ?? "";
    return { file, comment: comment.trim() };
  });

const rule = "-".repeat(80);
fs.writeFileSync(path.join(vendorDir, "LICENSES.txt"), [
  "Third-party code in this folder, and its licences.",
  "",
  `${bundleName}: built from these npm packages by _vendor/build.mjs.`,
  "",
  ...bundled.map(p => `  ${p.name} ${p.version} (${p.license})`),
  "",
  `Prebuilt files, as released (licence in each file's first lines):`,
  "",
  ...prebuilt.map(p => {
    const lines = p.comment.split("\n").map(line =>
      line.replace(/^\s*(\/\*+!?|\*(?!\/)|\/\/)\s?/, "").replace(/\s*\*\/\s*$/, "").trim()
    );
    return `  ${p.file}: ${lines.filter(Boolean).join(" | ")}`;
  }),
  "",
  ...bundled.flatMap(p => [rule, `${p.name} ${p.version}`, "", p.text ?? `License: ${p.license} (no licence file in the package)`, ""])
].join("\n"));

// Our modules that import the bundle: every name they import must be exported.
const hash = createHash("sha256").update(fs.readFileSync(path.join(vendorDir, bundleName))).digest("hex").slice(0, 10);
const importPattern = /import\s*\{([^}]*)\}\s*from\s*["']\.\/vendor\/globe\.gl\.js(\?v=[^"']*)?["']/g;
const updatedFiles = [];
for (const file of fs.readdirSync(jsDir).filter(entry => entry.endsWith(".js"))) {
  const source = fs.readFileSync(path.join(jsDir, file), "utf8");
  const missing = [...source.matchAll(importPattern)]
    .flatMap(([, names]) => names.split(",").map(name => name.trim().split(/\s+as\s+/)[0]).filter(Boolean))
    .filter(name => !output.exports.includes(name));
  if (missing.length) throw new Error(`js/${file} imports ${missing.join(", ")}, which _vendor/globe.gl.js does not export`);
  const updated = source.replace(importPattern, match => match.replace(/\.\/vendor\/globe\.gl\.js(\?v=[^"']*)?/, `./vendor/globe.gl.js?v=${hash}`));
  if (updated !== source) {
    fs.writeFileSync(path.join(jsDir, file), updated);
    console.log(`js/${file}: imports ./vendor/globe.gl.js?v=${hash}`);
    updatedFiles.push(file);
  }
}

const threeCopies = new Set(
  Object.keys(result.metafile.inputs)
    .map(file => file.match(/node_modules\/(?:.*\/node_modules\/)?three\/build\//)?.[0])
    .filter(Boolean)
);
if (threeCopies.size > 1) throw new Error(`three is bundled more than once: ${[...threeCopies].join(", ")}`);
console.log(`js/vendor/${bundleName}: ${(output.bytes / 1024).toFixed(0)} KiB, ${bundled.length} packages, one copy of three.js`);
if (updatedFiles.length) {
  console.log(`Now bump the ?v= of ${updatedFiles.join(" and ")} where they are imported (index.qmd, js/my_globe.gl.js).`);
}
