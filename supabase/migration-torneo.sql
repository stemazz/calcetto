-- ============================================================================
-- MIGRAZIONE — Mini-torneo serale "Anti-Freddo" (triangolare a rotazione)
-- Idempotente: rieseguibile senza danni. Eseguire nell'SQL Editor di Supabase.
--
-- Formato (dal documento "Fantacalcetto – Formato torneino serale"):
--   15 giocatori = 3 squadre da 5, 6 gare da 18' (andata e ritorno), a ogni
--   gara una squadra riposa. 3 punti vittoria / 1 pareggio / 0 sconfitta.
--   Squadre = lettere A, B, C dell'app:  A = Verde, B = Rossa, C = Gialla.
--
-- Cosa aggiunge:
--   1) matches.formato ('standard' | 'torneo') e matches.torneo_spareggio
--      (lettera della squadra che ha vinto i rigori, solo se serve).
--   2) tabella torneo_gare: una riga per ognuna delle 6 gare (con numero,
--      turno, chi gioca, chi riposa e il risultato).
--   3) RPC imposta_torneo(): l'admin salva i risultati delle 6 gare (anche
--      parziali, man mano che si gioca) + i marcatori; quando i 6 risultati
--      ci sono la partita diventa "giocata" e si apre la votazione.
--   4) vista vista_sfide: unisce i risultati a coppie delle partite normali
--      con le gare del torneo, e vista_statistiche_giocatore la usa — così
--      V/P/S dei giocatori contano TUTTE le gare giocate (fino a 4 a serata).
--
-- Cosa NON cambia: iscrizioni, squadre, allenatori, jolly, voti (solo gli
-- avversari, allenatori votabili da tutti), MVP, marcatori: stessa logica.
-- ============================================================================

-- ------------------------------------------------------------------ MATCHES
alter table public.matches add column if not exists formato text not null default 'standard';
alter table public.matches drop constraint if exists matches_formato_check;
alter table public.matches add constraint matches_formato_check
  check (formato in ('standard', 'torneo'));

alter table public.matches add column if not exists torneo_spareggio text;
alter table public.matches drop constraint if exists matches_torneo_spareggio_check;
alter table public.matches add constraint matches_torneo_spareggio_check
  check (torneo_spareggio is null or torneo_spareggio in ('A', 'B', 'C'));

-- ----------------------------------------------------------------- CALENDARIO
-- Programma fisso delle 6 gare. DEVE coincidere con CALENDARIO_TORNEO in
-- src/torneo.js:  G1 Gialla-Rossa (riposa Verde) · G2 Rossa-Verde (Gialla)
--                 G3 Gialla-Verde (Rossa) · G4 Gialla-Rossa (Verde)
--                 G5 Verde-Rossa (Gialla) · G6 Verde-Gialla (Rossa)
create or replace function public.torneo_calendario()
returns table (numero int, turno text, squadra_a text, squadra_b text, riposa text)
language sql immutable as $$
  select * from (values
    (1, 'andata',  'C', 'B', 'A'),
    (2, 'andata',  'B', 'A', 'C'),
    (3, 'andata',  'C', 'A', 'B'),
    (4, 'ritorno', 'C', 'B', 'A'),
    (5, 'ritorno', 'A', 'B', 'C'),
    (6, 'ritorno', 'A', 'C', 'B')
  ) as t(numero, turno, squadra_a, squadra_b, riposa);
$$;
grant execute on function public.torneo_calendario() to authenticated;

-- ---------------------------------------------------------------------- GARE
create table if not exists public.torneo_gare (
  match_id  uuid not null references public.matches(id) on delete cascade,
  numero    int  not null check (numero between 1 and 6),
  turno     text not null check (turno in ('andata', 'ritorno')),
  squadra_a text not null check (squadra_a in ('A', 'B', 'C')),
  squadra_b text not null check (squadra_b in ('A', 'B', 'C')),
  riposa    text not null check (riposa in ('A', 'B', 'C')),
  gol_a     int check (gol_a >= 0),   -- null = gara non ancora giocata
  gol_b     int check (gol_b >= 0),
  primary key (match_id, numero),
  constraint torneo_gare_squadre_diverse check (squadra_a <> squadra_b),
  constraint torneo_gare_riposo check (riposa <> squadra_a and riposa <> squadra_b),
  constraint torneo_gare_gol_insieme check ((gol_a is null) = (gol_b is null))
);
create index if not exists idx_torneo_gare_match on public.torneo_gare(match_id);

alter table public.torneo_gare enable row level security;
drop policy if exists tg_read on public.torneo_gare;
create policy tg_read on public.torneo_gare for select to authenticated using (true);
drop policy if exists tg_write on public.torneo_gare;
create policy tg_write on public.torneo_gare for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.torneo_gare to authenticated;

