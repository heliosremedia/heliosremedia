import test from "node:test";
import assert from "node:assert/strict";
import {sortCostRegister} from "./studio-cost-register-order.ts";
const rows=[
  {id:"b",name:"Twilight",cents:250,changed:"2026-11-29T03:00:00.000Z"},
  {id:"c",name:"Video",cents:null,changed:"2026-11-28T03:00:00.000Z"},
  {id:"a",name:"Photo",cents:50,changed:"2026-11-29T01:00:00.000Z"},
  {id:"d",name:"Promo",cents:0,changed:"2026-11-29T01:00:00.000Z"},
];
test("all sort orders are deterministic and never mutate the source",()=>{
  assert.equal(sortCostRegister(rows,"name").map(r=>r.id).join(""),"adbc");
  assert.equal(sortCostRegister(rows,"reverse").map(r=>r.id).join(""),"cbda");
  assert.equal(sortCostRegister(rows,"recent").map(r=>r.id).join(""),"badc");
  assert.equal(sortCostRegister(rows,"low").map(r=>r.id).join(""),"dabc");
  assert.equal(sortCostRegister(rows,"high").map(r=>r.id).join(""),"badc");
  assert.equal(sortCostRegister(rows,"missing").map(r=>r.id).join(""),"cadb");
  assert.equal(rows.map(r=>r.id).join(""),"bcad");
});
