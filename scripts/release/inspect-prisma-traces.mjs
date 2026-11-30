import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const build = resolve(process.argv[2] ?? ".next");
const packages = [
  "@hono/node-server", "@prisma/config", "@prisma/dev", "deepmerge-ts",
  "effect", "mysql2", "prisma", "valibot",
];

function* traces(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* traces(path);
    if (entry.isFile() && path.endsWith(".nft.json")) yield path;
  }
}

const matchingTraces = Object.fromEntries(packages.map(name => [name, 0]));
let count = 0;
for (const trace of traces(build)) {
  const { files } = JSON.parse(readFileSync(trace, "utf8"));
  assert.ok(Array.isArray(files), `Missing file list in ${trace}`);
  const normalized = files.map(path => "/" + path.replaceAll("\\", "/") + "/");
  for (const name of packages) {
    if (normalized.some(path => path.includes(`/node_modules/${name}/`))) matchingTraces[name]++;
  }
  count++;
}

assert.ok(count > 0, "Build with output-file tracing before running this check.");
console.log(JSON.stringify({ traces: count, matchingTraces }, null, 2));
