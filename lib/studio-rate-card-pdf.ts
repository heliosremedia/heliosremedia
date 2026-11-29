import PDFDocument from "pdfkit";
import path from "node:path";

type RateRow = { label: string; amount: string|null };
export type RateCardPdf = {
  name: string; tier: string; date: string|null; status: "Current"|"Scheduled"|"Historical"|"Existing rates";
  revision: number|null; groups: { title:string; rows:RateRow[] }[];
};

export async function renderRateCardPdf(card:RateCardPdf):Promise<Buffer> {
  const font=(name:string)=>path.join(process.cwd(),"public/fonts",name);
  const doc = new PDFDocument({size:"LETTER",margins:{top:48,bottom:24,left:48,right:48}, info:{Title:"Photographer Rate Card | Helios Real Estate Media",Author:"Helios Real Estate Media"},font:font("helios.otf")});
  const chunks:Buffer[]=[];
  const stream = new Promise<Buffer>((resolve,reject)=>{
    doc.on("data",b=>chunks.push(b));
    doc.on("end",()=>resolve(Buffer.concat(chunks)));
    doc.on("error",reject);
  });
  void stream.catch(()=>{});
  try {
    doc.registerFont("Helios",font("helios.otf"));
    doc.registerFont("HeliosBold",font("heliosbold.ttf"));
    doc.registerFont("Display",path.join(process.cwd(),"public/fonts/team-pay-pdf-cormorant.ttf"));
    doc.registerFont("Inter",path.join(process.cwd(),"public/fonts/team-pay-pdf-inter.ttf"));
    const ink="#262629", muted="#626268", line="#d5d5d8", orange="#d96b2b", paper="#fffdf9";
    const text=(value:string,x:number,y:number,size:number,face="Inter",color=ink,width=516,align:"left"|"right"="left")=>{
      doc.font(face).fontSize(size).fillColor(color).text(value,x,y,{width,align,lineBreak:false});
    };
    const rule=(y:number)=>doc.moveTo(48,y).lineTo(564,y).lineWidth(.65).stroke(line);
    doc.rect(0,0,612,792).fill(paper);
    doc.rect(0,0,612,90).fill("#0f0f10");
    doc.image(path.join(process.cwd(),"public/brand/helios-logo.png"),46,20,{width:190});
    text("TEAM PAY REVIEW",356,41,10,"HeliosBold","#f5f1ea",208,"right");
    doc.rect(0,90,612,2).fill(orange);
    text("COMPENSATION  /  USD PER ASSIGNMENT",48,119,10,"HeliosBold","#934212");
    text("Photographer Rate Card",48,138,34,"Display");
    doc.font("Inter").fontSize(17).fillColor(ink);
    for (let size=17;size>10 && doc.heightOfString(card.name,{width:516,lineGap:1})>47;size--) doc.fontSize(size-1);
    const nameLines=doc.heightOfString(card.name,{width:516,lineGap:1});
    doc.text(card.name,48,188,{width:516,lineGap:1});
    let y=188+nameLines+15;
    text("TIER",48,y,9.5,"HeliosBold",muted,178);
    text("EFFECTIVE DATE",244,y,9.5,"HeliosBold",muted,155);
    text("RECORD",412,y,9.5,"HeliosBold",muted,152);
    y+=17;
    text(card.tier,48,y,11,"Inter",ink,185);
    text(card.date??"Not on file",244,y,11,"Inter",ink,155);
    text(card.revision===null?card.status:`${card.status} · Rev. ${card.revision}`,412,y,11,"Inter",ink,152);
    y+=30;
    for(const group of card.groups) {
      doc.rect(48,y,516,22).fill("#f1ece4");
      text(group.title.toUpperCase(),58,y+6,9,"HeliosBold",muted,300);
      text("RATE",400,y+6,9,"HeliosBold",muted,154,"right");
      y+=22;
      for(const row of group.rows) {
        text(row.label,58,y+6,11,"Inter",ink,320);
        text(row.amount??"Not set",400,y+6,11,"Inter",row.amount?ink:muted,154,"right");
        y+=23;rule(y);
      }
      y+=16;
    }
    text("An unset rate must be confirmed before it is applied.",48,y+4,10,"Inter",muted);
    text("This document records rates only. It is not a payment statement or a record of payment.",48,y+22,9,"Inter",muted);
    rule(735);
    text("HELIOS REAL ESTATE MEDIA",48,749,9,"HeliosBold",muted,270);
    text("CONFIDENTIAL  /  01",334,749,9,"HeliosBold",muted,230,"right");
    doc.end();
    return await stream;
  } catch (err) {doc.destroy();throw err;}
}
