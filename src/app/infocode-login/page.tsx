"use client";

import { useEffect } from "react";
import { useStore } from "@/lib/store";

// Возвращаемся только на фиксированный сайт, без параметров сессии в URL.
export default function InfoCodeLogin(){
  const {session}=useStore();
  useEffect(()=>{
    if(session)window.location.replace("/infocode/");
  },[session]);
  return <p className="p-6 text-center">{session?"Открываем ИнфоКод…":"Для входа нужен облачный кабинет."}</p>;
}
