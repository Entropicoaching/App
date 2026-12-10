-- 3841 ROLLBACK, ikke kørt. Genskaber de seks politikker og anon/authenticated-rettighederne ordret fra
-- rls3841_backup (gemt af DRAFT lige før ændringen), fjerner profil-triggeren og sletter kopien.
-- Efter denne fil er alt som før DRAFT, også hullerne i plan/3647/RLS-LIVE-20261210.md.
begin;

do $tjek$
begin
  if to_regclass('rls3841_backup.policies') is null or to_regclass('rls3841_backup.grants') is null then
    raise exception '3841 rollback: rls3841_backup mangler; DRAFT er ikke kørt, intet at rulle tilbage';
  end if;
  if (select count(*) from rls3841_backup.policies) <> 6 then
    raise exception '3841 rollback: kopien har ikke seks politikker';
  end if;
end
$tjek$;

-- Politikkerne, som de stod.
do $pol$
declare
  p record;
begin
  for p in select * from rls3841_backup.policies order by tablename, policyname loop
    execute format('drop policy if exists %I on public.%I', p.policyname, p.tablename);
    execute format('create policy %I on public.%I as %s for %s to %s%s%s',
      p.policyname, p.tablename, p.permissive, p.cmd,
      (select string_agg(case when r = 'public' then 'public' else quote_ident(r) end, ', ') from unnest(p.roles::text[]) r),
      coalesce(' using (' || p.qual || ')', ''),
      coalesce(' with check (' || p.with_check || ')', ''));
  end loop;
end
$pol$;

-- Rettighederne, som de stod (DRAFT fjernede kun; her gives de gemte igen).
do $ret$
declare
  g record;
begin
  for g in select * from rls3841_backup.grants order by tablename, grantee, privilege_type loop
    execute format('grant %s on public.%I to %I', g.privilege_type, g.tablename, g.grantee);
  end loop;
end
$ret$;

-- drop trigger kræver ejerskab af auth.users (supabase_auth_admin). Kan postgres ikke, bliver triggeren stående,
-- men funktionen gøres virkningsløs (return new), så oprettelsen opfører sig som før DRAFT.
do $trg$
begin
  begin
    drop trigger if exists zz_profil_skal_findes_3841 on auth.users;
    drop function if exists public.profil_skal_findes_3841();
  exception when insufficient_privilege then
    raise notice '3841 rollback: ingen ret til drop trigger på auth.users; funktionen gøres virkningsløs i stedet';
    create or replace function public.profil_skal_findes_3841() returns trigger
      language plpgsql security definer set search_path = '' as $fn$ begin return new; end $fn$;
  end;
end
$trg$;

drop schema rls3841_backup cascade;

commit;
