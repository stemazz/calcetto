-- ============================================================================
-- TEST torneo flessibile + tuttofare (migration-torneo-flessibile.sql).
-- Eseguire DOPO migration-torneo.sql e migration-torneo-flessibile.sql
-- (e dopo 20_torneo_tests.sql, che crea test_as() e l'admin di prova).
-- ============================================================================
do $$ begin
  for i in 1..10 loop
    if not exists (select 1 from auth.users where email = 'flex.extra' || i || '@example.com') then
      insert into auth.users (id, email, encrypted_password, raw_user_meta_data)
      values (gen_random_uuid(), 'flex.extra' || i || '@example.com', crypt('x', gen_salt('bf')),
              jsonb_build_object('nome', 'Flex' || i, 'cognome', 'Torneo'));
    end if;
  end loop;
end $$;

begin;
select set_config('role', 'authenticated', true);

do $$
declare
  admin uuid; tutto uuid; norm uuid; m4 uuid; m5 uuid; m4r uuid; g uuid; completo boolean;
  n int; gare jsonb; v record;
begin
  select id into admin from auth.users where email = 'admin.test@example.com';
  select id into tutto from auth.users where email = 'flex.extra1@example.com';
  select id into norm  from auth.users where email = 'flex.extra2@example.com';
  -- is_tuttofare / is_admin sono letti da profiles: ruoli impostati come farebbe l'admin
  perform public.test_as(admin);
  perform public.set_tuttofare(tutto, true);

  -- F1: torneo a 4 squadre da 5 = 20 giocatori ----------------------------------
  insert into public.matches (data, ora, luogo, max_giocatori, num_squadre, giocatori_per_squadra, formato, torneo_giri)
    values (current_date + 5, '20:00', 'Campo 4sq', 20, 4, 5, 'torneo', 1) returning id into m4;
  for g in select id from public.profiles
      where (is_demo or email like 'torneo.extra%' or email like 'flex.extra%') order by email limit 20
  loop perform public.iscrivi_manuale(m4, g); end loop;
  perform public.genera_squadre_bilate(m4);
  if exists (select 1 from public.squadre where match_id = m4 group by squadra having count(*) <> 5)
     or (select count(distinct squadra) from public.squadre where match_id = m4) <> 4
    then raise exception 'F1 FALLITO: servono 4 squadre da 5'; end if;
  raise notice 'F1 OK: 20 iscritti -> squadre A/B/C/D da 5';

  -- F2: il tuttofare salva i risultati (6 gare), la partita si chiude ----------------
  perform public.test_as(tutto);
  gare := '[{"numero":1,"gol_a":2,"gol_b":0},{"numero":2,"gol_a":1,"gol_b":1},{"numero":3,"gol_a":0,"gol_b":3}]';
  completo := public.imposta_torneo(m4, gare, null, null);
  if completo then raise exception 'F2 FALLITO: 3 gare su 6 non sono complete'; end if;
  if (select count(*) from public.torneo_gare where match_id = m4) <> 6
    then raise exception 'F2 FALLITO: 4 squadre, 1 giro = 6 gare'; end if;
  gare := '[{"numero":1,"gol_a":2,"gol_b":0},{"numero":2,"gol_a":1,"gol_b":1},{"numero":3,"gol_a":0,"gol_b":3},
            {"numero":4,"gol_a":4,"gol_b":4},{"numero":5,"gol_a":2,"gol_b":1},{"numero":6,"gol_a":0,"gol_b":0}]';
  completo := public.imposta_torneo(m4, gare, jsonb_build_array(
      jsonb_build_object('user_id', (select giocatore_id from public.squadre where match_id = m4 limit 1), 'gol', 2)), 'D');
  if not completo then raise exception 'F2 FALLITO: 6 gare = completo'; end if;
  if (select stato from public.matches where id = m4) <> 'giocata'
     or not (select votazione_aperta from public.matches where id = m4)
    then raise exception 'F2 FALLITO: partita non chiusa / votazione non aperta'; end if;
  if (select count(*) from public.goals where match_id = m4) <> 2
    then raise exception 'F2 FALLITO: 2 gol attesi'; end if;
  raise notice 'F2 OK: il tuttofare salva risultati+marcatori, partita giocata e votazione aperta';

  -- F3: spareggio E non ammesso con 4 squadre; D sì ---------------------------------------
  begin
    perform public.imposta_torneo(m4, gare, null, 'E');
    raise exception 'F3 FALLITO: spareggio E accettato con 4 squadre';
  exception when others then
    if sqlerrm not like 'Squadra spareggio non valida%' then raise; end if;
  end;
  raise notice 'F3 OK: spareggio limitato alle squadre del torneo';

  -- F4: un giocatore normale NON può salvare; il tuttofare non fa il resto -----------------
  perform public.test_as(norm);
  begin
    perform public.imposta_torneo(m4, gare, null, null);
    raise exception 'F4 FALLITO: giocatore normale ha salvato il torneo';
  exception when others then
    if sqlerrm not like 'Solo admin%' then raise; end if;
  end;
  perform public.test_as(tutto);
  begin
    perform public.imposta_squadra(m4, norm, 'A');
    raise exception 'F4 FALLITO: il tuttofare ha cambiato le squadre';
  exception when others then
    if sqlerrm not like 'Solo admin%' then raise; end if;
  end;
  begin
    perform public.genera_squadre_bilate(m4);
    raise exception 'F4 FALLITO: il tuttofare ha rigenerato le squadre';
  exception when others then
    if sqlerrm not like 'Solo admin%' then raise; end if;
  end;
  begin
    update public.matches set luogo = 'hack' where id = m4;
    get diagnostics n = row_count;
    if n > 0 then raise exception 'F4 FALLITO: il tuttofare ha modificato la partita'; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.torneo_gare where match_id = m4;
    get diagnostics n = row_count;
    if n > 0 then raise exception 'F4 FALLITO: il tuttofare ha scritto su torneo_gare'; end if;
  exception when insufficient_privilege then null;
  end;
  raise notice 'F4 OK: il tuttofare può salvare solo il torneo; il resto resta all''admin';

  -- F5: andata e ritorno a 4 squadre = 12 gare; 5 squadre = riposo valorizzato --------------
  perform public.test_as(admin);
  insert into public.matches (data, ora, luogo, max_giocatori, num_squadre, giocatori_per_squadra, formato, torneo_giri)
    values (current_date + 6, '20:00', 'Campo 4sq A/R', 20, 4, 5, 'torneo', 2) returning id into m4r;
  perform public.imposta_torneo(m4r, '[]'::jsonb, null, null);
  if (select count(*) from public.torneo_gare where match_id = m4r) <> 12
    then raise exception 'F5 FALLITO: 4 squadre andata/ritorno = 12 gare'; end if;
  insert into public.matches (data, ora, luogo, max_giocatori, num_squadre, giocatori_per_squadra, formato, torneo_giri)
    values (current_date + 7, '20:00', 'Campo 5sq', 25, 5, 5, 'torneo', 1) returning id into m5;
  perform public.imposta_torneo(m5, '[]'::jsonb, null, null);
  if (select count(*) from public.torneo_gare where match_id = m5) <> 10
     or exists (select 1 from public.torneo_gare where match_id = m5 and riposa is null)
    then raise exception 'F5 FALLITO: 5 squadre = 10 gare, con riposo'; end if;
  raise notice 'F5 OK: 4 sq A/R = 12 gare, 5 sq = 10 gare';

  -- F6: V/P/S nelle statistiche per il torneo a 4 squadre (un esito per gara della squadra) --
  for v in select s.giocatore_id from public.squadre s where s.match_id = m4 and s.squadra = 'A' limit 1
  loop
    select * into v from public.vista_statistiche_giocatore where giocatore_id = v.giocatore_id;
    if v.vittorie + v.pareggi + v.sconfitte <> 3
      then raise exception 'F6 FALLITO: la squadra A gioca 3 gare, esiti trovati %',
             v.vittorie + v.pareggi + v.sconfitte; end if;
  end loop;
  raise notice 'F6 OK: statistiche V/P/S su 3 gare per squadra (4 squadre, solo andata)';

  -- F7: un torneo con 2 squadre è rifiutato; una partita standard a 5 squadre no (solo UI) ---
  begin
    insert into public.matches (data, ora, luogo, max_giocatori, num_squadre, giocatori_per_squadra, formato)
      values (current_date + 8, '20:00', 'x', 10, 2, 5, 'torneo');
    raise exception 'F7 FALLITO: torneo a 2 squadre accettato';
  exception when check_violation then null;
  end;
  raise notice 'F7 OK: torneo con meno di 3 squadre rifiutato';

  delete from public.matches where id in (m4, m4r, m5);
end $$;

rollback;
