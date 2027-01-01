// Separate opt-in recognizer: one balanced independent text block.
// No arbitrary PDF operator rewriting; no guessing embedded font glyphs.
import {PDFName,PDFDict,PDFArray,PDFRawStream,PDFString,PDFHexString} from "pdf-lib";
import {decode,tokens} from "./isolated-watermark.js";
const N=PDFName.of;
const finite=(v)=>Number.isFinite(v)&&Math.abs(v)<=100000;
function bytesOf(t){
 if(t?.t!=="str")return null;
 const b=t.v[0]==="("?PDFString.of(t.v.slice(1,-1)).asBytes():PDFHexString.of(t.v.slice(1,-1).replace(/\s/g,"")).asBytes();
 return b.length&&b.length<=320?Array.from(b):null;
}
function fontEvidence(page,key){
 const font=page.node.Resources()?.lookupMaybe(N("Font"),PDFDict)?.lookupMaybe(N(key.slice(1)),PDFDict);
 if(!font)return null;
 const subtype=font.get(N("Subtype"))?.toString(),base=font.get(N("BaseFont"))?.toString();
 if(!base)return null;
 if(subtype==="/Type1"&&/^\/(?:Helvetica|Times|Courier)(?:[-A-Za-z]*)$/.test(base)){
  if(font.keys().some(k=>!["/Type","/Subtype","/BaseFont","/Encoding","/Name"].includes(k.toString())))return null;
  if(font.has(N("Encoding"))&&!["/WinAnsiEncoding","/StandardEncoding"].includes(font.get(N("Encoding")).toString()))return null;
  return {base,subtype,embedded:false};
 }
 if(!["/Type0","/TrueType"].includes(subtype))return null;
 const cmap=font.lookupMaybe(N("ToUnicode"),PDFRawStream);
 if(!(cmap instanceof PDFRawStream)||cmap.getContents().length>256*1024)return null;
 if(subtype==="/Type0"&&font.get(N("Encoding"))?.toString()!=="/Identity-H")return null;
 // PDF.js independently decodes these codes after a trial edit.
 return {base,subtype,embedded:true};
}
export function advancedEvidence(page,stream){
 try{
  const raw=decode(stream),a=raw&&tokens(raw,{arrays:true});
  if(!a||a.length>600)return null;
  let i=0;const take=v=>a[i]?.v===v?(i++,true):false;
  const nums=n=>{const t=a.slice(i,i+n);if(t.length!==n||t.some(x=>x.t!=="num"||!finite(Number(x.v))))return null;i+=n;return t.map(x=>Number(x.v));};
  let gray=null,alpha=1,opacity=false;
  const paint=()=>{
   for(let k=0;k<2;k++){
    if(!opacity&&a[i]?.t==="name"&&a[i+1]?.v==="gs"){
     const d=page.node.Resources()?.lookupMaybe(N("ExtGState"),PDFDict)?.lookupMaybe(N(a[i].v.slice(1)),PDFDict);
     if(!d||d.keys().some(x=>!["/Type","/ca","/CA"].includes(x.toString())))return false;
     if(d.has(N("Type"))&&d.get(N("Type")).toString()!=="/ExtGState")return false;
     alpha=d.get(N("ca"))?.asNumber?.();if(!finite(alpha)||alpha<.08||alpha>.65)return false;
     if(d.has(N("CA"))&&d.get(N("CA"))?.asNumber?.()!==alpha)return false;
     opacity=true;i+=2;continue;
    }
    if(gray===null&&a[i]?.t==="num"){
     let v;if(a[i+1]?.v==="g"){v=nums(1);i++;}else if(a[i+3]?.v==="rg"){v=nums(3);i++;}else break;
     if(!v||v.some(x=>x<0||x>1)||Math.max(...v)-Math.min(...v)>.045)return false;
     gray=v.reduce((x,y)=>x+y,0)/v.length;continue;
    }
    break;
   }return true;
  };
  if(!take("q")||!paint()||!take("BT")||!paint())return null;
  const key=a[i++];if(key?.t!=="name")return null;
  const size=nums(1)?.[0];if(!size||size<12||size>160||!take("Tf")||!paint())return null;
  const font=fontEvidence(page,key.v);if(!font)return null;
  const m=nums(6);if(!m||!take("Tm")||!paint())return null;
  let codes=[],parts=0,operators=0;
  const append=t=>{const b=bytesOf(t);if(!b||codes.length+b.length>320)return false;codes.push(...b);parts++;return true;};
  while(a[i]&&a[i].v!=="ET"){
   if(a[i].t==="str"){if(!append(a[i++])||!take("Tj"))return null;}
   else if(take("[")){
    let n=0,hasText=false;
    while(a[i]&&a[i].v!=="]"){
     const t=a[i++];if(t.t==="str"){if(!append(t))return null;hasText=true;}
     else if(t.t!=="num"||Math.abs(Number(t.v))>1000)return null;
     if(++n>160)return null;
    }
    if(!hasText||!take("]")||!take("TJ"))return null;
   }else return null;
   if(++operators>40)return null;
  }
  if(!parts||codes.length<3||!take("ET")||!take("Q")||i!==a.length||gray===null)return null;
  const apparentGray=1-alpha*(1-gray);if(apparentGray<.58||apparentGray>.97)return null;
  const [x,y,z,w,tx,ty]=m,angle=Math.atan2(y,x)*180/Math.PI;
  if(Math.abs(angle)<12||Math.abs(angle)>80||Math.abs(Math.hypot(x,y)-1)>.002||Math.abs(z+y)>.002||Math.abs(w-x)>.002)return null;
  const box=page.getMediaBox(),crop=page.getCropBox();
  if(page.getRotation().angle!==0||box.x!==0||box.y!==0||JSON.stringify(box)!==JSON.stringify(crop))return null;
  if(tx<0||tx>box.width*.9||ty<box.height*.1||ty>box.height*.9)return null;
  const text=font.embedded?"[PDF font codes]":String.fromCharCode(...codes);
  if(!font.embedded&&!/^[\x20-\x7e\xa0-\xff]{3,160}$/.test(text))return null;
  const fingerprint=JSON.stringify([codes,font.base,font.subtype,size,m.slice(0,4),gray,alpha,box.width,box.height]);
  return {text,angle,size,gray,alpha,apparentGray,tx,ty,width:box.width,height:box.height,parts,operators,embedded:font.embedded,fingerprint};
 }catch{return null;}
}
