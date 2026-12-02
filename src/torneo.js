// ============================================================================
// TORNEO TRIANGOLARE "ANTI-FREDDO" — logica pura (nessuna dipendenza dal DOM
// né da Supabase), così si può testare con Node e riusare in ogni pagina.
//
// Formato (dal documento "Fantacalcetto – Formato torneino serale"):
//   • 15 giocatori = 3 squadre da 5 (4 di movimento + 1 portiere)
//   • 6 gare da 18' (andata e ritorno), una squadra riposa a ogni gara
//   • nessuna doppia sosta consecutiva, minutaggio uguale per tutti (72')
//   • 3 punti vittoria, 1 pareggio, 0 sconfitta
//   • parità: 1) punti 2) scontri diretti 3) differenza reti 4) gol fatti
//     5) rigori ad oltranza
//   • quota campo: la squadra prima non paga, gli altri 10 versano 10 €
//
// Convenzione: le squadre sono le lettere dell'app (A–F), con i colori del
// documento: A = Verde, B = Rossa, C = Gialla; poi D = Blu, E = Arancio, F = Viola.
//
// FLESSIBILE: il torneo può avere da 3 a 6 squadre e 3–12 giocatori per squadra
// (es. 4 squadre × 5 = 20 giocatori), a girone all'italiana con o senza ritorno.
// Il formato del documento (3 squadre, andata e ritorno = 6 gare) è il default.
// ============================================================================

export const SQUADRE_TORNEO = {
  A: { lettera: 'A', nome: 'Verde',  bg: '#e7f4ec', fg: '#0e7a3d', pallino: '🟢' },
  B: { lettera: 'B', nome: 'Rossa',  bg: '#fdeaea', fg: '#b91c1c', pallino: '🔴' },
  C: { lettera: 'C', nome: 'Gialla', bg: '#fff6d6', fg: '#a16207', pallino: '🟡' },
  D: { lettera: 'D', nome: 'Blu',     bg: '#e6effd', fg: '#1d4ed8', pallino: '🔵' },
  E: { lettera: 'E', nome: 'Arancio', bg: '#ffedd5', fg: '#c2410c', pallino: '🟠' },
  F: { lettera: 'F', nome: 'Viola',   bg: '#f1e8fd', fg: '#7e22ce', pallino: '🟣' },
};

export const MIN_SQUADRE_TORNEO = 3;
export const MAX_SQUADRE_TORNEO = 6;
export const MIN_GIOCATORI_SQUADRA_TORNEO = 3;
export const MAX_GIOCATORI_SQUADRA_TORNEO = 12;
export const letterePerSquadre = (n) => 'ABCDEF'.slice(0, n).split('');

/** Calendario del documento (3 squadre, andata e ritorno). */
const CALENDARIO_3_SQUADRE = [
  { numero: 1, turno: 'andata',  squadra_a: 'C', squadra_b: 'B', riposa: 'A' }, // Gialla–Rossa, riposa Verde
  { numero: 2, turno: 'andata',  squadra_a: 'B', squadra_b: 'A', riposa: 'C' }, // Rossa–Verde,  riposa Gialla
  { numero: 3, turno: 'andata',  squadra_a: 'C', squadra_b: 'A', riposa: 'B' }, // Gialla–Verde, riposa Rossa
  { numero: 4, turno: 'ritorno', squadra_a: 'C', squadra_b: 'B', riposa: 'A' }, // Gialla–Rossa, riposa Verde
  { numero: 5, turno: 'ritorno', squadra_a: 'A', squadra_b: 'B', riposa: 'C' }, // Verde–Rossa,  riposa Gialla
  { numero: 6, turno: 'ritorno', squadra_a: 'A', squadra_b: 'C', riposa: 'B' }, // Verde–Gialla, riposa Rossa
];

/**
 * Calendario del torneo per `n` squadre (3–6) e `giri` (1 = solo andata,
 * 2 = andata e ritorno). DEVE coincidere con torneo_calendario(n, giri) in
 * supabase/migration-torneo-flessibile.sql (il server è la fonte di verità: qui
 * serve per mostrare il programma prima del salvataggio; test/test-torneo.mjs
 * confronta le due versioni).
 *   • n = 3: le gare del documento (con giri = 1 solo le prime 3)
 *   • altrimenti metodo del cerchio; con n dispari una squadra riposa a ogni
 *     turno (campo `riposa`), con n pari `riposa` è null.
 * @returns [{ numero, turno, squadra_a, squadra_b, riposa }]
 */
