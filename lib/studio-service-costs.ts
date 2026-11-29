export type Revision = { date: string; cents: number | null; savedAt: string; actor: string };
export type Cost = { id: string; name: string; unit: string; renamedAt?: string; archivedAt?: string; revisions: Revision[] };
export const fields = [["crew","Field labor (include owner time)"],["fuel","Fuel / travel"],["va","VA / production support"],["fees","Payment fees"]] as const;
export type Field = typeof fields[number][0];
export type Scenario = { id: string; name: string; channel: string; price: number; target: number;
  extras: Record<Field, number | null>; quantities: Record<string, number>; savedAt: string };
export type Register = { costs: Cost[]; scenarios: Scenario[] };
export const empty = (): Register => ({costs:[], scenarios:[]});
export const starter = [
  ["Photo editing", "photo", 50, "photo"], ["Virtual twilight", "image", 250, "twilight"],
  ["AI social media reels", "pack", 1500, "reel"], ["Full Delivery + marketing kit", "job", 1000, "kit"],
  ["Basic Delivery (no marketing kit)", "job", 500, "delivery-basic"],
  ["Custom domain", "domain", 2000, "custom-domain"],
  ["Interactive 2D tour", "job", 1125, "tour"], ["Showcase video editing", "edit", null, "showcase"],
  ["Signature video editing", "edit", null, "signature"], ["Premier video editing", "edit", null, "premier"],
  ["Basic 2D floor plan (if separate)", "job", null, "floorplan"], ["Blue-sky replacement (if separate)", "job", null, "sky"],
] as const;
export const deliveryIds = ["delivery-basic", "kit"] as const;
export const isDelivery = (id:string) => deliveryIds.some(value=>value===id);
export const money = (cents: number) => new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(cents/100);
export const pct = (n:number) => new Intl.NumberFormat("en-US",{style:"percent",maximumFractionDigits:1}).format(n);
export const businessDate = (now: Date = new Date()) => new Intl.DateTimeFormat("en-CA",{timeZone:"America/Denver",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
export function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "2000-01-01" || value > "2100-12-31") return false;
  const ts = Date.parse(value);
  return Number.isFinite(ts) && new Date(ts).toISOString().slice(0,10) === value;
}
// undefined = malformed, null = intentionally unknown, zero = explicitly no cost.
export function cents(value: string): number | null | undefined {
  if (!value.trim()) return null;
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(value.trim())) return undefined;
  const [whole, fraction = ""] = value.trim().split(".");
  return Number(whole)*100 + Number(fraction.padEnd(2,"0"));
}
export function effective(cost: Cost, date: string): Revision | undefined {
  return cost.revisions.reduce<Revision | undefined>((best, rev) =>
    rev.date <= date && (!best || rev.date >= best.date) ? rev : best, undefined);
}
export function assess(register: Register, scenario: Scenario, date: string) {
  const items = Object.entries(scenario.quantities).map(([id, quantity]) => {
    const cost = register.costs.find(item=>item.id === id);
    const retired = !!cost?.archivedAt && businessDate(new Date(cost.archivedAt)) <= date;
    const unitCost = cost && !retired ? effective(cost,date)?.cents ?? null : null;
    return {id,label: cost?.name ?? "Unavailable service", quantity, unit: cost?.unit ?? "unit",
      total: unitCost === null ? null : unitCost * quantity, retired};
  });
  const incomplete = [...items.filter(item=>item.total===null).map(item=>item.label),
    ...fields.filter(([key])=>scenario.extras[key]===null).map(([,name])=>name)];
  const known = items.reduce((acc,item)=>acc+(item.total??0),0) +
    fields.reduce((acc,[key])=>acc+(scenario.extras[key]??0),0);
  const remaining = scenario.price - known;
  const margin = incomplete.length ? null : remaining/scenario.price;
  return {items, incomplete, known, remaining, margin,
    targetPrice: margin === null ? null : Math.ceil(known * 100 / (100-scenario.target)),
    room: Math.floor(scenario.price * (100-scenario.target)/100) - known};
}
export function canManageCosts(actor: {role:string;workspaceId:string}|null) {
  return actor?.role === "OWNER" && !!actor.workspaceId;
}
