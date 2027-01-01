import {getDocument} from "pdfjs-dist";
export async function createAdvancedPreviewSession(before,after,signal,{takeSource=false}={}){
 const tasks=[],docs=[];let closed=false;
 const destroy=async()=>{if(closed)return;closed=true;await Promise.all(tasks.map(t=>t.destroy().catch(()=>{})));};
 const abort=()=>{void destroy();};signal?.throwIfAborted();signal?.addEventListener("abort",abort,{once:true});
 try{
  for(const [i,bytes] of [before,after].entries()){
   signal?.throwIfAborted();const task=getDocument({data:i===0&&takeSource?bytes:Uint8Array.from(bytes),isEvalSupported:false,enableXfa:false,useSystemFonts:true,stopAtErrors:true});
   tasks.push(task);docs.push(await task.promise);
  }
  signal?.throwIfAborted();
 }catch(e){await destroy();throw e;}finally{signal?.removeEventListener("abort",abort);}
 return {destroy,async render(pageNumber,canvases,bounds,signal){
  if(closed)throw Error("Preview closed");signal?.throwIfAborted();signal?.addEventListener("abort",abort,{once:true});
  let regions=[];
  try{
   for(const [i,canvas] of canvases.entries()){
    signal?.throwIfAborted();const p=await docs[i].getPage(pageNumber);
    try{
     const v=p.getViewport({scale:1}),scale=Math.min(1.25,850/v.width,1000/v.height),viewport=p.getViewport({scale});
     regions=bounds.map(poly=>{const points=poly.map(x=>viewport.convertToViewportPoint(...x));return [Math.min(...points.map(x=>x[0]))-6,Math.min(...points.map(x=>x[1]))-6,Math.max(...points.map(x=>x[0]))+6,Math.max(...points.map(x=>x[1]))+6];});
     canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
     await p.render({canvas,canvasContext:canvas.getContext("2d"),viewport}).promise;
    }finally{p.cleanup();}
   }
   signal?.throwIfAborted();const [a,b]=canvases;
   if(a.width!==b.width||a.height!==b.height)throw Error("Preview dimensions changed");
   const x=a.getContext("2d").getImageData(0,0,a.width,a.height).data,y=b.getContext("2d").getImageData(0,0,b.width,b.height).data;
   let changed=0;for(let i=0;i<x.length;i+=4)if(x[i]!==y[i]||x[i+1]!==y[i+1]||x[i+2]!==y[i+2]||x[i+3]!==y[i+3]){const px=(i/4)%a.width,py=Math.floor(i/4/a.width);if(!regions.some(r=>px>=r[0]&&px<=r[2]&&py>=r[1]&&py<=r[3]))throw Error("Pixel change outside candidate region; output refused.");changed++;}
   return changed;
  }finally{signal?.removeEventListener("abort",abort);}
 }};
}
export async function renderAdvancedPreview(before,after,pageNumber,canvases,bounds,signal){
 const session=await createAdvancedPreviewSession(before,after,signal);
 try{return await session.render(pageNumber,canvases,bounds,signal);}finally{await session.destroy();}
}