export function calendarioTorneo(n = 3, giri = 2) {
  if (n === 3) return CALENDARIO_3_SQUADRE.filter(g => giri === 2 || g.numero <= 3).map(g => ({ ...g }));
  let arr = Array.from({ length: n }, (_, i) => i);
  if (n % 2 === 1) arr.push(-1);
  const m = arr.length;
  const lett = (i) => String.fromCharCode(65 + i);
  const andata = [];
  for (let r = 0; r <= m - 2; r++) {
    let rip = null;
    for (let i = 0; i < m / 2; i++) {
      if (arr[i] === -1) rip = lett(arr[m - 1 - i]);
      if (arr[m - 1 - i] === -1) rip = lett(arr[i]);
    }
    for (let i = 0; i < m / 2; i++) {
      let a = arr[i], b = arr[m - 1 - i];
      if (a === -1 || b === -1) continue;
      if (r % 2 === 1 && i === 0) [a, b] = [b, a];
      andata.push({ squadra_a: lett(a), squadra_b: lett(b), riposa: rip });
    }
    arr = [arr[0], arr[m - 1], ...arr.slice(1, m - 1)];
  }
  const tutte = andata.map((g, i) => ({ numero: i + 1, turno: 'andata', ...g }));
  if (giri === 2) {
    andata.forEach((g, i) => tutte.push({
      numero: andata.length + i + 1, turno: 'ritorno',
      squadra_a: g.squadra_b, squadra_b: g.squadra_a, riposa: g.riposa }));
  }
  return tutte;
}

/** Il formato del documento: 3 squadre, andata e ritorno, 6 gare. */
export const CALENDARIO_TORNEO = calendarioTorneo(3, 2);

export const DURATA_GARA_MIN = 18;
export const GIOCATORI_PER_SQUADRA_TORNEO = 5;
export const GIOCATORI_TOTALI_TORNEO = 15;
export const QUOTA_CAMPO_EURO = 10;
export const PAGANTI_TORNEO = 10; // formato del documento: tutti tranne la squadra prima

/** Quota campo: la squadra prima classificata non paga, gli altri sì. */
export function quotaCampo(nSquadre = 3, perSquadra = 5) {
  const paganti = Math.max(nSquadre - 1, 0) * perSquadra;
  return { paganti, euro: QUOTA_CAMPO_EURO, totale: paganti * QUOTA_CAMPO_EURO };
}

/** Giri della partita-torneo (1 = solo andata, 2 = andata e ritorno).
 *  Prima di migration-torneo-flessibile.sql la colonna non c'è: il formato era a 3 squadre A/R. */
export const giriPartita = (p) => p?.torneo_giri ?? 2;

/** Numero di gare di una configurazione */
export const numeroGare = (n, giri) => (n * (n - 1) / 2) * giri;

/** Istante del cambio portiere nella gara, "m'ss\"" */
const formatTempo = (sec) => `${Math.floor(sec / 60)}'${String(sec % 60).padStart(2, '0')}"`;

/** Cambi portiere al cronometro per `k` giocatori: con 5 sono 0'00", 3'30", 7'00", 10'30", 14'00" */
export function cambiPortiere(k = 5, durataMin = DURATA_GARA_MIN) {
  const passo = Math.max(30, Math.round(durataMin * 60 / k / 30) * 30);
  return Array.from({ length: k }, (_, i) => formatTempo(i * passo));
}
export const CAMBI_PORTIERE = cambiPortiere(5);

export const nomeSquadraTorneo = (l) => SQUADRE_TORNEO[(l || '').toUpperCase()]?.nome ?? `Squadra ${l}`;

/** Una gara è "giocata" quando entrambi i gol sono numeri (anche 0). */
export const garaGiocata = (g) =>
  g != null && g.gol_a !== null && g.gol_a !== undefined && g.gol_b !== null && g.gol_b !== undefined;

/**
 * Classifica del torneo (3–6 squadre: le squadre si ricavano dalle gare).
 * @param gare       [{ squadra_a, squadra_b, gol_a, gol_b }] (gol null = non giocata)
 * @param spareggio  lettera della squadra che ha vinto i rigori (o null)
 * @returns {
 *   righe:    [{ sq, g, v, n, p, gf, gs, dr, pt }]  ordinate dalla prima all'ultima
 *   giocate:  numero di gare con risultato
 *   completa: true se tutte le gare hanno un risultato
 *   parita:   lettere ancora pari al 1° posto dopo TUTTI i criteri (servono i rigori); [] se nessuna
 *   vincitore: lettera della squadra prima (solo a torneo completo e senza parità irrisolta), altrimenti null
 * }
 */
