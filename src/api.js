// ============================================================================
// API — tutte le chiamate al backend Supabase.
// ============================================================================
import { sb } from './supabase.js';

async function rpc(nome, args) {
  const { data, error } = await sb.rpc(nome, args);
  if (error) throw new Error(messaggio(error));
  return data;
}

/** Messaggio italiano, MA mostra l'errore reale in console per debug */
export function messaggio(e) {
  const reale = e?.message || e?.error?.message || (typeof e === 'string' ? e : JSON.stringify(e));
  // log sempre l'errore completo in console per diagnostica
  if (typeof console !== 'undefined') console.error('[calcetto] errore Supabase:', e);
  const m = String(reale || '');
  if (/duplicate key|already registered/i.test(m)) return 'Email già registrata.';
  if (/failed to fetch/i.test(m)) return 'Connessione assente: riprova.';
  if (/Invalid login/i.test(m)) return 'Email o password non corretti.';
  if (/row-level security|permission denied/i.test(m)) return 'Operazione non consentita: ' + m;
  if (/Password should be at least/i.test(m)) return 'Password troppo corta (minimo 6 caratteri).';
  if (/Bucket .* not found/i.test(m)) return 'Bucket foto non configurato.';
  if (/new row violates row-level security/i.test(m)) return 'RLS negato: ' + m;
  if (/Payload too large|max upload size|file size/i.test(m)) return 'File troppo grande.';
  if (/mime type|invalid image/i.test(m)) return 'Tipo di file non supportato.';
  return reale;
}

// ----------------------------- IMPOSTAZIONI --------------------------------
export async function getImpostazioni() {
  const { data, error } = await sb.from('impostazioni').select('*').eq('id', 1).single();
  if (error) throw new Error(messaggio(error));
  return data;
}
export async function salvaImpostazioni(patch) {
  const { error } = await sb.from('impostazioni').update(patch).eq('id', 1);
  if (error) throw new Error(messaggio(error));
}

// -------------------------------- PARTITE ----------------------------------
export async function listaPartite() {
  const { data, error } = await sb.from('matches').select('*').order('data', { ascending: true });
  if (error) throw new Error(messaggio(error));
  return data;
}
export async function singolaPartita(id) {
  const { data, error } = await sb.from('matches').select('*').eq('id', id).single();
  if (error) throw new Error(messaggio(error));
  return data;
}
export async function creaPartita(p) {
  const { data, error } = await sb.from('matches').insert(p).select().single();
  if (error) throw new Error(messaggio(error));
  return data;
}
export async function modificaPartita(id, patch) {
  const { error } = await sb.from('matches').update(patch).eq('id', id);
  if (error) throw new Error(messaggio(error));
}
export async function eliminaPartita(id) {
  const { error } = await sb.from('matches').delete().eq('id', id);
  if (error) throw new Error(messaggio(error));
}

// ------------------------------- ISCRIZIONI --------------------------------
export async function iscrittiPartita(matchId) {
  const { data, error } = await sb.from('match_registrations')
    .select('in_attesa, profilo:profiles(*)').eq('match_id', matchId).order('created_at');
  if (error) throw new Error(messaggio(error));
  return data.map(r => ({ ...r.profilo, in_attesa: r.in_attesa }));
}
export const iscriviti = (matchId) => rpc('iscriviti_partita', { p_match: matchId });
export const cancellati = (matchId) => rpc('cancellati_partita', { p_match: matchId });
export const iscriviManuale = (matchId, userId) => rpc('iscrivi_manuale', { p_match: matchId, p_user: userId });
export const rimuoviDaPartita = (matchId, userId) => rpc('rimuovi_da_partita', { p_match: matchId, p_user: userId });
export async function mieIscrizioni(userId) {
  const { data, error } = await sb.from('match_registrations')
    .select('match_id, in_attesa').eq('user_id', userId);
  if (error) throw new Error(messaggio(error));
  return Object.fromEntries(data.map(r => [r.match_id, r.in_attesa ? 'attesa' : 'iscritto']));
}

