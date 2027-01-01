// Untagged candidates: a deliberately small, auditable PDF operator subset.
// No automatic deletion. An isolated first or final stream and repeated visual evidence
// are required; mixed page content and unknown fonts are never edited.
import {PDFName,PDFDict} from "pdf-lib";
import {decode,tokens} from "./isolated-watermark.js";
const N=PDFName.of;
const LABELS=new Set(["DRAFT","TASLAK","SAMPLE","ORNEK"]);
const FONTS=new Set(["/Helvetica","/Helvetica-Bold","/Times-Roman","/Times-Bold","/Courier","/Courier-Bold"]);
function label(t,visualOnly){
 if(t?.t!=="str")return null;
 let s=t.v;
 if(s.startsWith("("))s=s.slice(1,-1);
 else if(s.startsWith("<")){let h=s.slice(1,-1).replace(/\s/g,"");if(h.length%2||h.length>(visualOnly?320:40))return null;s=String.fromCharCode(...h.match(/../g).map(x=>parseInt(x,16)));}
 if(visualOnly)return /^[A-Za-z0-9][A-Za-z0-9 ._:-]{2,159}$/.test(s)&&/[A-Za-z0-9]/.test(s)?s:null;
 return /^[A-Za-z]{4,12}$/.test(s)&&LABELS.has(s.toUpperCase())?s:null;
}
export function untaggedEvidence(page,stream,{visualOnly=false}={}){
 const data=decode(stream),a=data&&tokens(data);if(!a||a.length>80)return null;
 let i=0;const take=v=>a[i]?.v===v?(i++,true):false;
 const nums=n=>{const t=a.slice(i,i+n);if(t.length!==n||t.some(x=>x.t!=="num"))return null;i+=n;return t.map(x=>Number(x.v));};
 let gray=null,alpha=1,opacitySet=false;
 const paint=()=>{
  // One explicit gray color, optionally one simple transparency state.
  for(let j=0;j<2;j++){
   if(a[i]?.t==="name"&&a[i+1]?.v==="gs"&&!opacitySet){
    const res=page.node.Resources()?.lookupMaybe(N("ExtGState"),PDFDict);
    const d=res?.lookupMaybe(N(a[i].v.slice(1)),PDFDict);if(!d)return false;
    if(d.keys().some(k=>!["/Type","/ca","/CA"].includes(k.toString())))return false;
    if(d.has(N("Type"))&&d.get(N("Type")).toString()!=="/ExtGState")return false;
    const ca=d.get(N("ca"));if(!ca||typeof ca.asNumber!=="function")return false;
    alpha=ca.asNumber();if(!Number.isFinite(alpha)||alpha<(visualOnly?.08:.12)||alpha>(visualOnly?.65:.4))return false;
    if(d.has(N("CA"))&&(!d.get(N("CA")).asNumber||d.get(N("CA")).asNumber()!==alpha))return false;
    opacitySet=true;i+=2;continue;
   }
   if(gray===null&&a[i]?.t==="num"){
    if(a[i+1]?.v==="g"){gray=Number(a[i].v);i+=2;}
    else if(a[i+3]?.v==="rg"){const v=nums(3);if(!v||v.some(x=>x<0||x>1)||Math.max(...v)-Math.min(...v)>(visualOnly?.045:0)||!take("rg"))return false;gray=(v[0]+v[1]+v[2])/3;}
    else break;
    if(gray<0||gray>1)return false;continue;
   }
   break;
  }return true;
 };
 try{
  if(!take("q")||!paint()||!take("BT")||!paint())return null;
  const key=a[i++];if(key?.t!=="name")return null;
  const size=nums(1)?.[0];if(!size||size<(visualOnly?12:28)||size>(visualOnly?160:96)||!take("Tf")||!paint())return null;
  const fonts=page.node.Resources()?.lookupMaybe(N("Font"),PDFDict);
  const font=fonts?.lookupMaybe(N(key.v.slice(1)),PDFDict);
  const base=font?.get(N("BaseFont"))?.toString();
  if(!font||font.get(N("Subtype"))?.toString()!=="/Type1"||!FONTS.has(base))return null;
  if(font.keys().some(k=>!["/Type","/Subtype","/BaseFont","/Encoding","/Name"].includes(k.toString())))return null;
  if(font.has(N("Encoding"))&&!["/WinAnsiEncoding","/StandardEncoding"].includes(font.get(N("Encoding")).toString()))return null;
  const m=nums(6);if(!m||!take("Tm")||!paint())return null;
  const text=label(a[i++],visualOnly);if(!text||!take("Tj")||!take("ET")||!take("Q")||i!==a.length)return null;
  if(gray===null)return null;
  const apparentGray=1-alpha*(1-gray);
  if(visualOnly?(apparentGray<.58||apparentGray>.97):(!opacitySet&&(gray<.65||gray>.94)))return null;
  const [x,y,z,w,tx,ty]=m,angle=Math.atan2(y,x)*180/Math.PI;
  if(Math.abs(angle)<(visualOnly?12:20)||Math.abs(angle)>(visualOnly?80:70)||Math.abs(Math.hypot(x,y)-1)>.002||Math.abs(z+y)>.002||Math.abs(w-x)>.002)return null;
  const box=page.getMediaBox(),crop=page.getCropBox();
  if(page.getRotation().angle!==0||box.x!==0||box.y!==0||JSON.stringify(box)!==JSON.stringify(crop))return null;
  if(tx<box.width*(visualOnly?0:.1)||tx>box.width*(visualOnly?.9:.7)||ty<box.height*(visualOnly?.1:.25)||ty>box.height*(visualOnly?.9:.75))return null;
  // Match exact style/position/size on distinct equal-size pages. No fuzzy merge.
  const fingerprint=JSON.stringify([text,base,size,m,gray,alpha,box.width,box.height]);
  return {text,angle:Math.round(angle),size,gray,alpha,apparentGray,fingerprint};
 }catch{return null;}
}
