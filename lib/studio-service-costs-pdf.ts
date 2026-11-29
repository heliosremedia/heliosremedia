import PDFDocument from "pdfkit";
import path from "node:path";
import { assess, fields, money, pct, type Register } from "./studio-service-costs";

export function createServiceCostsPdf(data:Register,date:string):Promise<Buffer> {
  const fonts = path.join(process.cwd(),"public","fonts");
  const display=path.join(fonts,"team-pay-pdf-cormorant.ttf");
  const body=path.join(fonts,"team-pay-pdf-inter.ttf");
  const logo=path.join(process.cwd(),"public","brand","helios-logo.png");
  const doc=new PDFDocument({size:"LETTER",margin:48,font:body,info:{Title:"Helios | Package Margin Report",Author:"Helios Real Estate Media"}});
  return new Promise((resolve,reject)=>{
    const chunks:Buffer[]=[];
    doc.on("data",b=>chunks.push(b));doc.on("error",reject);doc.on("end",()=>resolve(Buffer.concat(chunks)));
    doc.registerFont("Display",display);
    const ink="#221f20", muted="#55545a", accent="#99400e";
    let page=0;
    function line(content:string,size:number,color=ink) {
      doc.font(body).fontSize(size).fillColor(color).text(content,{width:516,lineGap:2});
    }
    function header() {
      page++;
      doc.rect(0,0,612,76).fill("#0f0f10");
      doc.image(logo,48,18,{width:160});
      doc.font(body).fontSize(9).fillColor("#f1eeee").text("HELIOS STUDIO / OPERATIONS",346,34,{width:218,align:"right",lineBreak:false});
      doc.rect(0,76,612,2).fill("#d96b2b");
      doc.x=48;doc.y=101;
      line("SERVICE COSTS  /  INTERNAL",9,accent);
      doc.moveDown(.35);
      doc.font("Display").fontSize(36).fillColor(ink).text("Package Margin Report",{width:516});
      line("Internal planning  |  Rates as of "+date+"  |  Page "+page,9,muted);
      doc.moveDown(.6);
      line("Projections use saved scenarios and the selected cost date. Contribution excludes general overhead and taxes. Unknown costs are not treated as zero.",9,muted);
      doc.moveDown(1.2);
    }
    function room(need:number) {
      if(doc.y+need<=733)return;
      doc.addPage();header();
    }
    header();
    if(!data.scenarios.length)line("No saved package scenarios.",11);
    for(const s of data.scenarios) {
      const a=assess(data,s,date);
      room(140);
      line(s.channel.toUpperCase(),9,accent);
      doc.font("Display").fontSize(23).fillColor(ink).text(s.name,{width:516});
      line("Client price "+money(s.price)+"   |   Known costs "+money(a.known),11);
      line(a.margin===null?"After known costs only: "+money(a.remaining)+"   |   Margin incomplete":
        "Projected contribution "+money(a.remaining)+"   |   "+pct(a.margin)+" margin",11);
      line("Target "+s.target+"%   |   "+(a.room<0?money(-a.room)+" over cost budget":money(a.room)+" cost headroom")+
        (a.targetPrice===null?"":"   |   Target price "+money(a.targetPrice)),9,muted);
      if(a.incomplete.length) {
        room(28);line(a.incomplete.length+" missing costs. See line items below.",9,accent);
      }
      doc.moveDown(.45);
      for(const row of a.items) {
        room(40);line(row.label+"  |  "+row.quantity+" "+row.unit+"  |  "+(row.total===null?(row.retired?"Archived":"Unknown"):money(row.total)),9);
      }
      for(const [k,label] of fields) {
        room(27);line(label+"  |  "+(s.extras[k]===null?"Unknown":money(s.extras[k])),9);
      }
      doc.moveDown(1.1);
    }
    doc.end();
  });
}