// -------------------------------- SQUADRE ----------------------------------
export async function squadrePartita(matchId) {
  const [{ data: sq }, { data: mr }] = await Promise.all([
    sb.from('squadre').select('giocatore_id, squadra, profilo:profiles(*)').eq('match_id', matchId),
    sb.from('match_ruoli').select('giocatore_id, squadra, ruolo_partita, profilo:profiles(*)').eq('match_id', matchId),
  ]);
  const ruoloMappa = new Map();
  for (const r of mr || []) ruoloMappa.set(`${r.giocatore_id}|${r.squadra}`, r.ruolo_partita);

  const risultato = (sq || []).map(r => ({
    ...r.profilo, id: r.profilo.id,
    squadra: r.squadra,
    ruolo: ruoloMappa.get(`${r.giocatore_id}|${r.squadra}`) || 'giocatore',
  }));

  // FIX: gli allenatori vengono assegnati SOLO in match_ruoli (mai schierati
  // come giocatori in "squadre"), quindi senza questo passaggio non
  // comparivano né nella formazione né tra i votabili/votanti — sembravano
  // "non salvati" anche se in realtà il salvataggio era andato a buon fine.
  const giaPresenti = new Set(risultato.map(r => `${r.id}|${r.squadra}`));
  for (const r of mr || []) {
    if (r.ruolo_partita !== 'allenatore') continue;
    const chiave = `${r.giocatore_id}|${r.squadra}`;
    if (giaPresenti.has(chiave)) continue;
    risultato.push({ ...r.profilo, id: r.profilo.id, squadra: r.squadra, ruolo: 'allenatore' });
    giaPresenti.add(chiave);
  }
  return risultato;
}
export const generaSquadreBilate = (matchId) => rpc('genera_squadre_bilate', { p_match: matchId });
export const impostaSquadra = (matchId, userId, sq) =>
  rpc('imposta_squadra', { p_match: matchId, p_user: userId, p_squadra: sq });
export const impostaAllenatore = (matchId, userId, sq) =>
  rpc('imposta_allenatore', { p_match: matchId, p_user: userId, p_squadra: sq });
export const segnaJolly = (matchId, userId, squadre) =>
  rpc('segna_jolly', { p_match: matchId, p_user: userId, p_squadre: squadre });

// ---------------------------------- GOL ------------------------------------
export async function marcatoriPartita(matchId) {
  const { data, error } = await sb.from('goals')
    .select('autogol, profilo:profiles(*)').eq('match_id', matchId);
  if (error) throw new Error(messaggio(error));
  const mappa = new Map();
  for (const g of data) {
    const k = g.profilo.id;
    if (!mappa.has(k)) mappa.set(k, { id: k, profilo: g.profilo, gol: 0, autogol: 0 });
    g.autogol ? mappa.get(k).autogol++ : mappa.get(k).gol++;
  }
  return [...mappa.values()];
}
export const impostaRisultato = (matchId, golA, golB, marcatori) =>
  rpc('imposta_risultato', { p_match: matchId, p_gol_a: golA, p_gol_b: golB, p_marcatori: marcatori });

/** Tutti i risultati a coppie di una partita (uno per 2 squadre, fino a 6 per 4) */
export async function risultatiPartita(matchId) {
  const { data, error } = await sb.from('risultati_coppie')
    .select('squadra_a, squadra_b, gol_a, gol_b').eq('match_id', matchId);
  if (error) throw new Error(messaggio(error));
  return data || [];
}
/** Admin: N risultati a coppie + marcatori (jsonb) e apertura automatica della votazione.
 *  Usata per partite con 3 o più squadre; funziona anche con 2 (un solo risultato A-B). */
export const impostaRisultati = (matchId, risultati, marcatori) =>
  rpc('imposta_risultati', { p_match: matchId, p_risultati: risultati, p_marcatori: marcatori });

