import test from "node:test";
import assert from "node:assert/strict";
import {personalize,validateTemplates} from "../app/admin/operations-console/template-policy.ts";
const item={name:"Reminder",primary:true,body:"Hi {firstName} about {address}",subject:""};
test("message fields are rendered once for each contact",()=>{
 assert.equal(personalize(item.body,"Alex Example","Sample Ave"),"Hi Alex about Sample Ave");
 assert.equal(personalize("{name} · {address}","Sam {address}","Park Lane"),"Sam {address} · Park Lane");
 assert.equal(personalize(item.body,"Casey Example","Main St"),"Hi Casey about Main St");
});
test("one default per channel, unique titles and no custom headers",()=>{
 assert.deepEqual(validateTemplates([{...item,private:"discard"}],"Text"),[item]);
 assert.equal(validateTemplates([item,{...item,name:"Next"}],"Text"),null);
 assert.equal(validateTemplates([item,{...item,name:" reminder ",primary:false}],"Email"),null);
 assert.equal(validateTemplates([{...item,subject:"Private"}],"Text"),null);
 assert.equal(validateTemplates([{...item,subject:"Subject\r\nCC: extra"}],"Email"),null);
 assert.equal(validateTemplates([{...item,body:" "}],"Text"),null);
 assert.equal(validateTemplates([{...item,body:"x".repeat(2001)}],"Email"),null);
 assert.deepEqual(validateTemplates([],"Email"),[]);
});
