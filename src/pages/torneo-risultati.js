// ============================================================================
// RISULTATI DEL TORNEO — form per salvare i risultati delle gare e i marcatori.
// Usato sia dall'area Admin sia dalla pagina "Gestione partite" del tuttofare
// (che vede SOLO questo). La sicurezza è nella funzione SQL imposta_torneo():
// consente admin e tuttofare e nessun altro.
// ============================================================================
import { el, avatar, nomeProfilo, toast } from '../ui.js';
import { impostaTorneo } from '../api.js';
import {
  SQUADRE_TORNEO, DURATA_GARA_MIN, nomeSquadraTorneo, garePerNumero, classificaTorneo,
  letterePerSquadre, giriPartita,
} from '../torneo.js';

/** Sezione "Risultati" per le partite in formato torneo: le 6 gare del
 *  calendario (andata/ritorno), classifica provvisoria in tempo reale,
 *  spareggio rigori e marcatori. I risultati si possono salvare anche a gare
 *  ancora in corso; con tutte e 6 compilate la partita si chiude e si apre la
 *  votazione (logica nella funzione SQL imposta_torneo). */
export function sezioneRisultatiTorneo({ p, blocco, squadre, iscritti, golEsistenti, gareSalvate, ricarica }) {
  const gare = garePerNumero(gareSalvate, p.num_squadre || 3, giriPartita(p));
  const lettere = letterePerSquadre(p.num_squadre || 3);
  const tot = gare.length;
  const valore = (inp) => (inp.value === '' ? null : Number(inp.value));

  blocco.append(el('div', { class: 'sezione-titolo' }, [`🏁 Risultati del torneo (${tot} gare da ${DURATA_GARA_MIN}')`]));
  blocco.append(el('div', { class: 'riga-sub', style: 'margin-bottom:8px' }, [
    'Inserisci i gol man mano che si gioca, anche una gara alla volta. ' +
    `Quando tutte e ${tot} le gare hanno un risultato la partita si chiude e si apre la votazione.`]));

  const inputs = new Map(); // numero -> { a, b }
  const anteprima = el('div', { class: 'riga-sub', style: 'margin:8px 0;font-weight:700;line-height:1.5' });
  const selSpareggio = el('select', { class: 'input', style: 'min-height:40px' }, [
    el('option', { value: '' }, ['— nessuno —']),
    ...lettere.map(l => el('option',
      { value: l, ...(p.torneo_spareggio === l ? { selected: '' } : {}) },
      [`${SQUADRE_TORNEO[l].pallino} ${SQUADRE_TORNEO[l].nome}`])),
  ]);

  function aggiornaAnteprima() {
    const lette = gare.map(g => ({ ...g,
      gol_a: valore(inputs.get(g.numero).a), gol_b: valore(inputs.get(g.numero).b) }));
    const r = classificaTorneo(lette, selSpareggio.value || null);
    anteprima.textContent =
      `Classifica (${r.giocate}/${tot} gare): ` +
      r.righe.map((x, i) => `${i + 1}. ${nomeSquadraTorneo(x.sq)} ${x.pt} pt`).join(' · ') +
      (r.parita.length
        ? ` — ⚠️ parità al 1° posto tra ${r.parita.map(nomeSquadraTorneo).join(' e ')}: servono i rigori, scegli chi li ha vinti qui sotto`
        : '');
  }

  for (const g of gare) {
    const ca = SQUADRE_TORNEO[g.squadra_a], cb = SQUADRE_TORNEO[g.squadra_b];
    const casella = (v) => el('input', { class: 'input', type: 'number', min: 0, max: 99,
      inputmode: 'numeric', placeholder: '–', value: v ?? '',
      style: 'min-height:40px;width:64px;flex:none;text-align:center;font-weight:900' });
    const inA = casella(g.gol_a), inB = casella(g.gol_b);
    inA.addEventListener('input', aggiornaAnteprima);
    inB.addEventListener('input', aggiornaAnteprima);
    inputs.set(g.numero, { a: inA, b: inB });
    blocco.append(el('div', { style: 'border:1px solid var(--bordo);border-radius:12px;padding:10px;margin-bottom:8px' }, [
      el('div', { class: 'riga-sub', style: 'font-weight:700' },
        [`Gara ${g.numero} · ${g.turno === 'ritorno' ? 'Ritorno' : 'Andata'}${g.riposa ? ' — riposa ' + nomeSquadraTorneo(g.riposa) : ''}`]),
      el('div', { style: 'display:flex;align-items:center;gap:8px;margin-top:6px' }, [
        el('span', { style: `flex:1;min-width:0;font-weight:900;color:${ca.fg}` }, [`${ca.pallino} ${ca.nome}`]),
        inA, el('span', { style: 'font-weight:900' }, ['–']), inB,
        el('span', { style: `flex:1;min-width:0;text-align:right;font-weight:900;color:${cb.fg}` }, [`${cb.nome} ${cb.pallino}`]),
      ]),
    ]));
  }
  blocco.append(anteprima);

  blocco.append(el('div', { class: 'campo' }, [
    el('label', { class: 'campo-label' }, ['🥅 Rigori ad oltranza (solo se restano pari al 1° posto)']),
    selSpareggio,
  ]));
  selSpareggio.addEventListener('change', aggiornaAnteprima);
  aggiornaAnteprima();

  // Marcatori: stessa logica delle partite normali (gli allenatori non segnano)
  blocco.append(el('div', { class: 'sezione-titolo', style: 'margin-top:12px' }, ['⚽ Marcatori della serata']));
  blocco.append(el('div', { class: 'riga-sub' }, ['`I marcatori si salvano quando tutte le ${tot} gare sono complete.`']));
  const schierati = (squadre.length ? squadre : iscritti.filter(g => !g.in_attesa))
    .filter(g => g.ruolo !== 'allenatore');
  const inputGol = new Map(); const inputAuto = new Map();
  for (const g of schierati) {
    const esiste = golEsistenti.get(g.id);
    const n = el('input', { class: 'input', type: 'number', min: 0, max: 20,
      value: esiste?.gol || 0, style: 'min-height:36px;max-width:70px' });
    const a = el('input', { type: 'checkbox', ...(esiste?.autogol ? { checked: '' } : {}) });
    inputGol.set(g.id, n); inputAuto.set(g.id, a);
    const sq = (g.squadra || '').toUpperCase();
    blocco.append(el('div', { class: 'riga', style: 'padding:5px 0' }, [
      avatar(g, 28), el('div', { class: 'riga-testo' }, [
        el('span', { style: 'font-size:14px;font-weight:600' }, [nomeProfilo(g)]),
        el('span', { class: 'badge badge-grigio', style: 'margin-left:6px' },
          [SQUADRE_TORNEO[sq] ? `${SQUADRE_TORNEO[sq].pallino} ${SQUADRE_TORNEO[sq].nome}` : '?']),
      ]),
      el('label', { style: 'display:flex;align-items:center;gap:4px;font-size:12px' }, [a, ' autogol']),
      n,
    ]));
  }

  blocco.append(el('button', { class: 'btn btn-arancio btn-blocco', onclick: async (e) => {
    try {
      const daSalvare = [];
      for (const g of gare) {
        const a = valore(inputs.get(g.numero).a), b = valore(inputs.get(g.numero).b);
        if ((a === null) !== (b === null)) {
          toast(`Gara ${g.numero}: inserisci entrambi i gol (oppure lasciali vuoti).`, 'errore'); return;
        }
        if (a !== null && (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0)) {
          toast(`Gara ${g.numero}: i gol devono essere numeri interi da 0 in su.`, 'errore'); return;
        }
        daSalvare.push({ numero: g.numero, gol_a: a, gol_b: b });
      }
      const completo = daSalvare.every(g => g.gol_a !== null);
      if (p.stato === 'giocata' && !completo) {
        toast(`Il torneo è già chiuso: per correggere un risultato compila tutte e ${tot} le gare.`, 'errore'); return;
      }

      const marcatori = [];
      const golPerSquadra = {};
      for (const [id, input] of inputGol) {
        const gol = Number(input.value) || 0;
        const g = schierati.find(x => x.id === id);
        const miaSq = (g?.squadra || '').toUpperCase();
        if (gol > 0) {
          marcatori.push({ user_id: id, gol, autogol: false });
          golPerSquadra[miaSq] = (golPerSquadra[miaSq] || 0) + gol;
        }
        if (inputAuto.get(id).checked) marcatori.push({ user_id: id, gol: 1, autogol: true });
      }

      if (completo) {
        // Controllo: i gol assegnati ai giocatori di ogni squadra devono
        // coincidere col totale dei gol di quella squadra nelle sue 4 gare.
        const totali = {};
        for (const g of daSalvare) {
          const def = gare.find(x => x.numero === g.numero);
          totali[def.squadra_a] = (totali[def.squadra_a] || 0) + g.gol_a;
          totali[def.squadra_b] = (totali[def.squadra_b] || 0) + g.gol_b;
        }
        const discrepanze = lettere.filter(l => (golPerSquadra[l] || 0) !== (totali[l] || 0));
        const haAutogol = marcatori.some(m => m.autogol);
        if (discrepanze.length || haAutogol) {
          const righe = discrepanze.map(l =>
            `${nomeSquadraTorneo(l)}: giocatori ${golPerSquadra[l] || 0} vs gare ${totali[l] || 0}`);
          const continua = confirm(
            `⚠️ Controllo gol:\n${righe.join('\n') || 'nessuna discrepanza sui totali,'}` +
            `${haAutogol ? '\nCon più squadre un autogol non viene assegnato in automatico a una squadra avversaria: verificalo tu nei risultati.' : ''}` +
            `\n\nSalvare comunque?`);
          if (!continua) return;
        }
      }

      e.target.disabled = true;
      const chiuso = await impostaTorneo(p.id, daSalvare, completo ? marcatori : null, selSpareggio.value || null);
      const giocate = daSalvare.filter(g => g.gol_a !== null).length;
      toast(chiuso
        ? (p.stato === 'giocata' ? 'Risultati aggiornati.' : 'Torneo concluso, votazione aperta! ⭐')
        : `Risultati salvati (${giocate}/${tot} gare).`);
      await ricarica(); return;
    } catch (err) { toast(err.message, 'errore'); }
    e.target.disabled = false;
  }}, [p.stato === 'giocata' ? '💾 Aggiorna risultati e marcatori' : '💾 Salva risultati (a gare complete chiude e APRE la votazione)']));
}
