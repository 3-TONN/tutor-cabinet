"use client";

import {useEffect,useState} from "react";
import {supabase} from "@/lib/backend";
import {Button,Input} from "./ui";

// Секрет настройки остаётся в памяти компонента до подтверждения.
export function SecondFactor({challenge=false}:{challenge?:boolean}){
  const [factor,setFactor]=useState("");
  const [qr,setQR]=useState("");
  const [code,setCode]=useState("");
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState("");
  useEffect(()=>{
    let alive=true;
    async function read(){
      try {
        const {data,error}=await supabase().auth.mfa.listFactors();
        if(error) throw error;
        const id=data.totp.find(f=>f.status==="verified")?.id;
        if(!alive)return;
        if(!id && challenge) throw Error();
        setFactor(id||"");
      }catch{if(alive)setError("Не удалось получить способ входа. Обновите страницу.");}
      finally{if(alive)setBusy(false);}
    }
    void read();
    return ()=>{alive=false};
  },[challenge]);
  async function enroll(){
    setBusy(true);setError("");
    try{
      const {data,error}=await supabase().auth.mfa.enroll({factorType:"totp",issuer:"Tutor Cabinet",friendlyName:"Кабинет "+new Date().toISOString()});
      if(error)throw error;
      setFactor(data.id);
      setQR(data.totp.qr_code);
    }catch{setError("Не удалось начать подключение. Повторите попытку.");}
    finally{setBusy(false);}
  }
  async function verify(){
    setBusy(true);setError("");
    try {
      const {error}=await supabase().auth.mfa.challengeAndVerify({factorId:factor,code});
      if(error)throw error;
      setQR("");
      location.reload();
    }catch{setCode("");setError("Проверьте код, время на телефоне и подключение к интернету.");setBusy(false);}
  }
  return <section className="space-y-3 mb-4 text-sm">
    <h2 className="font-semibold text-lg">{challenge?"Подтвердите вход":"Двухфакторная защита"}</h2>
    {busy && <p role="status">Проверяем…</p>}
    {error && <p role="alert" className="text-signal">{error}</p>}
    {!challenge && !factor && !busy && <>
      <p>Понадобится приложение для кодов на телефоне. Сохраните резервную копию в защищённом месте. При потере телефона может понадобиться помощь администратора Supabase.</p>
      <Button onClick={enroll}>Подключить приложение</Button>
    </>}
    {qr && <><p>Отсканируйте QR-код в приложении для кодов. Никому его не отправляйте.</p>
      <img src={qr} alt="QR-код для подключения второго фактора" width={210} height={210}/></>}
    {factor && (challenge||qr) && <form className="space-y-3" onSubmit={e=>{e.preventDefault();void verify();}}>
      <label>Шесть цифр из приложения<Input autoFocus required autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value)}/></label>
      <Button type="submit" disabled={busy||code.length!==6}>Подтвердить</Button>
    </form>}
    {!challenge && factor && !qr && !busy && <p>Защита включена. При новом входе нужен код из приложения.</p>}
  </section>;
}
