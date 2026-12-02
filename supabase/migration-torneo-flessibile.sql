-- ============================================================================
-- MIGRAZIONE — Torneo flessibile + risultati inseribili dal "tuttofare"
-- Idempotente. Da eseguire DOPO migration-torneo.sql (SQL Editor di Supabase).
--
--   1) Il mini-torneo non è più solo a 3 squadre: da 3 a 6 squadre (lettere
--      A–F) con 3–12 giocatori per squadra (es. 4 squadre × 5 = 20 giocatori).
--      Il calendario è generato dal numero di squadre e dai "giri":
--        • 3 squadre, andata e ritorno → le 6 gare del documento (invariato)
--        • N squadre → girone all'italiana (tutte contro tutte), con o senza
--          ritorno (matches.torneo_giri = 1 o 2).
--   2) Anche il "tuttofare" può salvare i risultati e i marcatori di un
--      torneo (solo quello: niente altro dell'area Admin).
-- ============================================================================

-- ------------------------------------------------------------ LETTERE A–F
alter table public.squadre drop constraint if exists squadre_squadra_check;
alter table public.squadre add constraint squadre_squadra_check
  check (upper(squadra) in ('A','B','C','D','E','F'));

alter table public.match_ruoli drop constraint if exists match_ruoli_squadra_check;
alter table public.match_ruoli add constraint match_ruoli_squadra_check
  check (upper(squadra) in ('A','B','C','D','E','F'));

alter table public.risultati_coppie drop constraint if exists risultati_coppie_squadra_a_check;
alter table public.risultati_coppie drop constraint if exists risultati_coppie_squadra_b_check;
alter table public.risultati_coppie add constraint risultati_coppie_squadra_a_check
  check (squadra_a in ('A','B','C','D','E','F'));
alter table public.risultati_coppie add constraint risultati_coppie_squadra_b_check
  check (squadra_b in ('A','B','C','D','E','F'));

alter table public.matches drop constraint if exists matches_num_squadre_check;
alter table public.matches add constraint matches_num_squadre_check
  check (num_squadre between 2 and 6);
alter table public.matches drop constraint if exists matches_torneo_squadre_check;
alter table public.matches add constraint matches_torneo_squadre_check
  check (formato <> 'torneo' or num_squadre >= 3);

alter table public.matches add column if not exists torneo_giri int not null default 2;
alter table public.matches drop constraint if exists matches_torneo_giri_check;
alter table public.matches add constraint matches_torneo_giri_check check (torneo_giri in (1, 2));

alter table public.matches drop constraint if exists matches_torneo_spareggio_check;
alter table public.matches add constraint matches_torneo_spareggio_check
  check (torneo_spareggio is null or torneo_spareggio in ('A','B','C','D','E','F'));

-- torneo_gare: più gare, più squadre, "riposa" facoltativo (con squadre pari
-- in ogni turno non riposa una sola squadra)
alter table public.torneo_gare drop constraint if exists torneo_gare_numero_check;
alter table public.torneo_gare add constraint torneo_gare_numero_check check (numero >= 1);
alter table public.torneo_gare drop constraint if exists torneo_gare_squadra_a_check;
alter table public.torneo_gare drop constraint if exists torneo_gare_squadra_b_check;
alter table public.torneo_gare drop constraint if exists torneo_gare_riposa_check;
alter table public.torneo_gare add constraint torneo_gare_squadra_a_check
  check (squadra_a in ('A','B','C','D','E','F'));
alter table public.torneo_gare add constraint torneo_gare_squadra_b_check
  check (squadra_b in ('A','B','C','D','E','F'));
alter table public.torneo_gare add constraint torneo_gare_riposa_check
  check (riposa is null or riposa in ('A','B','C','D','E','F'));
alter table public.torneo_gare alter column riposa drop not null;

-- --------------------------------------------------- FUNZIONI CON LETTERE
create or replace function public.imposta_squadra(p_match uuid, p_user uuid, p_squadra text)
returns void language plpgsql security definer set search_path = public as $$
declare m record;
begin
  if not public.is_admin() then raise exception 'Solo admin'; end if;
  select * into m from public.matches where id = p_match;
  if m is null then raise exception 'Partita non trovata'; end if;
  if p_squadra is null or length(trim(p_squadra))=0 then
    delete from public.squadre where match_id=p_match and giocatore_id=p_user;
    delete from public.match_ruoli where match_id=p_match and giocatore_id=p_user
      and ruolo_partita in ('giocatore','jolly');
    return;
  end if;
  if upper(trim(p_squadra)) not in ('A','B','C','D','E','F') then
    raise exception 'Squadra non valida (A-F)';
  end if;
  insert into public.squadre(match_id, giocatore_id, squadra)
    values(p_match, p_user, upper(trim(p_squadra)))
    on conflict (match_id, giocatore_id) do update set squadra = upper(trim(p_squadra));
  insert into public.match_ruoli(match_id, giocatore_id, squadra, ruolo_partita)
    values(p_match, p_user, upper(trim(p_squadra)), 'giocatore')
    on conflict (match_id, giocatore_id, ruolo_partita)
    do update set squadra = upper(trim(p_squadra));
end; $$;

create or replace function public.imposta_allenatore(p_match uuid, p_user uuid, p_squadra text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Solo admin'; end if;
  delete from public.match_ruoli
    where match_id=p_match and giocatore_id=p_user and ruolo_partita='allenatore';
  if p_squadra is null or length(trim(p_squadra))=0 then return; end if;
  if upper(trim(p_squadra)) not in ('A','B','C','D','E','F') then
    raise exception 'Squadra non valida (A-F)';
  end if;
  insert into public.match_ruoli(match_id, giocatore_id, squadra, ruolo_partita)
    values(p_match, p_user, upper(trim(p_squadra)), 'allenatore');
end; $$;

create or replace function public.segna_jolly(p_match uuid, p_user uuid, p_squadre text[])
returns void language plpgsql security definer set search_path = public as $$
declare sq text;
begin
  if not public.is_admin() then raise exception 'Solo admin'; end if;
  delete from public.squadre where match_id=p_match and giocatore_id=p_user;
  delete from public.match_ruoli where match_id=p_match and giocatore_id=p_user
    and ruolo_partita in ('giocatore','jolly');
  if p_squadre is null then return; end if;
  foreach sq in array p_squadre loop
    if upper(trim(sq)) in ('A','B','C','D','E','F') then
      insert into public.squadre(match_id, giocatore_id, squadra)
        values(p_match, p_user, upper(trim(sq)));
      insert into public.match_ruoli(match_id, giocatore_id, squadra, ruolo_partita)
        values(p_match, p_user, upper(trim(sq)), 'jolly');
    end if;
  end loop;
end; $$;

-- Formazione bilanciata per voto medio, ora per 2–6 squadre: ogni giocatore
-- (dal più forte) va nella squadra meno numerosa (con posti liberi) e, a pari
-- numero, con la media voti più bassa.
create or replace function public.genera_squadre_bilate(p_match uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  g record; n_sq int; max_per int; tot int := 0; i int; best int;
  cnt int[]; som numeric[];
begin
  if not public.is_admin() then raise exception 'Solo admin'; end if;
  delete from public.squadre where match_id = p_match;
  delete from public.match_ruoli where match_id = p_match;
  select coalesce(num_squadre,2), coalesce(giocatori_per_squadra,5)
    into n_sq, max_per from public.matches where id = p_match;
  cnt := array_fill(0, array[n_sq]);
  som := array_fill(0::numeric, array[n_sq]);
  for g in
    select r.user_id,
      coalesce((select round(avg(voto)::numeric,2)
                from public.votes where votato_id=r.user_id), 5.5) as rating
    from public.match_registrations r
    where r.match_id = p_match and not r.in_attesa
    order by rating desc, r.user_id
  loop
    best := 1;
    for i in 2..n_sq loop
      if cnt[i] < cnt[best]
         or (cnt[i] = cnt[best]
             and (case when cnt[i]=0 then 0 else som[i]/cnt[i] end)
               < (case when cnt[best]=0 then 0 else som[best]/cnt[best] end)) then
        best := i;
      end if;
    end loop;
    insert into public.squadre (match_id, giocatore_id, squadra)
      values (p_match, g.user_id, chr(64 + best));
    insert into public.match_ruoli (match_id, giocatore_id, squadra, ruolo_partita)
      values (p_match, g.user_id, chr(64 + best), 'giocatore');
    cnt[best] := cnt[best] + 1; som[best] := som[best] + g.rating;
    tot := tot + 1;
  end loop;
  return tot;
end; $$;

-- ----------------------------------------------------------------- CALENDARIO
-- Calendario del torneo da numero di squadre e giri. DEVE coincidere con
-- calendarioTorneo() in src/torneo.js (c'è un test che lo verifica).
--   • 3 squadre → le 6 gare del documento (giri=1: solo le prime 3)
--   • altrimenti metodo del cerchio: a ogni turno le squadre si affrontano a
--     coppie; con squadre dispari una riposa (colonna "riposa"). Nel ritorno
--     le stesse gare si ripetono a campi invertiti.
create or replace function public.torneo_calendario(p_squadre int, p_giri int default 1)
returns table (numero int, turno text, squadra_a text, squadra_b text, riposa text)
language plpgsql immutable as $$
declare
  arr int[]; m int; r int; i int; a int; b int; rip text;
  na int[] := '{}'; nb int[] := '{}'; nr text[] := '{}'; n int := 0; k int;
begin
  if p_squadre < 3 or p_squadre > 6 then raise exception 'Squadre non valide (3-6)'; end if;
  if p_giri not in (1, 2) then raise exception 'Giri non validi (1-2)'; end if;

  if p_squadre = 3 then
    return query select t.numero, t.turno, t.squadra_a, t.squadra_b, t.riposa
      from public.torneo_calendario() t where p_giri = 2 or t.numero <= 3 order by t.numero;
    return;
  end if;

  arr := array(select generate_series(0, p_squadre - 1));
  if p_squadre % 2 = 1 then arr := arr || -1; end if;
  m := array_length(arr, 1);
  for r in 0 .. m - 2 loop
    rip := null;
    for i in 1 .. m / 2 loop
      if arr[i] = -1 then rip := chr(65 + arr[m + 1 - i]); end if;
      if arr[m + 1 - i] = -1 then rip := chr(65 + arr[i]); end if;
    end loop;
    for i in 1 .. m / 2 loop
      a := arr[i]; b := arr[m + 1 - i];
      if a = -1 or b = -1 then continue; end if;
      if r % 2 = 1 and i = 1 then k := a; a := b; b := k; end if;
      n := n + 1; na[n] := a; nb[n] := b; nr[n] := rip;
    end loop;
    arr := array[arr[1], arr[m]] || arr[2 : m - 1];
  end loop;

  for k in 1 .. n loop
    numero := k; turno := 'andata';
    squadra_a := chr(65 + na[k]); squadra_b := chr(65 + nb[k]); riposa := nr[k];
    return next;
  end loop;
  if p_giri = 2 then
    for k in 1 .. n loop
      numero := n + k; turno := 'ritorno';
      squadra_a := chr(65 + nb[k]); squadra_b := chr(65 + na[k]); riposa := nr[k];
      return next;
    end loop;
  end if;
end; $$;
grant execute on function public.torneo_calendario(int, int) to authenticated;

-- ---------------------------------------------------------------- PERMESSI
-- Il tuttofare può salvare risultati e marcatori di un torneo (e nient'altro).
create or replace function public.is_tuttofare()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and is_tuttofare and attivo);
$$;
grant execute on function public.is_tuttofare() to authenticated;

-- ----------------------------------------------------------------------- RPC
create or replace function public.imposta_torneo(
  p_match uuid, p_gare jsonb, p_marcatori jsonb default null, p_spareggio text default null
) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  m record;
  c record;
  e jsonb;
  ga int; gb int;
  completo boolean := true;
  spareggio text := nullif(upper(trim(coalesce(p_spareggio, ''))), '');
begin
  if not (public.is_admin() or public.is_tuttofare()) then
    raise exception 'Solo admin o tuttofare';
  end if;
  select * into m from public.matches where id = p_match;
  if m is null then raise exception 'Partita non trovata'; end if;
  if m.formato <> 'torneo' then
    raise exception 'Questa partita non è in formato torneo';
  end if;
  if m.stato = 'annullata' then raise exception 'Partita annullata'; end if;
  if p_gare is null or jsonb_typeof(p_gare) <> 'array' then
    raise exception 'Risultati delle gare mancanti';
  end if;
  if spareggio is not null
     and (length(spareggio) <> 1 or spareggio < 'A' or spareggio > chr(64 + m.num_squadre)) then
    raise exception 'Squadra spareggio non valida';
  end if;

  delete from public.torneo_gare where match_id = p_match;

  for c in select * from public.torneo_calendario(m.num_squadre, m.torneo_giri) order by numero loop
    select x into e from jsonb_array_elements(p_gare) x
      where (x->>'numero')::int = c.numero limit 1;
    ga := case when e is null then null else nullif(e->>'gol_a', '')::int end;
    gb := case when e is null then null else nullif(e->>'gol_b', '')::int end;
    if ga is null or gb is null then
      ga := null; gb := null; completo := false;
    elsif ga < 0 or gb < 0 then
      raise exception 'Gara %: i gol non possono essere negativi', c.numero;
    end if;
    insert into public.torneo_gare(match_id, numero, turno, squadra_a, squadra_b, riposa, gol_a, gol_b)
      values (p_match, c.numero, c.turno, c.squadra_a, c.squadra_b, c.riposa, ga, gb);
  end loop;

  update public.matches set torneo_spareggio = spareggio where id = p_match;

  if completo then
    update public.matches set
      gol_squadra_a = null, gol_squadra_b = null,
      votazione_aperta = case when stato <> 'giocata' then true else votazione_aperta end,
      votazione_scadenza = case when stato <> 'giocata'
        then now() + make_interval(hours =>
               coalesce((select votazione_ore from public.impostazioni where id = 1), 48))
        else votazione_scadenza end,
      stato = 'giocata'
    where id = p_match;

    delete from public.goals where match_id = p_match;
    if p_marcatori is not null then
      insert into public.goals(match_id, giocatore_id, autogol)
      select p_match, (x->>'user_id')::uuid, coalesce((x->>'autogol')::boolean, false)
      from jsonb_array_elements(p_marcatori) x,
           generate_series(1, greatest(coalesce((x->>'gol')::int, 0), 0));
    end if;
  end if;

  return completo;
end; $$;
grant execute on function public.imposta_torneo(uuid, jsonb, jsonb, text) to authenticated;
