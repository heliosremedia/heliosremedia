import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  getAccountIdentity,
  getProtectedOwnerMutationError,
} from "./workspace-account-policy.ts";

test("keeps display name and professional title structurally separate", () => {
  assert.deepEqual(getAccountIdentity("Jake Guerin", "Owner / Photographer"), {
    displayName: "Jake Guerin",
    professionalTitle: "Owner / Photographer",
  });
});

test("uses neutral missing-profile labels without inventing identity", () => {
  assert.deepEqual(getAccountIdentity(" ", null), {
    displayName: "Name not provided",
    professionalTitle: "Not provided",
  });
});

test("denies owner deactivation and normal role demotion", () => {
  assert.equal(
    getProtectedOwnerMutationError("OWNER", { role: null, active: false }),
    "The workspace owner cannot be deactivated.",
  );
  assert.match(
    getProtectedOwnerMutationError("OWNER", { role: "ADMIN", active: null }) ?? "",
    /ownership transfer/i,
  );
});

test("allows safe owner and non-owner account updates", () => {
  assert.equal(
    getProtectedOwnerMutationError("OWNER", { role: null, active: true }),
    null,
  );
  assert.equal(
    getProtectedOwnerMutationError("ADMIN", { role: "EDITOR", active: false }),
    null,
  );
});

test("workspace account UI preserves identity hierarchy and responsive controls", () => {
  const manager = readFileSync(
    new URL("../app/admin/users/UserManager.tsx", import.meta.url),
    "utf8",
  );
  const styles = readFileSync(
    new URL("../app/admin/users/UserManager.module.css", import.meta.url),
    "utf8",
  );
  assert.match(manager, /identity\.displayName/);
  assert.match(manager, /mailto:\$\{user\.email\}/);
  assert.match(manager, /Professional title/);
  assert.match(manager, /Permission role/);
  assert.match(manager, /Owner permission role, role locked/);
  assert.match(manager, /Ownership protected/);
  assert.doesNotMatch(manager, /disabled=\{busy \|\| isOwner\}/);
  assert.match(manager, /min-h-11/);
  assert.doesNotMatch(manager, /className="truncate/);
  assert.match(styles, /container-type:\s*inline-size/);
  assert.match(styles, /@container workspace-accounts \(min-width: 42rem\)/);
  assert.match(styles, /@container workspace-accounts \(min-width: 56rem\)/);
  assert.match(styles, /overflow-wrap:\s*anywhere/);
  assert.match(styles, /grid-template-areas/);
});

test("owner actions are read-only while non-owner controls remain actionable", () => {
  const manager = readFileSync(
    new URL("../app/admin/users/UserManager.tsx", import.meta.url),
    "utf8",
  );
  assert.match(manager, /isOwner \? \(/);
  assert.match(manager, /if \(!isOwner && user.id !== currentUserId\)/);
  assert.match(manager, /onChange=\{event => update\(user, \{ role:/);
  assert.match(manager, /choose: \(\) => \{ void update\(user, \{ active: !user\.active \}\)/);
  assert.match(manager, /label: user\.active \? "Deactivate" : "Reactivate"/);
  assert.match(manager, /Reset password/);
});

test("the role and one owner-gated portal link share an access group before Actions", () => {
  const manager = readFileSync(new URL("../app/admin/users/UserManager.tsx", import.meta.url), "utf8");
  const group = manager.slice(manager.indexOf('role="group" aria-label={`Access controls'), manager.indexOf("<AccountActions"));
  assert.match(group, /Permission role[\s\S]*value=\{user.role\}[\s\S]*showPortalAccess && <Link/);
  assert.equal(manager.slice(manager.indexOf("<article"), manager.indexOf("</article>")).match(/Portal access for/g)?.length, 1);
  assert.match(group, /roleNotice\?\.id === user.id/);
  assert.match(group, /roleNotice.error \? "alert" : "status"/);
});

test("account mutations remain tenant-scoped and owner protection is server enforced", () => {
  const route = readFileSync(
    new URL("../app/api/admin/users/route.ts", import.meta.url),
    "utf8",
  );
  assert.match(route, /findFirst\(\{ where: \{ id: userId, workspaceId: session\.workspaceId \} \}\)/);
  assert.match(route, /getProtectedOwnerMutationError\(target\.role/);
  assert.match(route, /Only an owner can reset another user's password/);
});

test("invitation and public credits keep professional identity separate from access", () => {
  const manager = readFileSync(
    new URL("../app/admin/users/UserManager.tsx", import.meta.url),
    "utf8",
  );
  const portfolio = readFileSync(
    new URL("../app/portfolio/[slug]/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(manager, /displayName: name, title, email, role/);
  assert.match(manager, /Public-facing credit/);
  assert.match(manager, /Choose the minimum Studio access they need/);
  assert.match(portfolio, /label: contributor\.externalDiscipline \|\| contributor\.titleSnapshot/);
  assert.match(portfolio, /value: contributor\.displayNameSnapshot/);
});
