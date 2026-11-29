export const costSortOptions = [
  ["name","Name A–Z"], ["reverse","Name Z–A"], ["recent","Recently updated"],
  ["missing","Missing amounts first"], ["low","Unit cost: low to high"], ["high","Unit cost: high to low"],
] as const;
export type CostSort = typeof costSortOptions[number][0];
export type CostSortRow = {id:string; name:string; cents:number|null; changed:string};

const names = new Intl.Collator("en-US",{numeric:true,sensitivity:"base"});
export function sortCostRegister<T extends CostSortRow>(rows: readonly T[], order: CostSort): T[] {
  return [...rows].sort((a,b)=>{
    const name = names.compare(a.name,b.name) || (a.id<b.id?-1:a.id>b.id?1:0);
    if(order==="reverse") return -name;
    if(order==="recent") return (b.changed.localeCompare(a.changed)) || name;
    if(order==="missing") return Number(a.cents!==null)-Number(b.cents!==null)||name;
    if(order==="low"||order==="high") {
      if(a.cents===null || b.cents===null) return Number(a.cents===null)-Number(b.cents===null)||name;
      return (order==="low"?a.cents-b.cents:b.cents-a.cents)||name;
    }
    return name;
  });
}
