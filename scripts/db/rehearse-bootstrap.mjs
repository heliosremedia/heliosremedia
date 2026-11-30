import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const historyRoot = join(root, "prisma", "migrations");
const manifest = JSON.parse(readFileSync(new URL("./rehearsal-history.json", import.meta.url), "utf8"));
const { values } = parseArgs({
  options: {
    output: { type: "string" },
    "rollback-client": { type: "string" },
    "incompatible-client": { type: "string" },
  },
});
assert.ok(!values["incompatible-client"] || values["rollback-client"], "A negative control requires a rollback client.");
const env = { PATH: process.env.PATH, LANG: "C", LC_ALL: "C" };
const role = "helios_rehearsal";

function sha256(contents) {
  return createHash("sha256").update(contents).digest("hex");
}

function run(binary, args, input) {
  const result = spawnSync(binary, args, { env, input, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  if (result.status !== null && result.status !== 0) {
    throw new Error(`${binary} exited ${result.status}\n${result.stderr}`);
  }
  if (result.error) throw result.error;
  assert.equal(result.signal, null, `${binary} was terminated by ${result.signal}`);
  return result.stdout;
}

const reviewedNames = Object.keys(manifest.migrations);
const actualNames = readdirSync(historyRoot, { withFileTypes: true })
  .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
assert.deepEqual(actualNames, [...reviewedNames].sort(), "Migration directories differ from the reviewed replay sequence");
const files = reviewedNames.map(name => {
  const filename = join(historyRoot, name, "migration.sql");
  assert.equal(sha256(readFileSync(filename)), manifest.migrations[name], `Migration checksum differs for ${name}`);
  return { name, filename };
});
const last = files.pop();
assert.equal(last.name, "20261125011000_workspace_account_removal", "The pre-upgrade fixture targets the account removal migration");

const scratch = mkdtempSync("/tmp/helios-pg-rehearsal-");
const dataDir = join(scratch, "data");
const socketArgs = ["--host", scratch, "--port", "5432", "--username", role, "--no-password"];

function sql(database, args, input) {
  return run("psql", [
    "--no-psqlrc", "--set", "ON_ERROR_STOP=1", ...socketArgs, "--dbname", database, ...args,
  ], input);
}

function dump(database, { schemaOnly = false } = {}) {
  const args = [...socketArgs, "--dbname", database, "--no-owner", "--no-privileges"];
  if (schemaOnly) args.push("--schema-only");
  // A newer client can dump PostgreSQL 16 but emits its own session timeout setting.
  return run("pg_dump", args).replace(/^SET transaction_timeout = 0;\n/m, "");
}

function comparableDump(contents) {
  return contents
    .replace(/^\\(?:un)?restrict .+$/gm, "")
    // PostgreSQL flattens this nested AND when it parses the dumped constraint.
    .replace(
      'CONSTRAINT "EventInvitation_additionalGuests_check" CHECK (((("additionalGuests" >= 0) AND ("additionalGuests" <= 99)) AND',
      'CONSTRAINT "EventInvitation_additionalGuests_check" CHECK ((("additionalGuests" >= 0) AND ("additionalGuests" <= 99) AND',
    );
}

try {
  run("initdb", ["-D", dataDir, "--auth=trust", "--encoding=UTF8", "--locale=C", "-U", role]);
  // The socket lives in a new mode-0700 directory. This server never listens on TCP.
  run("pg_ctl", ["-D", dataDir, "-l", join(scratch, "postgres.log"),
    "-o", `-c listen_addresses='' -k ${scratch}`, "-w", "start"]);
  const version = Number(sql("postgres", ["--tuples-only", "--no-align", "--command", "SHOW server_version_num"]));
  assert.ok(version >= 160000 && version < 170000, "The rehearsal requires PostgreSQL 16");

  sql("postgres", ["--command", "CREATE DATABASE helios_replay"]);
  sql("postgres", ["--command", "CREATE DATABASE helios_clean"]);
  sql("postgres", ["--command", "CREATE DATABASE helios_rollback"]);
  for (const { filename } of files) {
    sql("helios_replay", ["--single-transaction", "--file", filename]);
  }
  sql("helios_replay", ["--file", "-"], `
    INSERT INTO "Workspace" (id, name, slug, "updatedAt") VALUES
      ('phase2-tenant-a', 'Fixture A', 'phase2-tenant-a', now()),
      ('phase2-tenant-b', 'Fixture B', 'phase2-tenant-b', now());
    INSERT INTO "AdminUser" (id, email, "displayName", role, "workspaceId", "updatedAt") VALUES
      ('phase2-user-a', 'phase2-editor-a@example.test', 'Editor A', 'EDITOR', 'phase2-tenant-a', now()),
      ('phase2-user-b', 'phase2-editor-b@example.test', 'Editor B', 'EDITOR', 'phase2-tenant-b', now());
  `);
  const priorBackup = dump("helios_replay");
  sql("helios_rollback", ["--single-transaction", "--file", "-"], priorBackup);
  const priorAccounts = sql("helios_rollback", ["--tuples-only", "--no-align", "--command", `
    SELECT id || ':' || "workspaceId" || ':' || state::text FROM "AdminUser"
    WHERE id IN ('phase2-user-a', 'phase2-user-b') ORDER BY id
  `]).trim();
  assert.equal(priorAccounts, "phase2-user-a:phase2-tenant-a:ACTIVE\nphase2-user-b:phase2-tenant-b:ACTIVE");
  const priorMigrationColumn = sql("helios_rollback", ["--tuples-only", "--no-align", "--command", `
    SELECT count(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'AdminUser' AND column_name = 'accessRemovedAt'
  `]).trim();
  assert.equal(priorMigrationColumn, "0", "The backup must contain the pre-upgrade schema");
  sql("helios_replay", ["--single-transaction", "--file", last.filename]);
  sql("helios_replay", ["--file", "-"], `
    DO $assertions$
    BEGIN
      IF NOT EXISTS (SELECT FROM "AdminUser" WHERE id = 'phase2-user-a'
                    AND "workspaceId" = 'phase2-tenant-a' AND "displayName" = 'Editor A'
                    AND state = 'ACTIVE' AND "accessRemovedAt" IS NULL) OR
         NOT EXISTS (SELECT FROM "AdminUser" WHERE id = 'phase2-user-b'
                    AND "workspaceId" = 'phase2-tenant-b' AND "displayName" = 'Editor B'
                    AND state = 'ACTIVE' AND "accessRemovedAt" IS NULL) THEN
        RAISE EXCEPTION 'The upgrade changed prior account or workspace values';
      END IF;

      -- The prior app can still update a normal, active account.
      UPDATE "AdminUser" SET "displayName" = 'Updated Editor A' WHERE id = 'phase2-user-a';

      UPDATE "AdminUser" SET state = 'REMOVED', active = false, "accessRemovedAt" = now()
        WHERE id = 'phase2-user-a';
      BEGIN
        UPDATE "AdminUser" SET state = 'DEACTIVATED', active = false WHERE id = 'phase2-user-a';
        RAISE EXCEPTION 'A removed account accepted an ordinary legacy state update';
      EXCEPTION WHEN check_violation THEN
        NULL;
      END;

      IF NOT EXISTS (SELECT FROM "AdminUser" WHERE id = 'phase2-user-a'
                    AND "displayName" = 'Updated Editor A' AND state = 'REMOVED') THEN
        RAISE EXCEPTION 'The attempted state update failed to preserve the removed account';
      END IF;
    END
    $assertions$;
  `);

  if (values["rollback-client"]) {
    const verifier = fileURLToPath(new URL("./qualification-tools/verify-rollback-client.mjs", import.meta.url));
    process.stdout.write(run(process.execPath, [
      verifier, scratch, join(root, "app/generated/prisma/client.ts"), resolve(values["rollback-client"]),
      ...(values["incompatible-client"] ? [resolve(values["incompatible-client"])] : []),
    ]));
  }

  const baseline = dump("helios_replay", { schemaOnly: true });
  sql("helios_clean", ["--single-transaction", "--file", "-"], baseline);
  assert.equal(
    sha256(comparableDump(dump("helios_clean", { schemaOnly: true }))),
    sha256(comparableDump(baseline)),
    "Restored schema differs from the historical replay",
  );
  sql("helios_clean", ["--file", "-"], `
    DO $assertions$
    DECLARE
      relation record;
      has_rows boolean;
    BEGIN
      FOR relation IN SELECT schemaname, tablename FROM pg_tables
        WHERE schemaname = 'public'
      LOOP
        EXECUTE format('SELECT EXISTS (SELECT FROM %I.%I)', relation.schemaname, relation.tablename)
          INTO has_rows;
        IF has_rows THEN RAISE EXCEPTION 'Unexpected data in %', relation.tablename; END IF;
      END LOOP;
      IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
        RAISE EXCEPTION 'Unexpected Prisma migration ledger in the clean schema';
      END IF;
    END
    $assertions$;
  `);

  console.log(`PASS ${reviewedNames.length} byte-verified migrations on PostgreSQL ${version}`);
  console.log("PASS local logical backup restored prior schema and both account fixtures");
  console.log("PASS prior account rows preserved, ordinary legacy update allowed, removed-account update blocked");
  console.log("PASS schema-only restore matches catalog dump and contains zero application rows or migration ledger");
  if (values.output) {
    const path = resolve(values.output);
    writeFileSync(path, baseline, { flag: "wx", mode: 0o600 });
    console.log(`Baseline SHA-256 ${sha256(baseline)} written to ${path}`);
  }
} finally {
  if (existsSync(join(dataDir, "postmaster.pid"))) {
    run("pg_ctl", ["-D", dataDir, "-m", "fast", "-w", "stop"]);
  }
  rmSync(scratch, { recursive: true, force: true });
}
