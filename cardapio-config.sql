-- Execute no SQL Editor do mesmo projeto Supabase. Não altera tabelas existentes.
create table if not exists public.lu_menu (slot text primary key check(slot in ('rascunho','publicado')), payload jsonb not null check(jsonb_typeof(payload)='array'), rev integer not null default 1);
alter table public.lu_menu enable row level security;
revoke all on public.lu_menu from anon, authenticated;
grant select on public.lu_menu to anon, authenticated;
create policy lu_menu_public_read on public.lu_menu for select to anon, authenticated using (slot='publicado');
create policy lu_menu_staff_read on public.lu_menu for select to authenticated using (slot='rascunho' and exists(select 1 from public.loja_usuarios where id::text=auth.uid()::text));
create or replace function public.lu_menu_save(expected integer,payload jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare nextrev integer;
begin
 if auth.uid() is null or not exists(select 1 from public.loja_usuarios where id::text=auth.uid()::text) then raise exception 'Não autorizado'; end if;
 if expected=0 then insert into public.lu_menu(slot,payload,rev) values('rascunho',payload,1) on conflict do nothing returning rev into nextrev;
 else update public.lu_menu m set payload=lu_menu_save.payload,rev=m.rev+1 where slot='rascunho' and rev=expected returning rev into nextrev; end if;
 if nextrev is null then raise exception 'Versão desatualizada'; end if; return nextrev;
end $$;
create or replace function public.lu_menu_publish(expected integer,payload jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.loja_usuarios where id::text=auth.uid()::text) then raise exception 'Não autorizado'; end if;
 if expected=0 then raise exception 'Salve primeiro uma categoria'; end if;
 perform 1 from public.lu_menu where slot='rascunho' and rev=expected for update;
 if not found then raise exception 'Versão desatualizada'; end if;
 insert into public.lu_menu(slot,payload,rev) values('publicado',payload,expected) on conflict(slot) do update set payload=excluded.payload,rev=excluded.rev;
end $$;
revoke all on function public.lu_menu_save(integer,jsonb),public.lu_menu_publish(integer,jsonb) from public,anon;
grant execute on function public.lu_menu_save(integer,jsonb),public.lu_menu_publish(integer,jsonb) to authenticated;
