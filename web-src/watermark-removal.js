import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRef, PDFRawStream } from "pdf-lib";
const name=s=>PDFName.of(s);
const subtype=d=>d?.get(name("Subtype"))?.toString();
function assertSafe(doc){
 if(doc.isEncrypted)throw new Error("Şifreli PDF düzenlenmez.");
 for(const [,obj] of doc.context.enumerateIndirectObjects()){
  if(obj instanceof PDFDict&&(obj.get(name("Type"))?.toString()==="/Sig"||obj.get(name("FT"))?.toString()==="/Sig"||obj.has(name("ByteRange"))||obj.has(name("DocMDP"))))
   throw new Error("İmzalı veya imza alanı bulunan PDF düzenlenmez.");
 }
 if(doc.catalog.has(name("Perms")))throw new Error("Belge düzenleme izinleri doğrulanamadı.");
}
function list(doc){
 const result=[];
 for(const [i,p] of doc.getPages().entries()){
  const a=p.node.Annots();
  if(!a)continue;
  for(let j=0;j<a.size();j++){
   const ref=a.get(j);
   const d=doc.context.lookup(ref);
   if(!(d instanceof PDFDict))throw new Error("Geçersiz açıklama nesnesi.");
   if(subtype(d)==="/Watermark"&&ref instanceof PDFRef&&!["Popup","Parent","IRT","StructParent"].some(k=>d.has(name(k)))){
    result.push({page:i+1,index:j,ref:ref.toString()});
   }
  }
 }
 return result;
}
const open=bytes=>PDFDocument.load(bytes,{updateMetadata:false,throwOnInvalidObject:true});
export async function inspectWatermarks(bytes){
 const doc=await open(bytes);assertSafe(doc);
 return list(doc);
}
function snapshot(doc){
 return doc.getPages().map(p=>{
  const contents=p.node.Contents();
  const streams=contents instanceof PDFArray?Array.from({length:contents.size()},(_,i)=>doc.context.lookup(contents.get(i))):contents?[contents]:[];
  if(streams.some(s=>!(s instanceof PDFRawStream)))throw new Error("Sayfa akış yapısı doğrulanamadı.");
  const a=p.node.Annots();
  return {size:p.getSize(),rotation:p.getRotation().angle,media:p.getMediaBox(),crop:p.getCropBox(),
   streams:streams.map(s=>s.getContents().slice()),annots:a?Array.from({length:a.size()},(_,i)=>a.get(i).toString()):[]};
 });
}
function sameBytes(a,b){return a.length===b.length&&a.every((x,i)=>x===b[i]);}
export async function removeWatermarks(bytes,selected){
 const doc=await open(bytes);assertSafe(doc);
 const candidates=list(doc);
 if(!Array.isArray(selected)||!selected.length)throw new Error("Kaldırılacak filigran seçilmedi.");
 const key=x=>x.page+":"+x.index+":"+x.ref;
 const wanted=new Set(selected.map(key));
 const matches=candidates.filter(x=>wanted.has(key(x)));
 if(matches.length!==wanted.size)throw new Error("Filigran seçimleri belgeyle eşleşmiyor.");
 const before=snapshot(doc);
 for(const item of matches.sort((a,b)=>b.page-a.page||b.index-a.index)){
  const annots=doc.getPage(item.page-1).node.Annots();
  if(annots.get(item.index).toString()!==item.ref)throw new Error("Açıklama sırası değişti.");
  annots.remove(item.index);
  before[item.page-1].annots.splice(item.index,1);
 }
 const output=await doc.save({useObjectStreams:false,addDefaultPage:false,updateFieldAppearances:false});
 const check=await open(output);assertSafe(check);
 const after=snapshot(check);
 if(after.length!==before.length)throw new Error("Sayfa sayısı değişti.");
 for(let i=0;i<before.length;i++){
  const a=before[i],b=after[i];
  if(JSON.stringify([a.size,a.rotation,a.media,a.crop,a.annots])!==JSON.stringify([b.size,b.rotation,b.media,b.crop,b.annots])||
    a.streams.length!==b.streams.length||a.streams.some((s,j)=>!sameBytes(s,b.streams[j])))
   throw new Error("Belge bütünlüğü doğrulanamadı; çıktı üretilmedi.");
 }
 return {bytes:output,removed:matches.length};
}
