import {getDocument} from "pdfjs-dist";
import {verifyAdvancedText} from "./advanced-verification.js";
export function runCore(file,operation,{selected=[],options={},signal,progress=()=>{}}={}){
 return new Promise((resolve,reject)=>{
  if(signal?.aborted){reject(new DOMException("Cancelled","AbortError"));return;}
  const worker=new Worker(new URL("./watermark.worker.js?v=12",import.meta.url),{type:"module"});
  let settled=false,output=null,checking=null;
  const finish=(error,value)=>{if(settled)return;settled=true;worker.terminate();signal?.removeEventListener("abort",cancel);if(error)reject(error);else resolve(value);};
  const cancel=()=>finish(new DOMException("Cancelled","AbortError"));
  signal?.addEventListener("abort",cancel,{once:true});
  worker.onerror=e=>finish(Error(e.message||"Worker error"));
  worker.onmessageerror=()=>finish(Error("Worker message error"));
  worker.onmessage=async({data:m})=>{
   if(settled)return;
   if(m.type==="progress"){progress(m.phase,m.n,m.total);return;}
   if(m.type==="error"){finish(Error(m.message));return;}
   if(m.type==="done"){finish(null,output?{...m.value,bytes:output}:m.value);return;}
   if(m.type==="verify"){
    if(checking){finish(Error("Duplicate verification request"));return;}
    output=m.output;
    checking=(async()=>{try{
     const source=new Uint8Array(await file.arrayBuffer());if(signal?.aborted||settled)return;
     const value=await verifyAdvancedText(getDocument,source,output,m.candidates,{signal,takeSource:true,progress:(n,total)=>progress("text",n,total)});
     if(!settled)worker.postMessage({type:"verified",value});
    }catch(e){if(!settled)worker.postMessage({type:"verified",error:e?.message||String(e)});}})();
   }
  };
  worker.postMessage({type:"run",operation,file,selected,options});
 });
}