-- ----------------------------------------------------------------------- RPC
-- p_gare:      [{"numero":1,"gol_a":2,"gol_b":1}, ...]  (gol null/assenti = non giocata)
-- p_marcatori: [{"user_id":"...","gol":2,"autogol":false}, ...]  (come imposta_risultati)
-- p_spareggio: 'A' | 'B' | 'C' | null  (vincitore dei rigori, solo se parità totale al 1° posto)
-- Ritorna true se i 6 risultati sono completi (partita chiusa e votazione aperta).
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
  if not public.is_admin() then raise exception 'Solo admin'; end if;
  select * into m from public.matches where id = p_match;
  if m is null then raise exception 'Partita non trovata'; end if;
  if m.formato <> 'torneo' then
    raise exception 'Questa partita non è in formato torneo';
  end if;
  if p_gare is null or jsonb_typeof(p_gare) <> 'array' then
    raise exception 'Risultati delle gare mancanti';
  end if;
  if spareggio is not null and spareggio not in ('A', 'B', 'C') then
    raise exception 'Squadra spareggio non valida (A/B/C)';
  end if;

  delete from public.torneo_gare where match_id = p_match;

  for c in select * from public.torneo_calendario() order by numero loop
    select x into e from jsonb_array_elements(p_gare) x
      where (x->>'numero')::int = c.numero limit 1;
    ga := case when e is null then null else nullif(e->>'gol_a', '')::int end;
    gb := case when e is null then null else nullif(e->>'gol_b', '')::int end;
    -- una gara è giocata solo se ci sono ENTRAMBI i gol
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
    -- Torneo finito: la partita diventa "giocata". La votazione si apre SOLO
    -- la prima volta (se si ri-salva per correggere un risultato non viene
    -- riaperta né prolungata: per quello c'è "Votazione" in Admin).
    update public.matches set
      gol_squadra_a = null, gol_squadra_b = null,  -- niente sfida A-B unica: i risultati sono nelle gare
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

-- ---------------------------------------------------------- VISTE STATISTICHE
-- Tutte le "sfide" disputate: risultati a coppie delle partite normali + gare
-- del torneo già giocate. Qui una stessa coppia può comparire più volte
-- (andata e ritorno), per questo NON è la tabella risultati_coppie.
create or replace view public.vista_sfide as
  select match_id, squadra_a, squadra_b, gol_a, gol_b from public.risultati_coppie
  union all
  select match_id, squadra_a, squadra_b, gol_a, gol_b from public.torneo_gare
  where gol_a is not null and gol_b is not null;
grant select on public.vista_sfide to authenticated;

-- Stesse colonne di prima: CREATE OR REPLACE è sufficiente (nessun DROP).
-- Con il torneo un giocatore accumula un esito per OGNI gara della sua squadra
-- (fino a 4 a serata); la presenza resta una sola per partita.
create or replace view public.vista_statistiche_giocatore as
select
  pr.id as giocatore_id,
  pr.nome, pr.cognome, pr.soprannome, pr.foto_url, pr.ruolo_preferito,
  coalesce(prs.presenze, 0)   as presenze,
  coalesce(prs.vittorie, 0)   as vittorie,
  coalesce(prs.pareggi, 0)    as pareggi,
  coalesce(prs.sconfitte, 0)  as sconfitte,
  coalesce(g.gol, 0)          as gol,
  coalesce(v.media_voti, 0)   as media_voti,
  coalesce(v.num_voti, 0)     as num_voti
from public.profiles pr
left join (
  select s.giocatore_id,
    count(distinct s.match_id) as presenze,
    count(*) filter (where ris.mio_gol > ris.avv_gol) as vittorie,
    count(*) filter (where ris.mio_gol = ris.avv_gol) as pareggi,
    count(*) filter (where ris.mio_gol < ris.avv_gol) as sconfitte
  from public.squadre s
  join public.matches m on m.id = s.match_id and m.stato = 'giocata'
  join lateral (
    select
      case when rc.squadra_a = s.squadra then rc.gol_a else rc.gol_b end as mio_gol,
      case when rc.squadra_a = s.squadra then rc.gol_b else rc.gol_a end as avv_gol
    from public.vista_sfide rc
    where rc.match_id = s.match_id and (rc.squadra_a = s.squadra or rc.squadra_b = s.squadra)
  ) ris on true
  group by s.giocatore_id
) prs on prs.giocatore_id = pr.id
left join (
  select giocatore_id, count(*) as gol
  from public.goals where not autogol group by giocatore_id
) g on g.giocatore_id = pr.id
left join (
  select votato_id, round(avg(voto)::numeric, 2) as media_voti, count(*) as num_voti
  from public.votes group by votato_id
) v on v.votato_id = pr.id;
grant select on public.vista_statistiche_giocatore to authenticated;
