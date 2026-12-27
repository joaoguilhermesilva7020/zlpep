-- Multi-regional administration for ZLPEP.
-- Roles: super_admin, regional_admin, participant.
begin;

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('participant','regional_admin','super_admin','admin'));

alter table public.profiles
  add column if not exists referral_code text,
  add column if not exists referred_by_admin_id uuid references public.profiles(id) on delete set null;

create unique index if not exists profiles_referral_code_unique
  on public.profiles (lower(referral_code)) where referral_code is not null;

alter table public.collective_groups
  add column if not exists admin_id uuid references public.profiles(id) on delete set null;

create index if not exists idx_groups_admin_id on public.collective_groups(admin_id);
create index if not exists idx_profiles_referred_by_admin on public.profiles(referred_by_admin_id);

-- Backward-compatible legacy "admin" accounts are treated as super admins.
create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(select 1 from public.profiles p
   where p.id=(select auth.uid()) and p.role in ('super_admin','admin'));
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(select 1 from public.profiles p
   where p.id=(select auth.uid()) and p.role in ('super_admin','admin','regional_admin'));
$$;

create or replace function public.can_manage_group(p_group_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(
   select 1 from public.collective_groups g
   where g.id=p_group_id and (
     public.is_super_admin()
     or g.admin_id=(select auth.uid())
   )
 );
$$;

-- Resolve a public regional invitation without exposing the profile table.
create or replace function public.get_region_invitation(p_code text)
returns table(admin_id uuid, admin_name text, referral_code text)
language sql stable security definer set search_path=''
as $$
 select p.id,p.full_name,p.referral_code
 from public.profiles p
 where p.role='regional_admin'
   and lower(p.referral_code)=lower(trim(coalesce(p_code,'')))
 limit 1;
$$;
revoke all on function public.get_region_invitation(text) from public;
grant execute on function public.get_region_invitation(text) to anon, authenticated;

-- New registrations inherit the regional referral supplied by the public invite link.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_code text; v_admin_id uuid;
begin
 v_code := nullif(trim(new.raw_user_meta_data->>'region_code'),'');
 if v_code is not null then
   select p.id into v_admin_id from public.profiles p
   where p.role='regional_admin' and lower(p.referral_code)=lower(v_code) limit 1;
 end if;
 insert into public.profiles(id,full_name,phone,referred_by_admin_id)
 values(new.id,coalesce(new.raw_user_meta_data->>'full_name',''),new.phone,v_admin_id)
 on conflict(id) do update set phone=excluded.phone,
   referred_by_admin_id=coalesce(public.profiles.referred_by_admin_id,excluded.referred_by_admin_id);
 return new;
end;
$$;

-- Assign newly created groups to their creator when the creator is regional.
create or replace function public.assign_group_admin()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_role text;
begin
 if new.admin_id is null and auth.uid() is not null then
   select role into v_role from public.profiles where id=auth.uid();
   if v_role='regional_admin' then new.admin_id:=auth.uid(); end if;
 end if;
 if new.admin_id is not null and not public.is_super_admin()
    and new.admin_id<>(select auth.uid()) then
   raise exception 'Regional administrators can only manage their own groups' using errcode='42501';
 end if;
 return new;
end;
$$;
drop trigger if exists collective_groups_assign_admin on public.collective_groups;
create trigger collective_groups_assign_admin before insert or update of admin_id
on public.collective_groups for each row execute function public.assign_group_admin();

-- Replace broad legacy admin policies with group-scoped policies.
drop policy if exists profiles_select_own_or_admin on public.profiles;
create policy profiles_select_scoped on public.profiles for select to authenticated
using (
 id=(select auth.uid())
 or public.is_super_admin()
 or exists (
   select 1 from public.participations pa
   join public.collective_groups g on g.id=pa.group_id
   where pa.user_id=profiles.id and g.admin_id=(select auth.uid())
 )
);

drop policy if exists profiles_update_own_or_admin on public.profiles;
create policy profiles_update_scoped on public.profiles for update to authenticated
using (id=(select auth.uid()) or public.is_super_admin())
with check (id=(select auth.uid()) or public.is_super_admin());

drop policy if exists products_admin_all on public.products;
create policy products_super_admin_all on public.products for all to authenticated
using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists variants_admin_all on public.product_variants;
create policy variants_super_admin_all on public.product_variants for all to authenticated
using (public.is_super_admin()) with check (public.is_super_admin());

drop policy if exists groups_read_visible on public.collective_groups;
create policy groups_read_scoped on public.collective_groups for select to authenticated
using (
 status<>'canceled'
 and (
   public.is_super_admin()
   or admin_id=(select auth.uid())
   or exists(select 1 from public.profiles p
     where p.id=(select auth.uid()) and p.referred_by_admin_id=collective_groups.admin_id)
   or exists(select 1 from public.participations pa
     where pa.group_id=collective_groups.id and pa.user_id=(select auth.uid()))
 )
);
drop policy if exists groups_admin_all on public.collective_groups;
create policy groups_manage_scoped on public.collective_groups for all to authenticated
using (public.is_super_admin() or admin_id=(select auth.uid()))
with check (
 public.is_super_admin()
 or (admin_id=(select auth.uid()) and exists(select 1 from public.profiles p
      where p.id=(select auth.uid()) and p.role='regional_admin'))
);

drop policy if exists group_items_read_visible on public.group_items;
create policy group_items_read_scoped on public.group_items for select to authenticated
using (exists(select 1 from public.collective_groups g
 where g.id=group_items.group_id and g.status<>'canceled'
 and (public.is_super_admin() or g.admin_id=(select auth.uid())
   or exists(select 1 from public.profiles p where p.id=(select auth.uid())
       and p.referred_by_admin_id=g.admin_id)
   or exists(select 1 from public.participations pa where pa.group_id=g.id and pa.user_id=(select auth.uid())))));
drop policy if exists group_items_admin_all on public.group_items;
create policy group_items_manage_scoped on public.group_items for all to authenticated
using (public.can_manage_group(group_id))
with check (public.can_manage_group(group_id));

drop policy if exists participations_read_own_or_admin on public.participations;
create policy participations_read_scoped on public.participations for select to authenticated
using (user_id=(select auth.uid()) or public.can_manage_group(group_id));
drop policy if exists participations_admin_all on public.participations;
create policy participations_manage_scoped on public.participations for all to authenticated
using (public.can_manage_group(group_id)) with check (public.can_manage_group(group_id));

drop policy if exists participation_items_read_own_or_admin on public.participation_items;
create policy participation_items_read_scoped on public.participation_items for select to authenticated
using (exists(select 1 from public.participations pa where pa.id=participation_id
 and (pa.user_id=(select auth.uid()) or public.can_manage_group(pa.group_id))));
drop policy if exists participation_items_admin_all on public.participation_items;
create policy participation_items_manage_scoped on public.participation_items for all to authenticated
using (exists(select 1 from public.participations pa where pa.id=participation_id and public.can_manage_group(pa.group_id)))
with check (exists(select 1 from public.participations pa where pa.id=participation_id and public.can_manage_group(pa.group_id)));

drop policy if exists participation_history_read_own_or_admin on public.participation_history;
create policy participation_history_read_scoped on public.participation_history for select to authenticated
using (exists(select 1 from public.participations pa where pa.id=participation_id
 and (pa.user_id=(select auth.uid()) or public.can_manage_group(pa.group_id))));
drop policy if exists participation_history_admin_all on public.participation_history;
create policy participation_history_manage_scoped on public.participation_history for all to authenticated
using (exists(select 1 from public.participations pa where pa.id=participation_id and public.can_manage_group(pa.group_id)))
with check (exists(select 1 from public.participations pa where pa.id=participation_id and public.can_manage_group(pa.group_id)));

drop policy if exists payments_read_own_or_admin on public.payments;
create policy payments_read_scoped on public.payments for select to authenticated
using (exists(select 1 from public.participations pa where pa.id=participation_id
 and (pa.user_id=(select auth.uid()) or public.can_manage_group(pa.group_id))));
drop policy if exists payments_admin_all on public.payments;
create policy payments_manage_scoped on public.payments for all to authenticated
using (exists(select 1 from public.participations pa where pa.id=participation_id and public.can_manage_group(pa.group_id)))
with check (exists(select 1 from public.participations pa where pa.id=participation_id and public.can_manage_group(pa.group_id)));

-- Only super admins can manage the global catalog. Regional admins can read it.
drop policy if exists products_read_active on public.products;
create policy products_read_active on public.products for select to anon,authenticated
using (is_active or public.is_super_admin() or public.is_admin());
drop policy if exists variants_read_active on public.product_variants;
create policy variants_read_active on public.product_variants for select to anon,authenticated
using (is_active or public.is_super_admin() or public.is_admin());

-- Existing admin RPCs are redefined to validate ownership at database level.
create or replace function public.admin_transition_group(p_group_id uuid,p_new_status text)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_group public.collective_groups%rowtype; v_actor uuid:=auth.uid(); v_allowed boolean:=false;
begin
 if v_actor is null or not public.can_manage_group(p_group_id) then
   raise exception 'Administrator permission required for this group' using errcode='42501';
 end if;
 if p_new_status not in ('closed','processing','completed','canceled') then
   raise exception 'Invalid target group status' using errcode='22023';
 end if;
 select * into v_group from public.collective_groups where id=p_group_id for update;
 v_allowed := (v_group.status='open' and p_new_status in ('closed','canceled'))
  or (v_group.status='closed' and p_new_status in ('processing','canceled'))
  or (v_group.status='processing' and p_new_status='completed');
 if not v_allowed then raise exception 'Invalid group status transition: % -> %',v_group.status,p_new_status using errcode='55000'; end if;
 update public.collective_groups set status=p_new_status,
  closed_at=case when p_new_status='closed' then now() else closed_at end,
  closed_by=case when p_new_status='closed' then v_actor else closed_by end,updated_at=now()
 where id=p_group_id;
 return true;
end; $$;

create or replace function public.admin_update_participation(p_participation_id uuid,p_items jsonb,p_notes text default null)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_part public.participations%rowtype; v_previous jsonb; v_new jsonb; v_total numeric(12,2); v_count integer; v_distinct integer; v_actor uuid:=auth.uid();
begin
 select * into v_part from public.participations where id=p_participation_id for update;
 if not found or not public.can_manage_group(v_part.group_id) then
   raise exception 'Administrator permission required for this group' using errcode='42501';
 end if;
 if v_part.status='canceled' then raise exception 'Canceled participation cannot be edited' using errcode='55000'; end if;
 if exists(select 1 from public.payments where participation_id=p_participation_id and status in ('confirmed','refunded')) then
   raise exception 'Confirmed or refunded participation cannot be edited' using errcode='55000';
 end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>100 then
   raise exception 'Selection must contain between 1 and 100 items' using errcode='22023';
 end if;
 select count(*),count(distinct x.group_item_id) into v_count,v_distinct
 from jsonb_to_recordset(p_items) as x(group_item_id uuid,quantity integer);
 if v_count=0 or v_count<>v_distinct or exists(select 1 from jsonb_to_recordset(p_items) as x(group_item_id uuid,quantity integer) where x.group_item_id is null or x.quantity is null or x.quantity<1 or x.quantity>1000) then
   raise exception 'Invalid participation items' using errcode='22023';
 end if;
 if exists(select 1 from jsonb_to_recordset(p_items) as x(group_item_id uuid,quantity integer)
   left join public.group_items gi on gi.id=x.group_item_id and gi.group_id=v_part.group_id where gi.id is null) then
   raise exception 'Items must belong to this group' using errcode='22023';
 end if;
 v_previous:=public._participation_selection_snapshot(p_participation_id);
 delete from public.participation_items where participation_id=p_participation_id;
 insert into public.participation_items(participation_id,group_item_id,product_name_snapshot,variant_name_snapshot,unit_price_snapshot,quantity)
 select p_participation_id,gi.id,gi.product_name_snapshot,gi.variant_name_snapshot,gi.unit_price,x.quantity
 from jsonb_to_recordset(p_items) as x(group_item_id uuid,quantity integer) join public.group_items gi on gi.id=x.group_item_id;
 v_new:=public._participation_selection_snapshot(p_participation_id);
 select coalesce(sum(unit_price_snapshot*quantity),0) into v_total from public.participation_items where participation_id=p_participation_id;
 insert into public.participation_history(participation_id,actor_user_id,action,previous_selection,new_selection,notes)
 values(p_participation_id,v_actor,'admin_selection_updated',v_previous,v_new,nullif(trim(coalesce(p_notes,'')),''));
 update public.payments set amount=v_total,status=case when status='rejected' then 'pending' else status end,updated_at=now()
 where participation_id=p_participation_id;
 return true;
end; $$;

create or replace function public.admin_set_payment_status(p_payment_id uuid,p_new_status text,p_admin_notes text default null)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_payment public.payments%rowtype; v_allowed boolean:=false; v_actor uuid:=auth.uid();
begin
 select * into v_payment from public.payments where id=p_payment_id for update;
 if not found or not public.can_manage_group((select group_id from public.participations where id=v_payment.participation_id)) then
   raise exception 'Administrator permission required for this group' using errcode='42501';
 end if;
 if p_new_status not in ('awaiting_instructions','under_review','confirmed','rejected','refunded') then raise exception 'Invalid payment status' using errcode='22023'; end if;
 v_allowed:=(v_payment.status='pending' and p_new_status in ('awaiting_instructions','under_review','confirmed','rejected'))
  or (v_payment.status='awaiting_instructions' and p_new_status in ('under_review','confirmed','rejected'))
  or (v_payment.status='under_review' and p_new_status in ('confirmed','rejected'))
  or (v_payment.status='rejected' and p_new_status='under_review')
  or (v_payment.status='confirmed' and p_new_status='refunded');
 if not v_allowed then raise exception 'Invalid payment status transition: % -> %',v_payment.status,p_new_status using errcode='55000'; end if;
 update public.payments set status=p_new_status,
  paid_at=case when p_new_status in ('under_review','confirmed') then coalesce(paid_at,now()) else paid_at end,
  confirmed_at=case when p_new_status='confirmed' then now() when p_new_status='refunded' then confirmed_at else null end,
  confirmed_by=case when p_new_status='confirmed' then v_actor when p_new_status='refunded' then confirmed_by else null end,
  admin_notes=coalesce(p_admin_notes,admin_notes),updated_at=now() where id=p_payment_id;
 insert into public.participation_history(participation_id,actor_user_id,action,previous_selection,new_selection,notes)
 values(v_payment.participation_id,v_actor,'payment_status_changed',
  jsonb_build_object('status',v_payment.status,'amount',v_payment.amount),
  jsonb_build_object('status',p_new_status,'amount',v_payment.amount),nullif(trim(coalesce(p_admin_notes,'')),''));
 return true;
end; $$;

-- Super-admin-only management of regional administrator accounts.
create or replace function public.create_regional_admin(p_user_id uuid,p_full_name text,p_referral_code text)
returns boolean language plpgsql security definer set search_path=''
as $$
begin
 if not public.is_super_admin() then raise exception 'Super administrator permission required' using errcode='42501'; end if;
 if p_referral_code !~ '^[a-zA-Z0-9-]{3,60}$' then raise exception 'Invalid referral code' using errcode='22023'; end if;
 update public.profiles set role='regional_admin',full_name=trim(p_full_name),referral_code=lower(trim(p_referral_code))
 where id=p_user_id;
 if not found then raise exception 'User profile not found'; end if;
 return true;
end; $$;
revoke all on function public.create_regional_admin(uuid,text,text) from public,anon;
grant execute on function public.create_regional_admin(uuid,text,text) to authenticated;

create or replace function public.attach_my_region(p_code text)
returns boolean language plpgsql security definer set search_path=''
as $
declare v_admin_id uuid; v_existing uuid;
begin
 select p.id into v_admin_id from public.profiles p
 where p.role='regional_admin' and lower(p.referral_code)=lower(trim(coalesce(p_code,''))) limit 1;
 if v_admin_id is null then raise exception 'Regional invitation not found' using errcode='P0002'; end if;
 select referred_by_admin_id into v_existing from public.profiles where id=auth.uid() for update;
 if v_existing is null then
   update public.profiles set referred_by_admin_id=v_admin_id where id=auth.uid();
 elsif v_existing<>v_admin_id then
   raise exception 'This account is already linked to another region' using errcode='55000';
 end if;
 return true;
end; $;
revoke all on function public.attach_my_region(text) from public,anon;
grant execute on function public.attach_my_region(text) to authenticated;

commit;
