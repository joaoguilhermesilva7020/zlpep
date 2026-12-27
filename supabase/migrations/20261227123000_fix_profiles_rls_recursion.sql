-- Fix recursive profiles RLS evaluation for regional administration.
begin;

create or replace function public.can_view_profile(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path=''
as $$
  select
    p_profile_id = (select auth.uid())
    or public.is_super_admin()
    or exists (
      select 1
      from public.participations pa
      join public.collective_groups g on g.id = pa.group_id
      where pa.user_id = p_profile_id
        and g.admin_id = (select auth.uid())
    );
$$;

revoke all on function public.can_view_profile(uuid) from public;
grant execute on function public.can_view_profile(uuid) to authenticated;

drop policy if exists profiles_select_scoped on public.profiles;
drop policy if exists profiles_select_own_or_admin on public.profiles;
drop policy if exists profiles_read_own on public.profiles;

create policy profiles_select_scoped
on public.profiles
for select
to authenticated
using (public.can_view_profile(id));

commit;
