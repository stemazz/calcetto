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
// Convenzione: le squadre sono sempre le lettere A, B, C dell'app, con i
// colori del documento: A = Verde, B = Rossa, C = Gialla.
// ============================================================================

export const SQUADRE_TORNEO = {
  A: { lettera: 'A', nome: 'Verde',  bg: '#e7f4ec', fg: '#0e7a3d', pallino: '🟢' },
  B: { lettera: 'B', nome: 'Rossa',  bg: '#fdeaea', fg: '#b91c1c', pallino: '🔴' },
  C: { lettera: 'C', nome: 'Gialla', bg: '#fff6d6', fg: '#a16207', pallino: '🟡' },
};

/** Calendario fisso del documento. DEVE coincidere con torneo_calendario()
 *  in supabase/migration-torneo.sql (il server è la fonte di verità: qui serve
 *  solo per mostrare il programma prima che le gare siano salvate). */
export const CALENDARIO_TORNEO = [
  { numero: 1, turno: 'andata',  squadra_a: 'C', squadra_b: 'B', riposa: 'A' }, // Gialla–Rossa, riposa Verde
  { numero: 2, turno: 'andata',  squadra_a: 'B', squadra_b: 'A', riposa: 'C' }, // Rossa–Verde,  riposa Gialla
  { numero: 3, turno: 'andata',  squadra_a: 'C', squadra_b: 'A', riposa: 'B' }, // Gialla–Verde, riposa Rossa
  { numero: 4, turno: 'ritorno', squadra_a: 'C', squadra_b: 'B', riposa: 'A' }, // Gialla–Rossa, riposa Verde
  { numero: 5, turno: 'ritorno', squadra_a: 'A', squadra_b: 'B', riposa: 'C' }, // Verde–Rossa,  riposa Gialla
  { numero: 6, turno: 'ritorno', squadra_a: 'A', squadra_b: 'C', riposa: 'B' }, // Verde–Gialla, riposa Rossa
];

export const DURATA_GARA_MIN = 18;
export const GIOCATORI_PER_SQUADRA_TORNEO = 5;
export const GIOCATORI_TOTALI_TORNEO = 15;
/** Cambi portiere al cronometro: 5 turni da ~3'30" in ogni gara da 18' */
export const CAMBI_PORTIERE = ["0'00\"", "3'30\"", "7'00\"", "10'30\"", "14'00\""];
export const QUOTA_CAMPO_EURO = 10;
export const PAGANTI_TORNEO = 10; // tutti tranne la squadra prima classificata

export const nomeSquadraTorneo = (l) => SQUADRE_TORNEO[(l || '').toUpperCase()]?.nome ?? `Squadra ${l}`;

/** Una gara è "giocata" quando entrambi i gol sono numeri (anche 0). */
export const garaGiocata = (g) =>
  g != null && g.gol_a !== null && g.gol_a !== undefined && g.gol_b !== null && g.gol_b !== undefined;

/**
 * Classifica del triangolare.
 * @param gare       [{ squadra_a, squadra_b, gol_a, gol_b }] (gol null = non giocata)
 * @param spareggio  lettera della squadra che ha vinto i rigori (o null)
 * @returns {
 *   righe:    [{ sq, g, v, n, p, gf, gs, dr, pt }]  ordinate dalla prima all'ultima
 *   giocate:  numero di gare con risultato
 *   completa: true se tutte le 6 gare hanno un risultato
 *   parita:   lettere ancora pari al 1° posto dopo TUTTI i criteri (servono i rigori); [] se nessuna
 *   vincitore: lettera della squadra prima (solo a torneo completo e senza parità irrisolta), altrimenti null
 * }
 */
export function classificaTorneo(gare, spareggio = null) {
  const lettere = ['A', 'B', 'C'];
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
  const completa = giocate.length === CALENDARIO_TORNEO.length;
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
 * Turni portiere di una squadra: ogni gara ha 5 cambi (0'00", 3'30", 7'00",
 * 10'30", 14'00"); con 5 giocatori ognuno para esattamente una volta per gara.
 * Se la squadra ha meno/più di 5 giocatori la rotazione ricomincia da capo.
 * @param giocatori elenco ordinato dei giocatori di movimento della squadra
 */
export function turniPortiere(giocatori) {
  if (!giocatori.length) return [];
  return CAMBI_PORTIERE.map((tempo, i) => ({ tempo, giocatore: giocatori[i % giocatori.length] }));
}

/** Testo "Gara 1 · Andata — Gialla vs Rossa (riposa Verde)" */
export function etichettaGara(g) {
  const turno = g.turno === 'ritorno' ? 'Ritorno' : 'Andata';
  return `Gara ${g.numero} · ${turno} — ${nomeSquadraTorneo(g.squadra_a)} vs ${nomeSquadraTorneo(g.squadra_b)}` +
    ` (riposa ${nomeSquadraTorneo(g.riposa)})`;
}

/** Unisce il calendario fisso con i risultati già salvati (per numero gara) */
export function garePerNumero(gareSalvate) {
  const mappa = new Map((gareSalvate || []).map(g => [g.numero, g]));
  return CALENDARIO_TORNEO.map(c => ({
    ...c,
    gol_a: mappa.get(c.numero)?.gol_a ?? null,
    gol_b: mappa.get(c.numero)?.gol_b ?? null,
  }));
}
