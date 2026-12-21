export type Channel="Email"|"Text";
export type Template={name:string;body:string;subject:string;primary:boolean};
export function validateTemplates(input:unknown,channel:Channel):Template[]|null{
 if(!Array.isArray(input)||input.length>30)return null;
 const names=new Set<string>(),result:Template[]=[];
 for(const t of input){
  if(!t||typeof t.name!=="string"||typeof t.subject!=="string"||typeof t.body!=="string"||typeof t.primary!=="boolean")return null;
  const name=t.name.trim(),key=name.toLowerCase();
  if(!name||name.length>60||names.has(key)||!t.body.trim()||t.body.length>2000||t.subject.length>160||
    /[\r\n\0]/.test(name+t.subject)||t.body.includes("\0")||(channel==="Text"&&t.subject))return null;
  if(t.primary&&result.some(r=>r.primary))return null;
  names.add(key);
  result.push({name,subject:t.subject,body:t.body,primary:t.primary});
 }
 return result;
}
export function personalize(text:string,name:string,address:string){
 const fields:Record<string,string>={firstName:name.trim().split(/\s+/)[0],name,address};
 return text.replace(/\{(name|firstName|address)\}/g,(_,key)=>fields[key]);
}
