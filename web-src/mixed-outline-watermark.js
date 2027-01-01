// Recognize a repeated, diagonal, translucent outline block at the start
// of a mixed page stream. Preserve the artifact wrapper, paint state and suffix.
import {PDFName,PDFDict} from "pdf-lib";
import {decode} from "./isolated-watermark.js";
const N=PDFName.of;
export function mixedOutlineEvidence(page,stream){
 try{
 const bytes=decode(stream);if(!bytes)return null;
 // ASCII prefix only. Latin1 decoding gives one character per original byte.
 const s=new TextDecoder("latin1").decode(bytes);
 const h=/^\s*\/Artifact\s*<<\s*\/Attached\s*\[\s*\/Top\s*\]\s*\/Type\s*\/Pagination\s*\/Subtype\s*\/Header\s*>>\s*BDC\s*\/([A-Za-z0-9_.-]+)\s+gs\s+([0-9.]+)\s+g\s+/.exec(s);
 if(!h)return null;
 const gray=Number(h[2]);if(!Number.isFinite(gray)||gray<.55||gray>.92)return null;
 const gs=page.node.Resources()?.lookupMaybe(N("ExtGState"),PDFDict)?.lookupMaybe(N(h[1]),PDFDict);
 if(!gs||gs.keys().some(k=>!["/Type","/BM","/ca"].includes(k.toString()))||gs.get(N("Type"))?.toString()!=="/ExtGState"||gs.get(N("BM"))?.toString()!=="/Normal")return null;
 const alpha=gs.get(N("ca"))?.asNumber?.();if(!Number.isFinite(alpha)||alpha<.15||alpha>.65)return null;
 const box=page.getMediaBox(),crop=page.getCropBox();
 if(page.getRotation().angle!==0||box.x!==0||box.y!==0||JSON.stringify(box)!==JSON.stringify(crop))return null;
 let pos=h[0].length, end=pos, start=pos, args=[],points=[],regions=[],open=false,closed=false,curves=0,totalCurves=0;
 const token=/\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)|f\*|[mclh])(?=\s|$)/y;
 while(pos<s.length){
  token.lastIndex=pos;const t=token.exec(s);if(!t)break;pos=token.lastIndex;
  const v=t[1];
  if(/^[+\-.\d]/.test(v)){const n=Number(v);if(!Number.isFinite(n)||Math.abs(n)>100000||args.length>=6)return null;args.push(n);continue;}
  if(v==="m"){if(args.length!==2||open)return null;open=true;closed=false;}
  else if(v==="c"){if(!open||args.length!==6)return null;curves++;}
  else if(v==="l"){if(!open||args.length!==2)return null;}
  else if(v==="h"){if(!open||args.length)return null;open=false;closed=true;}
  else if(v==="f*"){
   if(open||!closed||args.length||curves<2||points.length<6)return null;
   const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
   const r=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
   if(r[0]<0||r[1]<0||r[2]>box.width||r[3]>box.height||r[2]-r[0]<3||r[3]-r[1]<3||r[2]-r[0]>box.width*.3||r[3]-r[1]>box.height*.25)return null;
   regions.push(r);totalCurves+=curves;end=pos;points=[];curves=0;closed=false;
   if(regions.length>80)return null;
  }
  for(let i=0;i<args.length;i+=2)points.push([args[i],args[i+1]]);
  args=[];
 }
 if(open||closed||args.length||points.length||regions.length<6||totalCurves<30||! /^\s*q\s/.test(s.slice(end)))return null;
 const minX=Math.min(...regions.map(r=>r[0])),maxX=Math.max(...regions.map(r=>r[2])),minY=Math.min(...regions.map(r=>r[1])),maxY=Math.max(...regions.map(r=>r[3]));
 if(maxX-minX<box.width*.4||maxY-minY<box.height*.25||minX>box.width*.35||maxX<box.width*.65||minY>box.height*.4||maxY<box.height*.6)return null;
 const centers=regions.map(r=>[(r[0]+r[2])/2,(r[1]+r[3])/2]);
 const mx=centers.reduce((a,p)=>a+p[0],0)/centers.length,my=centers.reduce((a,p)=>a+p[1],0)/centers.length;
 let xx=0,yy=0,xy=0;for(const [x,y] of centers){xx+=(x-mx)**2;yy+=(y-my)**2;xy+=(x-mx)*(y-my);}
 const ang=.5*Math.atan2(2*xy,xx-yy),deg=ang*180/Math.PI;
 const lambda1=(xx+yy+Math.hypot(xx-yy,2*xy))/2,lambda2=(xx+yy-Math.hypot(xx-yy,2*xy))/2;
 if(Math.abs(deg)<20||Math.abs(deg)>70||lambda1<=0||lambda2/lambda1>.025)return null;
 // Retain bytes outside the complete path+paint block, including gs/g.
 const bounds=regions.map(([x,y,X,Y])=>[[x,y],[X,y],[X,Y],[x,Y]]);
 const fingerprint=JSON.stringify([s.slice(start,end),gray,alpha,box.width,box.height]);
 return {start,end,bounds,gray,alpha,angle:deg,parts:regions.length,fingerprint};
 }catch{return null;}
}
export function rewriteMixedOutline(stream,e){
 const bytes=decode(stream);if(!bytes||e.start<0||e.end<=e.start||e.end>bytes.length)throw Error("Invalid outline range");
 const result=new Uint8Array(bytes.length-(e.end-e.start)+2);
 result.set(bytes.subarray(0,e.start));result.set([110,10],e.start); // n, newline
 result.set(bytes.subarray(e.end),e.start+2);return result;
}
