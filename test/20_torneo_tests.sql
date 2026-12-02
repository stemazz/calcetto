-- ============================================================================
-- TEST del mini-torneo (migration-torneo.sql). Eseguire DOPO:
--   00_stubs.sql, schema.sql, migration-v5.sql, migration-risultati-multipli.sql,
--   fix-voto-ruoli.sql, seed.sql, migration-torneo.sql
-- Girano con il ruolo "authenticated" per testare DAVVERO le policy RLS.
-- ============================================================================
create or replace function public.test_as(u uuid) returns void
language sql as $$ select set_config('app.current_user_id', coalesce(u::text, ''), false) $$;

-- Admin di prova + 3 giocatori extra (i demo sono 12, il torneo ne vuole 15)
do $$ begin
  if not exists (select 1 from auth.users where email = 'admin.test@example.com') then
    insert into auth.users (id, email, encrypted_password, raw_user_meta_data)
    values (gen_random_uuid(), 'admin.test@example.com', crypt('admintest', gen_salt('bf')),
            jsonb_build_object('nome', 'Admin', 'cognome', 'Test'));
  end if;
  for i in 1..3 loop
    if not exists (select 1 from auth.users where email = 'torneo.extra' || i || '@example.com') then
      insert into auth.users (id, email, encrypted_password, raw_user_meta_data)
      values (gen_random_uuid(), 'torneo.extra' || i || '@example.com', crypt('x', gen_salt('bf')),
              jsonb_build_object('nome', 'Extra' || i, 'cognome', 'Torneo'));
    end if;
  end loop;
end $$;
update public.profiles set is_admin = true where email = 'admin.test@example.com';

begin;
select set_config('role', 'authenticated', true);

do $$
declare
  admin uuid; giocatore uuid; m_torneo uuid; m_std uuid; completo boolean;
  n int; r text; gA uuid; gA2 uuid; gB uuid; gC uuid; v record; st record;
  scad timestamptz;
