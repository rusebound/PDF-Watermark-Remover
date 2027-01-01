import {inspectWatermarkAnalysis,removeWatermarks} from "./watermark-removal.js";
import {mount,element,setMessage,setProgress,openPdf,downloadFile,safeStem} from "./common.js";
const app=mount({tool:"PDF-Watermark-Remover",title:"PDF Filigran Kaldırma — Önizleme",subtitle:"Adayları inceleyin ve desteklenen filigran açıklamalarını kaldırın.",description:"PDF içinde açıkça filigran olarak işaretlenen açıklamalar ve desteklenen bağımsız metin ve vektör akışları kaldırılabilir. Diğer metin adayları yalnızca raporlanır.",accept:".pdf",action:"Filigranları incele",features:["Dosya sunucuya gitmeden tarayıcıda analiz edilir.","PDF'deki tekrar eden büyük metin parçaları belirlenmeye çalışılır.","Adaylar, sayfalar ve tekrar sayısı raporlanır.","İsteğe bağlı CSV raporu indirilir; özgün belge değiştirilmez.","Açık Watermark açıklamaları ve desteklenen bağımsız metin ve vektör akışları seçilerek yeni PDF oluşturulur."]});
element("extra").innerHTML='<p class="note">Yalnızca düzenleme yetkiniz olan belgelerde kullanın. Etiketsiz adaylar yalnızca güçlü yapısal kanıt ve ayrı onayla kaldırılır. Açık etiketli bağımsız vektörler ve uygun filigran katmanları ayrı onayla kaldırılabilir. Görsel ve taranmış filigranlar desteklenmez. İmzalı belgeler düzenlenmez. Çıktıda erişilmeyen eski nesneler kalabilir; bu işlem güvenli veri silme değildir.</p><div id="watermarks"></div><label><input id="authorized" type="checkbox"> Belgeyi düzenleme yetkim var.</label><div id="untagged-consent" hidden><label><input id="confirm-untagged" type="checkbox"> Etiketsiz adayları inceledim; asıl belge metni olmadıklarını onaylıyorum.</label></div><div id="vector-consent" hidden><label><input id="confirm-vector" type="checkbox"> Vektör adaylarını inceledim; asıl belge çizimi olmadıklarını onaylıyorum.</label></div><div class="actions"><button id="remove" type="button" class="secondary" disabled>Seçilen filigranları kaldır ve PDF indir</button><button id="csv" type="button" class="secondary" disabled>İnceleme raporunu indir (CSV)</button></div>';
let lines=[],removable=[],analyzedFile=null;
const chosen=()=>[...element("watermarks").querySelectorAll("input:checked")].map(x=>removable[Number(x.value)]);
const sync=()=>{const selected=chosen(),needs=selected.some(x=>x.kind==="untagged-stream"),vector=selected.some(x=>x.kind.startsWith("vector-"));element("vector-consent").hidden=!vector;if(!vector)element("confirm-vector").checked=false;element("untagged-consent").hidden=!needs;if(!needs)element("confirm-untagged").checked=false;element("remove").disabled=app.busy||!analyzedFile||app.file!==analyzedFile||!element("authorized").checked||!selected.length||(needs&&!element("confirm-untagged").checked)||(vector&&!element("confirm-vector").checked);};
app.onIdle=sync;
app.onReset=()=>{lines=[];removable=[];analyzedFile=null;element("watermarks").replaceChildren();element("report").textContent="";element("authorized").checked=false;element("csv").disabled=true;sync();};
element("authorized").addEventListener("change",sync);
element("confirm-untagged").addEventListener("change",sync);
element("confirm-vector").addEventListener("change",sync);
function showCandidates(items){
 const panel=element("watermarks");panel.replaceChildren();
 if(!items.length)return;
 const heading=document.createElement("p");heading.textContent=items.length+" seçilebilir yapısal aday bulundu. Kaldırılacakları seçin.";panel.append(heading);
 items.forEach((item,i)=>{const label=document.createElement("label");const input=document.createElement("input");input.type="checkbox";input.value=String(i);input.addEventListener("change",sync);label.append(input," Sayfa "+item.page+" · "+(item.kind==="untagged-stream"?"Etiketsiz aday: "+item.text+" ("+item.angle+" derece, "+item.size+" punto, "+item.repeats+" sayfa, "+(item.position==="background"?"ilk akış":"son akış")+")":item.kind.startsWith("vector-")?("Vektör adayı"+(item.layer?" - katman: "+item.layer:"")+(item.formRef?" - Form XObject":"")):item.kind==="text-stream"?"Etiketli metin akışı":"Açıklama")+" "+(i+1));panel.append(label,document.createElement("br"));});
}
element("remove").addEventListener("click",async()=>{
 if(element("remove").disabled)return;
 const file=analyzedFile;
 const selected=[...element("watermarks").querySelectorAll("input:checked")].map(x=>removable[Number(x.value)]);
 const confirmed=element("confirm-untagged").checked,confirmedVector=element("confirm-vector").checked;
 app.busy=true;app.input.disabled=true;element("choose").disabled=true;app.primary.disabled=true;sync();element("csv").disabled=true;
 try{
  const result=await removeWatermarks(new Uint8Array(await file.arrayBuffer()),selected,{confirmUntagged:confirmed,confirmVector:confirmedVector});
  downloadFile(new Blob([result.bytes],{type:"application/pdf"}),safeStem(file.name)+"-filigran-temizlendi.pdf");
  setMessage(result.removed+" filigran kaldırıldı. Kalan sayfa akışları doğrulandı; sonucu görsel olarak kontrol edin.","ok");
 }catch(e){setMessage(e.message||String(e),"error");}
 finally{app.busy=false;app.input.disabled=false;element("choose").disabled=false;app.primary.disabled=false;element("csv").disabled=!lines.length;sync();}
});
function escCSV(s){s=String(s);if(/^[\s]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="\x27"+s;return '"'+String(s).replace(/"/g,'""')+'"';}
app.run=async file=>{
 app.onReset();
 const pdf=await openPdf(file);
 try{
  if(pdf.numPages>100)throw new Error("Web sürümünde en fazla 100 PDF sayfası analiz edilir.");
  const candidates=new Map();
  for(let n=1;n<=pdf.numPages;n++){
   const page=await pdf.getPage(n);
   const content=await page.getTextContent();
   for(const item of content.items){
    const t=(item.str||"").trim();if(t.length<4||!item.transform)continue;
    const [a,b,c,d,x,y]=item.transform;
    const size=Math.max(Math.hypot(a,b),Math.hypot(c,d));
    if(size<17)continue;
    const angled=Math.abs(Math.atan2(b,a)*180/Math.PI)>8;
    const key=t.toLocaleLowerCase("tr").replace(/\s+/g," ").slice(0,160);
    let itemData=candidates.get(key);
    if(!itemData){itemData={text:t,pages:new Set(),maxFont:0,angle:false};candidates.set(key,itemData);}
    itemData.pages.add(n);itemData.maxFont=Math.max(itemData.maxFont,size);itemData.angle ||= angled;
   }
   page.cleanup();setProgress(Math.round(n/pdf.numPages*100));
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
  try {const analysis=await inspectWatermarkAnalysis(new Uint8Array(await file.arrayBuffer()));removable=analysis.removable;analyzedFile=file;showCandidates(removable);
   const pos={background:"ilk akış (arka plan adayı)",foreground:"son akış (ön plan adayı)",middle:"ara akış",only:"tek akış"};
   if(analysis.visual.length){report.textContent+="\n\nGri/saydam ve eğik metin adayları (silme kanıtı değildir):\n"+analysis.visual.slice(0,100).map(x=>x.text+" · Sayfa "+x.page+" · "+x.angle+"° · "+Math.round(x.alpha*100)+"% opaklık · "+pos[x.position]).join("\n");}
   if(analysis.truncated)report.textContent+="\nGörsel ölçüt taraması 1000 akışla sınırlandırıldı.";
   if(removable.length)setMessage(removable.length+" kaldırılabilir yapısal filigran bulundu. Seçip onaylayın.","ok");else if(analysis.visual.length)setMessage(analysis.visual.length+" gri/saydam eğik metin adayı bulundu; güvenli kaldırma kanıtı yok. PDF değiştirilmedi.","ok");}catch(e){removable=[];analyzedFile=null;report.textContent+="\nDüzenleme kapalı: "+(e.message||String(e));}
  queueMicrotask(()=>setTimeout(sync,0));
 }finally{await pdf.destroy().catch(()=>{});}
};
element("csv").addEventListener("click",()=>{
 if(!lines.length||app.busy)return;
 const csv="Metin;Sayfalar;Yaklaşık boyut\r\n"+lines.map(x=>[escCSV(x.text),escCSV([...x.pages].join(",")),x.maxFont.toFixed(0)].join(";")).join("\r\n");
 downloadFile(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}),safeStem(app.file?.name)+"-filigran-adaylari.csv");
});
