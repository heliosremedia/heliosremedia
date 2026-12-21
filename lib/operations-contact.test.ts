import assert from "node:assert/strict";
import test from "node:test";
import {readAppointmentContact} from "./team-pay-schedule-reader.ts";

const key={order:1,site:2,client:3};
const client={clientId:3,brandId:7,type:"client",status:"active",name:"Sample",email:"agent@example.test",mobile:"3035550101",other:"private"};
const order={orderId:1,siteId:2,clientId:3,brandId:7,status:"complete",location:{region:"CO"},clientEmail:client.email};
async function read(patch:object,clients:object[]=[client]){
 const paths:string[]=[];
 const result=await readAppointmentContact({key,token:"fixture",brandId:7,fetcher:async(url,init)=>{
   const path=new URL(String(url)).pathname;
   assert.equal(init?.redirect,"error");assert.equal(init?.cache,"no-store");assert.equal(init?.method,"GET");
   paths.push(path);
   return Response.json({data:path==="/orders/1"?{...order,...patch}:clients});
 }});
 return {paths,result};
}
test("returns only verified order contact fields",async()=>{
 assert.deepEqual(await read({}),{paths:["/orders/1","/clients/3"],result:{name:"Sample",email:client.email,phone:client.mobile}});
});
test("scope, order and site mismatch stop before client lookup",async()=>{
 for(const patch of [{siteId:4},{brandId:8},{orderId:3},{clientId:2},{location:{}},{location:{region:"CA"}},{status:"cancelled"},{parentOrderId:42}]){
   assert.deepEqual(await read(patch),{paths:["/orders/1"],result:null});
 }
});
test("ambiguous, stale and unsafe contacts are withheld",async()=>{
 for(const records of [[],[client,client],...[{clientId:2},{brandId:8},{email:"other@example.test"},{type:"staff"},{status:"disabled"}].map(x=>[{...client,...x}])]){
   assert.equal((await read({},records)).result,null);
 }
 const email="a@example.test?bcc=b@example.test";
 assert.equal((await read({clientEmail:email},[{...client,email}])).result,null);
});
