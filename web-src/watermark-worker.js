import {inspectWatermarkAnalysis,removeWatermarks} from "./watermark-removal.js";
let reply=null;
self.onmessage=async({data:m})=>{
 if(m.type==="verified"){if(reply){const r=reply;reply=null;m.error?r.reject(Error(m.error)):r.resolve(m.value);}return;}
 if(m.type!=="run")return;
 try{
  const bytes=new Uint8Array(await m.file.arrayBuffer());
  const progress=(phase,n,total)=>self.postMessage({type:"progress",phase,n,total});
  let transferred=false;
  if(m.operation==="inspect"){
   const value=await inspectWatermarkAnalysis(bytes,{progress,maxPages:1000});self.postMessage({type:"done",value});return;
  }
  if(m.operation!=="remove")throw Error("Unknown operation");
  const result=await removeWatermarks(bytes,m.selected,{...m.options,progress,verifyAdvanced:(_source,output,candidates)=>new Promise((resolve,reject)=>{
   reply={resolve,reject};const owned=output.byteOffset===0&&output.byteLength===output.buffer.byteLength?output:output.slice();
   transferred=true;self.postMessage({type:"verify",output:owned,candidates},[owned.buffer]);
  })});
  if(transferred)self.postMessage({type:"done",value:{removed:result.removed,verification:result.verification}});
  else self.postMessage({type:"done",value:result},[result.bytes.buffer]);
 }catch(e){self.postMessage({type:"error",message:e?.message||String(e)});}
};
