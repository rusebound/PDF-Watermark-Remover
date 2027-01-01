// Independent PDF.js text extraction and overlap gate. No PDF.js glyph IDs
// are inferred from the low-level parser. Any ambiguity refuses the output.
const fail=()=>{throw new Error("Independent text/overlap check failed; no PDF exported.");};
const round=n=>Math.round(n*10000)/10000;
const angle=m=>Math.atan2(m[1],m[0])*180/Math.PI;
function read(content){
 const out=[];
 for(const t of content.items){
  if(typeof t.str!=="string"||!t.str.trim())continue;
  if(!t.transform||t.transform.length!==6||!t.transform.every(Number.isFinite)||!Number.isFinite(t.width)||!Number.isFinite(t.height)||t.width<0||t.height<0)fail();
  const style=content.styles[t.fontName]||{};
  const key=JSON.stringify([t.str,t.dir,t.transform.map(round),round(t.width),round(t.height),style.fontFamily,style.ascent,style.descent,style.vertical]);
  out.push({...t,style,key});
  if(out.length>100000)fail();
 }return out;
}
function quad(t){
 const [a,b,c,d,x,y]=t.transform, l=Math.hypot(a,b),h=Math.hypot(c,d);
 if(l<=0||h<=0||t.width<=0||t.style.vertical)return null;
 const ux=a/l,uy=b/l,vx=c/h,vy=d/h;
 const asc=Number.isFinite(t.style.ascent)?t.style.ascent:.85;
 const desc=Number.isFinite(t.style.descent)?t.style.descent:-.2;
 if(asc<=desc||asc>2||desc< -1)return null;
 const p=(u,v)=>[x+ux*u+vx*v,y+uy*u+vy*v];
 return [p(0,h*desc),p(t.width,h*desc),p(t.width,h*asc),p(0,h*asc)];
}
function overlap(a,b){
 if(!a||!b)return false;
 for(const q of [a,b])for(let i=0;i<2;i++){
  const dx=q[i+1][0]-q[i][0],dy=q[i+1][1]-q[i][1],len=Math.hypot(dx,dy);
  if(!len)return false;
  const proj=v=>v.map(p=>(-dy*p[0]+dx*p[1])/len);
  const x=proj(a),y=proj(b);
  if(Math.min(Math.max(...x),Math.max(...y))-Math.max(Math.min(...x),Math.min(...y))<.5)return false;
 }return true;
}
function compare(before,after,c){
 // All retained items must occur in exactly their prior order, at the same
 // positions, with the same text, widths and font style.
 let j=0;const removed=[];
 for(const t of before){if(after[j]?.key===t.key)j++;else removed.push(t);}
 if(j!==after.length)fail();
 if(!c){if(removed.length)fail();return null;}
 if(c.kind==="mixed-form"){
  if(removed.length>100||removed.some(t=>after.some(a=>a.key===t.key)))fail();
  const regions=c.bounds.map(poly=>{const xs=poly.map(p=>p[0]),ys=poly.map(p=>p[1]);return [Math.min(...xs)-8,Math.min(...ys)-8,Math.max(...xs)+8,Math.max(...ys)+8];});
  for(const t of removed){const q=quad(t);if(!q||!regions.some(r=>q.every(([x,y])=>x>=r[0]&&x<=r[2]&&y>=r[1]&&y<=r[3])))fail();}
  return {page:c.page,text:removed.map(t=>t.str).join(" ")||"Tagged Form watermark",removedItems:removed.length,retainedItems:after.length,bounds:c.bounds};
 }
 if(c.kind==="mixed-outline"){
  if(removed.length||before.length!==after.length)fail();
  const horizontal=after.filter(t=>Math.abs(angle(t.transform))<=5).map(quad).filter(Boolean);
  if(!c.bounds.some(q=>horizontal.some(h=>overlap(q,h))))fail();
  return {page:c.page,text:"Vector outlines (no text removed)",removedItems:0,retainedItems:after.length,bounds:c.bounds};
 }
 if(!removed.length||removed.length>100)fail();
 const retained=new Set(after.map(t=>t.key));
 if(removed.some(t=>retained.has(t.key)))fail(); // indistinguishable duplicate
 const rad=c.angle*Math.PI/180,ux=Math.cos(rad),uy=Math.sin(rad);
 const first=removed[0],origin=first.transform;
 if(Math.hypot(origin[4]-c.tx,origin[5]-c.ty)>2)fail();
 for(const t of removed){
  const [a,b,x,y,tx,ty]=t.transform;
  if(t.dir!=="ltr"||Math.abs(angle(t.transform)-c.angle)>1||
     Math.abs(Math.hypot(a,b)-c.size)>Math.max(.5,c.size*.02)||
     Math.abs((tx-c.tx)*(-uy)+(ty-c.ty)*ux)>2||
     (tx-c.tx)*ux+(ty-c.ty)*uy< -1||!quad(t))fail();
 }
 const text=removed.map(t=>t.str).join("").normalize("NFC").replace(/\s+/g,"");
 if(text.length>320||(text.match(/[\p{L}\p{N}]/gu)||[]).length<3||/[\uFFFD\u0000-\u001f]/.test(text))fail();
 if(!c.embedded){
  // ASCII identity is known. For non-ASCII simple-font bytes, the decoded
  // value is displayed for user review, not guessed from raw character codes.
  if(/^[\x20-\x7e]+$/.test(c.text)&&text!==c.text.replace(/\s+/g,""))fail();
 }
 const horizontal=after.filter(t=>Math.abs(angle(t.transform))<=5).map(quad).filter(Boolean);
 const bounds=removed.map(quad);
 if(!bounds.some(q=>horizontal.some(h=>overlap(q,h))))fail();
 return {page:c.page,text:removed.map(t=>t.str).join(" "),removedItems:removed.length,retainedItems:after.length,bounds};
}
export async function verifyAdvancedText(getDocument,beforeBytes,afterBytes,candidates,{signal,progress=()=>{},takeSource=false}={}){
 if(!candidates.length||candidates.length>1000)fail();
 const a=new Map(candidates.map(x=>[x.page,x]));
 if(a.size!==candidates.length)fail();
 const docs=[];const tasks=[];const abort=()=>{for(const t of tasks)t.destroy().catch(()=>{});};
 signal?.throwIfAborted();signal?.addEventListener("abort",abort,{once:true});
 try{
  for(const [i,bytes] of [beforeBytes,afterBytes].entries()){
   signal?.throwIfAborted();const t=getDocument({data:i===0&&takeSource?bytes:Uint8Array.from(bytes),isEvalSupported:false,enableXfa:false,useSystemFonts:true,stopAtErrors:true});tasks.push(t);docs.push(await t.promise);
  }
  const [source,result]=docs;
  if(source.numPages!==result.numPages||source.numPages>1000)fail();
  const evidence=[],groups=new Map();
  for(let n=1;n<=source.numPages;n++){
   signal?.throwIfAborted();progress(n-1,source.numPages);const p=await source.getPage(n),q=await result.getPage(n);
   try{
    if(JSON.stringify(p.view)!==JSON.stringify(q.view)||p.rotate!==q.rotate)fail();
    const before=read(await p.getTextContent()),after=read(await q.getTextContent());
    const c=a.get(n),v=compare(before,after,c);
    if(v){const text=v.text.normalize("NFC").replace(/\s+/g,""),prior=groups.get(c.fingerprint);if(prior!==undefined&&prior!==text)fail();groups.set(c.fingerprint,text);evidence.push(v);}
   }finally{p.cleanup();q.cleanup();}
  }
  signal?.throwIfAborted();progress(source.numPages,source.numPages);if(evidence.length!==candidates.length)fail();
  return {verified:true,pagesChecked:source.numPages,evidence};
 }finally{signal?.removeEventListener("abort",abort);for(const t of tasks)await t.destroy().catch(()=>{});}
}
