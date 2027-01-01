import {runCore} from "./watermark-client.js";
import {createAdvancedPreviewSession} from "./advanced-preview.js";
import {mount,element,setMessage,setProgress,openPdf,downloadFile,safeStem} from "./common.js";
const app=mount({tool:"PDF-Watermark-Remover",title:"PDF Filigran Kaldırma — Önizleme",subtitle:"Adayları inceleyin ve desteklenen filigran açıklamalarını kaldırın.",description:"PDF içinde açıkça filigran olarak işaretlenen açıklamalar ve desteklenen bağımsız metin ve vektör akışları kaldırılabilir. Diğer metin adayları yalnızca raporlanır.",accept:".pdf",maxBytes:104857600,limit:"100 MiB / 1.000 sayfa",action:"Filigranları incele",features:["Metin, vektörel yazı ve uygun Form filigranları.","Bir sayfada birden fazla desteklenen filigran.","100 MiB ve 1.000 sayfaya kadar yerel işlem.","İptal edilebilir tarama ve toplu görsel doğrulama.","Ayrı PDF çıktısı; kaynak dosya korunur."]});
element("extra").innerHTML='<p class="note">Yalnızca düzenleme yetkiniz olan belgelerde kullanın. Etiketsiz adaylar yalnızca güçlü yapısal kanıt ve ayrı onayla kaldırılır. Açık etiketli bağımsız vektörler ve uygun filigran katmanları ayrı onayla kaldırılabilir. Bazı Form tabanlı görseller desteklenir; taranmış görüntüyle bütünleşmiş filigranlar desteklenmez. İmzalı belgeler düzenlenmez. Çıktıda erişilmeyen eski nesneler kalabilir; bu işlem güvenli veri silme değildir.</p><button id="cancel-operation" type="button" class="secondary" hidden>İşlemi iptal et</button><div id="watermarks"></div><label><input id="authorized" type="checkbox"> Belgeyi düzenleme yetkim var.</label><div id="untagged-consent" hidden><label><input id="confirm-untagged" type="checkbox"> Etiketsiz adayları inceledim; asıl belge metni olmadıklarını onaylıyorum.</label></div><div id="vector-consent" hidden><label><input id="confirm-vector" type="checkbox"> Vektör adaylarını inceledim; asıl belge çizimi olmadıklarını onaylıyorum.</label></div><div id="advanced-consent" hidden><label><input id="confirm-advanced" type="checkbox"> Gelişmiş metin veya vektörel yazı adaylarını inceledim ve deneme kaldırmasını onaylıyorum.</label><p>Asıl metin ve çakışma kontrolü başarısız olursa çıktı verilmez. Diğer aday türleriyle ayrı işlem yapın.</p></div><div id="advanced-preview" hidden><p id="advanced-evidence"></p><label>Önizleme sayfası <select id="advanced-page"></select></label><div class="preview-grid"><div>Önce<canvas id="advanced-before"></canvas></div><div>Sonra<canvas id="advanced-after"></canvas></div></div><button id="verify-all-pages" type="button" class="secondary">Tüm seçili sayfaları görsel doğrula</button><button id="advanced-download" type="button" disabled>Önizlemeyi onayla ve PDF indir</button></div><div class="actions"><button id="remove" type="button" class="secondary" disabled>Seçilen filigranları kaldır ve PDF indir</button><button id="csv" type="button" class="secondary" disabled>İnceleme raporunu indir (CSV)</button></div>';
let lines=[],removable=[],analyzedFile=null,pending=null,controller=null;
const begin=()=>{controller=new AbortController();element("cancel-operation").hidden=false;return controller.signal;};
const end=()=>{controller=null;element("cancel-operation").hidden=true;};
const stopped=()=>setMessage("İşlem iptal edildi. PDF indirilmedi.","ok");
element("cancel-operation").addEventListener("click",()=>controller?.abort());
const progress=(phase,n,total)=>{const bands={scan:[35,55,"Yapısal tarama"],edit:[55,70,"Kaldırma"],save:[70,75,"PDF kaydı"],check:[75,85,"Bütünlük kontrolü"],text:[85,99,"Metin doğrulama"]};const [a,b,label]=bands[phase]||[0,99,phase];setProgress(a+(b-a)*n/Math.max(1,total));setMessage(label+" "+n+"/"+total);};
function clearPreview(){const old=pending;pending=null;if(old?.session)void old.session.destroy();element("advanced-preview").hidden=true;element("advanced-download").disabled=true;element("advanced-page").replaceChildren();for(const id of ["advanced-before","advanced-after"]){element(id).width=0;element(id).height=0;}}
const chosen=()=>[...element("watermarks").querySelectorAll("input:checked")].map(x=>removable[Number(x.value)]);
const sync=()=>{element("verify-all-pages").disabled=!!app.busy||!pending;for(const el of element("watermarks").querySelectorAll("input"))el.disabled=!!app.busy;for(const id of ["authorized","confirm-untagged","confirm-vector","confirm-advanced"])element(id).disabled=!!app.busy;const selected=chosen(),needs=selected.some(x=>x.kind==="untagged-stream"),vector=selected.some(x=>x.kind.startsWith("vector-")),advanced=selected.some(x=>(x.kind==="advanced-stream"||(x.kind==="mixed-outline"||x.kind==="mixed-form")));element("advanced-consent").hidden=!advanced;if(!advanced)element("confirm-advanced").checked=false;element("vector-consent").hidden=!vector;if(!vector)element("confirm-vector").checked=false;element("untagged-consent").hidden=!needs;if(!needs)element("confirm-untagged").checked=false;element("remove").disabled=app.busy||!analyzedFile||app.file!==analyzedFile||!element("authorized").checked||!selected.length||(needs&&!element("confirm-untagged").checked)||(vector&&!element("confirm-vector").checked)||(advanced&&(!element("confirm-advanced").checked||selected.some(x=>!(x.kind==="advanced-stream"||(x.kind==="mixed-outline"||x.kind==="mixed-form")))));};
app.onIdle=sync;
app.onReset=()=>{clearPreview();lines=[];removable=[];analyzedFile=null;element("watermarks").replaceChildren();element("report").textContent="";element("authorized").checked=false;element("csv").disabled=true;sync();};
element("authorized").addEventListener("change",sync);
element("confirm-untagged").addEventListener("change",sync);
element("confirm-vector").addEventListener("change",sync);
for(const id of ["authorized","confirm-advanced","confirm-untagged","confirm-vector"])element(id).addEventListener("change",()=>{clearPreview();sync();});
function showCandidates(items){
 const panel=element("watermarks");panel.replaceChildren();
 if(!items.length)return;
 const heading=document.createElement("p");heading.textContent=items.length+" seçilebilir yapısal aday bulundu. Kaldırılacakları seçin.";panel.append(heading);
 const all=document.createElement('button');all.type='button';all.textContent='Bu türdeki tüm adayları seç';all.className='secondary';all.addEventListener('click',()=>{if(app.busy)return;const first=chosen()[0]||items[0],group=x=>x.kind==='advanced-stream'||(x.kind==='mixed-outline'||x.kind==='mixed-form');clearPreview();for(const el of panel.querySelectorAll('input'))el.checked=group(items[Number(el.value)])===group(first);sync();});panel.append(all,document.createElement('br'));
 items.forEach((item,i)=>{const label=document.createElement("label");const input=document.createElement("input");input.type="checkbox";input.value=String(i);input.addEventListener("change",()=>{clearPreview();sync();});label.append(input," Sayfa "+item.page+" · "+((item.kind==="advanced-stream"||item.kind==="mixed-outline"||item.kind==="mixed-form")?((item.kind==="mixed-outline"?"Vektörel yazı filigranı":"Gelişmiş aday: "+item.text)+" · "+Math.round(item.angle)+"° · "+item.parts+" parça · "+item.repeats+" sayfa"):item.kind==="untagged-stream"?"Etiketsiz aday: "+item.text+" ("+item.angle+" derece, "+item.size+" punto, "+item.repeats+" sayfa, "+(item.position==="background"?"ilk akış":"son akış")+")":item.kind.startsWith("vector-")?("Vektör adayı"+(item.layer?" - katman: "+item.layer:"")+(item.formRef?" - Form XObject":"")):item.kind==="text-stream"?"Etiketli metin akışı":"Açıklama")+" "+(i+1));panel.append(label,document.createElement("br"));});
}
element("remove").addEventListener("click",async()=>{
 if(element("remove").disabled)return;
 const file=analyzedFile;
 const selected=[...element("watermarks").querySelectorAll("input:checked")].map(x=>removable[Number(x.value)]);
 const confirmed=element("confirm-untagged").checked,confirmedVector=element("confirm-vector").checked,confirmedAdvanced=element("confirm-advanced").checked;
 clearPreview();
 app.busy=true;app.input.disabled=true;element("choose").disabled=true;app.primary.disabled=true;sync();element("csv").disabled=true;
 const signal=begin();setProgress(0);
 try{
  const result=await runCore(file,"remove",{selected,options:{confirmUntagged:confirmed,confirmVector:confirmedVector,confirmAdvanced:confirmedAdvanced},signal,progress});signal.throwIfAborted();
  if(result.verification){pending={result,file,reviewed:new Set(),session:null};for(const e of result.verification.evidence){const op=document.createElement("option");op.value=String(e.page);op.textContent="Sayfa "+e.page;element("advanced-page").append(op);}element("advanced-preview").hidden=false;await showPreview(signal);return;}
  downloadFile(new Blob([result.bytes],{type:"application/pdf"}),safeStem(file.name)+"-filigran-temizlendi.pdf");
  setProgress(100);setMessage(result.removed+" filigran kaldırıldı. Kalan sayfa akışları doğrulandı; sonucu görsel olarak kontrol edin.","ok");
 }catch(e){clearPreview();if(signal.aborted)stopped();else setMessage(e.message||String(e),"error");}
 finally{end();app.busy=false;app.input.disabled=false;element("choose").disabled=false;app.primary.disabled=false;element("csv").disabled=!lines.length;sync();}
});
async function showPreview(signal){
 const p=pending;if(!p)return;
 const page=Number(element("advanced-page").value),e=p.result.verification.evidence.find(x=>x.page===page);
 element("advanced-download").disabled=true;element("advanced-page").disabled=true;
 try{if(!p.session){const bytes=new Uint8Array(await p.file.arrayBuffer());signal?.throwIfAborted();p.session=await createAdvancedPreviewSession(bytes,p.result.bytes,signal,{takeSource:true});if(pending!==p){await p.session.destroy();return;}}
 const changed=await p.session.render(page,[element("advanced-before"),element("advanced-after")],e.bounds,signal);if(pending!==p)return;if(!changed)throw Error("Görünür piksel farkı yok; çıktı reddedildi.");
 p.reviewed.add(page);element("advanced-evidence").textContent="Sayfa "+page+" · Kaldırılan aday: "+e.text+" · Korunan metin öğesi: "+e.retainedItems+" · Değişen piksel: "+changed+" · Görsel olarak doğrulanan sayfa "+p.reviewed.size+"/"+p.result.verification.evidence.length;
 element("advanced-download").disabled=p.reviewed.size!==p.result.verification.evidence.length;setMessage("Önce/sonra görüntülerini inceleyin; tüm seçili sayfalar görsel doğrulamadan geçtikten sonra indirmeyi onaylayın.","ok");
 }catch(e){clearPreview();if(signal?.aborted)stopped();else setMessage(e.message||String(e),"error");}finally{element("advanced-page").disabled=false;}
}
element("advanced-page").addEventListener("change",async()=>{if(!pending||app.busy)return;app.busy=true;app.input.disabled=true;element("choose").disabled=true;app.primary.disabled=true;sync();const signal=begin();try{await showPreview(signal);}finally{end();app.busy=false;app.input.disabled=false;element("choose").disabled=false;app.primary.disabled=false;sync();}});
element("verify-all-pages").addEventListener("click",async()=>{
 if(!pending||app.busy)return;const p=pending;app.busy=true;app.input.disabled=true;element("choose").disabled=true;app.primary.disabled=true;sync();const signal=begin();
 try{for(const e of p.result.verification.evidence){signal.throwIfAborted();if(pending!==p)break;if(!p.reviewed.has(e.page)){element("advanced-page").value=String(e.page);await showPreview(signal);if(pending!==p)break;setProgress(100*p.reviewed.size/p.result.verification.evidence.length);}}}catch(e){clearPreview();if(signal.aborted)stopped();else setMessage(e.message||String(e),"error");}finally{end();app.busy=false;app.input.disabled=false;element("choose").disabled=false;app.primary.disabled=false;sync();}
});
element("advanced-download").addEventListener("click",()=>{if(!pending||app.busy||pending.file!==app.file||element("advanced-download").disabled||!element("authorized").checked||!element("confirm-advanced").checked)return;downloadFile(new Blob([pending.result.bytes],{type:"application/pdf"}),safeStem(pending.file.name)+"-filigran-temizlendi.pdf");clearPreview();setMessage("Doğrulanan PDF indirildi.","ok");});
function escCSV(s){s=String(s);if(/^[\s]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="\x27"+s;return '"'+String(s).replace(/"/g,'""')+'"';}
app.run=async file=>{
 app.onReset();const signal=begin();let pdf=null,abort=null;
 try{
 pdf=await openPdf(file,{maxBytes:104857600,signal});abort=()=>pdf?.destroy().catch(()=>{});signal.addEventListener("abort",abort,{once:true});signal.throwIfAborted();
  if(pdf.numPages>1000)throw new Error("Web sürümünde en fazla 1.000 PDF sayfası analiz edilir.");
  const candidates=new Map();let advisoryTruncated=false,advisoryPairs=0;
  for(let n=1;n<=pdf.numPages;n++){
   signal.throwIfAborted();const page=await pdf.getPage(n);
   const content=await page.getTextContent();
   for(const item of content.items){
    const t=(item.str||"").trim();if(t.length<4||!item.transform)continue;
    const [a,b,c,d,x,y]=item.transform;
    const size=Math.max(Math.hypot(a,b),Math.hypot(c,d));
    if(size<17)continue;
    const angled=Math.abs(Math.atan2(b,a)*180/Math.PI)>8;
    const key=t.toLocaleLowerCase("tr").replace(/\s+/g," ").slice(0,160);
    let itemData=candidates.get(key);
    if(!itemData&&candidates.size>=10000){advisoryTruncated=true;continue;}
    if(!itemData){itemData={text:t,pages:new Set(),maxFont:0,angle:false};candidates.set(key,itemData);}
    if(!itemData.pages.has(n)){if(advisoryPairs>=200000){advisoryTruncated=true;continue;}advisoryPairs++;itemData.pages.add(n);}itemData.maxFont=Math.max(itemData.maxFont,size);itemData.angle ||= angled;
   }
   page.cleanup();setProgress(Math.round(n/pdf.numPages*35));if(n%16===0)setMessage("Metin taraması "+n+"/"+pdf.numPages);
  }
  const threshold=pdf.numPages>2?2:1;
  lines=[...candidates.values()].filter(x=>x.pages.size>=threshold&&(x.angle||x.maxFont>27)).sort((a,b)=>b.pages.size-a.pages.size);
  const report=element("report");
  if(lines.length===0){
   report.textContent="Boyut/ açı temelli metin adayı bulunamadı. Bu durum PDF'nin filigransız olduğunu kanıtlamaz; taranmış görsel filigranlarını bu analiz algılamaz.";
   setMessage("İnceleme tamamlandı. Boyut/ açı temelli aday bulunamadı; PDF değiştirilmedi.","ok");
  }else{
   report.textContent=lines.slice(0,60).map(x=>x.text+" · Sayfalar: "+[...x.pages].join(", ")+" · Tahmini yazı boyutu: "+x.maxFont.toFixed(0)).join("\n");
   setMessage(lines.length+" boyut/ açı temelli metin adayı gösterildi. Renk ve saydamlık henüz bu listede doğrulanmamıştır; PDF değiştirilmedi.","ok");
  }
  element("csv").disabled=lines.length===0;
  if(advisoryTruncated)report.textContent+="\nMetin aday listesi 10.000 farklı aday veya 200.000 aday-sayfa kaydıyla sınırlandırıldı.";
  signal.removeEventListener("abort",abort);await pdf.destroy();pdf=null;signal.throwIfAborted();
  try {const analysis=await runCore(file,"inspect",{signal,progress});signal.throwIfAborted();removable=analysis.removable.concat(analysis.advanced);analyzedFile=file;showCandidates(removable);
   const pos={background:"ilk akış (arka plan adayı)",foreground:"son akış (ön plan adayı)",middle:"ara akış",only:"tek akış"};
   if(analysis.visual.length){report.textContent+="\n\nGri/saydam ve eğik metin adayları (silme kanıtı değildir):\n"+analysis.visual.slice(0,100).map(x=>x.text+" · Sayfa "+x.page+" · "+x.angle+"° · "+Math.round(x.alpha*100)+"% opaklık · "+pos[x.position]).join("\n");}
   if(analysis.truncated)report.textContent+="\nGörsel ölçüt taraması 1000 akışla sınırlandırıldı.";
   if(removable.length)setMessage(removable.length+" kaldırılabilir yapısal filigran bulundu. Seçip onaylayın.","ok");else if(analysis.visual.length)setMessage(analysis.visual.length+" gri/saydam eğik metin adayı bulundu; güvenli kaldırma kanıtı yok. PDF değiştirilmedi.","ok");}catch(e){if(signal.aborted)throw e;removable=[];analyzedFile=null;report.textContent+="\nDüzenleme kapalı: "+(e.message||String(e));}
  setProgress(100);queueMicrotask(()=>setTimeout(sync,0));
 }catch(e){if(signal.aborted){app.onReset();setProgress(0);stopped();}else throw e;}finally{if(abort)signal.removeEventListener("abort",abort);if(pdf)await pdf.destroy().catch(()=>{});end();}
};
element("csv").addEventListener("click",()=>{
 if(!lines.length||app.busy)return;
 const csv="Metin;Sayfalar;Yaklaşık boyut\r\n"+lines.map(x=>[escCSV(x.text),escCSV([...x.pages].join(",")),x.maxFont.toFixed(0)].join(";")).join("\r\n");
 downloadFile(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}),safeStem(app.file?.name)+"-filigran-adaylari.csv");
});
