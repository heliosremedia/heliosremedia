import {createHmac,randomBytes} from "node:crypto";
import {readStudioPayActor} from "@/lib/studio-team-pay-actor";

const target="https://helios-upload-portal.vercel.app";
const headers={
 "Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow",
 "X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action "+target,
};
export const dynamic="force-dynamic";
export async function GET(request:Request){
 const openDirectly=new URL(request.url).searchParams.get("open")==="operations";
 const path="/admin/production-standards"+(openDirectly?"?open=operations":"");
 const actor=await readStudioPayActor();
 if(!actor)return new Response(null,{status:303,headers:{...headers,Location:new URL("/admin/login?"+new URLSearchParams({next:path}),request.url).toString()}});
 if(!["OWNER","ADMIN"].includes(actor.role))return new Response("Designated Studio Operations access required.",{status:403,headers});
 const secret=process.env.TEAM_PAY_BRIDGE_SECRET;
 if(process.env.VERCEL_ENV!=="production"||!secret||secret.length<43||secret.length>256)
  return new Response("Production Standards is not configured here.",{status:503,headers});
 const body=Buffer.from(JSON.stringify({id:actor.userId,role:actor.role,email:actor.email.toLowerCase().trim(),
  exp:Math.floor(Date.now()/1000)+90,nonce:randomBytes(16).toString("hex"),audience:target})).toString("base64url");
 const signature=createHmac("sha256",secret).update("helios-sop-studio/v1\nentry\n"+body).digest("hex");
 const nonce=openDirectly?randomBytes(18).toString("base64url"):"";
 const auto=nonce?`<script nonce="${nonce}">document.getElementById("production-standards-entry").submit();</script>`:"";
 const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Production Standards | Helios Studio</title></head><body><main><h1>Production Standards</h1><p>Continue to the Team Portal with your verified Studio access.</p><form id="production-standards-entry" action="'+target+'/team-portal/production-standards/studio-entry" method="post"><input type="hidden" name="grant" value="'+body+'.'+signature+'"><button type="submit">Open Production Standards</button></form></main>'+auto+'</body></html>';
 // The POST is intentional: there is no short-lived grant in a URL or referrer.
 return new Response(html,{status:200,headers:{...headers,...(nonce?{"Content-Security-Policy":headers["Content-Security-Policy"]+"; script-src 'nonce-"+nonce+"'"}:{}),"Referrer-Policy":"strict-origin","Content-Type":"text/html; charset=utf-8"}});
}