// -------------------------------- TORNEO -----------------------------------
// Mini-torneo serale a 3 squadre / 6 gare (vedi src/torneo.js e
// supabase/migration-torneo.sql). Chi legge deve fare .catch(() => []) così
// l'app continua a funzionare anche prima di aver eseguito la migrazione.
/** Le 6 gare di un torneo con i risultati salvati (gol null = non ancora giocata) */
export async function gareTorneo(matchId) {
  const { data, error } = await sb.from('torneo_gare')
    .select('numero, turno, squadra_a, squadra_b, riposa, gol_a, gol_b')
    .eq('match_id', matchId).order('numero');
  if (error) throw new Error(messaggio(error));
  return data || [];
}
/** Tutte le gare giocate di tutti i tornei (per V/P/S e albo d'oro in Statistiche) */
export async function tutteLeGareTorneo() {
  const { data, error } = await sb.from('torneo_gare')
    .select('match_id, numero, squadra_a, squadra_b, gol_a, gol_b')
    .not('gol_a', 'is', null).not('gol_b', 'is', null);
  if (error) throw new Error(messaggio(error));
  return data || [];
}
/** Admin: salva i risultati delle gare (anche parziali) + marcatori.
 *  Ritorna true quando i 6 risultati ci sono (partita chiusa, votazione aperta). */
export const impostaTorneo = (matchId, gare, marcatori, spareggio) =>
  rpc('imposta_torneo', { p_match: matchId, p_gare: gare, p_marcatori: marcatori, p_spareggio: spareggio || null });

// ---------------------------------- VOTI -----------------------------------
export async function mieiVoti(matchId, userId) {
  const { data, error } = await sb.from('votes')
    .select('votato_id, voto, commento').eq('match_id', matchId).eq('votante_id', userId);
  if (error) throw new Error(messaggio(error));
  return Object.fromEntries(data.map(v => [v.votato_id, v]));
}
export async function medieVotiPartita(matchId) {
  const { data, error } = await sb.from('vista_voti_per_partita')
    .select('votato_id, media_voto, num_voti').eq('match_id', matchId);
  if (error) throw new Error(messaggio(error));
  return Object.fromEntries(data.map(v => [v.votato_id, v]));
}
export async function votiConCommentiPartita(matchId) {
  const { data, error } = await sb.from('vista_voti_con_commenti')
    .select('votato_id, num_voti, media_voto, commenti_anonimi').eq('match_id', matchId);
  if (error) throw new Error(messaggio(error));
  return Object.fromEntries((data || []).map(v => [v.votato_id, v]));
}
export const salvaVoto = (matchId, votatoId, voto, commento) =>
  rpc('salva_voto', { p_match: matchId, p_votato: votatoId, p_voto: voto, p_commento: commento });
export const gestisciVotazione = (matchId, azione) =>
  rpc('gestisci_votazione', { p_match: matchId, p_azione: azione });
export const chiudiVotazioneOra = (matchId) => gestisciVotazione(matchId, 'chiudi');
export const aggiornaStatoVotazioni = () => rpc('aggiorna_stato_votazioni', {});

export async function tuttiVoti(matchId) {
  const { data, error } = await sb.from('votes').select(`
    id, voto, commento,
    votante:profiles!votes_votante_id_fkey(id, nome, cognome, soprannome, foto_url),
    votato:profiles!votes_votato_id_fkey(id, nome, cognome, soprannome, foto_url)
  `).eq('match_id', matchId);
  if (error) throw new Error(messaggio(error));
  return data;
}
export async function eliminaVoto(id) {
  const { error } = await sb.from('votes').delete().eq('id', id);
  if (error) throw new Error(messaggio(error));
}
export async function salvaVotoAdmin(matchId, votanteId, votatoId, voto, commento) {
  const { error } = await sb.from('votes')
    .upsert({ match_id: matchId, votante_id: votanteId, votato_id: votatoId,
              voto, commento: commento || '' },
            { onConflict: 'match_id,votante_id,votato_id' });
  if (error) throw new Error(messaggio(error));
}

// ---------------------------------- MVP ------------------------------------
export const setTuttofare = (userId, val) =>
  rpc('set_tuttofare', { p_user: userId, p_val: val });
export const salvaMVP = (matchId, candidatoId) =>
  rpc('salva_mvp', { p_match: matchId, p_candidato: candidatoId });
