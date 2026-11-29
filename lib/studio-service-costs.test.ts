import test from "node:test";
import assert from "node:assert/strict";
import { assess,businessDate,canManageCosts,cents,effective,starter,validDate,type Register,type Scenario } from "./studio-service-costs.ts";

const date="2026-11-28";
const data: Register={costs:starter.map(([name,unit,cents,id])=>({id,name,unit,revisions:[{date,cents,savedAt:"",actor:"owner"}]})),scenarios:[]};
const base:Scenario={id:"base",name:"Base",channel:"Illustrative",price:39500,target:40,
  extras:{crew:17500,fuel:0,va:0,fees:1207},quantities:{photo:40,twilight:2,reel:1,kit:1,tour:1},savedAt:""};

test("Jake's five known Base costs, priced in cents, reconcile to the sample",()=>{
  const result=assess(data,base,date);
  assert.equal(result.items.reduce((a,b)=>a+(b.total??0),0),6125);
  assert.equal(result.known,24832);
  assert.equal(result.remaining,14668);
  assert.equal(result.margin,14668/39500);
  assert.equal(result.targetPrice,41387);
  assert.equal(result.room,-1132);
});
test("unknown and archived costs cannot masquerade as zero or yield a margin",()=>{
  const modified={...base,extras:{...base.extras,fuel:null},quantities:{...base.quantities,signature:1}};
  const next=assess(data,modified,date);
  assert.equal(next.margin,null); assert.equal(next.targetPrice,null);
  assert.deepEqual(next.incomplete,["Signature video editing","Fuel / travel"]);
  const withArchive=structuredClone(data);
  withArchive.costs[0].archivedAt="2026-11-30T03:00:00Z";
  assert.equal(assess(withArchive,base,"2026-11-28").items[0].total,2000);
  assert.equal(assess(withArchive,base,"2026-11-29").items[0].retired,true);
  assert.equal(assess(withArchive,base,"2026-11-29").margin,null);
});
test("future and same-date updates do not rewrite prior rates",()=>{
  const item=structuredClone(data.costs[0]);
  item.revisions.push({date:"2027-01-01",cents:75,savedAt:"",actor:"owner"},
    {date:"2026-12-01",cents:60,savedAt:"",actor:"owner"},
    {date:"2027-01-01",cents:80,savedAt:"",actor:"owner"});
  assert.equal(effective(item,date)?.cents,50);
  assert.equal(effective(item,"2026-12-31")?.cents,60);
  assert.equal(effective(item,"2027-01-01")?.cents,80);
  assert.equal(businessDate(new Date("2026-11-29T03:01:00Z")),date);
});
test("inputs distinguish valid zero from unknown and reject ambiguous numbers and impossible dates",()=>{
  assert.equal(cents("0"),0);assert.equal(cents(""),null);assert.equal(cents("2.5"),250);
  for(const value of ["NaN","-10","1,000","Infinity","10.001","1e2"])assert.equal(cents(value),undefined);
  assert.equal(validDate("2026-02-30"),false);assert.equal(validDate("2028-02-29"),true);
});
test("owner role and workspace are required",()=>{
  assert.equal(canManageCosts({role:"OWNER",workspaceId:"w"}),true);
  assert.equal(canManageCosts({role:"ADMIN",workspaceId:"w"}),false);
  assert.equal(canManageCosts({role:"OWNER",workspaceId:""}),false);
  assert.equal(canManageCosts(null),false);
});

test("Basic delivery replaces Full Delivery rather than adding a second charge",()=>{
  const {kit,...same}=base.quantities;
  const basic=assess(data,{...base,quantities:{...same,"delivery-basic":1}},date);
  assert.equal(assess(data,base,date).known-basic.known,500);
});

test("Custom domain is $20 only when selected",()=>{
  const bundled={...base,quantities:{...base.quantities,"custom-domain":1}};
  assert.equal(assess(data,bundled,date).known-assess(data,base,date).known,2000);
});
