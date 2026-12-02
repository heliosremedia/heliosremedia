import { createHash, randomUUID } from 'node:crypto';
import { STUDIO_VERSION, STUDIO_VERSION_HREF } from "./version.ts";
import {appearanceControl,appearanceScript,appearanceCsp,appearanceCss} from "./team-pay-appearance.ts";
import { canReadPay, parsePayPreflightChecks, parsePaySinkResult, TeamPayBridgeError, type Actor, type Bridge, type PayKind, type PayLine, type ReviewQueue, type Week, type PaySource, type RateCard, type RateAmounts, type RateKind, type PayPreflightChecks, type QuarterBonus, validQuarterBonusDate } from "./studio-team-pay-bridge.ts";

const PATH = "/admin/team-pay";
const PREFLIGHT_PATH = PATH + "/preflight";
const PHOTOGRAPHER_PREVIEW_PATH = PATH + "/photographer-preview";
const MY_PAY_TRAINING_PATH = "/admin/team-portal-sample/my-pay.html";
export const STUDIO_ORIGIN = "https://www.heliosrealestatemedia.com";
const bounds = 96_000;
const MAX_ROWS = 40;
// Fixed source; no roster, rate, or user data is interpolated into this script.
const rateCardsScript = `document.addEventListener('DOMContentLoaded',()=>{
 const picker=document.querySelector('[data-rate-picker] select');
 const tier=document.querySelector('[data-rate-tier]');
 const initial=picker?.value;
 let dirty=false;
 if(tier)tier.form.addEventListener('input',()=>{dirty=true;});
 if(picker){
  picker.addEventListener('change',()=>{
   if(!picker.value)return;
   if(dirty&&!window.confirm('Switch photographers and discard unsaved rate changes?')){picker.value=initial;return;}
   picker.form.requestSubmit();
  });
  picker.form.querySelector('button').hidden=true;
 }
 const sync=()=>{for(const field of document.querySelectorAll('[data-photo-rate]')){
  const hide=tier.value==='1'&&field.dataset.photoRate!=='yes';
  field.hidden=hide;field.querySelector('input').disabled=hide;
 }};
 if(tier){tier.addEventListener('change',sync);sync();}
});`;
const rateCardsCsp = "'sha256-" + createHash('sha256').update(rateCardsScript).digest('base64') + "'";
const headers = {
  "Cache-Control": "private, no-store",
  "Vary": "Cookie",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'; script-src ${appearanceCsp} ${rateCardsCsp}; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
};

