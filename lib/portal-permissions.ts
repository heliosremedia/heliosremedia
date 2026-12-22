export const portalPermissions = {
  OPERATIONS: "Production Standards · Operations",
  UPLOADER: "Uploader",
  TEAM_PORTAL: "Team Portal",
  MY_PAY: "My Pay",
} as const;

// Studio's OPERATIONS grant launches the reviewer, not photographer field guides.
export const photographerPortals = ["UPLOADER", "TEAM_PORTAL", "MY_PAY"] as const;

export type PortalPermission = keyof typeof portalPermissions;

export function portalPermission(value: string | null): PortalPermission | undefined {
  if (value && Object.hasOwn(portalPermissions, value)) return value as PortalPermission;
}

export const centralizedPortalAccessEnabled = () => process.env.STUDIO_CENTRAL_PORTAL_ACCESS_ENABLED === "true";

export function availablePortals(central: boolean) {
  return (Object.keys(portalPermissions) as PortalPermission[])
    .filter(permission => central || permission === "OPERATIONS")
    .map(permission => ({ permission, label: portalPermissions[permission] }));
}

export const needsTeamRecord = (key: PortalPermission) => key !== "OPERATIONS";
