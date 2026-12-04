type Settings = Record<string, string | undefined>;
const digest = /^[a-f0-9]{64}$/;

export function editorialLabConfig(env: Settings) {
  if (env.HELIOS_EDITORIAL_LAB_ENABLED !== "1") return null;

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
