-- Одно подтверждение на сеанс. Секрет передаётся только в пределах вкладки.
create table if not exists public.trainer_confirmations(
 session_id uuid primary key, account uuid not null references auth.users on delete cascade,
 ticket uuid, expires_at timestamptz not null, confirmed_until timestamptz
);
alter table public.trainer_confirmations enable row level security;
revoke all on public.trainer_confirmations from public,anon,authenticated;

create or replace function public.trainer_confirm() returns uuid
language plpgsql security definer set search_path='' as $$
declare token uuid:=gen_random_uuid(); sid uuid:=(auth.jwt()->>'session_id')::uuid;
begin
 if sid is null or public.my_role()='none' then return null; end if;
 delete from public.trainer_confirmations where expires_at<now() and coalesce(confirmed_until,expires_at)<now();
 insert into public.trainer_confirmations(session_id,account,ticket,expires_at)
 values(sid,auth.uid(),token,now()+interval '60 seconds')
 on conflict(session_id) do update set ticket=excluded.ticket,expires_at=excluded.expires_at;
 return token;
end $$;

create or replace function public.trainer_enter(token uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 update public.trainer_confirmations set ticket=null,confirmed_until=now()+interval '12 hours'
 where account=auth.uid() and session_id=(auth.jwt()->>'session_id')::uuid
 and expires_at>now() and ticket=token and public.my_role()<>'none';
 return found;
end $$;

create or replace function public.trainer_confirmed() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from public.trainer_confirmations c join auth.sessions s on s.id=c.session_id and s.user_id=c.account
 where c.account=auth.uid() and c.session_id=(auth.jwt()->>'session_id')::uuid and c.confirmed_until>now())
$$;
revoke execute on function public.trainer_confirm(),public.trainer_enter(uuid),public.trainer_confirmed() from public,anon;
grant execute on function public.trainer_confirm(),public.trainer_enter(uuid),public.trainer_confirmed() to authenticated;
alter policy trainer_download on storage.objects using(bucket_id='trainer-private' and (select public.trainer_confirmed()) and exists(
 select from public.my_student_ids() as s(id)
 where public.trainer_path(s.id)=split_part(name,'/',1)||'/'||split_part(name,'/',2)));