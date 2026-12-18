import test from "node:test";
import assert from "node:assert/strict";
import { availablePortals, needsTeamRecord, portalPermission, portalPermissions } from "./portal-permissions.ts";

test("the registered Studio controls follow central availability", () => {
  assert.deepEqual(availablePortals(false).map(row => row.permission), ["OPERATIONS"]);
  assert.deepEqual(availablePortals(true).map(row => row.permission),
    Object.keys(portalPermissions));
});

test("the Uploader launch boundary cannot receive Lab or arbitrary grants", () => {
  for (const key of ["EDITORIAL_LAB", "https://example.invalid", "constructor", "__proto__"]) {
    assert.equal(portalPermission(key), undefined);
  }
  for (const key of ["UPLOADER", "TEAM_PORTAL", "MY_PAY"] as const) {
    assert.equal(portalPermission(key), key);
    assert.equal(needsTeamRecord(key), true);
  }
  assert.equal(needsTeamRecord("OPERATIONS"), false);
});
