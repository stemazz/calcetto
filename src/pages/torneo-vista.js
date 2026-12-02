// ============================================================================
// VISTA TORNEO — le card del mini-torneo serale mostrate nel dettaglio partita:
// calendario/risultati delle 6 gare, classifica, quota campo, turni portiere
// e regolamento anti-freddo. Solo presentazione: la logica è in ../torneo.js.
// ============================================================================
import { el, avatar, nomeProfilo } from '../ui.js';
import {
  SQUADRE_TORNEO, DURATA_GARA_MIN, quotaCampo, giriPartita, letterePerSquadre,
  nomeSquadraTorneo, garePerNumero, garaGiocata, classificaTorneo, turniPortiere,
} from '../torneo.js';

const nSquadre = (p) => p.num_squadre || 3;
const perSquadra = (p) => p.giocatori_per_squadra || 5;
/** Colonne della griglia: 3 al massimo, 2 con 4 squadre (così i nomi restano leggibili da telefono) */
const colonneGriglia = (n) => (n === 4 ? 2 : Math.min(n, 3));

const etichettaSq = (l) => {
  const s = SQUADRE_TORNEO[l];
  return s ? `${s.pallino} ${s.nome}` : `Squadra ${l}`;
};

/** Palette {A,B,C} nel formato usato dal dettaglio partita (bg, fg, nome) */
export const PALETTE_TORNEO = Object.fromEntries(Object.entries(SQUADRE_TORNEO).map(([l, s]) =>
  [l, { bg: s.bg, fg: s.fg, nome: `${s.pallino} Squadra ${s.nome}` }]));

/** Calendario delle 6 gare con i risultati (o "vs" se non ancora giocate) */
function cardCalendario(p, gare) {
  return el('div', { class: 'card' }, [
    el('div', { class: 'card-titolo' }, [`🏆 Mini-torneo · ${nSquadre(p)} squadre · ${gare.length} gare da ${DURATA_GARA_MIN}'`]),
    ...gare.map(g => {
      const ca = SQUADRE_TORNEO[g.squadra_a], cb = SQUADRE_TORNEO[g.squadra_b];
      const giocata = garaGiocata(g);
      return el('div', { class: 'torneo-gara' }, [
        el('div', { class: 'torneo-gara-num' }, [
          el('div', {}, [`G${g.numero}`]),
          el('div', { class: 'torneo-riposo' }, [g.turno === 'ritorno' ? 'ritorno' : 'andata']),
        ]),
        el('div', { class: 'torneo-sq', style: `color:${ca.fg}` }, [`${ca.pallino} ${ca.nome}`]),
        el('div', { class: 'torneo-punteggio' + (giocata ? '' : ' da-giocare') },
          [giocata ? `${g.gol_a} – ${g.gol_b}` : 'vs']),
        el('div', { class: 'torneo-sq dx', style: `color:${cb.fg}` }, [`${cb.nome} ${cb.pallino}`]),
        g.riposa ? el('div', { class: 'torneo-riposo torneo-gara-riposa' }, [`riposa ${nomeSquadraTorneo(g.riposa)}`]) : null,
      ]);
    }),
  ]);
}

/** Classifica con i criteri del regolamento + vincitore e quota campo */
function cardClassifica(p, gare, spareggio) {
  const q = quotaCampo(nSquadre(p), perSquadra(p));
  const r = classificaTorneo(gare, spareggio);
  if (!r.giocate) return null;

  const intestazione = ['', 'G', 'V', 'N', 'P', 'GF', 'GS', 'DR', 'Pt'];
  const tabella = el('table', { class: 'tabella-torneo' }, [
    el('thead', {}, [el('tr', {}, intestazione.map((t, i) => el('th', { class: i === 8 ? 'pt' : '' }, [t])))]),
    el('tbody', {}, r.righe.map((x, i) => el('tr', {}, [
      el('td', { style: `font-weight:800;color:${SQUADRE_TORNEO[x.sq].fg}` },
        [`${['🥇', '🥈', '🥉'][i] || (i + 1) + '°'} ${SQUADRE_TORNEO[x.sq].nome}`]),
      el('td', {}, [x.g]), el('td', {}, [x.v]), el('td', {}, [x.n]), el('td', {}, [x.p]),
      el('td', {}, [x.gf]), el('td', {}, [x.gs]),
      el('td', {}, [x.dr > 0 ? `+${x.dr}` : String(x.dr)]),
      el('td', { class: 'pt' }, [x.pt]),
    ]))),
  ]);

  const corpo = [tabella];
  if (r.vincitore) {
    const s = SQUADRE_TORNEO[r.vincitore];
    corpo.push(el('div', { class: 'torneo-vincitore', style: `background:${s.bg};color:${s.fg}` }, [
      `🏆 Vince la squadra ${s.nome}!`,
      el('div', { class: 'torneo-vincitore-sub' }, [
        `💶 Quota campo: ${s.nome} non paga nulla, gli altri ${q.paganti} giocatori versano ` +
        `${q.euro} € a testa (totale ${q.totale} €).`]),
    ]));
  } else if (r.parita.length) {
    corpo.push(el('div', { class: 'torneo-vincitore', style: 'background:#fff1e0;color:var(--arancio-scuro)' }, [
      `⚠️ Parità al 1° posto tra ${r.parita.map(nomeSquadraTorneo).join(' e ')}`,
      el('div', { class: 'torneo-vincitore-sub' }, ['Dopo punti, scontri diretti, differenza reti e gol fatti: si decide ai rigori ad oltranza.']),
    ]));
  } else {
    corpo.push(el('div', { class: 'riga-sub', style: 'margin-top:8px' }, [
      `Classifica provvisoria: ${r.giocate} gare su ${gare.length}. ` +
      `Quota campo: la squadra prima non paga, gli altri ${q.paganti} versano ${q.euro} € a testa.`]));
  }
  corpo.push(el('div', { class: 'riga-sub', style: 'margin-top:8px' }, [
    'Vittoria 3 punti · pareggio 1 · sconfitta 0. Parità: 1) punti 2) scontri diretti 3) differenza reti 4) gol fatti 5) rigori.']));

  return el('div', { class: 'card' }, [el('div', { class: 'card-titolo' }, ['📊 Classifica del torneo']), ...corpo]);
}

