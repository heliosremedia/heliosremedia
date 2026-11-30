import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const [filename] = process.argv.slice(2);
assert.ok(filename, "Pass a JSON receipt from read-ledger-receipt.sql");
const receipt = JSON.parse(readFileSync(filename, "utf8"));
const { migrations } = JSON.parse(readFileSync(new URL("./rehearsal-history.json", import.meta.url), "utf8"));
const expected = new Map(Object.entries(migrations));
const digest = /^[a-f0-9]{64}$/;
assert.ok(receipt.format === 1 && receipt.readOnly === true, "Expected a read-only receipt");
assert.ok(Number.isSafeInteger(receipt.serverVersion));
assert.ok(Number.isSafeInteger(receipt.publicCatalogItems) && receipt.publicCatalogItems > 0);
assert.match(receipt.publicCatalogDigest, digest);
assert.deepEqual(receipt.accountStates, ["ACTIVE", "DEACTIVATED", "REMOVED"]);
assert.ok(Array.isArray(receipt.migrations));

const applied = new Map();
const discrepancies = new Set();
const rolledBackAttempts = new Set();
const zeroStepEntries = new Set();
for (const row of receipt.migrations) {
  assert.match(row.name, /^\d{14}_[a-z0-9_]+$/);
  assert.match(row.checksum, digest);
  assert.ok(typeof row.finished === "boolean" && typeof row.rolledBack === "boolean");
  assert.ok(Number.isSafeInteger(row.steps) && row.steps >= 0);
  if (!expected.has(row.name)) discrepancies.add(`Unknown migration ${row.name}`);
  else if (expected.get(row.name) !== row.checksum) discrepancies.add(`Checksum differs for ${row.name}`);

  if (row.rolledBack && !row.finished) rolledBackAttempts.add(row.name);
  else if (!row.finished || row.rolledBack) discrepancies.add(`Unresolved or inconsistent migration ${row.name}`);
  else {
    applied.set(row.name, (applied.get(row.name) ?? 0) + 1);
    if (!row.steps) zeroStepEntries.add(row.name);
  }
}
for (const name of expected.keys()) {
  if (!applied.has(name)) discrepancies.add(`Missing migration ${name}`);
  else if (applied.get(name) !== 1) discrepancies.add(`Duplicate completion for ${name}`);
}

console.log(JSON.stringify({
  completed: applied.size,
  expected: expected.size,
  publicCatalogItems: receipt.publicCatalogItems,
  publicCatalogDigest: receipt.publicCatalogDigest,
  rolledBackAttempts: [...rolledBackAttempts],
  zeroStepEntries: [...zeroStepEntries],
  discrepancies: [...discrepancies],
}, null, 2));
if (discrepancies.size) process.exitCode = 1;
