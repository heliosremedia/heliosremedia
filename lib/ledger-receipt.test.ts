import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const manifest = JSON.parse(readFileSync(new URL("../scripts/db/rehearsal-history.json", import.meta.url), "utf8"));
const checker = fileURLToPath(new URL("../scripts/db/check-ledger-receipt.mjs", import.meta.url));

function fixture() {
  return {
    format: 1,
    readOnly: true,
    serverVersion: 160016,
    publicCatalogItems: 1,
    publicCatalogDigest: "a".repeat(64),
    accountStates: ["ACTIVE", "DEACTIVATED", "REMOVED"],
    migrations: Object.entries(manifest.migrations as Record<string, string>).map(
      ([name, checksum]) => ({ name, checksum, finished: true, rolledBack: false, steps: 1 }),
    ),
  };
}

function check(receipt: ReturnType<typeof fixture>) {
  const dir = mkdtempSync(join(tmpdir(), "helios-receipt-test-"));
  try {
    const file = join(dir, "receipt.json");
    writeFileSync(file, JSON.stringify(receipt));
    return spawnSync(process.execPath, [checker, file], { encoding: "utf8" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("a complete matching read-only ledger passes and reports resolved history for review", () => {
  const receipt = fixture();
  const original = receipt.migrations[0];
  original.steps = 0;
  receipt.migrations.push({ ...original, finished: false, rolledBack: true });
  const result = check(receipt);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.discrepancies, []);
  assert.equal(report.completed, report.expected);
  assert.deepEqual(report.rolledBackAttempts, [original.name]);
  assert.deepEqual(report.zeroStepEntries, [original.name]);
});

test("tampered, pending, duplicate and unknown ledger rows fail", () => {
  const receipt = fixture();
  receipt.migrations[0].checksum = "0".repeat(64);
  receipt.migrations[1].finished = false;
  receipt.migrations.push(receipt.migrations[2]);
  receipt.migrations.push({ ...receipt.migrations[3], name: "20261130000000_unreviewed" });
  const result = check(receipt);
  assert.equal(result.status, 1);
  for (const message of ["Checksum differs", "Unresolved", "Missing migration", "Duplicate completion", "Unknown migration"]) {
    assert.ok(JSON.parse(result.stdout).discrepancies.some((entry: string) => entry.includes(message)));
  }
});

test("receipt rejects an unproven read-only mode and incompatible account enum", () => {
  const writable = check({ ...fixture(), readOnly: false });
  assert.equal(writable.status, 1);
  assert.match(writable.stderr, /Expected a read-only receipt/);
  const missingRemoved = check({ ...fixture(), accountStates: ["ACTIVE", "DEACTIVATED"] });
  assert.equal(missingRemoved.status, 1);
  assert.match(missingRemoved.stderr, /REMOVED/);
});
