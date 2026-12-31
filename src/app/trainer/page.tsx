"use client";

import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/backend";
import { Button, Card, Field, Select, Tabs } from "@/components/ui";

type Access = {sid:string; email:string; seen:string|null; current_task:string|null};
type Entry = {id:string; kind:string; happened:string; received:string; run:string; mode:string; task:string;
  exam:string; num:number; topic:string; code:string; answer:string; verdict:string; points:number; maximum:number};
const labels:Record<string,string>={portal:"Открыт кабинет",open:"Открыт тренажёр",start:"Начало",finish:"Завершено",view:"Просмотр",answer:"Ответ",
  one:"Тренировка",errors:"Работа над ошибками",full:"Пробник",right:"Верно",wrong:"Ошибка",skip:"Пропуск",pending:"На проверке"};
const date=(v?:string|null)=>v?new Date(v).toLocaleString("ru-RU"):"—";
const percent=(n:number,total:number)=>total?Math.round(100*n/total)+"%":"—";
const setup="Нет соединения с журналом. Проверьте сеть и применение supabase/trainer.sql.";

function ImportBank({owner}:{owner:string}){
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);
  async function upload(selected:File[]){
    setBusy(true);
    try{
      const files=new Map(selected.map(f=>[f.name,f]));
      const manifest=files.get("manifest.json");
      if(!manifest)throw Error("Выберите папку trainer-upload с файлом manifest.json");
      const {version,part,keys}=JSON.parse(await manifest.text());
      const storage=supabase().storage.from("trainer-private");
      const prefix=owner+"/"+version;
      const {data,error}=await storage.list(prefix,{limit:1000});
      if(error)throw error;
      const done=new Set(data.map(f=>f.name));
      const names=[...Array.from({length:part},(_,i)=>i+".bin"),"bank.gz"];
      for(const [i,name] of names.entries()){
        setStatus("Загрузка · "+(i+1)+" из "+names.length);
        const file=files.get(name);
        if(!file)throw Error("Нет файла "+name);
        if(!done.has(name)){
          const {error}=await storage.upload(prefix+"/"+name,file,{contentType:"application/octet-stream"});
          if(error)throw error;
        }
      }
      const result=await supabase().rpc("trainer_publish",{v:version,entries:keys});
      if(result.error)throw result.error;
      setStatus("Подключено заданий · "+keys.length);
    }catch(e){setStatus((e as Error).message+" · Для продолжения выберите папку повторно.")}
    finally{setBusy(false)}
  }
  return <details className="text-sm rounded-2xl border border-line p-4">
    <summary className="cursor-pointer font-medium">Подключить или обновить банк ФИПИ</summary>
    <p className="my-3">Выберите подготовленную папку trainer-upload. Дождитесь окончания загрузки в закрытое хранилище.</p>
    <input type="file" aria-label="Папка банка" multiple {...{webkitdirectory:""}} disabled={busy}
      onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value="";if(files.length)void upload(files)}}/>
    <p role="status">{status}</p>
  </details>;
}

