import { randomBytes } from "node:crypto";
import {
  hash,
  check,
  type Query,
  type Library,
  type Actor,
} from "./library.ts";
export const issuer = "https://www.heliosrealestatemedia.com";
export const resource = issuer + "/api/standards/mcp";
export const redirect = "https://chatgpt.com/connector_platform_oauth_redirect";
export const client = "helios-standards";
export const scope = "standards.draft";
export const protectedResource = {
  resource,
  authorization_servers: [issuer],
  scopes_supported: [scope],
  bearer_methods_supported: ["header"],
};
export const metadata = {
  issuer,
  authorization_endpoint: issuer + "/api/standards/authorize",
  token_endpoint: issuer + "/api/standards/token",
  authorization_response_iss_parameter_supported: true,
  grant_types_supported: ["authorization_code", "refresh_token"],
  response_types_supported: ["code"],
  code_challenge_methods_supported: ["S256"],
  token_endpoint_auth_methods_supported: [
    "client_secret_basic",
    "client_secret_post",
  ],
  scopes_supported: [scope],
};
export function authorization(p: URLSearchParams) {
  const challenge = p.get("code_challenge") || "",
    state = p.get("state") || "";
  check(
    new Set(p.keys()).size === p.size &&
      p.get("client_id") === client &&
      p.get("redirect_uri") === redirect &&
      p.get("resource") === resource &&
      p.get("response_type") === "code" &&
      p.get("code_challenge_method") === "S256" &&
      /^[\w-]{43}$/.test(challenge) &&
      state.length > 0 &&
      state.length <= 2048 &&
      p.get("scope") === scope,
    "Invalid authorization request.",
  );
  return { challenge, state };
}
type Binding = { account: string; session_version: number; generation: string };
const random = () => randomBytes(32).toString("base64url");
export function credentials(db: Query, store: Library, workspace: string) {
  async function resolve(binding?: Binding) {
    if (!binding) return null;
    const actor = await store.identify({
      userId: binding.account,
      workspaceId: workspace,
      sessionVersion: binding.session_version,
    });
    return actor && actor.generation === binding.generation ? actor : null;
  }
  async function code(a: Actor, p: URLSearchParams) {
    const { challenge, state } = authorization(p),
      value = random();
    await db(
      `INSERT INTO sop_token VALUES ($1,$2,$3,$4,$5,'code',$6,now()+interval '90 seconds')`,
      [
        hash(value),
        workspace,
        a.userId,
        a.sessionVersion,
        a.generation,
        challenge,
      ],
    );
    return (
      redirect + "?" + new URLSearchParams({ code: value, state, iss: issuer })
    );
  }
  async function exchange(p: URLSearchParams) {
    const refresh = p.get("grant_type") === "refresh_token",
      verifier = p.get("code_verifier") || "",
      value = p.get(refresh ? "refresh_token" : "code") || "";
    check(
      new Set(p.keys()).size === p.size &&
        (p.get("resource") === resource || (refresh && !p.has("resource"))) &&
        (!p.has("scope") || p.get("scope") === scope) &&
        /^[\w-]{43}$/.test(value) &&
        (refresh ||
          (p.get("grant_type") === "authorization_code" &&
            p.get("redirect_uri") === redirect &&
            /^[a-zA-Z0-9._~-]{43,128}$/.test(verifier))),
    );
    const [binding] = await db<Binding>(
      `DELETE FROM sop_token WHERE workspace=$1 AND digest=$2 AND kind=$3 AND challenge IS NOT DISTINCT FROM $4::text AND expires>now() RETURNING account,session_version,generation`,
      [
        workspace,
        hash(value),
        refresh ? "refresh" : "code",
        refresh ? null : hash(verifier),
      ],
    );
    const actor = await resolve(binding);
    check(actor, "invalid_grant");
    const access_token = random(),
      refresh_token = random();
    await db(
      `WITH expired AS (DELETE FROM sop_token WHERE expires<=now())
 INSERT INTO sop_token VALUES ($1,$3,$4,$5,$6,'access',null,now()+interval '15 minutes'),($2,$3,$4,$5,$6,'refresh',null,now()+interval '14 days')`,
      [
        hash(access_token),
        hash(refresh_token),
        workspace,
        actor.userId,
        actor.sessionVersion,
        actor.generation,
      ],
    );
    return {
      access_token,
      refresh_token,
      expires_in: 900,
      scope,
      token_type: "Bearer",
      resource,
    };
  }
  async function bearer(header: string | null) {
    const value = /^Bearer ([\w-]{43})$/i.exec(header || "")?.[1];
    if (!value) return null;
    const [row] = await db<Binding>(
      "SELECT account,session_version,generation FROM sop_token WHERE workspace=$1 AND digest=$2 AND kind='access' AND expires>now()",
      [workspace, hash(value)],
    );
    return resolve(row);
  }
  return { code, exchange, bearer };
}
