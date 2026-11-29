// Reviewed exact HDPhotoHub product IDs. Only native product task rows can
// activate coverage; a package, title, or charge cannot stand in for a task.
const productGroups = {
  showcase: [261099],
  signature: [261125],
  premier: [273318],
  "standard-reel": [372720],
  "premium-reel": [372719],
  "aerial-video": [261149, 262270, 272453],
  "drone-photo": [261094, 261097, 261143, 261145, 262077, 271219, 314650,
    343335, 343354, 343355, 343373, 343374, 343375,
    345441, 345442, 345443, 361114, 361115, 361116, 372736],
  "drone-tour": [261150],
  twilight: [264345, 290774],
  "agent-intro": [291512, 317529, 317530, 317531, 317532, 317533, 317534, 339517,
    339529, 339544, 361079, 361096, 361110],
  "other-video": [261165, 262523, 264348, 367072],
} as const;
export type ProductionService = keyof typeof productGroups;
const mapping = new Map<number, ProductionService>();
for (const [service, ids] of Object.entries(productGroups)) {
  for (const id of ids) mapping.set(id, service as ProductionService);
}

// Positively identified non-SOP catalog tasks. Do not interpret photo effects,
// AI footage, virtual tours, wrappers, or another artist's work as field video.
// Ambiguous variants (e.g. cinematic upgrade, Day to Night, branding packages,
// and custom items) are deliberately left unmapped for human review.
const outsideScope = new Set([
  261095, 261096, 261098, 261128, 261136, 261484, 261487, 261490, 261492, 261721,
  261808, 261809, 261810, 261887, 262048, 262158, 262505, 262506, 262508, 264438,
  267404, 270408, 271110, 271786, 271810, 273904, 273905, 279459, 280874, 284398,
  285378, 287230, 291544, 310282, 314573, 314944, 335852, 343333, 360270,
  360271, 360272, 360273, 360274, 360275, 360276, 360277, 360278, 361081, 361097,
  361118, 383740, 383741, 383742, 383744, 383746, 383747, 383748, 383749, 383750,
  383751, 383752, 383753, 383754, 383755, 383757, 383758, 383759, 383760, 385353,
  385357, 385358, 386781, 400246, 401887, 407111, 458232,
]);
export function classifyProductionTask(task: Record<string, unknown>, productId: number): ProductionService | null | undefined {
  if (task.type === "package") return null;
  if (task.type !== "product") return undefined;
  return mapping.get(productId) ?? (outsideScope.has(productId) ? null : undefined);
}

export type ProductionServices = {
  assigned: ProductionService[];
  booked: ProductionService[];
  unmappedAssigned: number;
  siteId?: number;
};