export default function TrainerPage(){
  const {db,role,session}=useStore();
  const [selected,select]=useState("");
  const [address,setAddress]=useState("");
  const [access,setAccess]=useState<Access[]>([]);
  const [entries,setEntries]=useState<Entry[]>([]);
  const [error,setError]=useState("");
  const [action,setAction]=useState("");
  const [refresh,update]=useState(0);
  const owner=role==="tutor"?session?.user.id:undefined;
  const student=db.students.find(s=>s.id===selected)||db.students[0];
  const sid=student?.id;
  const current=access.find(a=>a.sid===sid);
  useEffect(()=>{
    if(!owner||!sid)return;
    let cancelled=false,busy=false;
    async function load(){
      if(busy||document.hidden)return;
      busy=true;
      try{
        const sb=supabase();
        const roster=await sb.from("trainer_access").select("sid,email,seen,current_task");
        if(roster.error)throw roster.error;
        const list:Entry[]=[];
        for(let i=0;!cancelled;i+=500){
          const {data,error}=await sb.from("trainer_events").select("*").eq("sid",sid)
            .order("happened",{ascending:false}).order("id").range(i,i+499);
          if(error)throw error;
          list.push(...data);
          if(data.length<500)break;
        }
        if(!cancelled){
          setAccess(roster.data);setEntries([...new Map(list.map(row=>[row.id,row])).values()]);setError("");
        }
      }catch{if(!cancelled)setError(setup)}
      finally{busy=false}
    }
    void load();
    const timer=setInterval(load,30000);
    return ()=>{cancelled=true;clearInterval(timer)};
  },[sid,refresh,owner]);
  async function assign(email:string|null){
    setAction("Сохраняем…");
    const {error}=await supabase().rpc("trainer_assign",{student:sid,address:email});
    setAction(error?error.message:email?"Доступ открыт":"Доступ закрыт");
    update(n=>n+1);
  }
  if(!owner)return <p>Журнал доступен преподавателю после входа в облачный кабинет.</p>;
  const visibleTask=entries.find(x=>x.task===current?.current_task);
  const recent=current?.seen&&Date.now()-Date.parse(current.seen)<90000;
  return <div className="space-y-5">
    <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">ИнфоКод</h1>
      <Button variant="ghost" onClick={()=>update(n=>n+1)}>Обновить</Button></div>
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <a className="rounded-full bg-ink text-paper py-3 px-5 font-medium text-sm" href="/tutor-cabinet/infocode-login/">Решать задания и пробники ↗</a>
      <p className="text-sm">Ссылка для учеников · <a className="text-accent underline" href="https://3-tonn.github.io/infocode/" target="_blank" rel="noopener">3-tonn.github.io/infocode/</a></p>
    </div>
    <ImportBank owner={owner}/>
    {error&&<p role="alert">{error}</p>}
    {!student?<p>Добавьте ученика в кабинет.</p>:<>
      <Card boxed title="Доступ к тренировкам">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Ученик"><Select value={sid} onChange={e=>{select(e.target.value);setAddress("");setAction("");setEntries([])}}>
            {db.students.map(s=>{
              const a=access.find(x=>x.sid===s.id);
              return <option key={s.id} value={s.id}>{s.full_name}{a?.seen&&Date.now()-Date.parse(a.seen)<90000?" · недавно в тренажёре":""}</option>
            })}
          </Select></Field>
          <Field label="Аккаунт ученика"><Select value={address} onChange={e=>setAddress(e.target.value)}>
            <option value="">Выберите адрес из карточки</option>
            {student.portal_emails.map(e=><option key={e}>{e}</option>)}
          </Select></Field>
        </div>
        <div className="flex items-center gap-3 mt-4 flex-wrap">
          <Button disabled={!address||action==="Сохраняем…"} onClick={()=>assign(address)}>Открыть доступ</Button>
          {current&&<Button variant="ghost" onClick={()=>assign(null)}>Отозвать доступ</Button>}
          <span className="text-sm" role="status">{action||current?.email||"Доступ закрыт"}</span>
        </div>
        <p className="mt-3 text-sm text-graphite">Выбирайте подтверждённый адрес самого ученика. При смене адреса прежний доступ прекращается.</p>
      </Card>
      <div className="grid gap-3 md:grid-cols-2">
        <Card boxed title="Последнее открытие кабинета">{date(entries.find(x=>x.kind==="portal")?.happened)}</Card>
        <Card boxed title={recent?"Тренажёр был открыт за последние 90 секунд":"Последняя активность в тренажёре"}>
          {date(current?.seen)} {recent&&current?.current_task&&(visibleTask?" · "+visibleTask.exam+" № "+visibleTask.num+" · "+visibleTask.code:" · "+current.current_task)}
        </Card>
      </div>
      <Report key={sid} entries={entries} reload={()=>update(n=>n+1)}/>
    </>}
  </div>
}