/** Turni portiere: ogni gara ha 5 cambi, ognuno para una volta (parità di minutaggio) */
function cardPortieri(p, squadre) {
  const colonne = letterePerSquadre(nSquadre(p)).map(l => {
    const giocatori = squadre
      .filter(g => (g.squadra || '').toUpperCase() === l && g.ruolo !== 'allenatore')
      .sort((a, b) => nomeProfilo(a).localeCompare(nomeProfilo(b), 'it'));
    return { l, turni: turniPortiere(giocatori) };
  }).filter(c => c.turni.length);
  if (!colonne.length) return null;

  return el('div', { class: 'card' }, [
    el('div', { class: 'card-titolo' }, ['🧤 Cambi portiere (in ogni gara)']),
    el('div', { class: 'riga-sub', style: 'margin-bottom:8px' }, [
      `In ogni gara da ${DURATA_GARA_MIN}' ci sono tanti turni in porta quanti sono i giocatori della squadra, ` +
      'a intervalli uguali: ognuno para una volta per gara.']),
    el('div', { class: 'squadre-grid', style: `grid-template-columns:repeat(${colonneGriglia(nSquadre(p))},1fr)` }, colonne.map(({ l, turni }) =>
      el('div', { class: 'squadra-col', style: `background:${SQUADRE_TORNEO[l].bg}` }, [
        el('div', { style: `font-weight:900;font-size:13px;margin-bottom:6px;color:${SQUADRE_TORNEO[l].fg}` },
          [etichettaSq(l)]),
        ...turni.map(t => el('div', { class: 'torneo-portiere' }, [
          el('span', { class: 'torneo-portiere-tempo' }, [t.tempo]),
          avatar(t.giocatore, 22),
          el('span', { class: 'torneo-portiere-nome' }, [nomeProfilo(t.giocatore)]),
        ])),
      ]))),
  ]);
}

/** Regolamento anti-freddo del documento, richiudibile */
function cardRegolamento(p) {
  const q = quotaCampo(nSquadre(p), perSquadra(p));
  return el('details', { class: 'card torneo-regolamento' }, [
    el('summary', { class: 'card-titolo', style: 'cursor:pointer;margin-bottom:0' }, ['🧥 Regolamento anti-freddo']),
    el('ul', { style: 'margin:10px 0 0;padding-left:20px;line-height:1.6;font-size:14px' }, [
      el('li', {}, ["Quando la tua squadra riposa: coprirsi subito con felpa o maglia termica, mai restare seduti a bordo campo (mobilità leggera), bere solo acqua a temperatura ambiente."]),
      el('li', {}, ['Punteggi: 3 punti per la vittoria, 1 per il pareggio, 0 per la sconfitta.']),
      el('li', {}, ['Parità in classifica: 1) punti 2) scontri diretti 3) differenza reti generale 4) gol fatti 5) rigori ad oltranza.']),
      el('li', {}, [`Quota campo: la squadra prima classificata non paga nulla; gli altri ${q.paganti} giocatori versano ${q.euro} € a testa.`]),
      el('li', {}, ['🍽️ Terzo tempo obbligatorio: a seguire cena tutti insieme. È questo il vero scopo della serata, non il calcetto!']),
    ]),
  ]);
}

/** Calendario + classifica: vanno subito sotto l'intestazione della partita */
export function carteTorneoRisultati(p, gareDb) {
  const gare = garePerNumero(gareDb, nSquadre(p), giriPartita(p));
  return [cardCalendario(p, gare), cardClassifica(p, gare, p.torneo_spareggio || null)].filter(Boolean);
}

/** Turni portiere + regolamento: vanno dopo la card delle squadre */
export function carteTorneoSquadre(p, squadre) {
  return [cardPortieri(p, squadre || []), cardRegolamento(p)].filter(Boolean);
}

export { colonneGriglia };