const kinds: Record<PayKind, string> = { basic: "Base", pro: "Pro", luxe: "Luxe", photos_only: "Photos only", video_only: "Video only", drone_only: "Drone only", zillow_3d: "Zillow 3D", real_twilight: "Real twilight", split_photo: "Split photo", split_video: "Split video", miscellaneous: "Misc", tip: "Tip", bonus: "Bonus" };
const str = (x: unknown) => typeof x === "string" ? x : "";
const esc = (x: unknown) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? "");
const memberId = (x: unknown) => /^[a-zA-Z0-9_-]{1,100}$/.test(str(x));
const revisionId = (x: unknown) => /^\d{1,10}$/.test(str(x)) && Number(x) <= 2_147_483_647;
const day = (x: unknown): x is string => {
  const value = str(x);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
};
const addDays = (date: string, n: number) => new Date(Date.parse(date + "T00:00:00Z") + n*864e5).toISOString().slice(0,10);
const monday = (x: unknown): x is string => day(x) && new Date(x + "T00:00:00Z").getUTCDay() === 1;
function currentMonday(now: Date) {
  const local = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver", year: "numeric", month: "2-digit", day: "2-digit" });
  const p = Object.fromEntries(local.formatToParts(now).map(part => [part.type, part.value]));
  const date = `${p.year}-${p.month}-${p.day}`;
  return addDays(date, -((new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7));
}
function link(week: string, id?: string, revision?: number) {
  const p = new URLSearchParams({week});
  if (id) p.set("memberId", id);
  if (revision !== undefined) p.set("revision", String(revision));
  return PATH + "?" + p.toString();
}
function redirect(location: string) { return new Response(null, { status: 303, headers: {...headers, Location: location} }); }
const studioCss = `@font-face{font-family:Helios;src:url(/fonts/helios.otf) format("opentype");font-display:swap;font-weight:400}
@font-face{font-family:Helios;src:url(/fonts/heliosbold.ttf) format("truetype");font-display:swap;font-weight:700}
:root{color-scheme:light;--wash:#f5f1ea;--paper:#fffdf9;--ink:#262629;--muted:#626268;--line:#d5d5d8;--field:#fffdf9;--accent:#934212;--warm:#d96b2b;--soft:#efe7dd;--hover:#f1ece4;--control-ink:#626268;--control-fill:#f8f4ed;--control-border:#c2bbb0;--control-hover:#f6e7da;--primary:#202023;--primary-ink:#fffdf9;--rail:#0d0d0f}
:root[data-pay-theme="night"]{color-scheme:dark;--wash:#0f0f10;--paper:#18181a;--ink:#f5f1ea;--muted:#b8b2aa;--line:#363639;--field:#121213;--accent:#f4a16f;--soft:#2b211b;--hover:#242426;--control-ink:#c8c1b8;--control-fill:#121213;--control-border:#454549;--control-hover:#2b211b;--primary:#eee8dd;--primary-ink:#171515;--rail:#09090a}
@media(prefers-color-scheme:dark){:root:not([data-pay-theme]){color-scheme:dark;--wash:#0f0f10;--paper:#18181a;--ink:#f5f1ea;--muted:#b8b2aa;--line:#363639;--field:#121213;--accent:#f4a16f;--soft:#2b211b;--hover:#242426;--control-ink:#c8c1b8;--control-fill:#121213;--control-border:#454549;--control-hover:#2b211b;--primary:#eee8dd;--primary-ink:#171515;--rail:#09090a}}
*{box-sizing:border-box}body{margin:0;background:var(--wash);color:var(--ink);font:1rem/1.55 Helios,Arial,sans-serif}a{color:var(--accent)}a:hover{text-decoration:none}a:focus-visible,input:focus-visible,select:focus-visible,button:focus-visible,summary:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
.skip{position:fixed;top:.5rem;left:.5rem;z-index:10;transform:translateY(-150%);background:var(--paper);padding:.65rem}.skip:focus{transform:none}
.studio-shell{display:grid;grid-template-columns:15rem minmax(0,1fr);min-height:100vh}.studio-workspace{min-width:0}.studio-rail{position:sticky;top:0;height:100dvh;overflow-y:auto;padding:0 1.2rem 1.2rem;border-right:1px solid rgba(255,255,255,.08);background:#0d0d0f;color:#f5f1ea}.studio-brandbar{box-sizing:border-box;height:4.5rem;display:flex;align-items:center;padding:0 1.5rem;margin:0 -1.2rem;border-bottom:1px solid rgba(255,255,255,.08);color:#fff}.studio-mark{display:block;inline-size:clamp(8.75rem,15vw,10.5rem);max-inline-size:100%;text-decoration:none}.studio-mark img{display:block;inline-size:100%;block-size:auto}.studio-brand-meta{display:block;margin-top:.25rem;font-size:.54rem;line-height:1.55;font-weight:600;letter-spacing:.2em;text-transform:uppercase}.studio-brand-meta strong{font-weight:inherit;color:#d96b2b}.studio-brand-meta a{color:#f5f1ea;text-decoration:none}.studio-brand-meta a:hover{text-decoration:underline}.rail-label{font-size:.58rem;font-weight:600;text-transform:uppercase;letter-spacing:.24em;color:#aaa9ac;margin:1.25rem 0 1rem;padding-inline:.75rem}
.studio-rail nav{display:grid;gap:.2rem}
.studio-rail .studio-pay-tools{display:grid;gap:.12rem;padding-inline-start:.85rem;border-inline-start:1px solid rgba(255,255,255,.12);margin:.1rem 0 .35rem .875rem}
.studio-rail .studio-pay-tools a{padding-inline:.55rem;font-size:.86rem}
.studio-pay-preview{min-width:0;margin:0;padding:0;border:0}
.studio-pay-preview>summary{display:flex;align-items:center;justify-content:space-between;gap:.5rem;min-height:44px;list-style:none;padding:.4rem .55rem;border-radius:.5rem;color:inherit;font-size:.86rem}
.studio-pay-preview>summary::-webkit-details-marker{display:none}
.studio-pay-preview>summary:hover{background:var(--hover)}
.studio-rail .studio-pay-preview>summary{color:rgba(255,255,255,.68)}
.studio-rail .studio-pay-preview>summary:hover{color:#fff;background:rgba(255,255,255,.04)}
.studio-pay-preview[open]>summary .pay-manual-toggle::after{content:"−"}
.studio-pay-preview .studio-preview-links{display:grid;gap:.1rem;margin-inline-start:.5rem;padding-inline-start:.45rem;border-inline-start:1px solid var(--line)}
@media(min-width:761px){.studio-rail nav>a{padding-inline:.65rem;gap:.55rem}}
@media(max-width:760px){.studio-rail .studio-pay-tools{flex:0 0 100%;display:flex;flex-wrap:wrap;gap:.15rem;margin-inline-start:.45rem;padding-inline-start:.5rem}}
.studio-rail nav a{display:flex;position:relative;align-items:center;gap:.75rem;min-height:44px;text-decoration:none;color:rgba(255,255,255,.68);padding:.75rem .875rem;border-radius:.75rem;font-family:var(--workspace-body);font-size:.92rem;font-weight:400;line-height:1.25;transition:background-color .3s,color .3s}
.studio-rail nav a svg{display:block;width:1.25rem;height:1.25rem;flex:none;color:#89888c}
.studio-rail nav a:hover{background:rgba(255,255,255,.04);color:#fff}.studio-rail nav a:hover svg{color:#b3b2b6}
.studio-rail nav a[aria-current="page"]{background:rgba(255,255,255,.07);color:#fff}
.studio-rail nav a[aria-current="page"]::before{content:"";position:absolute;inset:.75rem auto .75rem 0;width:1px;background:var(--warm)}
.studio-rail nav a[aria-current="page"] svg{color:var(--warm)}
.studio-rail nav a:focus-visible,.studio-mark:focus-visible{outline-color:#f4a16f}
.studio-top{position:sticky;top:0;z-index:4;min-height:80px;border-bottom:1px solid var(--line);background:var(--wash);padding:.65rem clamp(1rem,4vw,2.5rem);display:flex;align-items:center;justify-content:space-between;gap:.85rem}.studio-context{min-width:0}.studio-context strong{display:block;font-size:.67rem;line-height:1.3;letter-spacing:.18em;text-transform:uppercase;color:var(--muted)}.studio-context span{display:block;margin-top:.2rem;font-size:.87rem}.studio-actions{display:flex;flex:none;align-items:center;gap:.65rem}.studio-actions .studio-escape{width:auto;border-radius:999px;padding-inline:.65rem;gap:.3rem;font-size:.8rem}.studio-escape svg{width:14px;height:14px}.photographer-entry{margin:0 0 1.05rem}.photographer-entry a{border-color:var(--control-border);color:var(--accent)}
main{width:min(74rem,100%);margin:auto;padding:clamp(1rem,4vw,3.25rem);min-width:0}h1,h2,p{margin:0}h1,h2{font-family:Georgia,"Times New Roman",serif;font-weight:400;line-height:1.11}h1{font-size:clamp(2.35rem,4.9vw,4rem);margin:.28rem 0 .55rem;letter-spacing:-.035em}h2{font-size:clamp(1.42rem,2.8vw,1.95rem);margin:0 0 .55rem}.eyebrow{font-size:.73rem;letter-spacing:.13em;text-transform:uppercase;color:var(--accent);font-weight:700}.review-heading{margin-bottom:1.5rem}.period,.muted{color:var(--muted)}.period{font-size:.92rem}.card{background:var(--paper);border:1px solid var(--line);border-radius:.75rem;padding:clamp(.9rem,3vw,1.45rem);margin:1rem 0;min-width:0}.card p+p{margin-top:.75rem}.card>p+form,.card>ul+form{margin-top:.8rem}.card>p:first-of-type+h2{margin-top:.65rem}
.actions{display:flex;gap:.5rem;flex-wrap:wrap;margin:.75rem 0 0}
 /* Keep this raw HTML route aligned with app/globals.css's admin-btn visual contract. */
.actions a,button.primary,.studio-actions .studio-escape{box-sizing:border-box;display:inline-flex;width:auto;height:2.5rem;min-height:2.5rem;align-items:center;justify-content:center;gap:.5rem;padding:0 1rem;border-radius:.375rem;border:1px solid var(--control-border);background:var(--paper);color:var(--ink);font-family:var(--workspace-control);font-size:.58rem;font-weight:600;line-height:1;letter-spacing:.11em;text-transform:uppercase;text-align:center;text-decoration:none;white-space:nowrap;cursor:pointer}
.actions a:hover,.studio-actions .studio-escape:hover{border-color:var(--control-ink);background:var(--hover);color:var(--ink)}
:is(.actions a[aria-current="true"],button.primary){background:var(--primary);color:var(--primary-ink);border-color:var(--primary)}
button.primary:hover,.actions a[aria-current="true"]:hover{border-color:var(--warm);background:var(--hover);color:var(--ink)}
button.primary:disabled{opacity:.5;cursor:not-allowed}
:root[data-pay-theme="night"] :is(.actions a:not([aria-current="true"]),.studio-escape){border-color:rgba(255,255,255,.12);background:#18181a;color:rgba(255,255,255,.68)}
:root[data-pay-theme="night"] :is(.actions a:not([aria-current="true"]),.studio-escape):hover{border-color:rgba(255,255,255,.28);background:#202023;color:#fff}
ul{padding-left:1.25rem}.rows{list-style:none;padding:0;margin:.6rem 0}.rows>li{padding:.8rem 0;border-bottom:1px solid var(--line)}.rows>li:last-child{border-bottom:0}.row-title{display:flex;justify-content:space-between;gap:.65rem;align-items:baseline;min-width:0;flex-wrap:wrap}.row-title a{font-weight:700;text-decoration:none}.row-title a:hover{text-decoration:underline}.row-title h2{margin:0}.badge{background:var(--soft);color:var(--accent);padding:.25rem .65rem;border-radius:999px;font-size:.82rem;white-space:normal}.notice{margin:.6rem 0;border-left:3px solid var(--warm);border-radius:.35rem;padding:.55rem .75rem;background:var(--soft);font-size:.91rem}.correction{white-space:pre-wrap;overflow-wrap:anywhere}.line-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(11.9rem,100%),1fr));gap:.65rem;margin-top:.75rem}label{display:block}input:not([type=checkbox]),select{display:block;margin-top:3px;width:100%;font:inherit;color:var(--ink);background:var(--field);border:1px solid var(--control-border);padding:.5rem;border-radius:.4rem;min-height:44px}input[type=checkbox]{accent-color:var(--accent)}details{margin:.6rem 0;padding:.55rem .75rem;border:1px solid var(--line);border-radius:.55rem}summary{cursor:pointer}.pay-manual{border-radius:.75rem;margin:1rem 0}.pay-manual>summary{display:flex;justify-content:space-between;align-items:center;gap:.75rem;min-height:2.75rem;font-weight:700}.pay-manual>summary::-webkit-details-marker{display:none}.pay-manual-toggle::after{content:"+"}.pay-manual[open]>summary .pay-manual-toggle::after{content:"−"}.checks label{margin:.65rem 0}[aria-current]{font-weight:700}
@media(max-width:760px){.studio-shell{display:block}.studio-rail{position:static;height:auto;overflow:visible;padding:0 1rem .65rem}.studio-brandbar{margin:0 -1rem .65rem}.rail-label{display:none}.studio-rail nav{display:flex;flex-wrap:wrap;margin-top:.4rem}.studio-rail nav a{padding-inline:.55rem;font-size:.84rem}.studio-top{min-height:58px;position:relative}.studio-top .studio-context strong{letter-spacing:.1em}.studio-actions{gap:.4rem}.pay-review{padding-top:1.35rem}}
`;
const compactPayCss = `
.studio-mobile-nav{display:none}
.studio-build{margin:1.65rem 0 0;padding-top:.75rem;border-top:1px solid var(--line);text-align:end;font-size:.69rem}.studio-build a{color:var(--muted)}
@media(max-width:760px){
 .studio-shell{display:grid;grid-template-columns:minmax(0,1fr) auto;align-content:start;align-items:stretch}
 .studio-shell>.studio-rail,.studio-shell>.studio-workspace{display:contents}
 .studio-shell .studio-rail>nav{display:none}
 .studio-shell .studio-brandbar{grid-area:1/1;margin:0;height:60px;padding:0 .3rem 0 1rem;background:#0d0d0f;min-width:0}
 .studio-shell .studio-brandbar>div{min-width:0;inline-size:100%}
 .studio-shell .studio-brandbar .studio-mark{inline-size:min(100%,8.5rem)}
 .studio-shell .studio-top{grid-area:1/2;min-height:60px;padding:.35rem 1rem .35rem .3rem;background:#0d0d0f;border-color:rgba(255,255,255,.08)}
 .studio-shell .studio-context{display:none}
 .studio-shell .studio-actions :is(.pay-appearance-trigger,.studio-escape){color:#f5f1ea;background:#18181a;border-color:#454549;min-height:44px}
 .studio-shell .studio-actions :is(.pay-appearance-trigger,.studio-escape):hover{color:white;background:#242426;border-color:var(--warm)}
 .studio-shell .studio-actions .studio-escape{padding-inline:.65rem}
 .studio-mobile-nav{display:block;grid-column:1/-1;min-width:0;margin:0;padding:0 1rem;border:0;border-bottom:1px solid var(--line);border-radius:0;background:var(--wash)}
 .studio-mobile-nav>summary{display:flex;align-items:center;justify-content:space-between;gap:.5rem;min-height:44px;list-style:none;color:var(--ink);font-size:.82rem;font-weight:600}
 .studio-mobile-nav>summary::-webkit-details-marker{display:none}
 .studio-mobile-nav>summary::after{content:"";inline-size:.45rem;block-size:.45rem;border-inline-end:1.5px solid currentColor;border-block-end:1.5px solid currentColor;transform:rotate(45deg);margin-inline-end:.4rem}
 .studio-mobile-nav[open]>summary::after{transform:rotate(225deg)}
 .studio-mobile-nav nav{display:grid;gap:.15rem;padding-block:0 .5rem}
 .studio-mobile-nav nav a{display:flex;align-items:center;gap:.5rem;padding:.4rem .65rem;min-height:44px;border-radius:.475rem;color:var(--ink);font-size:.85rem;text-decoration:none}
 .studio-mobile-nav nav a:is(:hover,[aria-current="page"]){background:var(--hover)}
 .studio-mobile-nav nav a[aria-current="page"]{box-shadow:inset 2px 0 var(--warm)}
 .studio-mobile-nav nav svg{inline-size:1rem;block-size:1rem;flex:none}
 .studio-mobile-nav .studio-pay-tools{display:grid;gap:.1rem;margin-inline-start:.7rem;padding-inline-start:.45rem;border-inline-start:1px solid var(--line)}
 .studio-shell>.studio-workspace>main{grid-column:1/-1;padding-top:1rem}
 .studio-shell .review-heading{margin-bottom:1rem}
}
.badge-neutral{background:var(--hover);color:var(--muted);border:1px solid var(--line)}
`;
const studioBack = '<a class="pay-icon-link studio-escape" href="/admin" aria-label="Back to Studio" title="Back to Studio"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M20 12H4m6-6-6 6 6 6"/></svg><span>Studio</span></a>';
type StudioPayNavigation = { ownerTools?: boolean; rateCards?: boolean };

export function renderStudioPayPage(title: string, content: string, status = 200, head = false, ownForm = false, rateView = false, navigation: StudioPayNavigation = {}) {
  const navIcon = (path: string) => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="${path}" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const tools = status < 400 && navigation.ownerTools ? `<div class="studio-pay-tools" role="group" aria-label="Team Pay tools">${navigation.rateCards?`<a href="${esc(ratePath())}"${rateView?' aria-current="page"':''}><span>Rate Cards</span></a>`:""}<details class="studio-pay-preview"><summary>Preview &amp; training<span class="pay-manual-toggle" aria-hidden="true"></span></summary><div class="studio-preview-links"><a href="${PHOTOGRAPHER_PREVIEW_PATH}"><span>View as Photographer</span></a><a href="${MY_PAY_TRAINING_PATH}"><span>My Pay Training (Sample)</span></a></div></details></div>` : "";
  const nav = `<nav aria-label="Studio destinations"><a href="/admin/team-pay"${rateView?'':' aria-current="page"'}>${navIcon("M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m16 0v-2a4 4 0 0 0-3-3.87M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm7 0a4 4 0 0 1-3 3.87")}<span>Team Pay Review</span></a>${tools}${status<400?`<a href="/admin/production-standards?open=operations" target="_blank" rel="noopener noreferrer">${navIcon("M8 5H5v16h14V5h-3M9 3h6v4H9zM8.5 13l2 2 5-5")}<span>Production Standards</span></a>`:""}<a href="/admin/production-console">${navIcon("M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6")}<span>Uploader</span></a></nav>`;
  return new Response(head ? null : `<!doctype html><html lang="en" data-appearance-surface="studio"><head><meta charset="utf-8"><link rel="icon" type="image/svg+xml" sizes="any" href="/brand/helios-team-portal.svg?v=1"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#0f0f10"><title>${esc(title)} | Helios Studio</title><script>${appearanceScript}</script>${rateView?`<script>${rateCardsScript}</script>`:""}<style>${studioCss}${appearanceCss}${rateView?rateCardsCss:""}${compactPayCss}/* Helios workspace type. Match the Studio dashboard’s display scale and fonts. */
@font-face{font-family:"Cormorant Garamond";src:url(/fonts/workspace-display.woff2) format("woff2");font-weight:300 700;font-style:normal;font-display:swap}
@font-face{font-family:Inter;src:url(/fonts/workspace-body.woff2) format("woff2");font-weight:100 900;font-style:normal;font-display:swap}
:root{--workspace-display:"Cormorant Garamond",Georgia,serif;--workspace-body:Inter,Arial,sans-serif;--workspace-control:Helios,Arial,sans-serif}
body{font-family:var(--workspace-body)}
body :is(button,input,select,textarea), :is(.actions,.helios-nav) a{font-family:var(--workspace-control)}
:is(.review-heading h1){font-family:var(--workspace-display);font-weight:300;font-size:1.875rem;line-height:1.2;letter-spacing:0}
@media(min-width:640px){:is(.review-heading h1){font-size:2.25rem;line-height:1.1}}
:is(.pay-review h2){font-family:var(--workspace-display);font-weight:400;line-height:1.15;letter-spacing:0}
</style></head><body><a class="skip" href="#main">Skip to content</a><div class="studio-shell"><aside class="studio-rail"><div class="studio-brandbar"><div><a class="studio-mark" href="/admin"><img src="/brand/helios-logo.png" width="352" height="92" alt="Helios Real Estate Media"></a></div></div><p class="rail-label">Workspace</p>${nav}</aside><div class="studio-workspace"><header class="studio-top"><div class="studio-context"><strong>Helios Real Estate Media</strong><span>Team Portal</span></div><div class="studio-actions">${appearanceControl}${studioBack}</div></header><details class="studio-mobile-nav"><summary>Portal menu</summary>${nav}</details><main id="main" tabindex="-1" class="pay-review"><header class="review-heading"><p class="eyebrow">Helios Team Portal</p><h1>${esc(title)}</h1><p class="muted">${rateView?"One current rate card per photographer.":"Review photographer visits and manage weekly sign-off."}</p></header>${content}<footer class="studio-build"><a href="${esc(STUDIO_VERSION_HREF)}" aria-label="Studio version ${esc(STUDIO_VERSION)} and release notes">${esc(STUDIO_VERSION)}</a></footer></main></div></div></body></html>`, {
    status, headers: {...headers, ...(ownForm ? {"Referrer-Policy":"same-origin"} : {}), "Content-Type": "text/html; charset=utf-8" },
  });
}

const validText = (x: string, size: number) => x.length <= size && !/[\u0000-\u001f\u007f]/.test(x);
const serviceRef = (s: string) => /^(?:[1-9]\d{0,15}:[1-9]\d{0,15}|manual:[A-Za-z0-9][A-Za-z0-9._/-]{0,94})$/.test(s);
function cents(value: string) {
  if (!value) return null;
  if (!/^\d{1,5}(?:\.\d{1,2})?$/.test(value)) throw new TeamPayBridgeError(422);
  const [whole, decimal = ""] = value.split(".");
  return Number(whole)*100 + Number(decimal.padEnd(2,"0"));
}
const money = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value / 100);
const dateLabel = (value: string) => new Intl.DateTimeFormat("en-US", {month:"short",day:"numeric",year:"numeric",timeZone:"UTC"}).format(new Date(value + "T00:00:00Z"));

