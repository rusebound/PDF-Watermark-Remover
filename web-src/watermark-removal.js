import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRef, PDFRawStream } from "pdf-lib";
import {isIsolatedTextWatermark} from "./isolated-watermark.js";
import {untaggedEvidence} from "./untagged-watermark.js";
import {vectorEvidence} from "./vector-watermark.js";
import {advancedEvidence} from "./advanced-text-watermark.js";
import {mixedOutlineEvidence,rewriteMixedOutline} from "./mixed-outline-watermark.js";
import {decode} from "./isolated-watermark.js";
import {mixedFormPageEvidence,rewriteMixedForm} from "./mixed-form-watermark.js";
const name=s=>PDFName.of(s);
const subtype=d=>d?.get(name("Subtype"))?.toString();
function assertSafe(doc){
 if(doc.isEncrypted)throw new Error("Şifreli PDF düzenlenmez.");
 const stack=doc.context.enumerateIndirectObjects().map(([,o])=>o), seen=new Set();
 while(stack.length){
  const obj=stack.pop();if(!obj||seen.has(obj))continue;seen.add(obj);
  if(seen.size>500000)throw new Error("PDF nesne inceleme siniri asildi.");
  if(obj instanceof PDFRawStream){stack.push(obj.dict);continue;}
  if(obj instanceof PDFDict){
   if(obj.get(name("Type"))?.toString()==="/Sig"||obj.get(name("FT"))?.toString()==="/Sig"||obj.has(name("ByteRange"))||obj.has(name("DocMDP")))
    throw new Error("Imza veya imza alani bulunan PDF duzenlenmez.");
   for(const [,v] of obj.entries())if(!(v instanceof PDFRef))stack.push(v);
  }else if(obj instanceof PDFArray){for(let i=0;i<obj.size();i++){const v=obj.get(i);if(!(v instanceof PDFRef))stack.push(v);}}
 }
 if(doc.catalog.has(name("Perms")))throw new Error("Belge düzenleme izinleri doğrulanamadı.");
}
function list(doc,visual=null,advanced=null,progress=()=>{}){
 const pages=doc.getPages(),taggedCache=new WeakMap();
 let visualBudget=1000;
 const result=[],groups=new Map(),advancedGroups=new Map(),mixedGroups=new Map(),forms=[];
 for(const [i,p] of pages.entries()){
  if(i%16===0)progress('scan',i,pages.length);
  const a=p.node.Annots();
  for(let j=0;a&&j<a.size();j++){
   const ref=a.get(j);
   const d=doc.context.lookup(ref);
   if(!(d instanceof PDFDict))throw new Error("Geçersiz açıklama nesnesi.");
   if(subtype(d)==="/Watermark"&&ref instanceof PDFRef&&!["Popup","Parent","IRT","StructParent"].some(k=>d.has(name(k)))){
    result.push({kind:"annotation",page:i+1,index:j,ref:ref.toString()});
   }
  }
  const contents=p.node.Contents();
  if(contents instanceof PDFArray&&contents.size()>1){
   for(const j of [0,contents.size()-1]){
   const ref=contents.get(j);
   if(ref instanceof PDFRef){
    const stream=doc.context.lookup(ref);
    if(stream&&typeof stream==='object'&&(taggedCache.has(stream)?taggedCache.get(stream):(taggedCache.set(stream,isIsolatedTextWatermark(stream)),taggedCache.get(stream))))result.push({kind:"text-stream",page:i+1,index:j,ref:ref.toString()});
    else {const v=vectorEvidence(doc,p,stream);if(v)result.push({...v,page:i+1,index:j,ref:ref.toString()});
     else {const e=untaggedEvidence(p,stream);if(e){const g=groups.get(e.fingerprint)||[];g.push({kind:"untagged-stream",page:i+1,index:j,ref:ref.toString(),text:e.text,angle:e.angle,size:e.size,gray:e.gray,alpha:e.alpha,position:j===0?"background":"foreground"});groups.set(e.fingerprint,g);}}}
   }
   }
  }
  if(advanced&&contents){
   const ref=contents instanceof PDFArray?contents.get(0):p.node.get(name("Contents"));
   if(ref instanceof PDFRef){const e=mixedOutlineEvidence(p,doc.context.lookup(ref));if(e){const g=mixedGroups.get(e.fingerprint)||[];g.push({...e,kind:"mixed-outline",page:i+1,index:0,ref:ref.toString(),text:"Diagonal vector outlines",position:"background"});mixedGroups.set(e.fingerprint,g);}}
  }
  if(advanced&&contents){
   const rr=contents instanceof PDFArray?Array.from({length:contents.size()},(_,j)=>contents.get(j)):[p.node.get(name("Contents"))];
   if(rr.length&&rr.every(r=>r instanceof PDFRef)){
    const e=mixedFormPageEvidence(doc,p,rr.map(r=>doc.context.lookup(r)));if(e){const index=e.ranges[0].index;forms.push({...e,kind:"mixed-form",page:i+1,index,ref:rr[index].toString(),ranges:e.ranges.map(r=>({...r,ref:rr[r.index].toString()}))});}
   }
  }
  if(advanced&&contents instanceof PDFArray&&contents.size()>1){
   for(const j of [0,contents.size()-1]){
    const ref=contents.get(j);if(!(ref instanceof PDFRef))continue;
    const e=advancedEvidence(p,doc.context.lookup(ref));if(!e)continue;
    const g=advancedGroups.get(e.fingerprint)||[];g.push({...e,kind:"advanced-stream",page:i+1,index:j,ref:ref.toString(),position:j===0?"background":"foreground"});advancedGroups.set(e.fingerprint,g);
   }
  }
  if(visual&&contents){
   const count=contents instanceof PDFArray?contents.size():1;
   for(let j=0;j<count&&visualBudget>0;j++,visualBudget--){
    const stream=contents instanceof PDFArray?doc.context.lookup(contents.get(j)):contents;
    const e=untaggedEvidence(p,stream,{visualOnly:true});
    if(e)visual.push({page:i+1,index:j,text:e.text,angle:e.angle,size:e.size,gray:e.gray,alpha:e.alpha,apparentGray:e.apparentGray,position:count===1?"only":j===0?"background":j===count-1?"foreground":"middle"});
   }
  }
 }
 for(const g of groups.values()){const pages=new Set(g.map(x=>x.page)).size;if(pages>=2&&pages>=Math.ceil(doc.getPageCount()*.8))result.push(...g.map(x=>({...x,repeats:pages})));}
 if(advanced){
  const legacy=new Set(result.filter(x=>x.kind!=="annotation").map(x=>x.page+":"+x.index));
  for(const g of advancedGroups.values()){
   const pages=new Set(g.map(x=>x.page));if(pages.size<2||pages.size<Math.ceil(doc.getPageCount()*.8)||pages.size!==g.length)continue;
   const first=g[0];if(g.some(x=>Math.abs(x.tx-first.tx)>first.width*.05||Math.abs(x.ty-first.ty)>first.height*.05))continue;
   advanced.push(...g.filter(x=>!legacy.has(x.page+":"+x.index)).map(x=>({...x,repeats:pages.size})));
  }
  for(const g of mixedGroups.values()){const pages=new Set(g.map(x=>x.page));if(pages.size>=2&&pages.size>=Math.ceil(doc.getPageCount()*.8)&&pages.size===g.length)advanced.push(...g.filter(x=>!legacy.has(x.page+":"+x.index)).map(x=>({...x,repeats:pages.size})));}
  const formCounts=new Map();for(const x of forms)formCounts.set(x.formRef,(formCounts.get(x.formRef)||0)+1);
  advanced.push(...forms.filter(x=>x.ranges.every(r=>!legacy.has(x.page+":"+r.index))).map(x=>({...x,repeats:formCounts.get(x.formRef)})));
  const counts=new Map();for(const x of advanced)counts.set(x.page,(counts.get(x.page)||0)+1);
  for(let i=advanced.length-1;i>=0;i--)if(counts.get(advanced[i].page)!==1)advanced.splice(i,1);
 }
 if(visual)visual.truncated=visualBudget===0;
 progress("scan",pages.length,pages.length);
 return result.sort((a,b)=>a.page-b.page||a.index-b.index);
}
const open=bytes=>PDFDocument.load(bytes,{updateMetadata:false,throwOnInvalidObject:true});
export async function inspectWatermarks(bytes){
 const doc=await open(bytes);assertSafe(doc);
 return list(doc);
}
export async function inspectWatermarkAnalysis(bytes,{progress=()=>{},maxPages=Infinity}={}){
 const doc=await open(bytes);assertSafe(doc);
 if(doc.getPageCount()>maxPages)throw new Error("En fazla 1.000 PDF sayfası desteklenir.");
 const visual=[],advanced=[];const removable=list(doc,visual,advanced,progress);
 return {removable,visual,advanced,truncated:!!visual.truncated};
}
function snapshot(doc){
 return doc.getPages().map(p=>{
  const contents=p.node.Contents();
  const streams=contents instanceof PDFArray?Array.from({length:contents.size()},(_,i)=>doc.context.lookup(contents.get(i))):contents?[contents]:[];
  if(streams.some(s=>!(s instanceof PDFRawStream)))throw new Error("Sayfa akış yapısı doğrulanamadı.");
  const a=p.node.Annots();
  return {size:p.getSize(),rotation:p.getRotation().angle,media:p.getMediaBox(),crop:p.getCropBox(),
   resources:p.node.Resources()?.toString()||"",streams:streams.map(s=>({bytes:s.getContents(),dict:s.dict.toString()})),annots:a?Array.from({length:a.size()},(_,i)=>a.get(i).toString()):[]};
 });
}
function sameBytes(a,b){if(a===b)return true;if(a.length!==b.length)return false;for(let i=0;i<a.length;i++)if(a[i]!==b[i])return false;return true;}
// Compare the actual selected resource objects, not only their reference numbers.
function dependencySnapshot(doc,refs){
 const result=new Map();
 for(const [ref,obj] of doc.context.enumerateIndirectObjects())if(refs.has(ref.toString())){
  if(obj instanceof PDFRawStream)result.set(ref.toString(),{dict:obj.dict.toString(),bytes:obj.getContents()});
  else if(obj instanceof PDFDict)result.set(ref.toString(),{dict:obj.toString(),bytes:new Uint8Array()});
  else throw new Error("Vektorel kaynak yapisi dogrulanamadi.");
 }
 if(result.size!==refs.size)throw new Error("Vektorel kaynak referansi bulunamadi.");
 return result;
}
export async function removeWatermarks(bytes,selected,{confirmUntagged=false,confirmVector=false,confirmAdvanced=false,verifyAdvanced=null,progress=()=>{}}={}){
 const doc=await open(bytes);assertSafe(doc);
 const advanced=[];const candidates=list(doc,null,confirmAdvanced?advanced:null,progress).concat(advanced);
 if(!Array.isArray(selected)||!selected.length)throw new Error("Kaldırılacak filigran seçilmedi.");
 const key=x=>x.kind+":"+x.page+":"+x.index+":"+x.ref;
 const wanted=new Set(selected.map(key));
 const matches=candidates.filter(x=>wanted.has(key(x)));
 if(matches.length!==wanted.size)throw new Error("Filigran seçimleri belgeyle eşleşmiyor.");
 if(matches.some(x=>x.kind==="untagged-stream")&&!confirmUntagged)throw new Error("Etiketsiz aday icin ayri onay gerekli.");
 if(matches.some(x=>x.kind.startsWith("vector-"))&&!confirmVector)throw new Error("Vektorel aday icin ayri onay gerekli.");
 const advancedMatches=matches.filter(x=>x.kind==="advanced-stream"||x.kind==="mixed-outline"||x.kind==="mixed-form");
 if(advancedMatches.length&&(!confirmAdvanced||typeof verifyAdvanced!=="function"||advancedMatches.length!==matches.length))throw new Error("Gelişmiş adaylar için ayrı doğrulama gerekir; diğer adaylarla birlikte seçmeyin.");
 const refs=new Set(matches.flatMap(x=>[x.formRef,x.layerRef,...(x.formRefs||[]),...(x.layerRefs||[])]).filter(Boolean));
 const dependencies=dependencySnapshot(doc,refs);
 const before=snapshot(doc);
 let done=0;
 for(const item of matches.sort((a,b)=>b.page-a.page||b.index-a.index)){
  if(done%16===0)progress("edit",done,matches.length);done++;
  const page=doc.getPage(item.page-1).node;
  if(item.kind==="mixed-form"){
   const contents=page.Contents(),copy=contents instanceof PDFArray?contents.clone(doc.context):null;
   const indices=[...new Set(item.ranges.map(r=>r.index))];
   for(const index of indices){const ranges=item.ranges.filter(r=>r.index===index),ref=copy?copy.get(index):page.get(name("Contents"));
    if(ref?.toString()!==ranges[0].ref)throw Error("Form reference changed");
    const old=doc.context.lookup(ref);if(!(old instanceof PDFRawStream)||old.dict.keys().some(k=>!["/Length","/Filter"].includes(k.toString())))throw Error("Unsupported mixed stream dictionary");
    const stream=doc.context.flateStream(rewriteMixedForm(old,{ranges}));stream.dict.set(name("Length"),doc.context.obj(stream.getContents().length));const fresh=doc.context.register(stream);
    if(copy)copy.set(index,fresh);else page.set(name("Contents"),fresh);
    before[item.page-1].streams[index]={bytes:stream.getContents(),dict:stream.dict.toString()};
   }
   if(copy)page.set(name("Contents"),copy);continue;
  }
  if(item.kind==="mixed-outline"){
   const contents=page.Contents(),ref=contents instanceof PDFArray?contents.get(item.index):page.get(name("Contents"));
   if(ref?.toString()!==item.ref)throw Error("Outline reference changed");
   const old=doc.context.lookup(ref);if(!(old instanceof PDFRawStream)||old.dict.keys().some(k=>!["/Length","/Filter"].includes(k.toString())))throw Error("Unsupported mixed stream dictionary");
   const replacement=rewriteMixedOutline(old,item),stream=doc.context.flateStream(replacement),fresh=doc.context.register(stream);
   if(contents instanceof PDFArray){const copy=contents.clone(doc.context);copy.set(item.index,fresh);page.set(name("Contents"),copy);}else page.set(name("Contents"),fresh);
   stream.dict.set(name("Length"),doc.context.obj(stream.getContents().length));
   before[item.page-1].streams[item.index]={bytes:stream.getContents(),dict:stream.dict.toString()};continue;
  }
  const annotation=item.kind==="annotation";
  const original=annotation?page.Annots():page.Contents();
  if(!(original instanceof PDFArray)||original.get(item.index).toString()!==item.ref)throw new Error("PDF nesne sirasi degisti.");
  const copy=original.clone(doc.context);copy.remove(item.index);
  page.set(name(annotation?"Annots":"Contents"),copy);
  if(annotation)before[item.page-1].annots.splice(item.index,1);
  else before[item.page-1].streams.splice(item.index,1);
 }
 const layers=doc.catalog.lookupMaybe(name("OCProperties"),PDFDict)?.toString();
 progress("save",0,1);
 const output=await doc.save({useObjectStreams:false,addDefaultPage:false,updateFieldAppearances:false});
 progress("check",0,before.length);
 const check=await open(output);assertSafe(check);
 if(check.catalog.lookupMaybe(name("OCProperties"),PDFDict)?.toString()!==layers)throw new Error("Katman referansi degisti.");
 const afterDependencies=dependencySnapshot(check,refs);
 for(const [ref,obj] of dependencies){const a=afterDependencies.get(ref);if(!a||obj.dict!==a.dict||!sameBytes(obj.bytes,a.bytes))throw new Error("Paylasilan vektorel kaynak degisti.");}
 const after=snapshot(check);
 if(after.length!==before.length)throw new Error("Sayfa sayısı değişti.");
 for(let i=0;i<before.length;i++){
  if(i%16===0)progress("check",i,before.length);
  const a=before[i],b=after[i];
  if(JSON.stringify([a.size,a.rotation,a.media,a.crop,a.resources,a.annots])!==JSON.stringify([b.size,b.rotation,b.media,b.crop,b.resources,b.annots])||
    a.streams.length!==b.streams.length||a.streams.some((s,j)=>s.dict!==b.streams[j].dict||!sameBytes(s.bytes,b.streams[j].bytes)))
   throw new Error("Belge bütünlüğü doğrulanamadı; çıktı üretilmedi.");
 }
 progress("check",before.length,before.length);
 const verification=advancedMatches.length?await verifyAdvanced(bytes,output,advancedMatches):null;
 if(advancedMatches.length&&verification?.verified!==true)throw new Error("Bağımsız metin ve örtüşme doğrulaması başarısız.");
 return {bytes:output,removed:matches.length,verification};
}
