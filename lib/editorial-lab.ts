type Settings = Record<string, string | undefined>;
const digest = /^[a-f0-9]{64}$/;

export function editorialLabConfig(env: Settings) {
  if (env.HELIOS_EDITORIAL_OWNER_ENABLED === "1" || env.HELIOS_EDITORIAL_LAB_ENABLED !== "1") return null;

  const token = env.HELIOS_EDITORIAL_LAB_TOKEN;
  const approved = env.HELIOS_EDITORIAL_LAB_APPROVED_RECIPE;
  const workspace = env.HELIOS_EDITORIAL_LAB_WORKSPACE_ID;
  if (!workspace || !token || !/^[A-Za-z0-9_-]{32,}$/.test(token) || !approved || !digest.test(approved)) return null;
  try {
    const origin = new URL(env.HELIOS_EDITORIAL_LAB_ORIGIN ?? "");
    if (origin.protocol !== "https:" || origin.username || origin.password ||
        origin.pathname !== "/" || origin.search || origin.hash) return null;
    return { origin, approved, token, workspace };
  } catch {
    return null;
  }
}

export async function approvedEditorialLab(
  session: { role: string; workspaceId: string },
  env: Settings,
  request: typeof fetch = fetch,
): Promise<URL | null> {
  const config = editorialLabConfig(env);
  if (!config || session.role !== "OWNER" || session.workspaceId !== config.workspace) return null;

  try {
    const status = await request(new URL("/api/integration/studio/readiness", config.origin), {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(2000),
      headers: { Authorization: `Bearer ${config.token}`, Accept: "application/json" },
    });
    if (!status.ok) return null;
    const proof = await status.json();
    if (proof?.ready !== true || proof.recipe_sha256 !== config.approved ||
        typeof proof.evaluation_sha256 !== "string" || !digest.test(proof.evaluation_sha256) ||
        typeof proof.reference_sha256 !== "string" || !digest.test(proof.reference_sha256)) return null;
    return config.origin;
  } catch {
    return null;
  }
}

type Owner = { role: string; workspaceId: string; userId: string; expiresAt: number };

// Editing is private to one owner. This grants no release or publishing proof.
export function ownerLabConfig(session: Owner, env: Settings) {
  const workspace = env.HELIOS_EDITORIAL_LAB_WORKSPACE_ID;
  const key = env.HELIOS_EDITORIAL_OWNER_KEY;
  const id = env.HELIOS_EDITORIAL_OWNER_ID;
  if (env.HELIOS_EDITORIAL_OWNER_ENABLED !== "1" || env.HELIOS_EDITORIAL_LAB_ENABLED === "1" ||
      !id || !workspace || !key || !/^[A-Za-z0-9_-]{43,128}$/.test(key) ||
      session.role !== "OWNER" || session.workspaceId !== workspace || session.userId !== id ||
      !Number.isSafeInteger(session.expiresAt) || session.expiresAt <= Date.now()) return null;
  try {
    const origin = new URL(env.HELIOS_EDITORIAL_LAB_ORIGIN ?? "");
    if (origin.protocol !== "https:" || origin.href !== origin.origin + "/" ||
        /(^|\.)chatgpt\.site\.?$/i.test(origin.hostname)) return null;
    return { origin, key, workspace, id };
  } catch {
    return null;
  }
}

export async function launchOwnerLab(session: Owner, env: Settings, request: typeof fetch = fetch) {
  const config = ownerLabConfig(session, env);
  if (!config) return null;
  try {
    const origin = config.origin;
    if (!origin || origin.protocol !== "https:" || origin.href !== origin.origin + "/") return null;
    const result = await request(new URL("/api/studio/launch", origin), {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(52000),
      headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json",
        ...(env.HELIOS_LAB_PROTECTION_BYPASS ? { "x-vercel-protection-bypass": env.HELIOS_LAB_PROTECTION_BYPASS } : {}) },
      body: JSON.stringify({ workspace: config.workspace, userId: config.id, role: session.role, expiresAt: session.expiresAt }),
    });
    if (!result.ok) return null;
    const { ticket, origin: worker } = await result.json();
    const destination = new URL(worker);
    if (destination.protocol !== "https:" || destination.origin !== worker) return null;
    if (typeof ticket !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(ticket)) return null;
    return new URL("/#studio-ticket=" + ticket, destination);
  } catch {
    return null;
  }
}