async function formData(req: Request, maxBytes = bounds) {
  if (req.headers.get("content-type")?.split(";")[0].trim() !== "application/x-www-form-urlencoded" || Number(req.headers.get("content-length")) > maxBytes || !req.body) throw new TeamPayBridgeError(422);
  const rd = req.body.getReader();
  const decoder = new TextDecoder();
  let data = "", total = 0;
  try {
    for (;;) {
      const {value, done} = await rd.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) { await rd.cancel(); throw new TeamPayBridgeError(422); }
      data += decoder.decode(value, {stream: true});
    }
    data += decoder.decode();
  } finally { rd.releaseLock(); }
  const params = new URLSearchParams(data);
  const seen = new Set<string>();
  for (const key of params.keys()) {
    if (seen.has(key)) throw new TeamPayBridgeError(422);
    seen.add(key);
  }
  return params;
}

function parseLines(form: URLSearchParams, week: string, rateCardsEnabled = false) {
  const lines: PayLine[] = [];
  const seen = new Set<string>();
  const fields = ["date", "label", "address", "kind", "serviceRef", "amount", "reason"] as const;
  for (const key of form.keys()) {
    const m = /^line_(0|[1-9][0-9]*)_(date|label|address|kind|serviceRef|amount|reason)$/.exec(key);
    if (key.startsWith("line_") && (!m || Number(m[1]) >= MAX_ROWS)) throw new TeamPayBridgeError(422);
  }
  for (let i = 0; i < MAX_ROWS; i++) {
    const l = Object.fromEntries(fields.map(f => [f, (form.get(`line_${i}_${f}`) ?? "").trim()])) as Record<(typeof fields)[number], string>;
    if (Object.values(l).every(x => !x)) continue;
    const extra = l.kind === "tip" || l.kind === "bonus";
    if (extra) {
      if (!l.label) l.label = kinds[l.kind as PayKind];
      if (!l.serviceRef) l.serviceRef = "manual:extra-" + randomUUID();
    }
    if (!day(l.date) || l.date < week || l.date > addDays(week, 6) || !l.label || !validText(l.label, 160) || !validText(l.address, 160) ||
      !Object.hasOwn(kinds, l.kind) || (!rateCardsEnabled && ["split_photo","split_video"].includes(l.kind)) || !serviceRef(l.serviceRef) || seen.has(l.serviceRef.toLowerCase()) || !validText(l.reason, 300)) throw new TeamPayBridgeError(422);
    const value = cents(l.amount);
    if (extra && (!l.serviceRef.startsWith("manual:") || !l.reason || value === null || value <= 0)) throw new TeamPayBridgeError(422);
    if (!extra && value !== null && (!rateCardsEnabled && !["basic", "pro"].includes(l.kind) || l.kind === "miscellaneous") && !l.reason) throw new TeamPayBridgeError(422);
    seen.add(l.serviceRef.toLowerCase());
    lines.push({date:l.date,label:l.label,...(l.address ? { address:l.address } : {}),kind:l.kind as PayKind,serviceRef:l.serviceRef,cents:value,...(l.reason ? {reason:l.reason} : {})});
  }
  return lines;
}

