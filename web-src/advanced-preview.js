import {getDocument} from "pdfjs-dist";
export async function renderAdvancedPreview(before,after,pageNumber,canvases,bounds){
 let regions=[];
 const tasks=[];
 try{
  for(const [bytes,canvas] of [[before,canvases[0]],[after,canvases[1]]]){
   const task=getDocument({data:Uint8Array.from(bytes),isEvalSupported:false,enableXfa:false,useSystemFonts:true,stopAtErrors:true});tasks.push(task);
   const d=await task.promise,p=await d.getPage(pageNumber);
   try{
    const v=p.getViewport({scale:1}),scale=Math.min(1.25,850/v.width,1000/v.height);
    const viewport=p.getViewport({scale});
    regions=bounds.map(poly=>{const points=poly.map(x=>viewport.convertToViewportPoint(...x));return [Math.min(...points.map(x=>x[0]))-6,Math.min(...points.map(x=>x[1]))-6,Math.max(...points.map(x=>x[0]))+6,Math.max(...points.map(x=>x[1]))+6];});
    canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
    await p.render({canvas,canvasContext:canvas.getContext("2d"),viewport}).promise;
   }finally{p.cleanup();}
  }
  const [a,b]=canvases;
  if(a.width!==b.width||a.height!==b.height)throw Error("Preview dimensions changed");
  const x=a.getContext("2d").getImageData(0,0,a.width,a.height).data,y=b.getContext("2d").getImageData(0,0,b.width,b.height).data;
  let changed=0;for(let i=0;i<x.length;i+=4)if(x[i]!==y[i]||x[i+1]!==y[i+1]||x[i+2]!==y[i+2]||x[i+3]!==y[i+3]){const px=(i/4)%a.width,py=Math.floor(i/4/a.width);if(!regions.some(r=>px>=r[0]&&px<=r[2]&&py>=r[1]&&py<=r[3]))throw Error('Pixel change outside candidate region; output refused.');changed++;}
  return changed;
 }finally{for(const task of tasks)await task.destroy().catch(()=>{});}
}
