// Only isolated, explicitly identified vector overlays. Never classify a logo
// or table border by size, repetition, shape, or color alone.
import {PDFName,PDFDict,PDFArray,PDFRef,PDFRawStream,PDFString,PDFHexString} from "pdf-lib";
import {decode,tokens} from "./isolated-watermark.js";
const N=PDFName.of;
const bounded=n=>Number.isFinite(n)&&Math.abs(n)<=100000;
const num=t=>t?.t==="num"&&bounded(Number(t.v));
const vals=(a,n)=>a.length===n&&a.every(num);
const keys=(d,allowed)=>d.keys().every(k=>allowed.includes(k.toString()));
function vectorBody(a){
 // Explicit initial n prevents painting a path carried over from prior streams.
 if(a[0]?.v!=="n")return false;
 let args=[],path=false,point=false,fill=false,stroke=false,width=false,paints=0;
 for(const t of a.slice(1)){
  if(t.t!=="op"){if(!num(t)||args.length>=6)return false;args.push(t);continue;}
  const v=args.map(x=>Number(x.v));
  switch(t.v){
   case "g":case "G":case "rg":case "RG":case "k":case "K":{
    const n=t.v.toLowerCase()==="g"?1:t.v.toLowerCase()==="rg"?3:4;
    if(path||!vals(args,n)||v.some(x=>x<0||x>1))return false;
    if(t.v===t.v.toLowerCase())fill=true;else stroke=true;break;
   }
   case "w":if(path||!vals(args,1)||v[0]<=0||v[0]>100)return false;width=true;break;
   case "m":if(!vals(args,2))return false;path=point=true;break;
   case "l":if(!point||!vals(args,2))return false;break;
   case "c":if(!point||!vals(args,6))return false;break;
   case "v":case "y":if(!point||!vals(args,4))return false;break;
   case "re":if(!vals(args,4)||v[2]===0||v[3]===0)return false;path=point=true;break;
   case "h":if(!point||args.length)return false;break;
   case "f":case "B":case "S":case "b":case "s":
    if(!path||args.length||(["f","B","b"].includes(t.v)&&!fill)||(["S","s","B","b"].includes(t.v)&&(!stroke||!width)))return false;
    path=point=false;paints++;break;
   case "n":if(args.length)return false;path=point=false;break;
   default:return false;
  }
  args=[];
 }
 return !args.length&&!path&&paints>0;
}
function numericArray(obj,n){
 if(!(obj instanceof PDFArray)||obj.size()!==n)return null;
 const a=Array.from({length:n},(_,i)=>obj.get(i));
 return a.every(x=>typeof x?.asNumber==="function"&&bounded(x.asNumber()))?a.map(x=>x.asNumber()):null;
}
function validMatrix(v){return v&&Math.abs(v[0]*v[3]-v[1]*v[2])>=.000001;}
function formEvidence(page,a){
 // One invocation only; no inline images, arbitrary operators, or nested forms.
 const tail=a.slice(-2);
 if(tail[0]?.t!=="name"||tail[1]?.v!=="Do")return null;
 if(a.length!==2&&!(a.length===9&&a[6].v==="cm"&&vals(a.slice(0,6),6)&&validMatrix(a.slice(0,6).map(t=>Number(t.v)))))return null;
 const resources=page.node.Resources()?.lookupMaybe(N("XObject"),PDFDict);
 const ref=resources?.get(N(tail[0].v.slice(1)));
 if(!(ref instanceof PDFRef))return null;
 const form=page.doc.context.lookup(ref);
 if(!(form instanceof PDFRawStream))return null;
 const d=form.dict;
 if(d.get(N("Type"))?.toString()!=="/XObject"||d.get(N("Subtype"))?.toString()!=="/Form")return null;
 if(!keys(d,["/Type","/Subtype","/FormType","/BBox","/Matrix","/Resources","/Length","/Filter"]))return null;
 if(d.has(N("FormType"))&&d.get(N("FormType"))?.toString()!=="1")return null;
 const bbox=numericArray(d.get(N("BBox")),4);
 if(!bbox||bbox[2]<=bbox[0]||bbox[3]<=bbox[1])return null;
 if(d.has(N("Matrix"))&&!validMatrix(numericArray(d.get(N("Matrix")),6)))return null;
 const r=d.get(N("Resources"));
 if(!(r instanceof PDFDict)||r.keys().length)return null;
 const bytes=decode(form),t=bytes&&tokens(bytes);
 if(!t)return null;
 const body=t[0]?.v==="q"&&t.at(-1)?.v==="Q"?t.slice(1,-1):t;
 if(!vectorBody(body))return null;
 return {formRef:ref.toString(),resource:tail[0].v.slice(1)};
}
function layerEvidence(doc,page,key){
 if(key?.t!=="name")return null;
 const props=page.node.Resources()?.lookupMaybe(N("Properties"),PDFDict),ref=props?.get(N(key.v.slice(1)));
 if(!(ref instanceof PDFRef))return null;
 const d=doc.context.lookup(ref);
 if(!(d instanceof PDFDict)||d.get(N("Type"))?.toString()!=="/OCG")return null;
 if(!keys(d,["/Type","/Name","/Usage","/Intent"]))return null;
 const name=d.get(N("Name"));
 if(!(name instanceof PDFString||name instanceof PDFHexString))return null;
 const label=name.decodeText();
 if(!["watermark","filigran"].includes(label.trim().toLowerCase()))return null;
 const usage=d.lookupMaybe(N("Usage"),PDFDict),print=usage?.lookupMaybe(N("Print"),PDFDict);
 if(print?.get(N("Subtype"))?.toString()!=="/Watermark")return null;
 const oc=doc.catalog.lookupMaybe(N("OCProperties"),PDFDict),groups=oc?.lookupMaybe(N("OCGs"),PDFArray);
 if(!groups||!Array.from({length:groups.size()},(_,i)=>groups.get(i).toString()).includes(ref.toString()))return null;
 return {layer:label,layerRef:ref.toString()};
}
export function vectorEvidence(doc,page,stream){
 try{
  const bytes=decode(stream),a=bytes&&tokens(bytes);
  if(!a||a.length<8||a[0].v!=="q"||a.at(-2).v!=="EMC"||a.at(-1).v!=="Q")return null;
  let body,start,layer=null;
  if(a[1].v==="/Artifact"&&a[2].v==="<<"&&a[7].v===">>"&&a[8].v==="BDC"){
   const p=new Map();
   for(let i=3;i<7;i+=2){if(a[i]?.t!=="name"||a[i+1]?.t!=="name"||p.has(a[i].v))return null;p.set(a[i].v,a[i+1].v);}
   if(p.get("/Type")!=="/Pagination"||p.get("/Subtype")!=="/Watermark")return null;
   start=9;
  }else if(a[1].v==="/OC"&&a[3].v==="BDC"){
   layer=layerEvidence(doc,page,a[2]);if(!layer)return null;start=4;
  }else return null;
  body=a.slice(start,-2);
  if(vectorBody(body))return {kind:layer?"vector-layer":"vector-stream",...layer};
  const form=formEvidence(page,body);
  return form?{kind:layer?"vector-layer-form":"vector-form",...layer,...form}:null;
 }catch{return null;}
}
