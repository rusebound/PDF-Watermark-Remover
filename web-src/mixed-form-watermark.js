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
 let i=0,q=0,mc=0,bt=0,stack=[],count=0;
 const ws=c=>c!==undefined&&/[\0\t\n\f\r ]/.test(c);
 const delim=c=>c===undefined||ws(c)||/[()[\]<>/%{}]/.test(c);
 while(i<s.length){
  if(++count>180000)return false;
  if(ws(s[i])){i++;continue;}
  if(i===at)return !stack.length&&!q&&!mc&&!bt;
  if(i>at)return false;
  const c=s[i];
  if(c==="%"){while(i<s.length&&!/[\r\n]/.test(s[i]))i++;continue;}
  if(c==="("){let depth=1;i++;while(i<s.length&&depth){const x=s[i++];if(x==="\\"){if(i>=s.length)return false;i++;}else if(x==="(")depth++;else if(x===")")depth--;}if(depth)return false;continue;}
  if(s.slice(i,i+2)==="<<"){stack.push(">>");i+=2;continue;}
  if(s.slice(i,i+2)===">>"){if(stack.pop()!==">>")return false;i+=2;continue;}
  if(c==="<"){const j=s.indexOf(">",i+1);if(j<0||!/^[0-9a-f\s]*$/i.test(s.slice(i+1,j)))return false;i=j+1;continue;}
  if(c==="["){stack.push("]");i++;continue;}
  if(c==="]"){if(stack.pop()!=="]")return false;i++;continue;}
  if(c==="/"){i++;while(!delim(s[i]))i++;continue;}
  if(delim(c))return false;
  let j=i;while(!delim(s[i]))i++;const v=s.slice(j,i);
  if(stack.length)continue;
  if(v==="BI"||v==="ID"||v==="EI")return false;
  if(v==="q")q++;else if(v==="Q")q--;else if(v==="BDC"||v==="BMC")mc++;else if(v==="EMC")mc--;
  else if(v==="BT")bt++;else if(v==="ET")bt--;
  if(q<0||mc<0||bt<0||bt>1||q>100||mc>100)return false;
 }
 return false;
}
function arr(o,n){if(!(o instanceof PDFArray)||o.size()!==n)return null;const a=Array.from({length:n},(_,i)=>o.get(i)?.asNumber?.());return a.every(safeNum)?a:null;}
export function mixedFormEvidence(doc,page,stream){
 try{
 const raw=decode(stream);if(!raw||page.node.Annots()?.size())return null;
 const s=new TextDecoder("latin1").decode(raw);
 const matches=[...s.matchAll(new RegExp(body,"g"))];if(matches.length!==1)return null;
 const m=matches[0],start=m.index,end=start+m[0].length;
 const first=/^\s*$/.test(s.slice(0,start)),last=/^\s*$/.test(s.slice(end));
 if(first===last||!topLevel(s,start))return null;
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
export function rewriteMixedForm(stream,e){
 const bytes=decode(stream);if(!bytes||e.start<0||e.end<=e.start||e.end>bytes.length)throw Error("Invalid form range");
 const out=new Uint8Array(bytes.length-(e.end-e.start)+1);out.set(bytes.subarray(0,e.start));out[e.start]=32;out.set(bytes.subarray(e.end),e.start+1);return out;
}
