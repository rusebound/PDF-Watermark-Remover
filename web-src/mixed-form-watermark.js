// Explicitly tagged Form invocation at either edge of a mixed page stream.
// The form and its resources are never edited; only the balanced invocation is removed.
import {PDFName,PDFDict,PDFRef,PDFArray,PDFRawStream,PDFString,PDFHexString} from "pdf-lib";
import {decode} from "./isolated-watermark.js";
const N=PDFName.of, num="[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)";
const body="\\/Artifact\\s*<<\\s*(?:\\/Subtype\\s*\\/Watermark\\s*\\/Type\\s*\\/Pagination|\\/Type\\s*\\/Pagination\\s*\\/Subtype\\s*\\/Watermark)\\s*>>\\s*BDC\\s+q\\s+"+Array(6).fill("("+num+")").join("\\s+")+"\\s+cm\\s+\\/([A-Za-z0-9_.-]+)\\s+gs\\s+\\/([A-Za-z0-9_.-]+)\\s+Do\\s+Q\\s+EMC(?=\\s|$)";
const safeNum=x=>Number.isFinite(x)&&Math.abs(x)<=100000;
const keys=(d,k)=>d.keys().every(x=>k.includes(x.toString()));
// Lexically prove the match is outside strings, hex, comments and compound operands,
// and at top-level graphics / marked-content / text depth. Inline images fail closed.
function topLevel(s,at){
 let i=0,q=0,mc=0,bt=0,stack=[],count=0,pending=0;
 const ws=c=>c!==undefined&&/[\0\t\n\f\r ]/.test(c);
 const delim=c=>c===undefined||ws(c)||/[()[\]<>/%{}]/.test(c);
 while(i<s.length){
  if(++count>180000)return false;
  if(ws(s[i])){i++;continue;}
  if(i===at)return !stack.length&&!q&&!mc&&!bt&&!pending;
  if(i>at)return false;
  const c=s[i];
  if(c==="%"){while(i<s.length&&!/[\r\n]/.test(s[i]))i++;continue;}
  if(c==="("){if(!q&&!stack.length)pending++;let depth=1;i++;while(i<s.length&&depth){const x=s[i++];if(x==="\\"){if(i>=s.length)return false;i++;}else if(x==="(")depth++;else if(x===")")depth--;}if(depth)return false;continue;}
  if(s.slice(i,i+2)==="<<"){if(!q&&!stack.length)pending++;stack.push(">>");i+=2;continue;}
  if(s.slice(i,i+2)===">>"){if(stack.pop()!==">>")return false;i+=2;continue;}
  if(c==="<"){if(!q&&!stack.length)pending++;const j=s.indexOf(">",i+1);if(j<0||!/^[0-9a-f\s]*$/i.test(s.slice(i+1,j)))return false;i=j+1;continue;}
  if(c==="["){if(!q&&!stack.length)pending++;stack.push("]");i++;continue;}
  if(c==="]"){if(stack.pop()!=="]")return false;i++;continue;}
  if(c==="/"){if(!q&&!stack.length)pending++;i++;while(!delim(s[i]))i++;continue;}
  if(delim(c))return false;
  let j=i;while(!delim(s[i]))i++;const v=s.slice(j,i);
  if(stack.length)continue;
  if(v==="BI"||v==="ID"||v==="EI")return false;
  if(!q){if(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v)||["true","false","null"].includes(v)){pending++;continue;}
   if(v==="BDC"&&pending===2||v==="BMC"&&pending===1||["q","EMC"].includes(v)&&pending===0)pending=0;else return false;}
  else if(v==="Q"&&q===1)pending=0;
  if(v==="q")q++;else if(v==="Q")q--;else if(v==="BDC"||v==="BMC")mc++;else if(v==="EMC")mc--;
  else if(v==="BT")bt++;else if(v==="ET")bt--;
  if(q<0||mc<0||bt<0||bt>1||q>100||mc>100)return false;
 }
 return false;
}
function arr(o,n){if(!(o instanceof PDFArray)||o.size()!==n)return null;const a=Array.from({length:n},(_,i)=>o.get(i)?.asNumber?.());return a.every(safeNum)?a:null;}
function matchEvidence(doc,page,m,first){
 try{
 const start=m.index,end=start+m[0].length;
 const matrix=m.slice(1,7).map(Number),[a,b,c,d,x,y]=matrix;
 if(!matrix.every(safeNum)||Math.abs(a*d-b*c)<.0001)return null;
 const gs=page.node.Resources()?.lookupMaybe(N("ExtGState"),PDFDict)?.lookupMaybe(N(m[7]),PDFDict);
 if(!gs||!keys(gs,["/Type","/BM","/ca","/CA"])||gs.get(N("Type"))?.toString()!=="/ExtGState")return null;
 if(gs.has(N("BM"))&&gs.get(N("BM")).toString()!=="/Normal")return null;
 const alpha=gs.get(N("ca"))?.asNumber?.();if(!Number.isFinite(alpha)||alpha<.08||alpha>1)return null;
 if(gs.has(N("CA"))&&gs.get(N("CA"))?.asNumber?.()!==alpha)return null;
 const ref=page.node.Resources()?.lookupMaybe(N("XObject"),PDFDict)?.get(N(m[8]));
 if(!(ref instanceof PDFRef))return null;
 const form=doc.context.lookup(ref);if(!(form instanceof PDFRawStream))return null;
 const f=form.dict;if(f.get(N("Type"))?.toString()!=="/XObject"||f.get(N("Subtype"))?.toString()!=="/Form"||!keys(f,["/Type","/Subtype","/BBox","/Matrix","/Resources","/Length","/Filter","/OC","/FormType"]))return null;
 if(f.has(N("FormType"))&&f.get(N("FormType")).toString()!=="1")return null;
 const fm=f.has(N("Matrix"))?arr(f.get(N("Matrix")),6):[1,0,0,1,0,0];
 if(!fm||fm.some((v,i)=>v!==[1,0,0,1,0,0][i]))return null;
 const bbox=arr(f.get(N("BBox")),4);if(!bbox||bbox[2]<=bbox[0]||bbox[3]<=bbox[1])return null;
 const ocRef=f.get(N("OC"));if(!(ocRef instanceof PDFRef))return null;
 const oc=doc.context.lookup(ocRef);if(!(oc instanceof PDFDict)||oc.get(N("Type"))?.toString()!=="/OCG")return null;
 const label=oc.get(N("Name"));if(!(label instanceof PDFString||label instanceof PDFHexString))return null;
 const usage=oc.lookupMaybe(N("Usage"),PDFDict),element=usage?.lookupMaybe(N("PageElement"),PDFDict)?.get(N("Subtype"))?.toString();
 if(first?(label.decodeText()!=="Background"||element!=="/BG"):(label.decodeText()!=="Watermark"||element!=="/FG"))return null;
 const groups=doc.catalog.lookupMaybe(N("OCProperties"),PDFDict)?.lookupMaybe(N("OCGs"),PDFArray);
 if(!groups||!Array.from({length:groups.size()},(_,i)=>groups.get(i).toString()).includes(ocRef.toString()))return null;
 const box=page.getMediaBox(),crop=page.getCropBox();
 if(page.getRotation().angle!==0||box.x!==0||box.y!==0||JSON.stringify(box)!==JSON.stringify(crop))return null;
 const [l,bottom,r,t]=bbox,poly=[[l,bottom],[r,bottom],[r,t],[l,t]].map(([u,v])=>[a*u+c*v+x,b*u+d*v+y]);
 const xs=poly.map(p=>p[0]),ys=poly.map(p=>p[1]),cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2;
 // Preserve margins, page numbers and border stamps even if explicitly labelled.
 if(cx<box.width*.18||cx>box.width*.82||cy<box.height*.18||cy>box.height*.82||Math.max(...xs)-Math.min(...xs)<box.width*.12)return null;
 return {start,end,bounds:[poly],formRef:ref.toString(),layerRef:ocRef.toString(),angle:Math.atan2(b,a)*180/Math.PI,alpha,parts:1,position:first?"background":"foreground",text:"Tagged Form watermark"};
 }catch{return null;}
}
export function mixedFormPageEvidence(doc,page,streams){
 try{
  if(page.node.Annots()?.size()||!streams.length||streams.length>32)return null;
  let joined="",offsets=[];
  for(const [index,stream] of streams.entries()){
   const raw=decode(stream);if(!raw||joined.length+raw.length>1024*1024)return null;
   const part=new TextDecoder("latin1").decode(raw);if(joined&&part&&!/[\0\t\n\f\r ]$/.test(joined)&&! /^[\0\t\n\f\r ]/.test(part))return null;
   offsets.push({index,start:joined.length,end:joined.length+raw.length});joined+=part;
  }
  const hits=[...joined.matchAll(new RegExp(body,"g"))];if(!hits.length||hits.length>12)return null;
  const marked=new Set(),ranges=[],evidence=[];
  const blank=(a,b)=>/^\s*$/.test(joined.slice(a,b));
  let prefix=0;while(prefix<hits.length&&blank(prefix?hits[prefix-1].index+hits[prefix-1][0].length:0,hits[prefix].index))prefix++;
  let suffix=hits.length;while(suffix>prefix&&blank(hits[suffix-1].index+hits[suffix-1][0].length,suffix===hits.length?joined.length:hits[suffix].index))suffix--;
  const middleStart=prefix?hits[prefix-1].index+hits[prefix-1][0].length:0,middleEnd=suffix<hits.length?hits[suffix].index:joined.length;
  if(prefix!==suffix||blank(middleStart,middleEnd))return null; // require remaining ordinary content; no unclassified middle block
  for(let k=0;k<hits.length;k++){
   const m=hits[k],first=k<prefix;if(marked.has(m[0])||!topLevel(joined,m.index))return null;marked.add(m[0]);
   const slot=offsets.find(x=>m.index>=x.start&&m.index+m[0].length<=x.end);if(!slot)return null;
   const e=matchEvidence(doc,page,m,first);if(!e)return null;
   ranges.push({index:slot.index,start:e.start-slot.start,end:e.end-slot.start});evidence.push(e);
  }
  return {...evidence[0],ranges,bounds:evidence.flatMap(x=>x.bounds),formRefs:[...new Set(evidence.map(x=>x.formRef))],layerRefs:[...new Set(evidence.map(x=>x.layerRef))],parts:evidence.length,position:prefix&&suffix<hits.length?"both":prefix?"background":"foreground"};
 }catch{return null;}
}
export function mixedFormEvidence(doc,page,stream){return mixedFormPageEvidence(doc,page,[stream]);}
export function rewriteMixedForm(stream,e){
 let bytes=decode(stream);if(!bytes)throw Error("Invalid form stream");
 const ranges=(e.ranges||[e]).slice().sort((a,b)=>b.start-a.start);let boundary=bytes.length;
 for(const r of ranges){if(r.start<0||r.end<=r.start||r.end>boundary)throw Error("Invalid form range");const out=new Uint8Array(bytes.length-(r.end-r.start)+1);out.set(bytes.subarray(0,r.start));out[r.start]=32;out.set(bytes.subarray(r.end),r.start+1);bytes=out;boundary=r.start;}
 return bytes;
}