const statusLabel = (w: Week | null) => !w ? "Not prepared" : w.status === "approved" ? "Approved" : w.status === "submitted" ? "Awaiting owner approval" : w.correction ? "Correction requested" : w.ready ? "Ready for photographer" : "Admin draft";

function listView(queue: ReviewQueue, week: string) {
  const rows = queue.enrolled.filter(row => memberId(row?.id)).map(row => {
    const w = queue.weeks.find(w => w?.memberId === row.id && w.weekStart === week);
    return `<li><div class="row-title"><a href="${esc(link(week,row.id))}">${esc(row.name)}</a><span class="badge${!w?' badge-neutral':''}">${esc(statusLabel(w ?? null))}</span></div></li>`;
  }).join("");
  return `<section class="card"><h2>Photographer reviews</h2>${rows ? `<ul class="rows">${rows}</ul>` : '<p>No photographers are enrolled for this workflow.</p>'}</section>`;
}

function lineFields(l: PayLine | undefined, i: number, rateCardsEnabled: boolean) {
  const field = (key: string, title: string, max: number, value: string, extras = "") =>
    `<label>${esc(title)}<input name="line_${i}_${esc(key)}" maxlength="${max}" value="${esc(value)}" ${extras}></label>`;
  return `<details${l?.label ? " open" : ""}><summary>${esc(l?.label || `Pay line ${i+1}`)}</summary><div class="line-grid">${field("date","Service date",10,l?.date ?? "",'type="date"')}${field("label","Service",160,l?.label ?? "")}${field("address","Property address (optional)",160,l?.address ?? "")}<label>Category<select name="line_${i}_kind"><option value="">Choose a category</option>${Object.entries(kinds).filter(([k])=>rateCardsEnabled || !["split_photo","split_video"].includes(k)).map(([k,v])=>`<option value="${k}"${l?.kind===k?" selected":""}>${esc(v)}</option>`).join("")}</select></label>${field("serviceRef","Hub orderId:taskId or manual reference (optional for tip or bonus)",110,l?.serviceRef??"")}${field("amount","Pay in USD (blank = review)",8,l?.cents==null?"":(l.cents/100).toFixed(2),'inputmode="decimal"')}${field("reason","Reason (required and shown to photographer for tips and bonuses)",300,l?.reason??"")}</div></details>`;
}

function hidden(name: string, value: unknown) { return `<input type="hidden" name="${esc(name)}" value="${esc(value)}">`; }

function sourceView(source: PaySource | null, destination: string) {
  const header = '<section class="card" id="assigned-visits"><h2>HDPhotoHub assignments</h2><p class="muted">These are scheduled assignments, not proof of attendance or pay. Verify that the photographer did the work before using a reference.</p>';
  if (!source) return header+`<p><a href="${esc(destination)}">Load assignments</a> before editing the weekly draft.</p></section>`;
  if (source.state === "unavailable") return header+`<p class="notice" role="status">Assignments are unavailable. This does not mean there was no work.</p><a href="${esc(destination)}">Retry assignments</a></section>`;
  if (!source.visits.length) return header+'<p>No matching scheduled assignments were returned. Check for reshoots or off-schedule work separately.</p></section>';
  return header+`<ul class="rows">${source.visits.map(visit=>{
    const refs = visit.refs.length ? visit.refs.map(ref=>`<code>${esc(ref)}</code>`).join(", ") : "No verified service references for this appointment.";
    return `<li><div class="row-title"><strong>${esc(visit.address || "Address unavailable")}</strong><span class="muted">${esc(dateLabel(visit.date))}${visit.timeLabel ? " · "+esc(visit.timeLabel) : ""}</span></div><div class="muted">${refs}</div></li>`;
  }).join("")}</ul></section>`;
}

function detailView(w: Week | null, who: string, week: string, canWrite: boolean, id: string, moreRows: boolean, noticeRevision?: number, notice = "", source: PaySource | null = null, rateCardsEnabled = false, showExtras = false) {
  if (noticeRevision !== undefined && noticeRevision !== w?.revision) return `<section class="card"><h2>This revision is no longer current</h2><p>No approval action is available from this notice.</p><a href="${esc(link(week,id))}">Open the latest review</a></section>`;
  const lines = w?.lines ?? [];
  const total = lines.length && lines.every(l => Number.isSafeInteger(l.cents) && (l.cents ?? -1) >= 0) ? lines.reduce((a,l) => a + (l.cents ?? 0),0) : null;
  const fields = hidden("memberId",id) + hidden("weekStart",week) + hidden("expectedRevision",w?.revision ?? 0);
  let body = `<section class="card"><div class="row-title"><h2>${esc(who)}</h2><span class="badge${!w?' badge-neutral':''}">${esc(statusLabel(w))}</span></div>${w?.correction ? `<p class="notice correction"><strong>Photographer correction:</strong> ${esc(w.correction)}</p>` : ""}${lines.length ? `<ul class="rows">${lines.map(l=>`<li><div class="row-title"><strong>${esc(l.label)}</strong><span>${l.cents == null ? "Rate needs review" : esc(money(l.cents))}</span></div><span class="muted">${esc(l.date)} · ${esc(kinds[l.kind] ?? l.kind)} · ${esc(l.serviceRef)}${l.address ? ` · ${esc(l.address)}` : ""}</span>${l.reason ? `<div class="muted">Rate note: ${esc(l.reason)}</div>` : ""}</li>`).join("")}</ul>` : `<p>${w?.noWork ? "No eligible work was confirmed for this week." : "No pay lines have been prepared."}</p>`}<p><strong>${total !== null ? `Total: ${esc(money(total))}` : w?.noWork ? "Total: $0.00" : "Total pending review"}</strong></p>${notice ? `<p class="notice" role="status">${esc(notice)}</p>` : ""}`;
  if (canWrite && w?.status === "submitted") {
    body += `<form method="post" action="${PATH}">${fields}${hidden("action","review")}<p><label><input type="checkbox" name="confirmApproval" value="yes" required> I checked this exact signed revision. Approval does not issue payment.</label></p><button class="primary">Approve signed revision</button></form>`;
  }
  const baseLink = link(week,id,noticeRevision) + (moreRows ? "&expanded=1" : "");
  const canEditDraft = canWrite && (!w || w.status === "draft");
  body += `</section><details class="card pay-manual" id="manual-pay-entry"${source || (canEditDraft && (moreRows || showExtras)) ? " open" : ""}><summary>${canEditDraft ? "Manual pay entry" : "Assignment reference"}<span class="pay-manual-toggle" aria-hidden="true"></span></summary>` + sourceView(source,baseLink+"&source=1#assigned-visits");
  if (canEditDraft) {
    const count = moreRows ? MAX_ROWS : Math.min(MAX_ROWS, Math.max(6, lines.length + 2));
    body += `<section class="card"><h2 id="pay-extras">${w ? "Edit weekly draft" : "Prepare a weekly draft"}</h2><p class="muted">For a one-time Tip or Bonus, select the category in an empty pay line and enter the date, amount and a reason the photographer can see. Leave the reference blank to generate one.</p><p class="muted">Reconcile pay lines to the final HDPhotoHub assignments and verify that the photographer did the work. Confirmed rates fill when available. Other blank rates stay under review. Do not confuse an empty schedule with confirmed no work.</p>${!moreRows ? `<p><a href="${esc(link(week,id)+"&expanded=1"+(source ? "&source=1" : "")+"#manual-pay-entry")}">Show more rows before editing</a></p>` : ""}<form method="post" action="${PATH}">${fields}${hidden("action","save")}${Array.from({length:count},(_,i)=>lineFields(lines[i],i,rateCardsEnabled)).join("")}<div class="checks"><label><input type="checkbox" name="noWork" value="yes"${w?.noWork?" checked":""}> Explicitly confirm no eligible work. Leave every pay line blank.</label><label><input type="checkbox" name="reconciled" value="yes"> I reconciled this week against final assignments and confirmed the work and rates.</label><label><input type="checkbox" name="ready" value="yes"> Release for photographer sign-off after this week closes.</label></div><button class="primary">Save weekly draft</button></form></section>`;
  }
  return body + "</details>";
}

