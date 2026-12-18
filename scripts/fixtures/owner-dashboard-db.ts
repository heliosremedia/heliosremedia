// Installed only in the disposable checkout used by verify-studio-owner-route.sh.
const emptyReads = new Proxy({}, {
  get: (_, method) => async () => method === "findMany" ? [] : method === "count" ? 0 : null,
});

const users = {
  findFirst: async () => ({dashboardPreferences: null}),
  findUnique: async ({where}: {where: {id: string}}) => {
    if (!["fixture-owner", "fixture-viewer"].includes(where.id)) return null;
    return {active: true, state: "ACTIVE", sessionVersion: 1,
      role: where.id === "fixture-owner" ? "OWNER" : "VIEWER",
      email: "fixture@example.invalid", displayName: "Fixture User",
      workspaceId: "fixture", navigationFavorites: []};
  },
};

export const prisma = new Proxy({}, {get: (_, name) => name === "adminUser" ? users : emptyReads});
