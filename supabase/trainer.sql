-- Выполнить один раз после schema.sql. Клиенту доступны только чтение своих отчётов и RPC.
begin;
create table public.trainer_bank(
 owner_id uuid primary key references auth.users on delete cascade,
 version uuid not null, catalog jsonb not null
);
create table public.trainer_access(
 sid uuid primary key references public.students on delete cascade,
 owner_id uuid not null references auth.users on delete cascade,
 account uuid not null references auth.users on delete cascade,
 email text not null, seen timestamptz, current_task text
);
create table public.trainer_events(
 id uuid primary key, sid uuid not null references public.students on delete cascade,
 owner_id uuid not null references auth.users on delete cascade, account uuid not null,
 received timestamptz default now(), happened timestamptz not null,
 kind text not null check(kind in ('portal','open','start','view','answer','finish')),
 run uuid, mode text, task text, exam text, num int, topic text, code text,
 answer text, verdict text, points int, maximum int
);
create index trainer_log on public.trainer_events(sid,happened desc,id);
create unique index trainer_once on public.trainer_events(account,sid,run,task) where kind='answer';
alter table public.trainer_bank enable row level security;
alter table public.trainer_access enable row level security;
alter table public.trainer_events enable row level security;
revoke all on public.trainer_bank,public.trainer_access,public.trainer_events from public,anon,authenticated;
grant select on public.trainer_access,public.trainer_events to authenticated;
create policy trainer_roster on public.trainer_access for select to authenticated using(owner_id=auth.uid() and public.is_tutor());
create policy trainer_report on public.trainer_events for select to authenticated using(owner_id=auth.uid() and public.is_tutor());

create function public.trainer_assign(student uuid, address text) returns void language plpgsql security definer set search_path='' as $$
declare a uuid;
begin
 if not public.is_tutor() or not exists(select from public.students s where s.id=student and s.tutor_id=auth.uid()) then raise exception 'Нет доступа'; end if;
 if address is null then delete from public.trainer_access where sid=student; return; end if;
 select u.id into a from auth.users u join public.students s on s.id=student
 where lower(u.email)=lower(address) and lower(u.email)=any(s.portal_emails) and u.email_confirmed_at is not null and s.status='active';
 if a is null then raise exception 'Нужен подтверждённый аккаунт из карточки активного ученика'; end if;
 insert into public.trainer_access(sid,owner_id,account,email) values(student,auth.uid(),a,lower(address))
 on conflict(sid) do update set owner_id=excluded.owner_id,account=a,email=excluded.email,seen=null,current_task=null;
end $$;