export async function candidatiMVP(matchId) {
  const { data, error } = await sb.from('mvp_candidates')
    .select('giocatore_id, profilo:profiles(*)').eq('match_id', matchId);
  if (error) throw new Error(messaggio(error));
  return (data || []).map(d => ({ ...d.profilo, id: d.giocatore_id }));
}
export async function setCandidatiMVP(matchId, ids) {
  const { error: e1 } = await sb.from('mvp_candidates').delete().eq('match_id', matchId);
  if (e1) throw new Error(messaggio(e1));
  if (!ids?.length) return;
  const { error } = await sb.from('mvp_candidates')
    .insert(ids.map(gid => ({ match_id: matchId, giocatore_id: gid })));
  if (error) throw new Error(messaggio(error));
}
export async function risultatoMVP(matchId) {
  const { data, error } = await sb.from('vista_mvp_risultato')
    .select('candidato_id, num_voti_mvp, nome, cognome, soprannome, foto_url')
    .eq('match_id', matchId).order('num_voti_mvp', { ascending: false }).limit(5);
  if (error) throw new Error(messaggio(error));
  return data;
}
export async function mioMVPScelto(matchId, userId) {
  const { data, error } = await sb.from('mvp_votes')
    .select('candidato_id').eq('match_id', matchId).eq('votante_id', userId).maybeSingle();
  if (error && error.code !== 'PGRST116') throw new Error(messaggio(error));
  return data?.candidato_id || null;
}

// ------------------------------ STATISTICHE --------------------------------
export async function statisticheGlobali() {
  const { data, error } = await sb.from('vista_statistiche_giocatore')
    .select('*').order('media_voti', { ascending: false, nullsFirst: false });
  if (error) throw new Error(messaggio(error));
  return data;
}
export async function listaMVP() {
  const { data, error } = await sb.from('vista_mvp_partita')
    .select('*').eq('pos', 1).order('data', { ascending: false });
  if (error) throw new Error(messaggio(error));
  return data;
}
export async function andamentoVoti(userId) {
  const { data, error } = await sb.from('vista_voti_per_partita')
    .select('match_id, data, media_voto, num_voti').eq('votato_id', userId)
    .order('data', { ascending: true });
  if (error) throw new Error(messaggio(error));
  return data;
}

// --------------------------------- BADGE ------------------------------------
/** Dati grezzi necessari per calcolare i badge di un giocatore (vedi badges.js) */
export async function datiBadge(giocatoreId) {
  const [p, s, m, mg] = await Promise.all([
    sb.from('matches').select('id').eq('stato', 'giocata').order('data'),
    sb.from('squadre').select('match_id').eq('giocatore_id', giocatoreId),
    sb.from('mvp_votes').select('match_id, candidato_id'),
    sb.from('matches').select('id').eq('maglietta_iconica_id', giocatoreId),
  ]);
  if (p.error) throw new Error(messaggio(p.error));
  return {
    partiteGiocate: p.data || [],
    squadreGiocatore: s.data || [],
    mvpVoti: m.data || [],
    maglietteVinte: (mg.data || []).length,
  };
}

// --------------------------------- PROFILI ---------------------------------
export async function listaProfili() {
  const { data, error } = await sb.from('profiles').select('*').order('nome');
  if (error) throw new Error(messaggio(error));
  return data;
}
export async function aggiornaProfilo(id, patch) {
  const { error } = await sb.from('profiles').update(patch).eq('id', id);
  if (error) throw new Error(messaggio(error));
}
export const impostaAttivo = (id, attivo) => aggiornaProfilo(id, { attivo });
export const resetPassword = (userId, nuova) => rpc('reset_password', { p_user: userId, p_nuova: nuova });
export const cambiaEmail = (userId, email) => rpc('cambia_email', { p_user: userId, p_email: email });
export const promuoviAdmin = (userId, admin) => rpc('promuovi_admin', { p_user: userId, p_admin: admin });
export const eliminaUtente = (userId) => rpc('elimina_utente', { p_user: userId });
export const eliminaDatiDemo = () => rpc('elimina_dati_demo', {});
export const setCassiere = (userId, val) => rpc('set_cassiere', { p_user: userId, p_val: val });

