"use client";
import {useState} from "react";
import type {Tracking} from "./Delivery";

export default function Gallery({board,row}:{board:NonNullable<Tracking>;row:number}){
 const gallery=board.galleries[row];
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 if(!gallery)return null;
 const save=board.setGallery;
 return <>
  {gallery.media.label&&<p><strong>Uploader</strong> · {gallery.media.label}</p>}
  {gallery.conflict&&<p role="alert">Saved link differs from Uploader. Verify this visit before opening photos.</p>}
  {gallery.media.retention&&<p>Older batch · AutoHDR photos may have expired after seven days.</p>}
  {gallery.id&&<a href={"https://www.autohdr.com/edit/"+gallery.id} target="_blank" rel="noopener noreferrer">{gallery.media.retention?"Check AutoHDR availability":gallery.media.id?"Open in AutoHDR":"Open verified AutoHDR link"} ↗</a>}
  {save&&(!gallery.media.id||gallery.manual)&&<details>
   <summary>{gallery.manual?"Manage AutoHDR link":"Link AutoHDR shoot"}</summary>
   <form action={async form=>{
    setBusy(true);
    try{
     const message=await save(row,String(form.get("url")??""),form.get("remove")==="yes");
     if(message)setError(message);
     else window.location.reload();
    }catch{setError("Refresh and check the link before retrying.")}
    finally{setBusy(false)}
   }}>
    <label>AutoHDR edit URL<input type="url" name="url" required placeholder="https://www.autohdr.com/edit/…" style={{width:"100%"}}/></label>
    <label><input type="checkbox" required/> I verified the property and shoot date in AutoHDR.</label>
    <button disabled={busy}>Save link</button>
    {gallery.media.label&&<p><strong>Uploader</strong> · {gallery.media.label}</p>}
  {gallery.conflict&&<p role="alert">Saved link differs from Uploader. Verify this visit before opening photos.</p>}
  {gallery.media.retention&&<p>Older batch · AutoHDR photos may have expired after seven days.</p>}
  {gallery.manual&&<button name="remove" value="yes" formNoValidate disabled={busy}>Remove link</button>}
    {error&&<p role="alert">{error}</p>}
   </form>
  </details>}
 </>;
}
