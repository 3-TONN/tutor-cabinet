"use strict";
// Песочница не получает ни токен кабинета, ни доступ к его хранилищу.
if(parent===window) document.body.innerHTML='<a href="../trainer/">Открыть в личном кабинете</a>';
else window.addEventListener("message",function init(event){
 if(event.source!==parent||event.origin!==new URL(location.href).origin||!event.ports[0])return;
 window.removeEventListener("message",init);
 const port=event.ports[0],{tasks,images,snapshot}=event.data;
 for(const t of tasks)if(t.html)t.html=t.html.replace(/src="assets\/([^"]+)"/g,(_,name)=>'src="'+images[name]+'"');
 function log(kind,i){
  port.postMessage({kind,task:session.items[i].id,mode:session.mode,run:session.run,
   answer:kind==="answer"?session.answers[i]:undefined});
 }
 document.addEventListener("click",e=>{
  const link=e.target.closest('a[href^="assets/"]');
  if(!link)return;
  e.preventDefault();
  port.postMessage({file:decodeURIComponent(link.getAttribute("href").slice(7)),label:link.download});
 });

const $ = s => document.querySelector(s);
const app = $("#app"), modal = $("dialog");
const paths = {
 book:"M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15",
 moon:"M21 13A9 9 0 1 1 11 3a8 8 0 0 0 10 10Z",
 sun:"M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2",
 list:"M9 5H5v17h14V5h-4M9 3h6v4H9zM8 12l1 1 2-2m2 1h3m-8 5h8",
 target:"M21 12a9 9 0 1 1-9-9m5 9a5 5 0 1 1-5-5m0 5 7-7m-2 2V4l3-3v3h3l-3 3z",
 clock:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2",
 file:"M5 2h9l5 5v15H5zM14 2v6h5M9 12h6m-6 4h6",
 award:"M19 9a7 7 0 1 1-14 0 7 7 0 1 1 14 0M8 15 6 22l6-3 6 3-2-7",
 arrow:"M4 12h16m-7-7 7 7-7 7",
 db:"M21 6a9 3 0 1 1-18 0 9 3 0 1 1 18 0M3 6v12a9 3 0 0 0 18 0V6M3 12a9 3 0 0 0 18 0"
};
const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
// Условия и ответы выводятся как текст, без исполнения HTML.
const esc = v => String(v ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
function warn(message){ $("#warning").hidden=false; $("#warning").textContent=message }
function read(key){
 try{return snapshot[key]}
 catch{warn("Сохранение недоступно. Не закрывайте вкладку.")}
}
function save(key,value){
 try{port.postMessage({save:key,value})}
 catch{warn("Не удалось сохранить прогресс. Не закрывайте вкладку.")}
}
function theme(dark){
 document.documentElement.classList.toggle("dark",dark);
 $("#theme").innerHTML=icon(dark?"sun":"moon");
 $("#theme").ariaLabel=dark?"Светлая тема":"Тёмная тема";
 save("dark",dark);
}
theme(!!read("dark"));
$("#theme").onclick=()=>theme(!document.documentElement.classList.contains("dark"));
$("#help").insertAdjacentHTML("afterbegin",icon("book"));
$("#help").onclick=help;
$("#close").onclick=()=>modal.close();
$("#home").onclick=()=>showHome();
function dialog(title,content){
 $("#body").innerHTML=`<h2 id="modalTitle">${title}</h2>${content}`;
 if(!modal.open)modal.showModal();
}
const config={
 "ОГЭ":{count:16,time:150,max:21,points:n=>n<=12?1:n===14?3:2},
 "ЕГЭ":{count:27,time:235,max:29,points:n=>n<=25?1:2}
};
const positions=exam=>Array.from({length:config[exam].count},(_,i)=>i+1);
const base=typeof tasks!=="undefined"&&Array.isArray(tasks)?tasks:null;
if(!base)warn("Ошибка в tasks.js. Проверьте массив tasks, кавычки и запятые.");
let exam="ОГЭ", mode="full", number=1, session=read("session"), timer;
// Ограничение времени относится к запущенному пробнику, даже если на главной выбран другой режим.
const timed = attempt => attempt?.mode==="full";
const expired = () => timed(session) && Date.now()>=session.deadline;
// В старых сохранениях срок был и у тренировки. Ответы и позицию сохраняем.
if(session&&!session.end&&!timed(session))delete session.deadline;
let bank=[];
// Проверка структуры и адреса источника. Содержание сверяет составитель базы.
function loadBank(){
 const ids=new Set(), errors=[];
 bank=[];
 for(const t of base||[]){
  const n=t?.taskNumber, type=t?.type??"short";
  if(!t?.id||ids.has(t.id)||!Object.hasOwn(config,t.exam)||!positions(t.exam).includes(n)
    ||t.primaryScore!==config[t.exam].points(n)||!t.topic||!t.condition?.trim?.()
    ||t.source!=="FIPI"||!t.sourceUrl?.startsWith("https://"+(t.exam==="ОГЭ"?"oge":"ege")+".fipi.ru/bank/")||!t.code
    || (type!=="extended" && t.verified!=="ФИПИ")
    ||!["short","choice","extended"].includes(type)
    ||(type!=="extended"&&!String(t.correctAnswer??"").trim())
    ||(type==="choice"&&(!Array.isArray(t.options)||t.options.length<2||!t.options.includes(t.correctAnswer)))){
   errors.push(t?.id||"без id"); continue;
  }
  ids.add(t.id); bank.push(t);
 }
 if(errors.length)warn("Проверьте записи в tasks.js. Пропущены: "+errors.join(", "));
}
loadBank();
const byId=new Map(bank.map(t=>[t.id,t]));
// В хранилище записываем только идентификаторы карточек и ответы.
function persist(){
 const {items,...state}=session;
 save("session",{...state,ids:items.map(t=>t.id)});
}
// Попытки со снятыми карточками остаются в архиве со всеми введёнными ответами.
const compatible=a=>a.ids?.every(id=>byId.has(id));
const previous=read("journal")||[];
if(session?.items&&!session.ids)session.ids=session.items.map(t=>t.id);
if(session&&!compatible(session)){
 if(!previous.some(s=>s.start===session.start)){
  const {items,...entry}=session;
  previous.unshift(entry);
  save("journal",previous);
 }
 session=null;
 save("session",null);
 warn("Состав банка изменился. Ответы прошлой попытки доступны в архиве истории.");
}
if(session?.ids)session.items=session.ids.map(id=>byId.get(id));
function poolForExam(){
 return bank.filter(t=>t.exam===exam);
}
function help(){
 dialog("О банке заданий",`<p>В тренажёре ${bank.length} заданий из официальных открытых банков ФИПИ по информатике. Условия и изображения доступны в открытом окне. Для скачивания файлов и синхронизации нужна сеть.</p>
 <p>Все ${bank.filter(t=>t.verified==="ФИПИ").length} кратких ответов приняты формой проверки ФИПИ. У перенесённых ключей отдельно указан источник OpenFIPI. Исправленные и добавленные ответы сверены по условиям и материалам банка.</p>
 <ol>
 <li>Чтобы найти оригинал, откройте банк по ссылке рядом с условием и введите код в поле «Номер задания». Номер позиции в варианте указан отдельно. Задания № 13–16 ОГЭ оцениваются вручную.</li>
 <li>В тренировках нажмите «Проверить ответ» или Enter. В многострочном поле используйте Ctrl + Enter. После проверки ответ фиксируется. В пробнике правильные ответы видны после завершения.</li>
 <li>Скачайте файлы под условием и распакуйте архивы. Откройте материалы в подходящей программе. Свою работу сохраните на компьютере, в поле ответа укажите имя файла или вставьте текст решения.</li>
 <li>В ответах из нескольких чисел разделяйте значения пробелами. Для № 25 и 27 ЕГЭ можно вставить строки таблицы.</li>
 <li>После завершения работы эксперт может выставить баллы за развёрнутые ответы в таблице. Результат пересчитается на этом устройстве.</li></ol>
 <p>Источники — <a href="https://fipi.ru/oge/otkrytyy-bank-zadaniy-oge" target="_blank" rel="noopener">ОГЭ</a> и <a href="https://fipi.ru/ege/otkrytyy-bank-zadaniy-ege" target="_blank" rel="noopener">ЕГЭ</a>. Храните папку assets рядом с index.html.</p>`);
}
const button=(act,label,cls="secondary")=>`<button class="${cls}" data-act="${act}">${label}</button>`;
const stat=(key,value,label)=>`<div class="stat"><span>${icon(key)}${value}</span><small>${label}</small></div>`;
// Журнал хранит ссылки на локальную базу. Старые попытки открываются отдельно от текущей.
const modes={full:"Полный пробник",one:"Тренировка по номеру",errors:"Работа над ошибками"};
let viewed=null, journal=previous, filterMode="all";
const restore=rec=>({...rec,items:rec.ids.map(id=>byId.get(id))});
function archive(s){
 const {items,...rec}=s;
 rec.ids=items.map(t=>t.id);
 const index=journal.findIndex(a=>a.start===s.start);
 if(index<0)journal.unshift(rec);else journal[index]=rec;
 save("journal",journal);
}
if(session?.end&&!journal.some(a=>a.start===session.start))archive(session);
function attempts(){
 return journal.filter(a=>a.exam===exam&&compatible(a)&&a.end).map(restore);
}
// Одна проверка используется в отчёте, статистике и подборе повторов.
function check(s,t,i){
 const answer=s.answers[i];
 if(!answer.trim())return {status:"skip",points:0};
 if(t.type==="extended"){
  const points=s.grades?.[i];
  return {status:points===undefined?"pending":points===t.primaryScore?"right":"wrong",points:points??0};
 }
 const ok=(t.accepted||[t.correctAnswer]).some(key=>matches(answer,key));
 return {status:ok?"right":"wrong",points:ok?t.primaryScore:0};
}
function summary(list=attempts()){
 const stats=positions(exam).map(n=>({n,right:0,wrong:0,skip:0,pending:0,points:0,max:0}));
 const missed=new Map();
 // Проходим от старых попыток к новым. Пропуски не отменяют предыдущую ошибку.
 for(const s of list.slice().reverse()){
  s.items.forEach((t,i)=>{
   const {status,points}=check(s,t,i),row=stats[t.taskNumber-1];
   row[status]++;
   if(status!=="pending"){row.points+=points;row.max+=t.primaryScore}
   if(status==="right")missed.delete(t.id);
   if(status==="wrong")missed.set(t.id,t);
  });
 }
 return {stats,errors:[...missed.values()].sort((a,b)=>a.taskNumber-b.taskNumber)};
}
const dateText=s=>new Date(s.end).toLocaleString("ru-RU",{dateStyle:"medium",timeStyle:"short"});
function dashboard(tab){
 viewed=null;modal.close();
 const all=attempts(),list=all.filter(a=>filterMode==="all"||a.mode===filterMode);
 const {stats}=summary(list),{errors}=summary(all);
 const historyTab=tab==="history";
 const legacy=journal.filter(a=>a.exam===exam&&!compatible(a)&&(filterMode==="all"||a.mode===filterMode));
 const completed=list.filter(a=>a.mode==="full");
 const best=completed.map(a=>report(a)).filter(r=>!r.pending).map(r=>r.score);
 const correct=stats.reduce((v,r)=>v+r.right,0), checked=stats.reduce((v,r)=>v+r.right+r.wrong+r.skip,0);
 app.innerHTML=`<div class="row"><h1>${historyTab?"История":"Статистика"} · ${exam}</h1>${button("home","На главную")}</div>
 <div class="actions">${button("history","История",historyTab?"primary":"secondary")}${button("stats","Статистика",historyTab?"secondary":"primary")}
 <select aria-label="Экзамен" id="examFilter"><option>ОГЭ</option><option>ЕГЭ</option></select>
 <select aria-label="Режим" id="modeFilter">${Object.entries({all:"Все режимы",...modes}).map(([key,title])=>`<option value="${key}">${title}</option>`).join("")}</select></div>
 <section class="panel stats">
 ${stat("list",list.length,"Попытки")}
 ${stat("award",best.length?Math.max(...best)+" / "+config[exam].max:"—","Лучший пробник")}
 ${stat("target",checked?Math.round(correct/checked*100)+"%":"—","Верно")}
 </section>
 <div class="row review"><p>Осталось исправить по всем режимам · ${errors.length}</p>${errors.length?button("errors","Работа над ошибками","primary"):""}</div>
 ${!list.length?'<p class="panel">В этом разделе пока нет завершённых попыток.</p>':""}
 ${historyTab?list.map(s=>{
  const r=report(s);
  return `<article class="panel row record"><div><strong>${modes[s.mode]}${s.mode==="one"?" № "+(s.items[0].game?"19–21":s.items[0].taskNumber):""}</strong>
  <small>${dateText(s)} · ${r.time}</small></div><div><strong>${r.score} / ${r.max} балл.</strong>
  <small>${r.pending?"На проверке · "+r.pending:s.mode==="full"?r.label+" · "+r.mark:"Заданий · "+s.items.length}</small></div>
  <button class="secondary" data-record="${s.start}">Открыть отчёт</button></article>`;
 }).join(""):`<p>Процент верных ответов учитывает пропуски. Работы на проверке в расчёт не входят. Частичный балл считается ошибкой.</p>
 <div class="scroll" tabindex="0"><table class="breakdown"><thead><tr><th>№</th><th>Тема</th><th>Верно</th><th>Ошибки</th><th>Пропуски</th><th>На проверке</th><th>Баллы</th><th>Точность</th></tr></thead>
 <tbody>${stats.map(r=>{
  const total=r.right+r.wrong+r.skip;
  const pct=total?Math.round(100*r.right/total):0;
  return `<tr><th>${r.n}</th><td>${esc(bank.find(t=>t.exam===exam&&t.taskNumber===r.n)?.topic)}</td>
  <td class="good">${r.right}</td><td class="bad">${r.wrong}</td><td>${r.skip}</td><td>${r.pending}</td><td>${r.max?r.points+" / "+r.max:"—"}</td>
  <td>${total?pct+'%<progress value="'+pct+'" max="100"></progress>':"—"}</td></tr>`;
 }).join("")}</tbody></table></div>`}
 ${historyTab&&legacy.length?`<section class="panel"><h2>Архив прежней базы</h2><p>Часть заданий изменилась или снята. Ответы сохранены без пересчёта и не влияют на статистику.</p>
 ${legacy.map(a=>`<details><summary>${dateText({end:a.end||a.start})} · ${modes[a.mode]||"Попытка"}${a.end?"":" · не завершена"}</summary>
 ${a.ids.map((id,i)=>`<p>${i+1}. ${esc(id)} — ${esc(a.answers[i]||"Пропуск")}</p>`).join("")}</details>`).join("")}</section>`:""}
 <p>Личная история хранится в этом браузере. Ответы передаются преподавателю.</p>`;
 $("#examFilter").value=exam;$("#modeFilter").value=filterMode;
 $("#examFilter").onchange=e=>{exam=e.target.value;dashboard(tab)};
 $("#modeFilter").onchange=e=>{filterMode=e.target.value;dashboard(tab)};
 app.focus();window.scrollTo(0,0);
}
function retryErrors(){
 if($(".scores"))exam=(viewed||session).exam;
 mode="errors";
 start();
}
// В одной группе всегда три карточки одной игры из банка ФИПИ.
const games=new Map();
for(const t of bank.filter(t=>t.game)){
 if(!games.has(t.game))games.set(t.game,[]);
 games.get(t.game).push(t);
}
for(const group of games.values())group.sort((a,b)=>a.taskNumber-b.taskNumber);
// В тренировке фиксируем ответ только после явной отправки.
// В пробнике не создаём подсказок до завершения всей работы.
function feedback(i){
 if(session.mode==="full")return "";
 const t=session.items[i],manual=t.type==="extended";
 if(!session.checked?.[i]){
  const hint=manual?"":([25,27].includes(t.taskNumber)?"Ctrl + Enter":"Enter");
  return `<div class="feedback" data-feedback="${i}" aria-live="polite">
   <button class="primary" data-check="${i}" ${session.answers[i].trim()?"":"disabled"}>${manual?"Сдать ответ":"Проверить ответ"}</button>
   <small>${hint}</small></div>`;
 }
 const right=check(session,t,i).status==="right";
 const values=t.accepted||[t.correctAnswer];
 const text=manual?"Ответ сохранён. Работу проверяет преподаватель.":right?"✓ Верно":"✗ Неверно";
 const label=manual?"Пример решения":values.length>1?"Допустимые ответы":"Правильный ответ";
 return `<div class="feedback verdict ${manual?"":right?"good":"bad"}" role="status" tabindex="-1" data-feedback="${i}">
  <strong>${text}</strong>
  ${t.correctAnswer?`<div>${label}</div>${values.map(v=>`<div class="key">${esc(v)}</div>`).join("")}`:"<div>Эталон для этой работы отсутствует.</div>"}
  ${manual?"":"<small>Проверено в банке ФИПИ</small>"}</div>`;
}
function sendAnswer(i){
 if(!session||session.end||session.mode==="full"||session.checked?.[i])return;
 if(expired())return finish();
 if(!session.answers[i]?.trim())return;
 session.checked??={};
 session.checked[i]=true;
 log("answer",i);
 persist();
 const field=document.querySelector('[data-answer="'+i+'"]')||$("#answer");
 if(field)field.readOnly=true;
 const slot=$('[data-feedback="'+i+'"]');
 slot.outerHTML=feedback(i);
 const message=$('[data-feedback="'+i+'"]');
 message.focus({preventScroll:true});
 message.scrollIntoView({block:"nearest"});
 const jump=$('.jump [data-index="'+i+'"]');
 const status=check(session,session.items[i],i).status;
 jump.classList.add(status);
}
app.addEventListener("keydown",event=>{
 if(event.key!=="Enter"||event.isComposing||event.target.name!=="answer"||session.mode==="full")return;
 if(event.target.tagName==="TEXTAREA"&&!event.ctrlKey&&!event.metaKey)return;
 event.preventDefault();
 sendAnswer(Number(event.target.dataset.answer??session.index));
});

function gameBlock(t,indices){
 return games.get(t.game).map(q=>{
  const i=indices.find(j=>session.items[j].id===q.id);
  return `<section class="gamepart"><div class="row"><h2>№ ${q.taskNumber}</h2><a href="${esc(q.sourceUrl)}" target="_blank" rel="noopener">ФИПИ · ${esc(q.code)} ↗</a></div>
   <div class="rich">${q.html}</div>
   ${i===undefined?"<small>Для контекста · повторять не нужно</small>":`<label for="game${i}">Ответ № ${q.taskNumber}${q.taskNumber===20?" · через пробел":""}</label>
   <input type="text" autocomplete="off" name="answer" data-answer="${i}" id="game${i}" ${session.checked?.[i]?"readonly":""} value="${esc(session.answers[i])}">${feedback(i)}`}</section>`;
 }).join("");
}

function showHome(){
 port.postMessage({idle:true});
 viewed=null;
 clearInterval(timer);
 modal.close();
 if(timed(session)&&!session.end){
  if(expired())return finish();
  timer=setInterval(()=>{if(expired())finish()},500);
 }
 const cfg=config[exam], pool=poolForExam();
 const nums=positions(exam).filter(n=>pool.some(t=>t.taskNumber===n));
 if(!nums.includes(number))number=nums[0]||1;
 const errors=summary().errors;
 if(exam==="ЕГЭ"&&[20,21].includes(number))number=19;
 const selected=mode==="errors"?errors:pool.filter(t=>t.taskNumber===number||number===19&&t.game);
 const full=mode==="full";
 const pick=(group,value,title,sub,art)=>`<label class="pick ${group}">
 ${group==="mode"?'<span class="tile">'+icon(art)+'</span>':`<svg class="art" aria-hidden="true"><use href="#${art}"/></svg>`}
 <span><strong>${title}</strong><small>${sub}</small></span>
 <input type="radio" name="${group}" value="${value}" ${(group==="exam"?exam:mode)===value?"checked":""}></label>`;
 app.innerHTML=`<div class="row"><h1>Тренажёр по информатике</h1><nav>${button("history",icon("clock")+"История")}${button("stats",icon("award")+"Статистика")}</nav></div>
 <p>Задания из официальных банков ФИПИ · Все краткие ответы проверены</p>
 ${session?`<div class="panel row">${session.exam} · ${session.end?"Последний результат":"Задание "+(session.index+1)+" из "+session.items.length} ${button("resume",session.end?"К результатам":"Продолжить","primary")}</div>`:""}
 <fieldset><legend>Выберите экзамен</legend><div class="grid">
 ${pick("exam","ОГЭ","ОГЭ","9 класс","books")}${pick("exam","ЕГЭ","ЕГЭ","11 класс","laptop")}</div></fieldset>
 <fieldset><legend>Режим подготовки</legend><div class="grid modes">
 ${pick("mode","full","Полный пробник","Все задания с таймером","list")}
 ${pick("mode","one","По номеру","Тренировка без таймера","target")}
 ${pick("mode","errors","Работа над ошибками","К повторению · "+errors.length,"book")}</div></fieldset>
 ${mode!=="one"?"":`<select aria-label="Номер задания" id="number">${(nums.length?nums:positions(exam)).filter(n=>exam!=="ЕГЭ"||![20,21].includes(n)).map(n=>`<option value="${n}" ${number===n?"selected":""}>№ ${exam==="ЕГЭ"&&n===19?"19–21":n} · ${esc(pool.find(t=>t.taskNumber===n)?.topic||"Нет заданий")}</option>`).join("")}</select>`}
 ${mode==="errors"?"<p>Здесь собраны неверные и частично верные ответы. Получите полный балл за задание, чтобы убрать его из списка. Пропуски и работы без оценки не добавляются.</p>":""}
 ${full?"":"<p>Решайте в своём темпе. После проверки ответ изменить нельзя. Завершите тренировку, когда будете готовы.</p>"}
 <section class="summary panel"><div class="stats">
 ${stat("file",full?cfg.count:selected.length,"Заданий")}
 ${full?stat("clock",cfg.time+" мин","Время"):stat("clock","Без лимита","Время")}
 ${stat("award",full?cfg.max:selected.reduce((sum,t)=>sum+t.primaryScore,0),"Макс. балл")}</div>
 ${mode==="errors"&&!errors.length?"<p>Пока нет ошибок для повтора.</p>":button("start","Начать "+icon("arrow"),"primary")}</section>
 <div class="notice">${icon("db")}${bank.length?`Доступно для ${exam} — ${pool.length} из ${bank.filter(t=>t.exam===exam).length} · Номеров ${nums.length} из ${cfg.count}`:"База заданий пуста"}
 ${button("help","О базе","link")}</div>`;
}
app.onchange=e=>{
 const el=e.target;
 if(el.name==="exam")exam=el.value;
 else if(el.name==="mode")mode=el.value;
 else if(el.id==="number")number=+el.value;
 else return;
 showHome();
 $(el.id?"#"+el.id:`[name="${el.name}"]:checked`).focus({preventScroll:true});
};
function start(replace=false){
 if(mode==="errors"&&!summary().errors.length)return showHome();
 const pool=poolForExam();
 const missing=positions(exam).filter(n=>!pool.some(t=>t.taskNumber===n));
 if(!pool.length||mode==="full"&&missing.length){
  dialog(pool.length?"Вариант пока неполный":"Нет заданий для "+exam,`<p>${pool.length?"Добавьте задания для позиций № "+missing.join(", ")+".":"Проверьте файл tasks.js."}</p>
  <div class="actions">${pool.length?button("practice","Тренировка по номеру","primary"):""}${button("help","Как добавить задания")}</div>`);
  return;
 }
 if(session&&!session.end&&!replace){
  dialog("Начать заново?",`<p>Текущая попытка и ответы будут заменены.</p><div class="actions">${button("replace","Начать заново","primary")}${button("resume","Продолжить попытку")}</div>`);return;
 }
 if(mode==="errors"){
  const items=summary().errors;
  items.sort((a,b)=>(a.game?19:a.taskNumber)-(b.game?19:b.taskNumber)||String(a.game||"").localeCompare(b.game||"")||a.taskNumber-b.taskNumber);
  return begin(items);
 }
 const shuffled=pool.sort(()=>Math.random() - 0.5);
 const items=mode==="full"?positions(exam).map(n=>shuffled.find(t=>t.taskNumber===n)):shuffled.filter(t=>t.taskNumber===number);
 if(mode==="one"&&exam==="ЕГЭ"&&number===19)return begin(items.flatMap(t=>games.get(t.game)));
 // Вопросы одной игры объединены по общему идентификатору.
 if(mode==="full"&&exam==="ЕГЭ"){
  const game=items[18].id;
  for(const n of [20,21])items[n-1]=shuffled.find(t=>t.taskNumber===n&&t.game===game)??items[n-1];
 }
 begin(items);
}
function begin(items){
 viewed=null;
 const now=Date.now();
 session={run:crypto.randomUUID(),revision:"fipi",exam,mode,items,index:0,answers:items.map(()=>""),start:now};
 if(timed(session))session.deadline=now+config[exam].time*60000;
 log("start",0);
 solve();
}

// Таймер привязан к абсолютному сроку, в том числе после перезагрузки.
const duration=seconds=>[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(v=>String(v).padStart(2,"0")).join(":");
function tick(){
 const left=Math.ceil((session.deadline-Date.now())/1000);
 if(left<=0)return finish();
 $("#timer").textContent=duration(left);
 $("#timer").classList.toggle("bad",left<300);
}
function solve(){
 viewed=null;
 clearInterval(timer);modal.close();
 exam=session.exam;
 if(session.end)return results();
 const {items,index:i,answers}=session,t=items[i];
 const indices=t.game?items.flatMap((q,j)=>q.game===t.game?[j]:[]):[i];
 for(const j of indices) log("view",j);
 const first=indices[0],end=indices.at(-1),last=end===items.length-1;
 const answer=answers[i],extended=t.type==="extended";
 persist();

 const multiline=session.exam==="ЕГЭ"&&[25,27].includes(t.taskNumber);
 const links=(t.attachments||[]).map(([file,label])=>`<a class="secondary" download="${esc(label)}" href="assets/${encodeURIComponent(file)}">${icon("file")} Скачать ${esc(label)}</a>`).join(" ");
 const files=(t.files||[]).filter(f=>/^[^\\/:]+$/.test(f)).map(f=>`<a download href="./${encodeURIComponent(f)}">${esc(f)}</a>`).join(" · ");
 app.innerHTML=`<div class="row"><h2>${session.exam} · ${first===end?"Задание "+(i+1):"Задания "+(first+1)+"–"+(end+1)} из ${items.length}</h2>${timed(session)?'<span id="timer" role="timer"></span>':""}</div>
 <progress aria-label="Прогресс" max="${items.length}" value="${end+1}"></progress>
 <div class="jump">${items.map((q,j)=>`<button data-index="${j}" class="${session.checked?.[j]?check(session,q,j).status:""} ${answers[j].trim()?"filled":""} ${t.game&&indices.includes(j)?"linked":""}" ${i===j?'aria-current="step"':""}>${j+1}</button>`).join("")}</div>
 <section class="panel">${t.game?gameBlock(t,indices):`<div class="row"><h2>№ ${t.taskNumber} · ${esc(t.topic)}</h2><a href="${esc(t.sourceUrl)}" target="_blank" rel="noopener">ФИПИ · ${esc(t.code)} ↗</a></div>
 <div class="${t.html?"rich":"condition"}">${t.html||esc(t.condition)}</div>${files}
 ${links?`<div class="actions">${links}</div>`:""}
 ${extended?"<p>Сохраните работу отдельно. Укажите имя файла или вставьте решение ниже.</p>":multiline||/\s/.test(t.correctAnswer)?"<p>Разделяйте значения пробелами.</p>":""}
 ${t.type==="choice"?`<fieldset><legend>Выберите ответ</legend>${t.options.map(o=>`<label class="option"><input type="radio" name="answer" value="${esc(o)}" ${answer===o?"checked":""}>${esc(o)}</label>`).join("")}</fieldset>`:
 `<div class="answer"><label for="answer">Ваш ответ${extended?" · проверяется экспертом":""}</label>
 ${extended||multiline?`<textarea id="answer" name="answer" ${session.checked?.[i]?"readonly":""}>${esc(answer)}</textarea>`:`<input type="text" autocomplete="off" id="answer" name="answer" ${session.checked?.[i]?"readonly":""} value="${esc(answer)}">`}</div>${feedback(i)}`}`}
 <div class="actions"><button class="secondary" data-index="${first-1}" ${first?"":"disabled"}>Назад</button>
 ${last?"":button("skip","Пропустить","muted")+`<button class="primary" data-index="${end+1}">Вперёд →</button>`}</div></section>
 <div class="actions row">${button("home","На главную","muted")}${button("confirm",timed(session)?"Завершить вариант":"Завершить тренировку",last?"primary":"secondary")}</div>`;
 app.focus();window.scrollTo(0,0);
 const jump=$(".jump"),active=$("[aria-current]");
 if(active.offsetTop-jump.offsetTop+active.offsetHeight>jump.clientHeight)
  jump.scrollTop=active.offsetTop-jump.offsetTop-48;
 if(timed(session)){timer=setInterval(tick,500);tick()}
}
app.oninput=e=>{
 if(e.target.name!=="answer")return;
 if(expired())return finish();
 const idx=Number(e.target.dataset.answer??session.index);
 if(session.checked?.[idx])return;
 session.answers[idx]=e.target.value;
 const submit=$('[data-check="'+idx+'"]');
 if(submit)submit.disabled=!e.target.value.trim();
 $(`.jump [data-index="${idx}"]`).classList.toggle("filled",!!e.target.value.trim());
 persist();
};
function confirmEnd(){
 const empty=session.answers.filter(a=>!a.trim()).length;
 dialog(timed(session)?"Завершить вариант?":"Завершить тренировку?",`<p>${empty?"Без ответа осталось заданий: "+empty+". ":""}После завершения изменить ответы нельзя.</p><div class="actions">${button("finish","Завершить","primary")}${button("cancel","Вернуться")}</div>`);
}
function finish(){
 viewed=null;exam=session.exam;
 clearInterval(timer);modal.close();
 session.end=timed(session)?Math.min(Date.now(),session.deadline):Date.now();
 session.items.forEach((_,j)=>{if(!session.checked?.[j])log("answer",j)});
 log("finish",0);
 persist();archive(session);results();
}
// Для числа разрешаем пробелы. В последовательности нескольких ответов сохраняем границы.
function matches(a,b){
 const norm=v=>String(v).normalize("NFC").trim().toLowerCase().replaceAll("ё","е").replaceAll("−","-").replace(/\s+/g," ");
 const expected=norm(b);
 return !!norm(a)&&(/^[-+]?\d+([.,]\d+)?$/.test(expected)?norm(a).replaceAll(" ",""):norm(a))===expected;
}
const headers=["№","Тема","Ваш ответ","Правильный ответ","Статус","Балл","Пояснение"];
function report(s=viewed||session){
 const oge=s.exam==="ОГЭ";
 let score=0,max=0,pending=0;
 const rows=s.items.map((t,i)=>{
  const a=s.answers[i],manual=t.type==="extended"&&!!a.trim();
  const {status,points}=check(s,t,i),ok=status==="right";
  const grade=status==="pending"?undefined:points;
  if(status==="pending")pending++;
  max+=t.primaryScore;score+=points;
  return [t.taskNumber,t.topic,a.trim()?a:"—",t.accepted?.join(" / ")??t.correctAnswer??"По критериям",manual?(grade===undefined?"На проверке":"Проверено"):ok?"✓ Верно":a.trim()?"✗ Ошибка":"✗ Пропуск",
   (manual&&grade===undefined?"—":points)+" / "+t.primaryScore,t.explanation||(manual?(grade===undefined?"Проверяет эксперт":"Оценено вручную"):ok?"Ответ совпал":"Сверьте с эталоном")];
 });
 const full=s.mode==="full";
 const grade=score<5?2:score<11?3:score<17?4:5;
 const mark=!full?"—":oge?grade:Math.round(score*100/29);
 const label=oge?"Оценка":"Вторичные баллы";
 const time=duration(Math.floor((s.end-s.start)/1000));
 const note=[full&&s.end===s.deadline?"Время вышло.":"",
 pending?"Предварительный результат. На ручной проверке: "+pending+". После синхронизации ответы доступны преподавателю.":"",
 !full?"В тренировке рассчитываются только первичные баллы.":oge?"Оценки ОГЭ: 0–4 → 2, 5–10 → 3, 11–16 → 4, 17–21 → 5.":"Демонстрационная шкала ЕГЭ: первичные баллы × 100 / 29 с округлением. Ежегодная шкала ФИПИ может отличаться."].filter(Boolean).join(" ");
 return {score,max,mark,label,time,note,rows,pending};
}
function results(){
 const session=currentSession();
 const r=report();
 app.innerHTML=`<h1>Результаты · ${session.exam}</h1><p>${modes[session.mode]} · ${dateText(session)}</p>
 <section class="panel stats scores"><div><strong>${r.score} / ${r.max}</strong><small>Первичные баллы</small></div>
 <div><strong>${r.mark}</strong><small>${r.label}</small></div><div><strong>${r.time}</strong><small>Время выполнения</small></div></section>
 <p>${r.note}</p>
 <div class="scroll" tabindex="0"><table><thead><tr>${headers.map(h=>"<th>"+h+"</th>").join("")}</tr></thead>
 <tbody>${r.rows.map((row,i)=>`<tr>${row.map((v,j)=>`<td class="${j!==4?"":v.startsWith("✓")?"good":v.startsWith("✗")?"bad":"muted"}">${esc(v)}${j===3&&session.items[i].answerUrl?`<small><a target="_blank" rel="noopener" href="${esc(session.items[i].answerUrl)}">Источник · OpenFIPI ↗</a></small>`:""}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
 <div class="actions">${viewed?"":button("again","Пройти ещё раз","primary")}${button("history","История")}${button("stats","Статистика")}${summary().errors.length?button("errors","Работа над ошибками"):""}${button("home","На главную")}${button("download","Скачать результат (txt)")}</div>`;
 app.focus();window.scrollTo(0,0);
}
function currentSession(){return viewed||session}
function download(){
 const session=currentSession();
 const r=report(),a=document.createElement("a");
 const text=[session.exam,"Краткие ответы проверены в банке ФИПИ. Исходные ключи — OpenFIPI.","Первичные баллы: "+r.score+" / "+r.max,r.label+": "+r.mark,"Время: "+r.time,r.note,"",headers.join("\t"),...r.rows.map(row=>row.map(v=>String(v).replace(/\s+/g," ")).join("\t"))].join("\r\n");
 a.href=URL.createObjectURL(new Blob(["\uFEFF",text],{type:"text/plain;charset=utf-8"}));
 a.download="ИнфоКод-"+session.exam+".txt";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
const actions={
 history:()=>dashboard("history"),stats:()=>dashboard("stats"),errors:retryErrors,
 start:()=>start(),replace:()=>start(true),help,home:showHome,

 practice:()=>{mode="one";showHome()},resume:solve,
 again:()=>{exam=session.exam;mode=session.mode;begin(session.items)},
 skip:()=>{session.index=Number($(".actions [data-index].primary").dataset.index);solve()},confirm:confirmEnd,cancel:()=>modal.close(),finish,download
};
document.addEventListener("click",e=>{
 const b=e.target.closest("button");
 if(!b)return;
 if(b.dataset.check!==undefined)return sendAnswer(Number(b.dataset.check));
 if(b.dataset.record){
  const found=attempts().find(a=>a.start===Number(b.dataset.record));
  if(!found)return;
  viewed=found.start===session?.start?null:found;
  results();
 }else if(b.dataset.index!==undefined){session.index=Number(b.dataset.index);solve()}
 else if(b.dataset.act)actions[b.dataset.act]();
});
if(session){exam=session.exam;mode=session.mode;number=session.items[0].taskNumber}
if(session&&!session.end)solve();else showHome();

});