// ---------------------------------- CASSA ----------------------------------
/** Tutti i movimenti di cassa, con custode e partita collegata (se c'è) */
export async function listaMovimentiCassa() {
  const { data, error } = await sb.from('cassa_movimenti')
    .select('id, data, importo, descrizione, custode:profiles!cassa_movimenti_custode_id_fkey(*), match:matches(id, data, luogo)')
    .order('data', { ascending: false }).order('created_at', { ascending: false });
  if (error) throw new Error(messaggio(error));
  return data || [];
}
/** Crea (p_id null) o modifica un movimento di cassa */
export const salvaMovimentoCassa = (id, data, importo, descrizione, custodeId, matchId) =>
  rpc('salva_movimento_cassa', {
    p_id: id || null, p_data: data, p_importo: importo, p_descrizione: descrizione,
    p_custode: custodeId || null, p_match: matchId || null,
  });
export const eliminaMovimentoCassa = (id) => rpc('elimina_movimento_cassa', { p_id: id });

// ------------------------------ SONDAGGI / PREMI ---------------------------
export async function listaSondaggi() {
  const { data, error } = await sb.from('sondaggi').select('*').order('created_at', { ascending: false });
  if (error) throw new Error(messaggio(error));
  return data || [];
}
/** Admin: crea un sondaggio custom (già aperto) */
export const creaSondaggio = (titolo, descrizione) =>
  rpc('crea_sondaggio', { p_titolo: titolo, p_descrizione: descrizione || '' });
/** Qualsiasi giocatore attivo: vota (o cambia voto) finché il sondaggio è aperto */
export const votaSondaggio = (sondaggioId, votatoId) =>
  rpc('vota_sondaggio', { p_sondaggio: sondaggioId, p_votato: votatoId });
export const chiudiSondaggio = (id) => rpc('chiudi_sondaggio', { p_sondaggio: id });
export const riapriSondaggio = (id) => rpc('riapri_sondaggio', { p_sondaggio: id });
export const eliminaSondaggio = (id) => rpc('elimina_sondaggio', { p_sondaggio: id });
/** Il proprio voto per un sondaggio (null se non ancora votato) */
export async function mioVotoSondaggio(sondaggioId, userId) {
  const { data, error } = await sb.from('sondaggio_voti').select('votato_id')
    .eq('sondaggio_id', sondaggioId).eq('votante_id', userId).maybeSingle();
  if (error && error.code !== 'PGRST116') throw new Error(messaggio(error));
  return data?.votato_id || null;
}
/** Risultati aggregati (conteggio per candidato, non chi ha votato chi) */
export async function risultatiSondaggio(sondaggioId) {
  const { data, error } = await sb.from('vista_risultati_sondaggio')
    .select('votato_id, num_voti').eq('sondaggio_id', sondaggioId).order('num_voti', { ascending: false });
  if (error) throw new Error(messaggio(error));
  return data || [];
}

// ----------------------------- FOTO PARTITA ---------------------------------
export async function fotoPartita(matchId) {
  const { data, error } = await sb.from('foto_partita')
    .select('id, url, created_at, caricato_da, profilo:profiles(*)')
    .eq('match_id', matchId).order('created_at', { ascending: false });
  if (error) throw new Error(messaggio(error));
  return data || [];
}
/** Carica una foto di gruppo per la partita (chi ha partecipato, o admin) */
export async function caricaFotoPartita(matchId, userId, fileOrBlob) {
  if (!fileOrBlob) throw new Error('file mancante');
  const bucketId = 'foto-partite';
  const percorso = `${matchId}/${Date.now()}-${userId}.jpg`;
  const { error } = await sb.storage.from(bucketId).upload(percorso, fileOrBlob, {
    upsert: false, cacheControl: '3600', contentType: 'image/jpeg',
  });
  if (error) throw new Error(messaggio(error));
  const { data: pub } = sb.storage.from(bucketId).getPublicUrl(percorso);
  const url = `${pub.publicUrl}?v=${Date.now()}`;
  const id = await rpc('aggiungi_foto_partita', { p_match: matchId, p_url: url });
  return { id, url };
}
/** Tutte le foto di tutte le partite, più recenti prima, con data/id partita
 *  (per la galleria aggregata in Calendario, senza dover aprire ogni partita) */