function statusView(status: number, week: string, id?: string, ownerPreflight = "") {
  const [title, message] = status === 409 ? ["This review changed", "Nothing new was confirmed. Reopen the current revision before making changes."] :
    status === 422 || status === 400 ? ["Review the form", "Check that each line is complete and has a unique source reference. To release a week, confirm the work and every rate, or explicitly confirm no eligible work."] :
    status === 404 ? ["Review not found", "This photographer or week is not available."] :
    status === 403 ? ["Access denied", "This action requires authorized Helios Studio access."] :
    ["Pay Review unavailable", "The Team Pay service did not confirm the request. Check the current revision before trying again."];
  return renderStudioPayPage(title, `<section class="card"><p>${esc(message)}</p><a href="${esc(link(week,id))}">Back to Pay Review</a>${ownerPreflight}</section>`, status);
}

const rateCardsCss = `[hidden]{display:none!important}.pay-selector{display:grid;grid-template-columns:1fr 1fr auto;gap:1rem;align-items:end}.pay-selector label,.config-grid label{font-size:.8rem;font-weight:600}.pay-selector .actions{margin:0}.pay-selector strong{display:block;font-size:.85rem;font-weight:600;min-height:40px;display:flex;align-items:center}.caps{display:block;font-size:.68rem;font-weight:600;letter-spacing:.09em;text-transform:uppercase;color:var(--accent)}.rate-body{padding:1.2rem 1.25rem}.rate-intro p,.rate-history p{font-size:.875rem}.rate-groups{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1rem;margin-top:1.15rem}.rate-group{border:1px solid var(--line);padding:0 .8rem;border-radius:.5rem;overflow:hidden}.rate-group h3{font:600 .65rem/1.2 Inter,sans-serif;text-transform:uppercase;letter-spacing:.12em;color:var(--muted);margin:0;padding:.8rem 0}.rate-group ul{list-style:none;padding:0;margin:0}.rate-group li,.rate-field{border-top:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;gap:.5rem;min-height:40px;font-size:.85rem}.rate-group li b{font-weight:600;white-space:nowrap}.rate-group li b.muted{font-weight:400;font-size:.75rem}.rate-field{padding:.35rem 0}.amount{display:flex;align-items:center;gap:.3rem;width:min(6rem,50%)}.amount input{min-height:32px;margin:0;padding:.25rem .4rem;text-align:right;font-size:.8rem}.config-grid{display:grid;grid-template-columns:1fr 1fr;gap:.8rem;margin-top:1rem}.config-grid input,.config-grid select,.pay-selector select{font-size:.85rem;min-height:40px;margin-top:.25rem}.edit-actions{margin-top:1rem}.rate-history{font-size:.875rem;padding:.8rem 1rem}.rate-history p{padding:.6rem 0 0}.rate-history summary{font-weight:600}.pay-review #summary:not(:empty){margin-top:.6rem;color:var(--accent)}@media(max-width:880px){.rate-groups{grid-template-columns:1fr}.pay-selector{grid-template-columns:1fr 1fr}.pay-selector .rate-entry{grid-column:1 / -1}}@media(max-width:410px){.pay-selector,.config-grid{grid-template-columns:1fr}.pay-selector strong{min-height:0}.rate-body{padding:1rem}}
.pay-selector form{display:flex;align-items:flex-end;gap:.5rem;min-width:0}.pay-selector form label{flex:1;min-width:0}.pay-selector form .actions{flex:none}.pay-selector .rate-entry{justify-self:end}.pay-selector .rate-entry a{min-width:7rem}.rate-head-actions{margin-bottom:1rem}.rate-history ul{margin:.6rem 0 0}.rate-history li{padding-block:.25rem}.rate-body .checks{margin-top:.9rem;font-size:.82rem}.rate-chip{font-size:.78rem;color:var(--muted);margin-top:.25rem}.rate-body form,.rate-body section{min-width:0}
@media(max-width:880px){.pay-selector .rate-entry{justify-self:start}}
`;
const rateGroups: {title: string; keys: RateKind[]}[] = [
  {title:"Packages",keys:["basic","pro","luxe"]},
  {title:"Assignment roles",keys:["photos_only","video_only","split_photo","split_video"]},
  {title:"Specialty work",keys:["drone_only","zillow_3d","real_twilight","miscellaneous"]},
];
const editableRates = rateGroups.flatMap(g=>g.keys);
const photoRates = new Set<RateKind>(["basic","photos_only","split_photo","real_twilight","miscellaneous"]);
const ratePath = (id?: string, editing = false) => PATH+"?"+new URLSearchParams({view:"rates",...(id?{memberId:id}:{}),...(editing?{edit:"1"}:{})});
const rateExportPath = (id:string, version?:number) => ratePath(id)+"&export=pdf"+(version===undefined?"":"&revision="+version);
const rateMoney = (value:number) => new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",minimumFractionDigits:value%100===0?0:2}).format(value/100);
const tierNames = ["","Tier 1 · Photo only","Tier 2 · Photo + video","Tier 3 · Lead"];
function hasRateAmounts(rates:RateAmounts) { return Object.values(rates).some(v=>typeof v==="number" && v>0); }
async function downloadRateCard(name:string, data:{cards:RateCard[];legacyRates:RateAmounts}, today:string, version?:number) {
  const active=data.cards.find(c=>c.effectiveOn<=today);
  const card=version!==undefined ? data.cards.find(c=>c.revision===version) : active;
  if(version!==undefined && !card || !card && !hasRateAmounts(data.legacyRates)) return null;
  const rates=card?.rates??data.legacyRates;
  const {renderRateCardPdf}=await import("./studio-rate-card-pdf.ts");
  const pdf=await renderRateCardPdf({
    name,tier:card?tierNames[card.tier]:"Not assigned",date:card?dateLabel(card.effectiveOn):null,
    status:!card?"Existing rates":card.effectiveOn>today?"Scheduled":card===active?"Current":"Historical",
    revision:card?.revision??null,
    groups:rateGroups.map(g=>({title:g.title,rows:g.keys.filter(k=>card?.tier!==1||photoRates.has(k)).map(k=>({label:kinds[k],amount:rates[k]==null?null:rateMoney(rates[k]!)}))})).filter(g=>g.rows.length),
  });
  const slug=(name.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,72)||"Photographer");
  const stamp=card?`${card.effectiveOn}-r${card.revision}`:`Existing-Rates-${today}`;
  return new Response(new Uint8Array(pdf),{headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":`attachment; filename="Helios-Rate-Card-${slug}-${stamp}.pdf"`}});
}
const bonusPath=(id:string|undefined,quarter?:string)=>PATH+"?"+new URLSearchParams({view:"bonus",...(id?{memberId:id}:{}),...(quarter?{quarter}:{})});
const quarterStart=(now:Date,offset=0)=>{
 const f=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"America/Denver",year:"numeric",month:"2-digit"}).formatToParts(now).map(p=>[p.type,p.value]));
 return new Date(Date.UTC(Number(f.year),Math.floor((Number(f.month)-1)/3)*3+offset*3,1)).toISOString().slice(0,10);
};
const quarterLabel=(date:string)=>date.slice(0,4)+" Q"+(Math.floor((Number(date.slice(5,7))-1)/3)+1);
function bonusEditor(people:{id:string;name:string}[],selected:string|undefined,quarter:string,quarters:string[],b:QuarterBonus|null,canWrite:boolean,locked:boolean){
 const option=(value:string,label:string,active:boolean)=>`<option value="${esc(value)}"${active?" selected":""}>${esc(label)}</option>`;
 const picker=`<section class="card"><form method="get" action="${PATH}">${hidden("view","bonus")}<div class="line-grid"><label>Photographer<select name="memberId" required>${option("","Choose a photographer",!selected)}${people.map(p=>option(p.id,p.name,p.id===selected)).join("")}</select></label><label>Quarter<select name="quarter">${quarters.map(q=>option(q,quarterLabel(q),q===quarter)).join("")}</select></label></div><p class="actions"><button class="primary">View quarter</button></p></form></section>`;
 if(!selected)return picker;
 const basic=hidden("memberId",selected)+hidden("quarter",quarter)+hidden("expectedRevision",b?.revision??0);
 const summary=b?`<section class="card"><h2>${esc(quarterLabel(quarter))} · Tier ${b.tier}</h2><p>${money(b.eligibleCents)} approved shoot pay · ${money(b.targetCents)} target. ${(b.rateBps/100).toFixed(2)}% on the amount above target, capped at ${money(b.capCents)}.</p><p><strong>${b.approved?"Approved bonus":"Estimated bonus"}: ${money(b.bonusCents)}</strong></p><p class="muted">${b.approved?"Approved separately from weekly pay. Approval does not issue payment.":b.pendingCount?`${b.pendingCount} pay items still need weekly approval or review.`:"Approval opens after the final weekly period closes."}</p></section>`:`<section class="card"><p>No bonus plan for this photographer and quarter.</p></section>`;
 const field=(name:string,label:string,value:string)=>`<label>${label}<input name="${name}" type="text" required maxlength="8" inputmode="decimal" pattern="[0-9]+([.][0-9]{1,2})?" value="${value}"></label>`;
 const manage=!locked&&canWrite?`<section class="card"><h2>Bonus settings</h2><p class="muted">Settings lock when the quarter starts. The tier must match the Rate Card effective at the start.</p><form method="post" action="${PATH}">${basic}${hidden("action","quarter-bonus-save")}<div class="line-grid"><label>Tier<select name="tier" required>${option("","Choose a tier",!b)}${option("2","Tier 2",b?.tier===2)}${option("3","Tier 3",b?.tier===3)}</select></label>${field("target","Quarterly target ($)",b?(b.targetCents/100).toFixed(2):"")}${field("percent","Bonus above target (%)",b?(b.rateBps/100).toFixed(2):"")}${field("cap","Maximum bonus ($)",b?(b.capCents/100).toFixed(2):"")}</div><p class="actions"><button class="primary">Save quarter settings</button></p></form></section>`:"";
 const approve=canWrite&&b?.canApprove&&!b.approved?`<section class="card"><h2>Approve quarter-end bonus</h2><form method="post" action="${PATH}">${basic}${hidden("sourceKey",b.sourceKey)}${hidden("action","quarter-bonus-approve")}<p><label><input type="checkbox" name="confirmQuarterBonus" value="yes" required> I checked the final shoot pay and this exact bonus. Approval does not issue payment.</label></p><p class="actions"><button class="primary">Approve bonus</button></p></form></section>`:"";
 return `<p class="actions"><a href="${esc(ratePath(selected))}">Back to Rate Cards</a></p>`+picker+summary+manage+approve;
}
function renderRateView(content: string, status = 200, editing = false) {
  return renderStudioPayPage("Rate Cards", content, status, false, editing, true, {ownerTools:true,rateCards:true});
}
function rateEditor(people: {id:string;name:string}[], selection: {id:string; cards:RateCard[]; legacyRates:RateAmounts}|null, today: string, canWrite: boolean, saved: boolean, editing: boolean, reviewWeek?: string, bonusEnabled = false) {
  const id=selection?.id, cards=selection?.cards??[];
  const current=cards.find(c=>c.effectiveOn<=today), latest=cards[0];
  const effectiveRates=current?.rates??selection?.legacyRates??{};
  const source=latest?.rates??effectiveRates;
  const draftTier=latest?.tier;
  const dateMin=latest?.effectiveOn && latest.effectiveOn > today ? latest.effectiveOn : addDays(today,1);
  const upcoming=cards.filter(c=>c.effectiveOn>today);
  const groups=(contents:(key:RateKind)=>string,el:string,tier?:number)=>`<div class="rate-groups">${rateGroups.map(g=>{
    const keys=g.keys.filter(k=>tier!==1||photoRates.has(k));
    return keys.length?`<section class="rate-group"><h3>${esc(g.title)}</h3><${el}>${keys.map(contents).join("")}</${el}></section>`:"";
  }).join("")}</div>`;
  const list=(k:RateKind)=>`<li><span>${esc(kinds[k])}</span>${effectiveRates[k]==null?'<b class="muted">Not set</b>':`<b>${esc(rateMoney(effectiveRates[k]!))}</b>`}</li>`;
  const field=(k:RateKind)=>`<label class="rate-field" data-photo-rate="${photoRates.has(k)?"yes":"no"}"><span>${esc(kinds[k])}</span><span class="amount"><span aria-hidden="true">$</span><input name="rate_${k}" type="text" inputmode="decimal" maxlength="8" pattern="[0-9]+([.][0-9]{1,2})?" value="${source[k]==null?"":(source[k]!/100).toFixed(2)}" placeholder="Not set"></span></label>`;
  const toolbar=`<section class="card pay-selector" aria-label="Photographer and tier">
    <form method="get" action="${PATH}" data-rate-picker>${hidden("view","rates")}<label for="rate-person">Photographer<select id="rate-person" name="memberId" required><option value="">Choose a photographer</option>${people.map(p=>`<option value="${esc(p.id)}"${p.id===id?" selected":""}>${esc(p.name)}</option>`).join("")}</select></label><div class="actions"><button class="primary" type="submit">View</button></div></form>
    ${id?`<div><span class="caps">Current tier</span><strong>${current?esc(tierNames[current.tier]):"Not assigned"}</strong>${current?`<p class="rate-chip">Effective ${esc(dateLabel(current.effectiveOn))}</p>`:""}</div>`:""}
    ${id&&!editing&&(canWrite||current||hasRateAmounts(effectiveRates))?`<nav class="actions rate-entry" aria-label="Rate card actions">${canWrite?`<a href="${esc(ratePath(id,true))}">Edit rates</a>`:""}${current||hasRateAmounts(effectiveRates)?`<a href="${esc(rateExportPath(id))}">Download PDF</a>`:""}</nav>`:""}
  </section>`;
  const history=`<details class="card rate-history"><summary>Rate history${cards.length?` (${cards.length})`:""}</summary>${cards.length?`<ul>${cards.map(c=>`<li><strong>${esc(dateLabel(c.effectiveOn))}</strong> · ${esc(tierNames[c.tier])}${c===current?" · Current":c.effectiveOn>today?" · Scheduled":""} ${id?`<a href="${esc(rateExportPath(id,c.revision))}" aria-label="Download PDF for ${esc(dateLabel(c.effectiveOn))}, revision ${c.revision}">PDF</a>`:""}</li>`).join("")}</ul>`:'<p class="muted">No previous rate cards.</p>'}</details>`;
  const read=`<section class="card rate-body"><h2>Current rates</h2><p class="muted">Per assignment · An unset rate needs review; it is not $0.</p><p class="rate-chip">Misc is an optional default for one-off work. Each Misc pay line still needs a note and can use a different amount.</p>${groups(list,"ul",current?.tier)}</section>`;
  const edit=id?`<section class="card rate-body"><h2>Edit rates</h2><p class="muted">A tier change takes effect on the date you select. Approved weeks do not change.</p><p class="rate-chip">Misc is an optional default. Leave it blank to enter each one-off amount in weekly review.</p>${upcoming.length?`<p class="rate-chip">This form starts with the latest scheduled rates, effective ${esc(dateLabel(latest!.effectiveOn))}.</p>`:""}
    <form method="post" action="${PATH}">${hidden("action","save-rate-card")}${hidden("memberId",id)}${hidden("expectedRevision",latest?.revision??0)}
    <div class="config-grid"><label for="rate-tier">Tier<select id="rate-tier" name="tier" data-rate-tier required><option value="">Choose one tier</option>${[1,2,3].map(t=>`<option value="${t}"${t===draftTier?" selected":""}>${esc(tierNames[t])}</option>`).join("")}</select></label>
    <label for="rate-date">Effective date (Mountain Time)<input id="rate-date" name="effectiveOn" type="date" required min="${esc(dateMin)}" value="${esc(dateMin)}"></label></div>
    <noscript><p>For Tier 1, clear any rates other than Base, Photos only, Split photo, Real twilight or Misc before saving.</p></noscript>
    ${groups(field,"div")}
    <p class="checks"><label><input type="checkbox" name="confirmRateCard" value="yes" required> Apply these rates to new pay lines dated on or after the effective date.</label></p>
    <div class="actions edit-actions"><button class="primary" type="submit">Save rate card</button><a href="${esc(ratePath(id))}">Cancel</a></div></form></section>`:"";
  return `<nav class="actions rate-head-actions" aria-label="Rate cards"><a href="${PATH}">Back to weekly reviews</a></nav>
    ${people.length?toolbar:'<section class="card"><p>No photographers are enrolled.</p></section>'}
    ${id?`${saved?'<p class="notice" role="status">Rate card saved. No approved week or payment was changed.</p>':""}
      ${!canWrite?'<p class="notice">Rate Cards are read-only during setup.</p>':""}
      ${upcoming.length&&!editing?`<p class="notice">Next scheduled: ${esc(tierNames[upcoming.at(-1)!.tier])} · ${esc(dateLabel(upcoming.at(-1)!.effectiveOn))}. Current rates still apply until then.</p>`:""}
      ${editing&&canWrite?edit:read}${!editing&&bonusEnabled?`<section class="card rate-body"><h2>Quarterly Bonus</h2><p class="muted">Manage future targets, percentages and caps. Review the bonus separately at quarter-end.</p><p><a href="${esc(bonusPath(id))}">Manage quarterly bonus</a></p></section>`:""}${!editing&&reviewWeek?`<section class="card rate-body"><h2>Tips &amp; bonuses</h2><p class="muted">One-time amounts belong to the pay week, not the rate card. They do not repeat or change assignment rates.</p>${canWrite?`<p><a href="${esc(link(reviewWeek,id)+"&extras=1#pay-extras")}">Add a tip or bonus in weekly review</a></p>`:""}</section>`:""}${history}`:""}`;
}

export async function handleStudioPay(request: Request, {
  readActor, bridge, clock = () => new Date(), writesEnabled = false, activationWeek, rateCardsEnabled = false, bonusEnabled = process.env.TEAM_PAY_QUARTER_BONUS_ENABLED==="true",
}: {readActor: () => Promise<Actor|null>; bridge: Bridge; clock?: () => Date; writesEnabled?: boolean; activationWeek?: string; rateCardsEnabled?: boolean; bonusEnabled?:boolean}) {
  const url = new URL(request.url);
  const current = currentMonday(clock());
  const prior = addDays(current,-7);
  const activation = monday(activationWeek) ? activationWeek : null;
  const defaultWeek = activation && prior < activation ? current : prior;
  const rawWeek = url.searchParams.get("week");
  const week = monday(rawWeek) && rawWeek <= current && (!activation || rawWeek >= activation) ? rawWeek : defaultWeek;
  const id = url.searchParams.get("memberId");
  const idOk = memberId(id) ? id ?? undefined : undefined;
  const revision = url.searchParams.get("revision");
  const viewRates = url.searchParams.get("view")==="rates";
  const viewBonus=url.searchParams.get("view")==="bonus";
  const rawQuarter=url.searchParams.get("quarter");
  const showSources = url.searchParams.get("source") === "1";
  const todayPath = viewBonus ? bonusPath(idOk,validQuarterBonusDate(rawQuarter)?rawQuarter:undefined) : viewRates ? ratePath(idOk,url.searchParams.get("edit")==="1") : link(week,idOk, idOk && revisionId(revision) ? Number(revision) : undefined) + (idOk && showSources ? "&source=1" : "");
  let preflight = "";
  try {
    const actor = await readActor();
    if (!actor) return request.method === "GET" || request.method === "HEAD" ? redirect("/login?"+new URLSearchParams({next:todayPath})) : statusView(403,week);
    if (!canReadPay(actor)) return statusView(403,week);
    const navigation = {ownerTools:actor.role === "OWNER",rateCards:rateCardsEnabled};
    const canWrite = writesEnabled === true && actor.role === "OWNER";
    const shadow = writesEnabled === true ? "" : '<p class="notice" role="status">Read-only rollout check. Saving, approval and release actions are disabled.</p>';
    preflight = actor.role === "OWNER" ? `<p><a href="${PREFLIGHT_PATH}">Check rollout readiness</a></p>` : "";
    if (request.method === "HEAD") return renderStudioPayPage("Team Pay Review","",200,true);
    if (request.method === "POST") {
      if (actor.role !== "OWNER" || request.headers.get("origin") !== STUDIO_ORIGIN) return statusView(403,week);
      if (!canWrite) return renderStudioPayPage("Team Pay Review is read-only",shadow+preflight,503);
      const form = await formData(request);
      const target = form.get("memberId");
      const start = form.get("weekStart");
      const expected = form.get("expectedRevision");
      if (!target || !memberId(target) || !revisionId(expected)) return statusView(422,week);
      const action = form.get("action");
      try {
        if (action==="quarter-bonus-save"||action==="quarter-bonus-approve"){
          if(!bonusEnabled||!rateCardsEnabled) return statusView(403,week,target);
          const q=form.get("quarter");
          if(!validQuarterBonusDate(q)) return statusView(422,week,target);
          const shared={memberId:target,quarter:q,expectedRevision:Number(expected)};
          if(action==="quarter-bonus-save"){
            const tier=Number(form.get("tier")),targetCents=cents(form.get("target")??""),rateBps=cents(form.get("percent")??""),capCents=cents(form.get("cap")??"");
            if((tier!==2&&tier!==3)||!targetCents||!rateBps||rateBps>10000||!capCents)return statusView(422,week,target);
            await bridge(actor,{action,...shared,tier,targetCents,rateBps,capCents});
          }else{
            const sourceKey=form.get("sourceKey");
            if(form.get("confirmQuarterBonus")!=="yes"||!sourceKey||!/^[a-f0-9]{32}$/.test(sourceKey))return statusView(422,week,target);
            await bridge(actor,{action,...shared,sourceKey});
          }
          return redirect(bonusPath(target,q));
        }
        if (action === "save-rate-card") {
          if (!rateCardsEnabled || form.get("confirmRateCard") !== "yes" || !day(form.get("effectiveOn")) || !["1","2","3"].includes(form.get("tier")??"")) return statusView(422,week,target);
          const rates: RateAmounts={};
          for (const k of editableRates) {
            const value=cents((form.get("rate_"+k)??"").trim());
            if (value!==null) rates[k]=value;
          }
          await bridge(actor,{action,memberId:target,expectedRevision:Number(expected),tier:Number(form.get("tier")) as RateCard["tier"],effectiveOn:form.get("effectiveOn")!,rates});
          return redirect(ratePath(target)+"&saved=rate-card");
        }
        if (!monday(start) || start > current || (activation && start < activation)) return statusView(422,week,target);
        const requestTarget = { memberId:target, weekStart:start, expectedRevision:Number(expected) };
        if (action === "review") {
          if (form.get("confirmApproval") !== "yes" || start >= current || requestTarget.expectedRevision <= 0) return statusView(422,start,target);
          await bridge(actor,{action:"review",...requestTarget,decision:"approve"});
          return redirect(link(start,target)+"&saved=approved");
        }
        if (action !== "save") return statusView(422,start,target);
        const lines = parseLines(form,start,rateCardsEnabled);
        const ready = form.get("ready") === "yes", noWork = form.get("noWork") === "yes", reconciled = form.get("reconciled") === "yes";
        if ((noWork && (lines.length > 0 || !reconciled)) || (ready && (!reconciled || (!noWork && !lines.length) || lines.some(l=>l.cents===null && (l.kind==="miscellaneous"&&!l.reason || !rateCardsEnabled && !["basic", "pro"].includes(l.kind)))))) return statusView(422,start,target);
        await bridge(actor,{action:"save",...requestTarget,lines,ready,noWork,reconciled});
        return redirect(link(start,target)+"&saved=draft");
      } catch (error) { return statusView(error instanceof TeamPayBridgeError ? error.status : 503,monday(start)?start:week,target); }
    }
    if (request.method !== "GET") return new Response(null,{status:405, headers:{...headers,Allow:"GET, HEAD, POST"}});
    if(viewBonus){
      if(!bonusEnabled||!rateCardsEnabled||actor.role!=="OWNER")return statusView(403,week);
      const currentQuarter=quarterStart(clock());
      const choices=Array.from({length:13},(_,i)=>quarterStart(clock(),i-8));
      const quarter=rawQuarter??(quarterStart(clock(),1));
      if((id!==null&&!idOk)||!validQuarterBonusDate(quarter)||!choices.includes(quarter))return statusView(422,week);
      const roster=await bridge(actor,{action:"photographer-preview-members"});
      if(!("photographers" in roster))return statusView(503,week,idOk);
      const selected=idOk??(roster.photographers.length===1?roster.photographers[0].id:undefined);
      if(selected&&!roster.photographers.some(p=>p.id===selected))return statusView(404,week);
      const result=selected?await bridge(actor,{action:"quarter-bonus",memberId:selected,quarter}):{bonus:null};
      if(!("bonus" in result))return statusView(503,week,idOk);
      const html=bonusEditor(roster.photographers,selected,quarter,choices,result.bonus,canWrite,quarter<=currentQuarter);
      return renderStudioPayPage("Quarterly Bonus",html,200,false,html.includes('method="post"'),false,navigation);
    }
    if (viewRates) {
      if (!rateCardsEnabled || actor.role!=="OWNER") return statusView(403,week);
      if (id !== null && !idOk) return statusView(422,week);
      const roster=await bridge(actor,{action:"photographer-preview-members"});
      if (!("photographers" in roster)) return statusView(503,week,idOk,preflight);
      const exportPdf=url.searchParams.get("export")==="pdf";
      if (exportPdf && (!idOk || revision!==null&&(!revisionId(revision)||Number(revision)<1))) return statusView(422,week);
      const selectedId = idOk ?? (roster.photographers.length===1 ? roster.photographers[0].id : undefined);
      const selected = roster.photographers.find(m=>m.id===selectedId);
      if (selectedId && !selected) return statusView(404,week);
      const editing = !!selected && canWrite && url.searchParams.get("edit")==="1";
      const dateParts=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"America/Denver",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(clock()).map(p=>[p.type,p.value]));
      const today = `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
      if (!selected) return renderRateView(rateEditor(roster.photographers,null,today,canWrite,false,false));
      const data=await bridge(actor,{action:"rate-cards",memberId:selected.id});
      if (!("cards" in data)) return statusView(503,week,selected.id);
      if (exportPdf) return await downloadRateCard(selected.name,data,today,revision===null?undefined:Number(revision))
        ?? renderRateView(`<section class="card"><p>No saved rates are available for that download.</p><a href="${esc(ratePath(selected.id))}">Back to Rate Cards</a></section>`,404);
      return renderRateView(rateEditor(roster.photographers,{...data,id:selected.id},today,canWrite,url.searchParams.get("saved")==="rate-card",editing,week,bonusEnabled),200,editing);
    }
    if ((rawWeek !== null && rawWeek !== week) || (id !== null && !idOk) || (revision !== null && (!idOk || !revisionId(revision) || Number(revision) === 0))) return statusView(422,week,idOk);
    if (activation && activation > current) return renderStudioPayPage("Team Pay Review",`<section class="card"><p>My Pay opens the week of ${esc(dateLabel(activation))}. This view is read-only until then.</p></section>`+preflight,200,false,false,false,navigation);
    const queue = await bridge(actor,{action:"list",weekStart:week});
    if (!("enrolled" in queue)) return statusView(503,week,idOk,preflight);
    const nav = shadow+(writesEnabled ? "" : preflight)+`<p class="period">Week of ${esc(dateLabel(week))} to ${esc(dateLabel(addDays(week,6)))} · Mountain Time</p><nav class="actions" aria-label="Pay review weeks">${!activation || week > activation ? `<a href="${esc(link(addDays(week,-7)))}">Earlier week</a>` : ""}${week < current ? `<a href="${esc(link(addDays(week,7)))}">Later week</a>` : ""}${idOk ? `<a href="${esc(link(week))}">All photographers</a>` : ""}</nav>`;
    if (!idOk) return renderStudioPayPage("Team Pay Review",nav+listView(queue,week),200,false,false,false,navigation);
    const owner = queue.enrolled.find(m=>m?.id===idOk);
    if (!owner) return statusView(404,week);
    const detail = await bridge(actor,{action:"get",memberId:idOk,weekStart:week});
    if (!("week" in detail)) return statusView(503,week,idOk);
    const w = detail.week;
    let source: PaySource | null = null;
    if (showSources && (revision === null || Number(revision) === w?.revision)) {
      source = {state:"unavailable",visits:[]};
      try {
        const result = await bridge(actor,{action:"sources",memberId:idOk,weekStart:week});
        if ("source" in result) source=result.source;
      } catch {
        // The saved draft and approval are still available without schedule data.
      }
    }
    const saved = url.searchParams.get("saved");
    const notice = saved==="approved" && w?.status==="approved" ? "This signed revision is approved. No payment was issued." : saved==="draft" && w?.status==="draft" ? "Draft saved. No payment was issued." : "";
    const detailHtml = detailView(w,owner.name,week,canWrite,idOk,url.searchParams.get("expanded")==="1",revision===null ? undefined : Number(revision),notice,source,rateCardsEnabled,url.searchParams.get("extras")==="1");
    return renderStudioPayPage("Team Pay Review",nav+detailHtml,200,false,canWrite && detailHtml.includes(`<form method="post" action="${PATH}">`),false,navigation);
  } catch (error) { return statusView(error instanceof TeamPayBridgeError ? error.status : 503,week,idOk,preflight); }
}

function preflightRows(c: PayPreflightChecks) {
  const result = (yes: boolean) => yes ? "Verified" : "Not verified";
  const count = (value: number | null) => value ?? "Unavailable";
  const match = c.sourceReady && c.benchmarkVisitCount === 6 && c.benchmarkTaskCount === 31;
  const countsConfirmed = c.enrolledCount !== null && c.expectedEnrolledCount !== null &&
    c.enrolledCount > 0 && c.enrolledCount === c.expectedEnrolledCount;
  const items = [
    ["Uploader configuration",result(c.configured)],
    ["Signed Studio and Uploader connection",result(c.bridgeReady)],
    ["Durable pay storage",result(c.storeReady)],
    ["Photographer mapping",`${result(countsConfirmed)} (${count(c.enrolledCount)} active / ${count(c.expectedEnrolledCount)} expected)`],
    ["HDPhotoHub V3 historical benchmark",c.sourceReady ? `${match ? "Matched" : "Mismatch"}: ${count(c.benchmarkVisitCount)} visits / ${count(c.benchmarkTaskCount)} tasks (expected 6 / 31)` : "Unavailable (not an empty week)"],
    ["Mail sender configuration",c.senderConfigured ? "Configured" : "Not configured"],
    ["Mail sender matches approved address",result(c.senderVerified)],
    ["Designated owner recipient",result(c.ownerRecipientReady)],
    ["Eligible Studio recipients",count(c.eligibleReviewerCount)],
    ["Pay writes",c.writesEnabled ? "On" : "Off"],
    ["Team Pay email dispatch",c.emailsEnabled ? "On" : "Off"],
  ];
  return `<ul class="rows">${items.map(([name,value])=>`<li class="row-title"><strong>${esc(name)}</strong><span>${esc(value)}</span></li>`).join("")}</ul>`;
}

export async function handleStudioPayPreflight(request: Request, {
  readActor,bridge,sinkCheckEnabled=false,
}: {readActor:()=>Promise<Actor|null>;bridge:Bridge;sinkCheckEnabled?:boolean}) {
  const title = "Team Pay rollout readiness";
  const url = new URL(request.url);
  if (url.pathname !== PREFLIGHT_PATH) return renderStudioPayPage("Not found","",404);
  if (!["GET","HEAD","POST"].includes(request.method)) return new Response(null,{status:405,headers:{...headers,Allow:"GET, HEAD, POST"}});
  if (url.search) return renderStudioPayPage(title,"<p>This check does not accept filters.</p>",400,request.method==="HEAD");
  const post = request.method === "POST";
  const canonical = url.origin === STUDIO_ORIGIN;
  const back = `<p><a href="${PREFLIGHT_PATH}">Back to rollout readiness</a></p>`;
  if (post && (!canonical || request.headers.get("origin") !== STUDIO_ORIGIN)) {
    return renderStudioPayPage("Access denied","<p>Launch the test from Helios Studio.</p>",403);
  }
  try {
    const actor = await readActor();
    if (!actor) return post ? renderStudioPayPage("Access denied",back,403) : redirect("/login?"+new URLSearchParams({next:PREFLIGHT_PATH}));
    if (!canReadPay(actor) || actor.role !== "OWNER") return renderStudioPayPage("Access denied","<p>Only the designated Studio owner can run this check.</p>",403,request.method==="HEAD");
    if (request.method === "HEAD") return renderStudioPayPage(title,"",200,true);
    if (post) {
      if (sinkCheckEnabled !== true) return renderStudioPayPage(title,"<p>The synthetic email test is off.</p>"+back,503);
      let form: URLSearchParams;
      try {
        form=await formData(request,64);
      } catch {
        return renderStudioPayPage(title,"<p>Confirm the synthetic email test in Studio.</p>"+back,422);
      }
      if ([...form].length !== 1 || form.get("confirmSink") !== "yes") {
        return renderStudioPayPage(title,"<p>Confirm the synthetic email test in Studio.</p>"+back,422);
      }
      const outcome = parsePaySinkResult(await bridge(actor,{action:"mail-sink-check"}));
      if (outcome?.sinkAccepted === true) {
        return renderStudioPayPage(title,`<div class="notice" role="status"><p>Resend accepted the synthetic test request. No team or customer email was sent. Acceptance does not confirm real delivery.</p><p>Verified From mailbox: <strong>${esc(outcome.senderAddress)}</strong></p></div>`+back);
      }
      return renderStudioPayPage(title,'<p class="notice" role="status">Resend did not confirm the synthetic test request.</p>'+back,503);
    }
    const response = await bridge(actor,{action:"preflight"});
    const checks = "checks" in response ? parsePayPreflightChecks(response.checks) : null;
    if (!checks) throw new TeamPayBridgeError(503);
    const showSink = canonical && sinkCheckEnabled === true && checks.writesEnabled === false && checks.emailsEnabled === false;
    const sink = showSink ? `<section class="card"><h2>Synthetic email test</h2><p>This calls a fixed Resend test address. It includes no personnel or pay data and does not send email to staff, owners, or customers.</p><form method="post" action="${PREFLIGHT_PATH}"><p><label><input name="confirmSink" value="yes" type="checkbox" required> I want to run the synthetic email test.</label></p><button class="primary">Run synthetic test</button></form></section>` : "";
    // A native form using no-referrer serializes its POST Origin as null. Keep the
    // canonical Origin check intact and send no referrer cross-origin.
    return renderStudioPayPage(title,`<p><a href="${PATH}">Back to Pay Review</a></p><section class="card"><p>Loading this page reads status only. It does not change pay records or send mail.</p>${preflightRows(checks)}<p class="muted">The historical benchmark is November 16–22, 2026. A sender match does not confirm delivery.</p></section>`+sink,200,false,showSink);
  } catch {
    return post ? renderStudioPayPage(title,'<p class="notice" role="status">The Team Pay service did not confirm the synthetic test request.</p>'+back,503) :
      renderStudioPayPage(title,`<p class="notice" role="status">The Team Pay service did not verify rollout readiness. This is not an empty or completed check.</p><p><a href="${PATH}">Back to Pay Review</a></p>`,503,request.method==="HEAD");
  }
}
