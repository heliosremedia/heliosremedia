export const portfolioPageSize = 18;

export function requestedPortfolioPage(value: string | string[] | undefined) {
  return Math.max(1, Number.parseInt(typeof value === "string" ? value : "", 10) || 1);
}

export function portfolioPageCount(projectCount: number) {
  return Math.max(1, Math.ceil(projectCount / portfolioPageSize));
}

export function portfolioPagePath(page: number) {
  return page > 1 ? `/portfolio?page=${page}` : "/portfolio";
}
