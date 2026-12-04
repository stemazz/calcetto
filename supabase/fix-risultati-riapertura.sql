-- ============================================================================
-- FIX — correggere i risultati di una partita già giocata NON riapre la votazione
-- Prima: ogni salvataggio di imposta_risultati() riapriva la votazione e
-- riportava la scadenza a "adesso + ore". Ora la votazione si apre solo la prima
-- volta (come già nei mini-tornei); i voti già dati non vengono mai toccati.
-- Idempotente: eseguibile più volte nel SQL Editor di Supabase.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.imposta_risultati(p_match uuid, p_risultati jsonb, p_marcatori jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  m record;
  r jsonb;
  sq_a text; sq_b text; g_a int; g_b int; tmp text; tmp_n int;
  ab_a int; ab_b int; trovato_ab boolean := false;
begin
  if not public.is_admin() then raise exception 'Solo admin'; end if;
  select * into m from public.matches where id = p_match;
  if m is null then raise exception 'Partita non trovata'; end if;
  if p_risultati is null or jsonb_array_length(p_risultati) = 0 then
    raise exception 'Inserisci almeno un risultato';
  end if;

  delete from public.risultati_coppie where match_id = p_match;

  for r in select * from jsonb_array_elements(p_risultati)
  loop
    sq_a := upper(trim(r->>'squadra_a'));
    sq_b := upper(trim(r->>'squadra_b'));
    g_a  := coalesce((r->>'gol_a')::int, 0);
    g_b  := coalesce((r->>'gol_b')::int, 0);
    if sq_a not in ('A','B','C','D') or sq_b not in ('A','B','C','D') or sq_a = sq_b then
      raise exception 'Coppia di squadre non valida: % - %', sq_a, sq_b;
    end if;
    -- forma canonica: squadra_a < squadra_b (se invertite, scambia anche i gol)
    if sq_a > sq_b then
      tmp := sq_a; sq_a := sq_b; sq_b := tmp;
      tmp_n := g_a; g_a := g_b; g_b := tmp_n;
    end if;
    insert into public.risultati_coppie(match_id, squadra_a, squadra_b, gol_a, gol_b)
      values(p_match, sq_a, sq_b, g_a, g_b)
    on conflict (match_id, squadra_a, squadra_b) do update
      set gol_a = excluded.gol_a, gol_b = excluded.gol_b;
    if sq_a = 'A' and sq_b = 'B' then
      ab_a := g_a; ab_b := g_b; trovato_ab := true;
    end if;
  end loop;

  -- Allinea le colonne legacy (usate dalle liste/dropdown) quando esiste
  -- un risultato A-B; altrimenti le azzera (partita senza sfida A-B diretta).
  update public.matches set
    gol_squadra_a = case when trovato_ab then ab_a else null end,
    gol_squadra_b = case when trovato_ab then ab_b else null end,
    -- La votazione si apre SOLO al primo salvataggio dei risultati. Correggere
    -- in seguito risultato o marcatori non la riapre e non sposta la scadenza.
    votazione_aperta = case when stato <> 'giocata' then true else votazione_aperta end,
    votazione_scadenza = case when stato <> 'giocata'
      then now() + make_interval(hours =>
             coalesce((select votazione_ore from public.impostazioni where id = 1), 48))
      else votazione_scadenza end,
    stato = 'giocata'
  where id = p_match;

  -- Marcatori: stessa logica di sempre, totale per giocatore sull'intera partita
  delete from public.goals where match_id = p_match;
  if p_marcatori is not null then
    insert into public.goals(match_id, giocatore_id, autogol)
    select p_match, (x->>'user_id')::uuid,
           coalesce((x->>'autogol')::boolean, false)
    from jsonb_array_elements(p_marcatori) x,
         generate_series(1, greatest(coalesce((x->>'gol')::int, 0), 0));
  end if;
end; $function$;
grant execute on function public.imposta_risultati(uuid, jsonb, jsonb) to authenticated;
