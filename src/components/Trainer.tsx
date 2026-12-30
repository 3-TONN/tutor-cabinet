"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/backend";

type Bank = {
  files: Record<string,[number,number]>;
  chunk: number;
  tasks: unknown[];
  images: Record<string,string>;
};
const prefix = (user:string, sid:string) => "infocode."+user+"."+sid+".";
const notice = "Преподаватель видит посещения кабинета и тренажёра, открытые задания, отправленные ответы и результаты.";

// События имеют постоянные UUID. Повторная отправка после обрыва связи безопасна.
async function flush(user:string, sid:string, active:boolean, focus:string|null) {
  const sb = supabase();
  const base = prefix(user,sid)+"event.";
  do {
    if ((await sb.auth.getSession()).data.session?.user.id !== user) return false;
    const keys = Object.keys(localStorage).filter(k=>k.startsWith(base)).slice(0,80);
    const batch = keys.map(k=>JSON.parse(localStorage.getItem(k)||"null")).filter(Boolean);
    const {data,error} = await sb.rpc("trainer_record",{student:sid,batch,active,focus_task:focus});
    if(error) throw error;
    if(!data) return false;
    keys.forEach(k=>localStorage.removeItem(k));
    if(keys.length<80) return true;
  } while(true);
}

export function useTrainerVisit(user:string|undefined,sid:string) {
  const [linked,setLinked]=useState("");
  useEffect(()=>{
    setLinked("");
    if(!user||!sid)return;
    const visit={kind:"portal",id:crypto.randomUUID(),at:new Date()};
    let cancelled=false;
    const send=async()=>{
      if(cancelled)return;
      const {data}=await supabase().rpc("trainer_record",{student:sid,batch:[visit],active:false,focus_task:null});
      if(!cancelled){
        setLinked(data?user+sid:"");
        if(data)await flush(user,sid,false,null);
      }
    };
    const retry=()=>void send().catch(()=>{});
    const timer=setTimeout(retry,100);
    window.addEventListener("online",retry);
    return ()=>{cancelled=true; clearTimeout(timer);window.removeEventListener("online",retry)};
  },[user,sid]);
  return !!user && linked===user+sid;
}

async function download(path:string) {
  const {data,error}=await supabase().storage.from("trainer-private").download(path);
  if(error)throw error;
  return data;
}
async function attachment(path:string,bank:Bank,file:string,label:string) {
  const [start,length]=bank.files[file];
  const parts:Blob[]=[];
  for(let i=Math.floor(start/bank.chunk);i*bank.chunk<start+length;i++){
    const block=await download(path+"/"+i+".bin");
    parts.push(block.slice(Math.max(start-i*bank.chunk,0),start+length-i*bank.chunk));
  }
  const blob=new Blob(parts);
  if(blob.size!==length)throw Error();
  const a=document.createElement("a");
  a.href=URL.createObjectURL(blob);
  a.download=label;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}

export function Trainer({account,sid}:{account:string;sid:string}) {
  const frame=useRef<HTMLIFrameElement>(null);
  const [error,setError]=useState("");
  const [status,setStatus]=useState("Проверяем доступ…");
  const [fileStatus,setFileStatus]=useState("");
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let closed=false, busy=false, again=false, focus:string|null=null;
    const key=prefix(account,sid);
    const channel=new MessageChannel();
    const port=channel.port1;
    let timer:ReturnType<typeof setInterval>;
    function deny(){
      if(!closed)setError("Тренажёр недоступен. Попросите преподавателя проверить подключение банка и ваш адрес в карточке ученика.");
      closed=true;
      port.close();
      clearInterval(timer);
    }
    async function sync(){
      if(closed)return;
      if(busy){again=true;return}
      busy=true;
      try{
        if(!await flush(account,sid,!document.hidden,focus))return deny();
        if(!closed)setStatus("Сохранено в кабинете");
      }catch{
        if(!closed)setStatus("Нет синхронизации. Ответы сохранены на устройстве до повторного подключения.");
      }finally{
        busy=false;
        if(again){again=false;void sync()}
      }
    }
    async function start(){
      const {data:path,error}=await supabase().rpc("trainer_path",{student:sid});
      if(closed)return;
      if(error)throw error;
      if(!path)return deny();
      setStatus("Загружаем задания и рисунки…");
      const compressed=await download(path+"/bank.gz");
      const bank:Bank=await new Response(compressed.stream().pipeThrough(new DecompressionStream("gzip"))).json();
      if(closed||!frame.current)return;
      const snapshot=Object.fromEntries(["session","journal","dark"].map(k=>[k,JSON.parse(localStorage.getItem(key+k)||"null")]));
      function record(event:object){
        const id=crypto.randomUUID();
        try{
          localStorage.setItem(key+"event."+id,JSON.stringify({...event,id,at:new Date()}));
          void sync();
        }catch{setError("Нет места для сохранения. Освободите место в браузере.")}
      }
      port.onmessage=({data})=>{
        if(closed)return;
        if(data.save&&["session","journal","dark"].includes(data.save)){
          try{localStorage.setItem(key+data.save,JSON.stringify(data.value))}
          catch{setError("Браузер не смог сохранить прогресс. Проверьте свободное место.")}
        }else if(data.file&&Object.hasOwn(bank.files,data.file)){
          setFileStatus("Скачиваем файл…");
          void attachment(path,bank,data.file,data.label).then(()=>setFileStatus("")).catch(()=>setFileStatus("Не удалось скачать файл. Проверьте подключение и повторите."));
        }else if(data.idle){focus=null;void sync()}
        else if(["view","answer","start","finish"].includes(data.kind)){
          focus=data.kind==="finish"?null:data.task;
          record(data);
        }
      };
      frame.current.onload=()=>{
        if(closed)return;
        frame.current!.onload=null;
        frame.current!.contentWindow!.postMessage({tasks:bank.tasks,images:bank.images,snapshot},"*",[channel.port2]);
        record({kind:"open"});
        timer=setInterval(sync,45000);
      };
      frame.current.src=(process.env.NEXT_PUBLIC_BASE_PATH||"")+"/infocode/index.html";
    }
    void start().catch(()=>{if(!closed)setError("Не удалось подключить тренажёр. Проверьте подключение и настройку Supabase.")});
    window.addEventListener("online",sync);
    document.addEventListener("visibilitychange",sync);
    return ()=>{
      closed=true;clearInterval(timer);port.close();
      window.removeEventListener("online",sync);
      document.removeEventListener("visibilitychange",sync);
    };
  },[account,sid,retry]);
  return <section className="space-y-3">
    <p className="text-sm text-graphite">{notice}</p>
    {error?<div role="alert">{error} <button className="underline" onClick={()=>{setError("");setRetry(n=>n+1)}}>Повторить</button></div>:<>
      <p className="text-xs" role="status">{fileStatus||status}</p>
      <iframe ref={frame} title="ИнфоКод" sandbox="allow-scripts allow-downloads allow-popups allow-popups-to-escape-sandbox" className="w-full h-[80vh] rounded-2xl bg-white"/>
    </>}
  </section>;
}