export async function tutteLeFotoPartite() {
  const { data, error } = await sb.from('foto_partita')
    .select('id, url, created_at, match_id, matches(data,luogo)')
    .order('created_at', { ascending: false });
  if (error) throw new Error(messaggio(error));
  return data || [];
}
/** Elimina una foto (chi l'ha caricata, o admin): file + riga */
export async function eliminaFotoPartita(id, url) {
  try {
    const marker = '/foto-partite/';
    const idx = url.indexOf(marker);
    if (idx !== -1) {
      const percorso = url.slice(idx + marker.length).split('?')[0];
      await sb.storage.from('foto-partite').remove([percorso]);
    }
  } catch { /* se il file non si elimina, la riga va eliminata comunque */ }
  await rpc('elimina_foto_partita', { p_id: id });
}

// --------------------- BADGE "MAGLIETTA PIÙ ICONICA" -----------------------
/** Admin o tuttofare: assegna (o rimuove, con giocatoreId null) il premio simpatico della partita */
export const assegnaMagliettaIconica = (matchId, giocatoreId) =>
  rpc('assegna_maglietta_iconica', { p_match: matchId, p_giocatore: giocatoreId || null });

// ---------------------------------- AUTH -----------------------------------
export async function registra(email, password, meta) {
  const { error } = await sb.auth.signUp({ email, password, options: { data: meta } });
  if (error) throw new Error(messaggio(error));
}
export async function accedi(email, password) {
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw new Error(messaggio(error));
}
export async function esci() { await sb.auth.signOut(); }
export async function recuperaPassword(email) {
  // FIX: NON mettere "#/reimposta" nel redirectTo. Supabase aggiunge da sé
  // il token di sessione nell'URL come frammento "#access_token=...&type=
  // recovery...": se il redirectTo ha GIÀ un "#" (come "#/reimposta", la
  // nostra rotta), il risultato è un URL con token "incollato" subito dopo
  // la nostra rotta, in un punto che non tutte le versioni della libreria
  // Supabase interpretano correttamente — a volte la sessione di recupero
  // non viene proprio creata, e l'utente si ritrova bloccato alla schermata
  // di login senza nessun errore chiaro. Lasciando il redirectTo "pulito"
  // (senza frammento), Supabase aggiunge il SUO token come unico frammento,
  // senza ambiguità. main.js riconosce comunque il link di recupero
  // (cerca "type=recovery" nell'hash) e porta l'utente alla schermata
  // giusta per scegliere la nuova password.
  const { error } = await sb.auth.resetPasswordForEmail(email,
    { redirectTo: location.origin + location.pathname });
  if (error) throw new Error(messaggio(error));
}
export async function nuovaPassword(password) {
  const { error } = await sb.auth.updateUser({ password });
  if (error) throw new Error(messaggio(error));
}

// ============================================================================
// FOTO PROFILO — uso di upload diretto + canvas resize in src/ui.js (ridimensiona).
// IMPORTANTISSIMO:
//   • path = "{userIdTarget}/foto-{timestamp}.jpg"   mai upsert
//   • contentType  = image/jpeg
//   • bucket       = "foto-profili" (deve esistere, con policy I/U/D scritte)
//   • l'utente può scrivere solo nella propria cartella, oppure essere admin
//     (vedere migration-v5.sql → foto_upload/foto_update/foto_delete).
// ============================================================================
export async function caricaFoto(userIdTarget, fileOrBlob) {
  if (!userIdTarget) throw new Error('userId mancante');
  if (!fileOrBlob) throw new Error('file mancante');
  const bucketId = 'foto-profili';
  // nome file: cartella = userId TARGET (non l'utente loggato, utile per admin)
  const percorso = `${userIdTarget}/foto-${Date.now()}.jpg`;
  console.log('[caricaFoto] → upload', { bucketId, percorso, size: fileOrBlob.size, type: fileOrBlob.type });
  const { data, error } = await sb.storage.from(bucketId).upload(percorso, fileOrBlob, {
    upsert: false,
    cacheControl: '3600',
    contentType: 'image/jpeg',
  });
  if (error) {
    // mostro l'errore reale per capire SUBITO quale policy manca
    console.error('[caricaFoto] errore Supabase:', error);
    throw new Error(messaggio(error));
  }
  console.log('[caricaFoto] OK', data);
  const { data: pub } = sb.storage.from(bucketId).getPublicUrl(percorso);
  return `${pub.publicUrl}?v=${Date.now()}`;
}