create function public.trainer_publish(v uuid, entries jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_tutor() or jsonb_array_length(entries)<1 then raise exception 'Нет доступа'; end if;
 insert into public.trainer_bank select auth.uid(),v,jsonb_object_agg(e->>'id',e) from jsonb_array_elements(entries) e
 on conflict(owner_id) do update set catalog=excluded.catalog,version=v;
end $$;

-- Идентификатор аккаунта, действующий адрес и принадлежность карточки сверяются при каждом запросе.
create function public.trainer_owner(student uuid) returns uuid language sql stable security definer set search_path='' as $$
 select a.owner_id from public.trainer_access a join public.students s on s.id=a.sid and s.tutor_id=a.owner_id
 join auth.users u on u.id=a.account join public.tutors t on t.user_id=a.owner_id
 where a.sid=student and a.account=auth.uid() and s.status='active' and u.email_confirmed_at is not null
 and lower(u.email)=a.email and a.email=any(s.portal_emails)
$$;
create function public.trainer_path(student uuid) returns text language sql stable security definer set search_path='' as $$
 select owner_id::text||'/'||version::text from public.trainer_bank where owner_id=public.trainer_owner(student)
$$;

-- Преподаватель может запросить только путь к своему опубликованному банку.
create function public.trainer_tutor_path() returns text language sql stable security definer set search_path='' as $$
 select owner_id::text||'/'||version::text from public.trainer_bank
 where owner_id=auth.uid() and public.is_tutor()
$$;
revoke execute on function public.trainer_tutor_path() from public,anon;
grant execute on function public.trainer_tutor_path() to authenticated;

insert into storage.buckets(id,name,public) values('trainer-private','trainer-private',false);
create policy trainer_upload on storage.objects for all to authenticated
 using(bucket_id='trainer-private' and split_part(name,'/',1)=auth.uid()::text and public.is_tutor())
 with check(bucket_id='trainer-private' and split_part(name,'/',1)=auth.uid()::text and public.is_tutor());
create policy trainer_download on storage.objects for select to authenticated
 using(bucket_id='trainer-private' and exists(
 select from public.my_student_ids() as s(id)
 where public.trainer_path(s.id)=split_part(name,'/',1)||'/'||split_part(name,'/',2)));

create function public.trainer_norm(val text) returns text language sql immutable set search_path='' as $$
 select trim(regexp_replace(translate(lower(normalize(val)),'ё−','е-'),'[[:space:]]+',' ','g'))
$$;
create function public.trainer_record(student uuid, batch jsonb, active boolean, focus_task text)
 returns boolean language plpgsql security definer set search_path='' as $$
declare teacher uuid:=public.trainer_owner(student); e jsonb; k jsonb; result text; val text; catalog_data jsonb;
begin
 if teacher is null then return false; end if;
 if active then
  update public.trainer_access set seen=now(),current_task=left(focus_task,100) where sid=student and account=auth.uid();
 end if;
 if octet_length(batch::text)>8388608 or jsonb_array_length(batch)>100 then raise exception 'Слишком большой пакет'; end if;
 if jsonb_array_length(batch)>0 then
  select catalog into catalog_data from public.trainer_bank where owner_id=teacher;
 end if;
 for e in select value from jsonb_array_elements(batch) loop
  -- Один вход может одновременно открыть кабинет в нескольких вкладках.
  if e->>'kind' in ('open','portal') then
   perform pg_advisory_xact_lock(hashtextextended(student::text,0));
   if exists(select from public.trainer_events t where t.sid=student and t.account=auth.uid()
    and t.kind=e->>'kind' and t.happened between (e->>'at')::timestamptz-interval '5 seconds'
    and (e->>'at')::timestamptz+interval '5 seconds') then continue; end if;
  end if;
  k:=catalog_data->(e->>'task'); result:=null; val:=null;
  if e->>'kind' in ('answer','view','start','finish') and (k is null or e->>'run' is null or coalesce(e->>'mode','') not in ('one','full','errors')) then raise exception 'Неизвестное задание'; end if;
  if e->>'kind'='answer' then
   val:=coalesce(e->>'answer','');
   result:=case when public.trainer_norm(val)='' then 'skip'
    when k->'keys'='null'::jsonb then 'pending'
    when exists(select from jsonb_array_elements_text(k->'keys') as x(key)
     where public.trainer_norm(key)=case when public.trainer_norm(key) ~ '^[-+]?[0-9]+([.,][0-9]+)?$'
      then replace(public.trainer_norm(val),' ','') else public.trainer_norm(val) end) then 'right' else 'wrong' end;
  end if;
  insert into public.trainer_events(id,sid,owner_id,account,happened,kind,run,mode,task,exam,num,topic,code,answer,verdict,points,maximum)
  values((e->>'id')::uuid,student,teacher,auth.uid(),least(now(),(e->>'at')::timestamptz),e->>'kind',(e->>'run')::uuid,e->>'mode',e->>'task',
   k->>'exam',(k->>'num')::int,k->>'topic',k->>'code',val,result,case when result='right' then (k->>'points')::int else 0 end,(k->>'points')::int)
  on conflict do nothing;
 end loop;
 return true;
end $$;
revoke execute on function public.trainer_owner(uuid), public.trainer_assign(uuid,text),public.trainer_publish(uuid,jsonb),public.trainer_path(uuid),public.trainer_record(uuid,jsonb,boolean,text) from public,anon,authenticated;
grant execute on function public.trainer_assign(uuid,text),public.trainer_publish(uuid,jsonb),public.trainer_path(uuid),public.trainer_record(uuid,jsonb,boolean,text) to authenticated;
-- Ручная оценка доступна только владельцу журнала, только для практической части.
create function public.trainer_grade(event_id uuid,score int) returns void language plpgsql security definer set search_path='' as $$
begin
 update public.trainer_events set points=score, verdict=case when score=maximum then 'right' else 'wrong' end
 where id=event_id and owner_id=auth.uid() and public.is_tutor() and kind='answer' and verdict<>'skip'
 and exam='ОГЭ' and num between 13 and 16 and score between 0 and maximum;
 if not found then raise exception 'Невозможно выставить оценку'; end if;
end $$;
revoke execute on function public.trainer_grade(uuid,int) from public,anon;
grant execute on function public.trainer_grade(uuid,int) to authenticated;
commit;
