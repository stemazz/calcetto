-- Test: correggere i risultati di una partita normale non riapre la votazione.
begin;
select set_config('role','authenticated',true);
do $$
declare admin uuid; m uuid; v1 timestamptz; v2 timestamptz; aperta boolean; nvoti1 int; nvoti2 int;
begin
  select id into admin from auth.users where email='admin.test@example.com';
  perform public.test_as(admin);
  insert into public.matches(data,ora,luogo,max_giocatori,num_squadre,giocatori_per_squadra)
    values(current_date,'20:00','Test riapertura',10,2,5) returning id into m;
  perform public.imposta_risultati(m,'[{"squadra_a":"A","squadra_b":"B","gol_a":1,"gol_b":0}]','[]');
  select votazione_aperta, votazione_scadenza into aperta, v1 from public.matches where id=m;
  if not aperta or v1 is null then raise exception 'R1 FALLITO: la prima volta la votazione deve aprirsi'; end if;
  -- l'admin chiude la votazione, poi corregge il risultato
  update public.matches set votazione_aperta=false, votazione_scadenza = now() - interval '1 hour' where id=m;
  select votazione_scadenza into v1 from public.matches where id=m;
  select count(*) into nvoti1 from public.votes;
  perform public.imposta_risultati(m,'[{"squadra_a":"A","squadra_b":"B","gol_a":3,"gol_b":2}]','[]');
  select votazione_aperta, votazione_scadenza into aperta, v2 from public.matches where id=m;
  select count(*) into nvoti2 from public.votes;
  if aperta or v2 <> v1 then raise exception 'R2 FALLITO: la correzione ha riaperto la votazione'; end if;
  if nvoti1 <> nvoti2 then raise exception 'R2 FALLITO: i voti sono cambiati'; end if;
  if (select gol_squadra_a from public.matches where id=m) <> 3 then raise exception 'R2 FALLITO: risultato non aggiornato'; end if;
  raise notice 'R1/R2 OK: prima volta apre; la correzione non riapre, non sposta la scadenza, i voti restano';
  delete from public.matches where id=m;
end $$;
rollback;