export function classificaTorneo(gare, spareggio = null) {
  const lettere = [...new Set((gare || []).flatMap(g => [g.squadra_a, g.squadra_b]))].sort();
  const riga = Object.fromEntries(lettere.map(sq =>
    [sq, { sq, g: 0, v: 0, n: 0, p: 0, gf: 0, gs: 0, dr: 0, pt: 0 }]));
  const giocate = (gare || []).filter(garaGiocata);

  for (const g of giocate) {
    const a = riga[g.squadra_a], b = riga[g.squadra_b];
    if (!a || !b) continue;
    a.g++; b.g++;
    a.gf += g.gol_a; a.gs += g.gol_b;
    b.gf += g.gol_b; b.gs += g.gol_a;
    if (g.gol_a > g.gol_b) { a.v++; a.pt += 3; b.p++; }
    else if (g.gol_a < g.gol_b) { b.v++; b.pt += 3; a.p++; }
    else { a.n++; b.n++; a.pt += 1; b.pt += 1; }
  }
  for (const sq of lettere) riga[sq].dr = riga[sq].gf - riga[sq].gs;

  // Punti ottenuti SOLO negli scontri diretti tra le squadre del gruppo pari-punti
  const puntiDiretti = (sq, gruppo) => {
    let pt = 0;
    for (const g of giocate) {
      if (!gruppo.includes(g.squadra_a) || !gruppo.includes(g.squadra_b)) continue;
      if (g.squadra_a !== sq && g.squadra_b !== sq) continue;
      const mio = g.squadra_a === sq ? g.gol_a : g.gol_b;
      const avv = g.squadra_a === sq ? g.gol_b : g.gol_a;
      pt += mio > avv ? 3 : mio === avv ? 1 : 0;
    }
    return pt;
  };

  // Chiave di confronto: [punti, scontri diretti, differenza reti, gol fatti]
  const chiave = (sq) => {
    const gruppo = lettere.filter(x => riga[x].pt === riga[sq].pt);
    return [riga[sq].pt, puntiDiretti(sq, gruppo), riga[sq].dr, riga[sq].gf];
  };
  const confronta = (x, y) => {
    const kx = chiave(x), ky = chiave(y);
    for (let i = 0; i < kx.length; i++) if (kx[i] !== ky[i]) return ky[i] - kx[i];
    return 0;
  };

  const ordinate = [...lettere].sort((x, y) => confronta(x, y) || x.localeCompare(y));

  // Squadre ancora pari al 1° posto dopo tutti i criteri automatici
  const tuttePari = ordinate.filter(sq => confronta(ordinate[0], sq) === 0);
  let parita = [];
  let primo = ordinate[0];
  const completa = (gare || []).length > 0 && giocate.length === gare.length;
  if (tuttePari.length > 1) {
    if (spareggio && tuttePari.includes(spareggio)) {
      // rigori ad oltranza: chi li ha vinti passa in testa al gruppo delle pari
      primo = spareggio;
      ordinate.splice(ordinate.indexOf(primo), 1);
      ordinate.unshift(primo);
    } else {
      parita = tuttePari;
    }
  }

  return {
    righe: ordinate.map(sq => riga[sq]),
    giocate: giocate.length,
    completa,
    parita: completa ? parita : [],
    vincitore: completa && !parita.length ? primo : null,
  };
}

/**
 * Turni portiere di una squadra: in ogni gara ci sono tanti cambi quanti sono
 * i giocatori (con 5: 0'00", 3'30", 7'00", 10'30", 14'00") e ognuno para una
 * volta per gara.
 * @param giocatori elenco ordinato dei giocatori di movimento della squadra
 */
export function turniPortiere(giocatori) {
  if (!giocatori.length) return [];
  const tempi = cambiPortiere(giocatori.length);
  return tempi.map((tempo, i) => ({ tempo, giocatore: giocatori[i] }));
}

/** Testo "Gara 1 · Andata — Gialla vs Rossa (riposa Verde)" */
export function etichettaGara(g) {
  const turno = g.turno === 'ritorno' ? 'Ritorno' : 'Andata';
  return `Gara ${g.numero} · ${turno} — ${nomeSquadraTorneo(g.squadra_a)} vs ${nomeSquadraTorneo(g.squadra_b)}` +
    (g.riposa ? ` (riposa ${nomeSquadraTorneo(g.riposa)})` : '');
}

/** Unisce il calendario fisso con i risultati già salvati (per numero gara) */
export function garePerNumero(gareSalvate, n = 3, giri = 2) {
  const mappa = new Map((gareSalvate || []).map(g => [g.numero, g]));
  return calendarioTorneo(n, giri).map(c => ({
    ...c,
    gol_a: mappa.get(c.numero)?.gol_a ?? null,
    gol_b: mappa.get(c.numero)?.gol_b ?? null,
  }));
}