function Report({entries,reload}:{entries:Entry[];reload:()=>void}){
  const [gradeError,setGradeError]=useState("");
  async function grade(id:string,score:number){
    const {error}=await supabase().rpc("trainer_grade",{event_id:id,score});
    setGradeError(error?error.message:"");
    if(!error)reload();
  }
  const [tab,setTab]=useState<"numbers"|"runs"|"log">("numbers");
  const [exam,setExam]=useState("");
  const [limit,more]=useState(50);
  const rows=entries.filter(x=>!exam||x.exam===exam);
  // Пропуски остаются в итогах попытки и не вытесняют ответы из журнала.
  const log=rows.filter(x=>x.verdict!=="skip");
  const answers=rows.filter(x=>x.kind==="answer");
  const graded=answers.filter(x=>["wrong","right"].includes(x.verdict));
  const right=graded.filter(x=>x.verdict==="right").length;
  const groups=new Map<string,Entry[]>();
  for(const x of rows){
    if(tab==="runs"?!x.run:!["answer","view"].includes(x.kind))continue;
    const key=tab==="runs"?x.run:x.exam+" № "+x.num;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key)!.push(x);
  }
  const lines=[...groups];
  if(tab==="numbers")lines.sort(([a],[b])=>a.localeCompare(b,"ru",{numeric:true}));
  return <Card boxed title="Результаты" actions={<Select aria-label="Экзамен" className="max-w-36" value={exam} onChange={e=>setExam(e.target.value)}>
    <option value="">Все экзамены</option><option>ОГЭ</option><option>ЕГЭ</option></Select>}>
    <div className="grid grid-cols-3 gap-3 mb-5">
      {[["Проверено",graded.length],["Верно",right],["Точность",percent(right,graded.length)]].map(([label,n])=>
        <div key={label} className="text-sm">{label}<strong className="block text-2xl">{n}</strong></div>)}
    </div>
    <Tabs value={tab} onChange={setTab} tabs={[{id:"numbers",label:"По номерам"},{id:"runs",label:"Попытки"},{id:"log",label:"Журнал"}]}/>
    {gradeError&&<p role="alert">{gradeError}</p>}
    <div className="mt-4 divide-y divide-line text-sm">
      {tab==="log"?log.slice(0,limit).map(x=><div key={x.id} className="py-3">
        <div className="text-xs text-graphite">{date(x.happened)} · {labels[x.kind]} {labels[x.mode]}
          {Date.parse(x.received)-Date.parse(x.happened)>90000&&" · получено "+date(x.received)}</div>
        {x.task&&["answer","view"].includes(x.kind)&&<p>{x.exam} № {x.num} · {x.topic} · {x.code}</p>}
        {x.verdict&&<details><summary className="cursor-pointer">{labels[x.verdict]} {x.verdict!=="pending"&&x.points+" / "+x.maximum}</summary>
          <p className="break-all whitespace-pre-wrap">{x.answer||"Без ответа"}</p>
          {x.exam==="ОГЭ"&&x.num>=13&&x.verdict!=="skip"&&<div className="flex flex-wrap gap-2 my-2">
            {Array.from({length:x.maximum+1},(_,i)=><Button key={i} size="sm" variant="ghost" onClick={()=>grade(x.id,i)}>Поставить {i} из {x.maximum}</Button>)}
          </div>}</details>}
      </div>):lines.slice(0,limit).map(([key,list])=>{
        const first=list[0], done=list.some(x=>x.kind==="finish");
        const count=(v:string)=>list.filter(x=>x.verdict===v).length;
        const n=count("right"),total=n+count("wrong");
        return <div key={key} className="py-3 flex justify-between gap-3">
          <div><strong>{tab==="runs"?first.exam+" · "+labels[first.mode]+" · "+(done?"Завершено":"Не завершено"):key+" · "+first.topic}</strong>
            <p className="text-graphite">{date(first.happened)} · Ошибок {count("wrong")} · Пропусков {count("skip")} · На проверке {count("pending")}</p>
            {tab==="runs"&&<p>Задания · {[...new Set(list.filter(x=>x.kind==="view"||(x.kind==="answer"&&x.verdict!=="skip")).map(x=>x.num))].sort((a,b)=>a-b).join(", ")} · Баллы {list.reduce((v,x)=>v+x.points,0)}</p>}
          </div>
          <div className="text-right shrink-0"><strong>{percent(n,total)}</strong><p>{n} из {total}</p></div>
        </div>
      })}
    </div>
    {!(tab==="log"?log:lines).length&&<p>Пока нет данных.</p>}
    {(tab==="log"?log:lines).length>limit&&<Button onClick={()=>more(limit+50)}>Показать ещё</Button>}
    <p className="mt-4 text-xs text-graphite">Точность учитывает только проверенные ответы. Даты показаны по вашему местному времени. Обновление каждые 30 секунд.</p>
  </Card>
}
