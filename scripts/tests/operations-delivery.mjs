import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {PrismaPGlite} from "pglite-prisma-adapter";
import {PrismaClient} from "../../app/generated/prisma/client.ts";
import test from "node:test";
import assert from "node:assert/strict";

test("delivery table is empty, scoped, unique per order and protects against stale updates",async()=>{
 const pg=new PGlite();
 const db=new PrismaClient({adapter:new PrismaPGlite(pg)});
 try{
  await pg.exec(readFileSync(new URL("../../prisma/migrations/20261221050000_operations_delivery/migration.sql",import.meta.url),"utf8"));
  const table=db.operationsDelivery;
  assert.equal(await table.count(),0);
  const scope={workspaceId:"test",market:"CO",brandId:42,orderId:1};
  const data={...scope,siteId:2,clientId:3,shootDay:"2026-06-10",promised:["Video","Photos"],released:["Photos"],issues:[],updatedBy:"staff"};
  await assert.rejects(table.create({data:{...data,market:"CA"}}));
  await assert.rejects(table.create({data:{...data,dueAt:new Date()}}));
  await table.create({data});
  await assert.rejects(table.create({data}));
  const releasedAt=new Date("2026-06-11T15:00Z");
  const final={releasedAt,confirmedAt:new Date("2026-06-12T10:00Z"),confirmedBy:"staff",dueAt:new Date(+releasedAt+86400000)};
  await assert.rejects(table.updateMany({where:scope,data:final}));
  assert.equal((await table.updateMany({where:{...scope,revision:1},data:{...final,released:data.promised,revision:{increment:1}}})).count,1);
  for(const where of [{...scope,revision:1},{...scope,workspaceId:"other"},{...scope,brandId:41}]){
   assert.equal((await table.updateMany({where,data:{outcome:"stale"}})).count,0);
  }
  assert.equal((await table.findFirst({where:scope})).outcome,null);
 }finally{await db.$disconnect();await pg.close();}
});
