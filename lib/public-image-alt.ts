const bundledDescriptions = new Map([
  ["/work/cards/aerial-drone-workcard.jpg", "Aerial view of a home and circular drive below a wooded mountain ridge at sunset"],
  ["/work/cards/agent-branding-workcard.jpg", "A woman in a cream suit standing beside a table in a sunlit living room"],
  ["/work/cards/cinematicfilms-workcard.jpg", "A single-story home with warmly lit windows beneath an orange evening sky"],
  ["/work/cards/photography-workcard.jpg", "A bright kitchen with pale wood cabinets, a stone island and globe pendant lights"],
  ["/work/cards/socialmedia-workcard.jpg", "A hand holding a phone displaying a grid of property photographs"],
]);

export function publicImageAlt(authored: string | null | undefined, source: string | null | undefined, fallback: string) {
  const description = authored?.trim();
  if (description && !/\.(?:jpe?g|png|webp|avif|heic|tiff?|mp4|mov)$/i.test(description)) return description;
  return bundledDescriptions.get(source ?? "") ?? fallback;
}
