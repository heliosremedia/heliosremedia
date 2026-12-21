// Use only keys from the scoped appointment or the revalidated contact.
const studio="https://heliosrealestatemedia.hd.pics/ux/studio";
export function siteUrl(id?:number){
  return id && Number.isSafeInteger(id) && id>0 ? studio+"/Sites/"+id+"/summary" : undefined;
}
export function clientUrl(id:number){
  return Number.isSafeInteger(id) && id>0 ? studio+"/Clients/"+id : undefined;
}
