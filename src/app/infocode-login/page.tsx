"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/backend";
import { Button } from "@/components/ui";

// Возвращаемся только на фиксированный сайт, без параметров сессии в URL.
export default function InfoCodeLogin(){
  const {session,role}=useStore();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  if(!session)return <p className="p-6 text-center">Для входа нужен облачный кабинет.</p>;
  const teacher=role==="tutor";
  async function proceed(switchUser=false){
    setBusy(true);
    setError("");
    try {
      sessionStorage.removeItem("infocode.confirm");
      if(switchUser){
        const result=await supabase().auth.signOut({scope:"local"});
        if(result.error)throw result.error;
        return;
      }
      const {data,error}=await supabase().auth.getUser();
      if(error||!data.user||data.user.id!==session?.user.id)throw Error();
      // Подтверждение действует один раз в текущей вкладке. Права проверяет Supabase.
      sessionStorage.setItem("infocode.confirm",JSON.stringify({user:data.user.id,at:Date.now()}));
      window.location.replace("/infocode/?confirmed=1");
    } catch {
      setError("Не удалось подтвердить аккаунт. Проверьте соединение и разрешите хранение данных в браузере.");
      setBusy(false);
    }
  }
  return <main className="min-h-screen flex items-center justify-center p-4">
    <section className="glass glass-strong w-full max-w-md rounded-3xl p-7 space-y-5">
      <p className="text-sm text-graphite">Tutor Cabinet · ИнфоКод</p>
      <h1 className="text-2xl font-bold">Подтвердите аккаунт</h1>
      <p className="font-semibold break-all">{session.user.email}</p>
      <p className="text-sm text-graphite">{teacher?"Личные тренировки и пробники сохраняются в этом браузере отдельно от ученического журнала.":role==="student"?"Преподаватель увидит ваши посещения, задания и отправленные ответы.":"Этот аккаунт не привязан к ученику. Выберите другой аккаунт."}</p>
      {error&&<p role="alert">{error}</p>}
      {role!=="none"&&<Button className="w-full" disabled={busy} onClick={()=>proceed()}>{teacher?"Начать личную тренировку":"Продолжить в ИнфоКод"}</Button>}
      <Button variant="secondary" className="w-full" disabled={busy} onClick={()=>proceed(true)}>Сменить аккаунт</Button>
      <a className="block text-center text-sm underline" href={teacher?"/tutor-cabinet/trainer/":"/tutor-cabinet/"}>{teacher?"Результаты учеников":"Вернуться в кабинет"}</a>
    </section>
  </main>;
}
