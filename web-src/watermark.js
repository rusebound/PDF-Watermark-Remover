import {runCore} from "./watermark-client.js";
import {createAdvancedPreviewSession} from "./advanced-preview.js";
import {mount,element,setMessage,setProgress,downloadFile,safeStem} from "./common.js";
const app=mount({tool:"PDF-Watermark-Remover",title:"PDF Filigran Kaldırma",subtitle:"PDF seçin, filigranları tek düğmeyle kaldırın.",description:"Tespit, kaldırma ve doğrulama otomatik yapılır. Yeni PDF doğrudan indirilir.",accept:".pdf",maxBytes:209715200,limit:"200 MiB · Sayfa sınırı yok",action:"Filigranları kaldır",features:["Metin, vektörel yazı ve uygun Form filigranları.","Otomatik tespit ve kaldırma.","200 MiB dosya sınırı; sabit sayfa sınırı yok.","İptal edilebilir işlem; otomatik bütünlük kontrolü.","Asıl dosya korunur; yeni PDF indirilir."]});
element("extra").innerHTML='<p class="note">Bu düğmeyi yalnızca düzenleme yetkiniz olan belgelerde kullanın. Desteklenmeyen yapılar korunur; sonucu kontrol edin.</p><button id="cancel-operation" type="button" class="secondary" hidden>İptal et</button>';
let controller=null;
const cancel=element("cancel-operation");
cancel.addEventListener("click",()=>controller?.abort());
app.onReset=()=>{element("report").textContent="";setProgress(0);};
function progressFor(from,to){
 const labels={scan:"Filigranlar tespit ediliyor",edit:"Filigranlar kaldırılıyor",save:"PDF hazırlanıyor",check:"Belge kontrol ediliyor",text:"Metin doğrulanıyor"};
 const ranges={scan:[0,.3],edit:[.3,.5],save:[.5,.6],check:[.6,.8],text:[.8,1]};
 let last=from;
 return (phase,n,total)=>{const [a,b]=ranges[phase]||[0,1];last=Math.max(last,from+(to-from)*(a+(b-a)*n/Math.max(1,total)));setProgress(last);setMessage((labels[phase]||"İşleniyor")+"…");};
}
async function verifyPixels(file,result,signal,from,to){
 if(!result.verification)return;
 const ev=result.verification.evidence;
 const source=new Uint8Array(await file.arrayBuffer());
 signal.throwIfAborted();
 const session=await createAdvancedPreviewSession(source,result.bytes,signal,{takeSource:true});
 const canvases=[document.createElement("canvas"),document.createElement("canvas")];
 try{
  for(let i=0;i<ev.length;i++){
   signal.throwIfAborted();
   const e=ev[i],changed=await session.render(e.page,canvases,e.bounds,signal);
   if(!changed)throw Error("Görsel değişiklik doğrulanamadı; PDF indirilmedi.");
   setProgress(from+(to-from)*(i+1)/ev.length);
   if(i%8===0||i===ev.length-1)setMessage("Görsel doğrulama "+(i+1)+"/"+ev.length+"…");
  }
 }finally{await session.destroy();for(const c of canvases){c.width=0;c.height=0;}}
}
app.run=async file=>{
 controller=new AbortController();const signal=controller.signal;cancel.hidden=false;setProgress(0);element("report").textContent="";
 try{
  const header=new Uint8Array(await file.slice(0,8).arrayBuffer());signal.throwIfAborted();
  if(String.fromCharCode(...header).slice(0,5)!=="%PDF-")throw Error("Geçerli bir PDF dosyası seçin.");
  let analysis=await runCore(file,"inspect",{signal,progress:progressFor(0,20)});
  signal.throwIfAborted();
  if(!analysis.removable.length&&!analysis.advanced.length){setProgress(100);setMessage("Güvenle kaldırılabilecek filigran bulunamadı. PDF değiştirilmedi.","ok");return;}
  let current=file,result=null,count=0;
  const options={confirmUntagged:true,confirmVector:true,confirmAdvanced:true};
  if(analysis.advanced.length){
   result=await runCore(current,"remove",{selected:analysis.advanced,options,signal,progress:progressFor(20,60)});
   signal.throwIfAborted();
   await verifyPixels(current,result,signal,60,analysis.removable.length?80:99);
   count+=result.removed;
   if(analysis.removable.length){
    current=new File([result.bytes],file.name,{type:"application/pdf"});
    result=null;
    analysis=await runCore(current,"inspect",{signal,progress:progressFor(80,85)});
    if(!analysis.removable.length)throw Error("Kalan filigranlar doğrulanamadı; PDF indirilmedi.");
   }else analysis={removable:[]};
  }
  if(analysis.removable.length){
   result=await runCore(current,"remove",{selected:analysis.removable,options,signal,progress:progressFor(count?85:20,99)});
   signal.throwIfAborted();count+=result.removed;
  }
  if(!result?.bytes||!count)throw Error("Doğrulanmış çıktı oluşturulamadı.");
  signal.throwIfAborted();
  downloadFile(new Blob([result.bytes],{type:"application/pdf"}),safeStem(file.name)+"-filigran-temizlendi.pdf");
  setProgress(100);setMessage(count+" filigran adayı kaldırıldı. Yeni PDF indirildi.","ok");
 }catch(e){setProgress(0);setMessage(signal.aborted?"İşlem iptal edildi. PDF indirilmedi.":(e.message||"İşlem başarısız. PDF indirilmedi."),signal.aborted?"ok":"error");}
 finally{controller=null;cancel.hidden=true;}
};
