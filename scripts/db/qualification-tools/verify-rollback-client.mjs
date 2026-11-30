import assert from "node:assert/strict";
import { lstatSync } from "node:fs";
import { join } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { createJiti } from "jiti";

const [socket, candidate, rollback, incompatible] = process.argv.slice(2);
assert.match(socket, /^\/tmp\/helios-pg-rehearsal-[a-z0-9]+$/i);
const directory = lstatSync(socket);
assert.ok(directory.isDirectory() && directory.uid === process.getuid() && (directory.mode & 0o777) === 0o700);
assert.ok(lstatSync(join(socket, ".s.PGSQL.5432")).isSocket());

const jiti = createJiti(import.meta.url, { fsCache: false });
async function withClient(clientPath, verify) {
  const { PrismaClient } = await jiti.import(clientPath);
  const client = new PrismaClient({
    adapter: new PrismaPg({ host: socket, port: 5432, user: "helios_rehearsal", database: "helios_replay" }),
  });
  try {
    await verify(client);
  } finally {
    await client.$disconnect();
  }
}

for (const [label, path] of [["candidate", candidate], ["rollback", rollback]]) {
  await withClient(path, async client => {
    const active = await client.adminUser.findUniqueOrThrow({ where: { id: "phase2-user-b" } });
    const removed = await client.adminUser.findUniqueOrThrow({ where: { id: "phase2-user-a" } });
    assert.equal(active.state, "ACTIVE");
    assert.equal(active.active, true);
    assert.equal(active.workspaceId, "phase2-tenant-b");
    assert.equal(removed.state, "REMOVED");
    assert.equal(removed.active, false);
    assert.ok(removed.accessRemovedAt instanceof Date);
    assert.equal(removed.workspaceId, "phase2-tenant-a");
    console.log(`PASS ${label} Prisma client reads both account states and preserves tenant and removal fields`);
  });
}
if (incompatible) {
  await withClient(incompatible, async client => {
    const active = await client.adminUser.findUniqueOrThrow({ where: { id: "phase2-user-b" } });
    assert.equal(active.state, "ACTIVE");
    await assert.rejects(
      client.adminUser.findUniqueOrThrow({ where: { id: "phase2-user-a" } }),
      /REMOVED/,
    );
    console.log("PASS pre-removal negative control rejected for full account reads");
  });
}