begin
  select id into admin from auth.users where email = 'admin.test@example.com';
  perform public.test_as(admin);

  -- T1: l'admin crea una partita in formato torneo -------------------------
  insert into public.matches (data, ora, luogo, max_giocatori, num_squadre, giocatori_per_squadra, formato)
    values (current_date + 3, '20:00', 'Campo test', 15, 3, 5, 'torneo')
    returning id into m_torneo;
  insert into public.matches (data, ora, luogo, max_giocatori)
    values (current_date + 4, '20:00', 'Campo std', 10) returning id into m_std;
  if (select formato from public.matches where id = m_std) <> 'standard'
    then raise exception 'T1 FALLITO: il formato di default deve essere standard'; end if;
  raise notice 'T1 OK: partita torneo creata, default standard';

  -- T2: 15 iscritti, squadre bilanciate 5-5-5 ---------------------------------
  for giocatore in
    select id from public.profiles
      where (is_demo or email like 'torneo.extra%') order by email limit 15
  loop
    perform public.iscrivi_manuale(m_torneo, giocatore);
  end loop;
  if (select count(*) from public.match_registrations where match_id = m_torneo and not in_attesa) <> 15
    then raise exception 'T2 FALLITO: 15 iscritti attesi'; end if;
  perform public.genera_squadre_bilate(m_torneo);
  if exists (select 1 from public.squadre where match_id = m_torneo group by squadra having count(*) <> 5)
     or (select count(distinct squadra) from public.squadre where match_id = m_torneo) <> 3
    then raise exception 'T2 FALLITO: servono 3 squadre da 5'; end if;
  raise notice 'T2 OK: 15 iscritti -> squadre A/B/C da 5';

  select giocatore_id into gA  from public.squadre where match_id = m_torneo and squadra = 'A' order by giocatore_id limit 1;
  select giocatore_id into gA2 from public.squadre where match_id = m_torneo and squadra = 'A' order by giocatore_id desc limit 1;
  select giocatore_id into gB  from public.squadre where match_id = m_torneo and squadra = 'B' limit 1;
  select giocatore_id into gC  from public.squadre where match_id = m_torneo and squadra = 'C' limit 1;

  -- T3: solo l'admin può impostare il torneo -----------------------------------
  perform public.test_as(gA);
  begin
    perform public.imposta_torneo(m_torneo, '[]'::jsonb, null, null);
    raise exception 'T3 FALLITO: un giocatore normale non deve poter salvare il torneo';
  exception when others then
    if sqlerrm not like 'Solo admin%' then raise; end if;
  end;
  perform public.test_as(admin);
  raise notice 'T3 OK: imposta_torneo riservata all''admin';

  -- T4: su una partita standard viene rifiutata ---------------------------------
  begin
    perform public.imposta_torneo(m_std, '[]'::jsonb, null, null);
    raise exception 'T4 FALLITO: partita standard accettata';
  exception when others then
    if sqlerrm not like '%non è in formato torneo%' then raise; end if;
  end;
  raise notice 'T4 OK: partita standard rifiutata';

  -- T5: salvataggio PARZIALE (3 gare su 6): la partita resta programmata -------
  completo := public.imposta_torneo(m_torneo, jsonb_build_array(
    jsonb_build_object('numero', 1, 'gol_a', 2, 'gol_b', 1),
    jsonb_build_object('numero', 2, 'gol_a', 0, 'gol_b', 3),
    jsonb_build_object('numero', 3, 'gol_a', 1, 'gol_b', 1)), null, null);
  if completo then raise exception 'T5 FALLITO: con 3 gare non può essere completo'; end if;
  select * into st from public.matches where id = m_torneo;
  if st.stato <> 'programmata' or st.votazione_aperta
    then raise exception 'T5 FALLITO: partita chiusa/votazione aperta a torneo incompleto'; end if;
  if (select count(*) from public.torneo_gare where match_id = m_torneo) <> 6
     or (select count(*) from public.torneo_gare where match_id = m_torneo and gol_a is not null) <> 3
    then raise exception 'T5 FALLITO: servono 6 righe di cui 3 giocate'; end if;
  raise notice 'T5 OK: salvataggio parziale, partita ancora programmata';

  -- T6: una gara con UN SOLO gol non conta come giocata ---------------------------
  completo := public.imposta_torneo(m_torneo, jsonb_build_array(
    jsonb_build_object('numero', 1, 'gol_a', 2)), null, null);
  if completo or (select count(*) from public.torneo_gare where match_id = m_torneo and gol_a is not null) <> 0
    then raise exception 'T6 FALLITO: gol a metà trattati come gara giocata'; end if;
  raise notice 'T6 OK: gara con un solo gol = non giocata';

  -- T7: gol negativi e spareggio non valido vengono rifiutati ----------------------
  begin
    perform public.imposta_torneo(m_torneo, jsonb_build_array(
      jsonb_build_object('numero', 1, 'gol_a', -1, 'gol_b', 0)), null, null);
    raise exception 'T7 FALLITO: gol negativi accettati';
  exception when others then
    if sqlerrm not like '%negativi%' then raise; end if;
  end;
  begin
    perform public.imposta_torneo(m_torneo, '[]'::jsonb, null, 'Z');
    raise exception 'T7 FALLITO: spareggio Z accettato';
  exception when others then
    if sqlerrm not like '%spareggio non valida%' then raise; end if;
  end;
  raise notice 'T7 OK: input non validi rifiutati';

  -- T8: salvataggio COMPLETO + marcatori: partita giocata, votazione aperta ---------
  --  g1 C-B 2-1 · g2 B-A 0-3 · g3 C-A 1-1 · g4 C-B 0-0 · g5 A-B 2-0 · g6 A-C 0-1
  completo := public.imposta_torneo(m_torneo, jsonb_build_array(
    jsonb_build_object('numero', 1, 'gol_a', 2, 'gol_b', 1),
    jsonb_build_object('numero', 2, 'gol_a', 0, 'gol_b', 3),
    jsonb_build_object('numero', 3, 'gol_a', 1, 'gol_b', 1),
    jsonb_build_object('numero', 4, 'gol_a', 0, 'gol_b', 0),
    jsonb_build_object('numero', 5, 'gol_a', 2, 'gol_b', 0),
    jsonb_build_object('numero', 6, 'gol_a', 0, 'gol_b', 1)),
    jsonb_build_array(
      jsonb_build_object('user_id', gA, 'gol', 3, 'autogol', false),
      jsonb_build_object('user_id', gC, 'gol', 2, 'autogol', false)), null);
  select * into st from public.matches where id = m_torneo;
  if not completo or st.stato <> 'giocata' or not st.votazione_aperta or st.votazione_scadenza is null
    then raise exception 'T8 FALLITO: dopo 6 gare la partita deve essere giocata con votazione aperta'; end if;
  if st.gol_squadra_a is not null then raise exception 'T8 FALLITO: gol_squadra_a deve restare null'; end if;
  if (select count(*) from public.goals where match_id = m_torneo and not autogol) <> 5
    then raise exception 'T8 FALLITO: 5 gol attesi'; end if;
  scad := st.votazione_scadenza;
  raise notice 'T8 OK: torneo completo -> giocata + votazione aperta + 5 gol';

  -- T9: statistiche V/P/S: un esito per OGNI gara della squadra ---------------------
  --  A: V2 P1 S1 · B: V0 P1 S3 · C: V2 P2 S0   (presenze = 1 per tutti)
  select * into v from public.vista_statistiche_giocatore where giocatore_id = gA;
  if (v.presenze, v.vittorie, v.pareggi, v.sconfitte) <> (1, 2, 1, 1)
    then raise exception 'T9 FALLITO: squadra A atteso 1 pres, 2V 1P 1S, trovato % %V %P %S',
      v.presenze, v.vittorie, v.pareggi, v.sconfitte; end if;
  select * into v from public.vista_statistiche_giocatore where giocatore_id = gB;
  if (v.presenze, v.vittorie, v.pareggi, v.sconfitte) <> (1, 0, 1, 3)
    then raise exception 'T9 FALLITO: squadra B atteso 0V 1P 3S, trovato %V %P %S',
      v.vittorie, v.pareggi, v.sconfitte; end if;
  select * into v from public.vista_statistiche_giocatore where giocatore_id = gC;
  if (v.presenze, v.vittorie, v.pareggi, v.sconfitte) <> (1, 2, 2, 0)
    then raise exception 'T9 FALLITO: squadra C atteso 2V 2P 0S, trovato %V %P %S',
      v.vittorie, v.pareggi, v.sconfitte; end if;
  if (select gol from public.vista_statistiche_giocatore where giocatore_id = gA) < 3
    then raise exception 'T9 FALLITO: i 3 gol del marcatore non compaiono'; end if;
  raise notice 'T9 OK: V/P/S contati su ogni gara (A 2-1-1, B 0-1-3, C 2-2-0)';

  -- T10: le partite normali già giocate non cambiano (union con risultati_coppie) ----
  select count(*) into n from public.vista_sfide;
  if n <> (select count(*) from public.risultati_coppie)
         + (select count(*) from public.torneo_gare where gol_a is not null)
    then raise exception 'T10 FALLITO: vista_sfide <> coppie + gare giocate'; end if;
  raise notice 'T10 OK: vista_sfide = risultati a coppie + gare del torneo';

  -- T11: voti — si votano solo gli avversari, come nelle partite normali ----------
  perform public.test_as(gA);
  perform public.salva_voto(m_torneo, gB, 7, 'bravo');   -- avversario: ok
  begin
    perform public.salva_voto(m_torneo, gA2, 6, '');     -- compagno di squadra: no
    raise exception 'T11 FALLITO: votato un compagno di squadra';
  exception when others then
    if sqlerrm not like '%altre squadre%' then raise; end if;
  end;
  perform public.test_as(admin);
  raise notice 'T11 OK: voti agli avversari consentiti, ai compagni no';

  -- T12: ri-salvare un risultato NON riapre né prolunga la votazione ------------------
  perform public.gestisci_votazione(m_torneo, 'chiudi');
  perform public.imposta_torneo(m_torneo, jsonb_build_array(
    jsonb_build_object('numero', 1, 'gol_a', 3, 'gol_b', 1),
    jsonb_build_object('numero', 2, 'gol_a', 0, 'gol_b', 3),
    jsonb_build_object('numero', 3, 'gol_a', 1, 'gol_b', 1),
    jsonb_build_object('numero', 4, 'gol_a', 0, 'gol_b', 0),
    jsonb_build_object('numero', 5, 'gol_a', 2, 'gol_b', 0),
    jsonb_build_object('numero', 6, 'gol_a', 0, 'gol_b', 1)), null, 'C');
  select * into st from public.matches where id = m_torneo;
  if st.votazione_aperta then raise exception 'T12 FALLITO: la correzione ha riaperto la votazione'; end if;
  if st.torneo_spareggio <> 'C' then raise exception 'T12 FALLITO: spareggio non salvato'; end if;
  if (select gol_a from public.torneo_gare where match_id = m_torneo and numero = 1) <> 3
    then raise exception 'T12 FALLITO: correzione del risultato non salvata'; end if;
  raise notice 'T12 OK: correzione risultato senza riaprire la votazione, spareggio salvato';

  -- T13: i giocatori leggono le gare ma non possono scriverle direttamente -------------
  perform public.test_as(gA);
  if (select count(*) from public.torneo_gare where match_id = m_torneo) <> 6
    then raise exception 'T13 FALLITO: le gare devono essere leggibili da tutti'; end if;
  begin
    update public.torneo_gare set gol_a = 99 where match_id = m_torneo and numero = 1;
    get diagnostics n = row_count;
    if n > 0 then raise exception 'T13 FALLITO: un giocatore ha modificato una gara'; end if;
  exception when insufficient_privilege then null;
  end;
  perform public.test_as(admin);
  raise notice 'T13 OK: gare leggibili da tutti, scrivibili solo dall''admin';

  -- T14: eliminando la partita spariscono anche le gare (cascade) ----------------------
  delete from public.matches where id = m_torneo;
  if exists (select 1 from public.torneo_gare where match_id = m_torneo)
    then raise exception 'T14 FALLITO: gare rimaste orfane'; end if;
  raise notice 'T14 OK: cascade sulle gare';
end $$;

rollback;
