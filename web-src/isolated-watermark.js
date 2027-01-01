// Recognize only a complete isolated text watermark stream, not guessed text.
import { PDFName, PDFRawStream } from "pdf-lib";
import { Unzlib } from "fflate";
const N=PDFName.of, LIMIT=256*1024;
export function decode(stream){
 if(!(stream instanceof PDFRawStream))return null;
 const input=stream.getContents();if(input.length>LIMIT)return null;
 const filter=stream.dict.get(N("Filter"));if(!filter)return input;
 if(filter.toString()!=="/FlateDecode"||stream.dict.has(N("DecodeParms")))return null;
 let count=0,chunks=[];
 try{
  const inflater=new Unzlib(data=>{count+=data.length;if(count>LIMIT)throw Error("decode budget");chunks.push(data);});
  for(let i=0;i<input.length;i+=512)inflater.push(input.subarray(i,i+512),i+512>=input.length);
  const result=new Uint8Array(count);let off=0;
  for(const c of chunks){result.set(c,off);off+=c.length;}return result;
 }catch{return null;}
}
export function tokens(bytes,{arrays=false}={}){
 let text=new TextDecoder("latin1").decode(bytes),out=[],i=0;
 const ws=c=>c!==undefined&&/[ \t\r\n\f\0]/.test(c);
 const delim=c=>c===undefined||ws(c)||/[()[\]<>/%{}]/.test(c);
 while(i<text.length){
  let c=text[i];if(ws(c)){i++;continue;}
  if(c==="%"){while(i<text.length&&!/[\r\n]/.test(text[i]))i++;continue;}
  if(text.slice(i,i+2)==="<<"||text.slice(i,i+2)===">>"){out.push({v:text.slice(i,i+2),t:"delim"});i+=2;continue;}
  if(c==="("){
   let start=i++,depth=1;
   while(i<text.length&&depth){const ch=text[i++];if(ch==="\\"){if(i>=text.length)return null;i++;}else if(ch==="(")depth++;else if(ch===")")depth--;}
   if(depth)return null;out.push({v:text.slice(start,i),t:"str"});continue;
  }
  if(c==="<"){
   let end=text.indexOf(">",i+1);if(end<0||!/^[0-9a-f\s]*$/i.test(text.slice(i+1,end)))return null;
   out.push({v:text.slice(i,end+1),t:"str"});i=end+1;continue;
  }
  if(c==="/"){let j=++i;while(!delim(text[i]))i++;const v=text.slice(j,i);if(!/^[A-Za-z0-9_.-]+$/.test(v))return null;out.push({v:"/"+v,t:"name"});continue;}
  if(arrays&&(c==='['||c===']')){out.push({v:c,t:'delim'});i++;continue;}
  if(delim(c))return null;
  let j=i;while(!delim(text[i]))i++;let v=text.slice(j,i);
  const number=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v)&&Number.isFinite(Number(v));
  if(!number&&!/^[A-Za-z][A-Za-z0-9]*$/.test(v))return null;
  out.push({v,t:number?"num":"op"});
  if(out.length>20000)return null;
 }
 return out;
}
export function isIsolatedTextWatermark(stream){
 const data=decode(stream);if(!data||!data.length)return false;
 const a=tokens(data);if(!a||a.length<13)return false;
 let i=0;const take=v=>a[i]?.v===v?(i++,true):false;
 if(!take("q")||!take("/Artifact")||!take("<<"))return false;
 const props=new Map();
 for(let k=0;k<2;k++){const x=a[i++],y=a[i++];if(x?.t!=="name"||y?.t!=="name"||props.has(x.v))return false;props.set(x.v,y.v);}
 if(props.get("/Subtype")!=="/Watermark"||props.get("/Type")!=="/Pagination"||!take(">>")||!take("BDC"))return false;
 let inText=false,font=false,shown=0,args=[];
 const exact=(...types)=>args.length===types.length&&types.every((x,j)=>args[j].t===x);
 const numbers=n=>exact(...Array(n).fill("num"));
 while(i<a.length){
  const t=a[i++];
  if(t.t!=="op"){args.push(t);if(args.length>6)return false;continue;}
  switch(t.v){
   case "EMC":return !inText&&!args.length&&shown>0&&take("Q")&&i===a.length;
   case "BT":if(inText||args.length)return false;inText=true;font=false;break;
   case "ET":if(!inText||args.length)return false;inText=false;break;
   case "Tf":if(!inText||!exact("name","num")||Number(args[1].v)<=0)return false;font=true;break;
   case "Tm":if(!inText||!numbers(6))return false;break;
   case "Td":case "TD":if(!inText||!numbers(2))return false;break;
   case "Tc":case "Tw":case "Tz":case "TL":case "Ts":if(!inText||!numbers(1))return false;break;
   case "Tr":if(!inText||!numbers(1)||Number(args[0].v)!==0)return false;break;
   case "Tj":if(!inText||!font||!exact("str"))return false;shown++;break;
   case "g":if(!numbers(1))return false;break;
   case "rg":if(!numbers(3))return false;break;
   case "k":if(!numbers(4))return false;break;
   case "cm":if(inText||!numbers(6))return false;break;
   default:return false;
  }
  args=[];
 }
 return false;
}
