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
 const nonce=randomBytes(18).toString("base64url");
 const auto=openDirectly?`<script nonce="${nonce}">document.getElementById("production-standards-entry").submit();</script>`:"";
 const style='<style nonce="'+nonce+'">:root{color-scheme:light dark;font:1rem/1.5 system-ui,sans-serif;color:#262629;background:#f4f4f3}body{margin:0}main{width:min(30rem,calc(100% - 3rem));margin:clamp(2.5rem,14vh,8rem) auto}h1{font:400 clamp(1.8rem,6vw,2.6rem)/1.15 Georgia,serif;margin:.2rem 0}.eyebrow{font-size:.74rem;letter-spacing:.13em;text-transform:uppercase;color:#914214;margin-bottom:.25rem}button{font:inherit;min-height:44px;padding:.45rem .8rem;border:1px solid #b5b6b9;border-radius:.5rem;color:inherit;background:#fff;cursor:pointer}a{display:inline-flex;align-items:center;min-height:44px;color:inherit;text-underline-offset:.2em}button:focus-visible,a:focus-visible{outline:2px solid #d96b2b;outline-offset:3px}@media(prefers-color-scheme:dark){:root{color:#eee8dd;background:#0d0d0f}.eyebrow{color:#f4a16f}button{background:#18181a;border-color:#454549}}</style>';
 const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Production Standards | Helios Studio</title>'+style+'</head><body><main><p class="eyebrow">Helios Studio</p><h1>Production Standards</h1><p>'+(openDirectly?'Opening Team Portal with your Studio sign-in.':'Continue to Team Portal with your Studio sign-in.')+'</p><form id="production-standards-entry" action="'+target+'/team-portal/production-standards/studio-entry" method="post"><input type="hidden" name="grant" value="'+body+'.'+signature+'"><button type="submit">Open Production Standards</button></form>'+(actor.role==="OWNER"?'<a href="/admin/sop-library">Edit and review standards</a>':'')+'<a href="/admin">Back to Studio</a></main>'+auto+'</body></html>';
 // The POST is intentional: there is no short-lived grant in a URL or referrer.
 return new Response(html,{status:200,headers:{...headers,"Content-Security-Policy":headers["Content-Security-Policy"]+"; style-src 'nonce-"+nonce+"'"+(openDirectly?"; script-src 'nonce-"+nonce+"'":""),"Referrer-Policy":"strict-origin","Content-Type":"text/html; charset=utf-8"}});
}
