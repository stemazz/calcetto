// ============================================================================
// AREA ADMIN — gestione completa (partite, utenti, voti, MVP, impostazioni).
// Include upload foto per un utente qualsiasi (admin flow).
// ============================================================================
import { state, profiloPerId } from '../state.js';
import {
  listaPartite, creaPartita, modificaPartita, eliminaPartita,
  iscrittiPartita, iscriviManuale, rimuoviDaPartita,
  squadrePartita, impostaSquadra, generaSquadreBilate, impostaAllenatore, segnaJolly,
  gestisciVotazione, marcatoriPartita, risultatiPartita, impostaRisultati,
  gareTorneo, impostaTorneo,
  tuttiVoti, eliminaVoto, salvaVotoAdmin,
  listaProfili, aggiornaProfilo, impostaAttivo, resetPassword, cambiaEmail,
  promuoviAdmin, setTuttofare, setCassiere, eliminaUtente, eliminaDatiDemo,
  candidatiMVP, setCandidatiMVP,
  getImpostazioni, salvaImpostazioni,
  caricaFoto,
} from '../api.js';
import {
  el, avatar, nomeProfilo, toast, fmtData, fmtScadenza, oggiISO,
  selectVoto, ridimensiona, anteprimaImg, testoInvitoPartita, condividiWhatsApp,
} from '../ui.js';
import {
  SQUADRE_TORNEO, GIOCATORI_PER_SQUADRA_TORNEO, GIOCATORI_TOTALI_TORNEO,
  nomeSquadraTorneo, garePerNumero, classificaTorneo,
} from '../torneo.js';

export async function renderizzaAdmin(app) {
  app.innerHTML = '';
  app.append(el('h2', { style: 'margin:4px 0 12px;font-size:20px' }, ['⚙️ Area Admin']));

  const schede = [['partite','📅 Partite'],['utenti','👤 Utenti'],['voti','⭐ Voti'],['impostazioni','🛠️ Impostazioni']];
  const barra = el('div', { class: 'tab-bar' });
  const contenuto = el('div');
  for (const [chiave, etichetta] of schede) {
    const b = el('button', { class: 'tab-btn' }, [etichetta]);
    b.addEventListener('click', () => mostra(chiave));
    b.dataset.scheda = chiave;
    barra.append(b);
  }
  app.append(barra, contenuto);

  async function mostra(scheda) {
    for (const b of barra.querySelectorAll('.tab-btn'))
      b.classList.toggle('attiva', b.dataset.scheda === scheda);
    contenuto.innerHTML = '';
    contenuto.append(spinnerAdmin());
    try {
      if (scheda === 'partite') await schedaPartite(contenuto);
      if (scheda === 'utenti') await schedaUtenti(contenuto);
      if (scheda === 'voti') await schedaVoti(contenuto);
      if (scheda === 'impostazioni') await schedaImpostazioni(contenuto);
    } catch (e) { contenuto.innerHTML = ''; contenuto.append(el('div', { class: 'card vuoto' }, ['⚠️ ' + e.message])); }
  }
  await mostra('partite');
}

const spinnerAdmin = () => el('div', { class: 'spinner' }, ['⏳ Caricamento…']);
const conferma = (msg) => window.confirm(msg);

/** <select> del formato partita: normale oppure mini-torneo triangolare */
function selectFormato(valore) {
  return el('select', { class: 'input' }, [
    el('option', { value: 'standard', ...(valore !== 'torneo' ? { selected: '' } : {}) }, ['⚽ Partita normale']),
    el('option', { value: 'torneo', ...(valore === 'torneo' ? { selected: '' } : {}) },
      ['🏆 Mini-torneo serale (3 squadre, 6 gare)']),
  ]);
}

/* ================= PARTITE ================= */
async function schedaPartite(contenuto) {
  const partite = await listaPartite();
  contenuto.innerHTML = '';

  const fData = el('input', { class: 'input', type: 'date', value: oggiISO() });
  const fOra = el('input', { class: 'input', type: 'time', value: '19:00' });
  const fLuogo = el('input', { class: 'input', placeholder: 'Campo / luogo' });
  const fPosti = el('input', { class: 'input', type: 'number', min: 4, max: 30, value: 10 });
  const fNumSq = el('input', { class: 'input', type: 'number', min: 2, max: 4, value: 2 });
  const fGiocSq = el('input', { class: 'input', type: 'number', min: 3, max: 12, value: 5 });
  // Formato: "Partita normale" oppure il mini-torneo serale a 3 squadre / 6 gare
  // (docs: "Torneo triangolare a rotazione bilanciata"). Il torneo fissa da solo
  // 15 posti, 3 squadre, 5 giocatori per squadra.
  const fFormato = selectFormato('standard');
  const avvisoTorneo = el('div', { class: 'riga-sub', style: 'display:none;margin-top:4px' }, [
    `🏆 Torneo triangolare: ${GIOCATORI_TOTALI_TORNEO} giocatori in 3 squadre da ${GIOCATORI_PER_SQUADRA_TORNEO}, ` +
    '6 gare da 18\' con rotazione. Posti e squadre sono impostati in automatico.']);
  fFormato.addEventListener('change', () => {
    const torneo = fFormato.value === 'torneo';
    if (torneo) { fPosti.value = GIOCATORI_TOTALI_TORNEO; fNumSq.value = 3; fGiocSq.value = GIOCATORI_PER_SQUADRA_TORNEO; }
    else { fPosti.value = 10; fNumSq.value = 2; fGiocSq.value = 5; }
    for (const f of [fPosti, fNumSq, fGiocSq]) f.disabled = torneo;
    avvisoTorneo.style.display = torneo ? '' : 'none';
  });
  const btnNuova = el('button', { class: 'btn btn-primary btn-blocco' }, ['➕ Crea partita']);
  btnNuova.addEventListener('click', async () => {
    btnNuova.disabled = true;
    try {
      const torneo = fFormato.value === 'torneo';
      await creaPartita({ data: fData.value, ora: fOra.value, luogo: fLuogo.value.trim(),
        max_giocatori: torneo ? GIOCATORI_TOTALI_TORNEO : Number(fPosti.value),
        num_squadre: torneo ? 3 : Number(fNumSq.value),
        giocatori_per_squadra: torneo ? GIOCATORI_PER_SQUADRA_TORNEO : Number(fGiocSq.value),
        // la colonna "formato" esiste solo dopo migration-torneo.sql: la mandiamo
        // soltanto per i tornei, così le partite normali funzionano comunque
        ...(torneo ? { formato: 'torneo' } : {}) });
      toast(torneo ? 'Torneo creato! 🏆' : 'Partita creata! 📅'); await schedaPartite(contenuto); return;
    } catch (e) { toast(e.message, 'errore'); }
    btnNuova.disabled = false;
  });
  contenuto.append(el('div', { class: 'card' }, [
    el('div', { class: 'card-titolo' }, ['➕ Nuova partita']),
    el('div', { class: 'form' }, [
      el('div', { class: 'form-riga' }, [
        el('div', { class: 'campo' }, [el('label',{class:'campo-label'},['Data']), fData]),
        el('div', { class: 'campo' }, [el('label',{class:'campo-label'},['Ora']), fOra]),
      ]),
      el('div', { class: 'campo' }, [el('label',{class:'campo-label'},['Luogo']), fLuogo]),
      el('div', { class: 'campo' }, [el('label',{class:'campo-label'},['Formato']), fFormato, avvisoTorneo]),
      el('div', { class: 'form-riga' }, [
        el('div', { class: 'campo' }, [el('label',{class:'campo-label'},['Posti massimi']), fPosti]),
        el('div', { class: 'campo' }, [el('label',{class:'campo-label'},['N° squadre (2-4)']), fNumSq]),
      ]),
      el('div', { class: 'campo' }, [el('label',{class:'campo-label'},['Giocatori per squadra']), fGiocSq]),
      btnNuova,
    ]),
  ]));

  const ordinate = [...partite].sort((a, b) => b.data.localeCompare(a.data));
  contenuto.append(el('div', { class: 'card' }, [
    el('div', { class: 'card-titolo' }, ['📋 Gestione partite']),
    ordinate.length ? ordinate.map(p => rigaGestionePartita(p, contenuto)) : el('div', { class: 'vuoto' }, ['Nessuna partita']),
  ]));
}

function rigaGestionePartita(p, contenuto) {
  const badge = { programmata: el('span', { class: 'badge' }, ['Programmata']),
    giocata:    el('span', { class: 'badge badge-blu' }, ['Giocata']),
    annullata:  el('span', { class: 'badge badge-rosso' }, ['Annullata']) }[p.stato];
  const dettaglio = el('div', { style: 'display:none' });
  const apri = el('button', { class: 'btn btn-ghost btn-mini' }, ['Gestisci']);
  apri.addEventListener('click', async () => {
    if (dettaglio.style.display === 'none') {
      apri.textContent = 'Chiudi';
      dettaglio.style.display = '';
      dettaglio.innerHTML = '';
      dettaglio.append(spinnerAdmin());
      try { await riempiGestione(p, dettaglio, contenuto); }
      catch (e) { dettaglio.append(el('div', { class: 'vuoto' }, ['⚠️ ' + e.message])); }
    } else { apri.textContent = 'Gestisci'; dettaglio.style.display = 'none'; }
  });
  return el('div', {}, [
    el('div', { class: 'riga' }, [
      el('div', { class: 'riga-testo' }, [
        el('div', { class: 'riga-titolo' }, [fmtData(p.data) + ' · ' + p.ora.slice(0, 5)]),
        el('div', { class: 'riga-sub' },
          [(p.luogo || '—') + (p.formato === 'torneo'
            ? ' · 🏆 Torneo triangolare'
            : ` · ${p.num_squadre || 2} squadre × ${p.giocatori_per_squadra || 5}`)]),
      ]),
      p.stato === 'programmata' ? el('button', { class: 'btn btn-ghost btn-mini',
        title: 'Condividi su WhatsApp',
        onclick: () => condividiWhatsApp(testoInvitoPartita(p)),
      }, ['📲']) : null,
      badge, apri,
    ]),
    dettaglio,
  ]);
}

async function riempiGestione(p, box, contenuto) {
  const torneo = p.formato === 'torneo';
  const nomeSq = (l) => torneo ? nomeSquadraTorneo(l) : l; // "Verde" invece di "A" nei tornei
  const [iscritti, squadre] = await Promise.all([iscrittiPartita(p.id), squadrePartita(p.id)]);
  const gareSalvate = torneo ? await gareTorneo(p.id).catch(() => []) : [];
  const tutti = await listaProfili();
  const attivi = tutti.filter(g => g.attivo);
  const candidatiMVPList = await candidatiMVP(p.id).catch(() => []);
  // FIX: i gol/autogol già salvati vanno ricaricati, altrimenti il pannello
  // ripartiva sempre da zero e risalvare il risultato cancellava in
  // silenzio i marcatori già registrati per chi non veniva reinserito.
  const marcatoriEsistenti = p.stato === 'giocata'
    ? await marcatoriPartita(p.id).catch(() => [])
    : [];
  const golEsistenti = new Map(marcatoriEsistenti.map(m => [m.id, m]));
  // Risultati già salvati per ogni coppia di squadre (3+ squadre = più coppie)
  const risultatiEsistenti = p.stato === 'giocata'
    ? await risultatiPartita(p.id).catch(() => [])
    : [];
  const risultatiMappa = new Map(
    risultatiEsistenti.map(r => [`${r.squadra_a}|${r.squadra_b}`, r]));
  box.innerHTML = '';
  const blocco = el('div', { class: 'admin-blocco' });

  // Dati
  const eData = el('input', { class: 'input', type: 'date', value: p.data });
  const eOra = el('input', { class: 'input', type: 'time', value: p.ora.slice(0, 5) });
  const eLuogo = el('input', { class: 'input', value: p.luogo });
  const ePosti = el('input', { class: 'input', type: 'number', min: 4, max: 30, value: p.max_giocatori });
  const eNumSq = el('input', { class: 'input', type: 'number', min: 2, max: 4, value: p.num_squadre || 2 });
  const eGiocSq = el('input', { class: 'input', type: 'number', min: 3, max: 12, value: p.giocatori_per_squadra || 5 });
  // Formato (normale / mini-torneo). A partita già giocata non si cambia più:
  // i risultati sono salvati in modo diverso nei due formati.
  const eFormato = selectFormato(p.formato);
  eFormato.disabled = p.stato === 'giocata';
  const bloccaCampiTorneo = (t) => { for (const f of [ePosti, eNumSq, eGiocSq]) f.disabled = t; };
  bloccaCampiTorneo(torneo);
  eFormato.addEventListener('change', () => {
    const t = eFormato.value === 'torneo';
    if (t) { ePosti.value = GIOCATORI_TOTALI_TORNEO; eNumSq.value = 3; eGiocSq.value = GIOCATORI_PER_SQUADRA_TORNEO; }
    bloccaCampiTorneo(t);
  });
  blocco.append(el('div', { class: 'sezione-titolo' }, ['✏️ Dati partita']));
  blocco.append(el('div', { class: 'form' }, [
    el('div', { class: 'form-riga' }, [
      el('div', { class: 'campo' }, [eData]), el('div', { class: 'campo' }, [eOra]),
    ]),
    el('div', { class: 'form-riga' }, [
      el('div', { class: 'campo' }, [eLuogo]), el('div', { class: 'campo' }, [ePosti]),
    ]),
    el('div', { class: 'campo' }, [el('label',{class:'campo-label'},['Formato']), eFormato]),
    el('div', { class: 'form-riga' }, [
      el('div', { class: 'campo' }, [el('label',{class:'campo-label'},['N° squadre']), eNumSq]),
      el('div', { class: 'campo' }, [el('label',{class:'campo-label'},['Gioc/squadra']), eGiocSq]),
    ]),
    el('button', { class: 'btn btn-primary btn-mini', onclick: async (e) => {
      e.target.disabled = true;
      try {
        const diventaTorneo = eFormato.value === 'torneo';
        await modificaPartita(p.id, { data: eData.value, ora: eOra.value,
          luogo: eLuogo.value.trim(),
          max_giocatori: diventaTorneo ? GIOCATORI_TOTALI_TORNEO : Number(ePosti.value),
          num_squadre: diventaTorneo ? 3 : Number(eNumSq.value),
          giocatori_per_squadra: diventaTorneo ? GIOCATORI_PER_SQUADRA_TORNEO : Number(eGiocSq.value),
          // "formato" esiste solo dopo migration-torneo.sql: lo mandiamo solo se cambia
          ...(diventaTorneo !== torneo ? { formato: diventaTorneo ? 'torneo' : 'standard' } : {}) });
        p.formato = diventaTorneo ? 'torneo' : 'standard';
        toast('Partita aggiornata.'); await riempiGestione(p, box, contenuto); return;
      } catch (err) { toast(err.message, 'errore'); }
      e.target.disabled = false;
    }}, ['Salva dati']),
  ]));

  // Stato
  blocco.append(el('div', { class: 'sezione-titolo' }, ['🚦 Stato']));
  const stati = el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' });
  if (p.stato !== 'annullata') stati.append(el('button', { class: 'btn btn-pericolo btn-mini', onclick: async () => {
    if (!conferma('Annullare questa partita?')) return;
    await modificaPartita(p.id, { stato: 'annullata' }); toast('Partita annullata.'); await riempiGestione(p, box, contenuto);
  }}, ['❌ Annulla partita']));
  if (p.stato === 'annullata') stati.append(el('button', { class: 'btn btn-ghost btn-mini', onclick: async () => {
    await modificaPartita(p.id, { stato: 'programmata' }); toast('Partita riattivata.'); await riempiGestione(p, box, contenuto);
  }}, ['♻️ Riattiva']));
  stati.append(el('button', { class: 'btn btn-pericolo btn-mini', onclick: async () => {
    if (!conferma('Eliminare DEFINITIVAMENTE la partita e tutti i suoi dati?')) return;
    await eliminaPartita(p.id); toast('Partita eliminata.'); await schedaPartite(contenuto);
  }}, ['🗑 Elimina']));
  blocco.append(stati);

  // Iscritti
  blocco.append(el('div', { class: 'sezione-titolo' },
    [`👥 Iscritti (${iscritti.filter(g => !g.in_attesa).length}/${p.max_giocatori})`]));
  const idIscritti = new Set(iscritti.map(g => g.id));
  // FIX: blocco.append() è il metodo nativo del browser, non l'helper el().
  // Passargli un array (il risultato di .map()) lo trasforma in testo
  // ("[object HTMLDivElement]" ripetuto) invece di inserire i singoli
  // elementi: va "spacchettato" con l'operatore spread (...).
  blocco.append(...iscritti.map(g => el('div', { class: 'riga' }, [
    avatar(g, 30), el('div', { class: 'riga-testo' }, [
      el('div', { class: 'riga-titolo', style: 'font-size:14px' }, [nomeProfilo(g)]),
      g.in_attesa ? el('div', { class: 'riga-sub' }, ['in lista d\'attesa']) : null,
    ]),
    el('button', { class: 'btn btn-pericolo btn-mini', onclick: async () => {
      await rimuoviDaPartita(p.id, g.id); toast('Giocatore rimosso.');
      await riempiGestione(p, box, contenuto);
    }}, ['Rimuovi']),
  ])));
  const selettore = el('select', { class: 'input', style: 'min-height:40px' },
    [el('option', { value: '' }, ['— aggiungi giocatore —']),
     ...attivi.filter(g => !idIscritti.has(g.id)).map(g => el('option', { value: g.id },
      [nomeProfilo(g)]))]);
  blocco.append(el('div', { style: 'display:flex;gap:8px;margin-top:8px' }, [
    selettore,
    el('button', { class: 'btn btn-primary btn-mini', onclick: async () => {
      if (!selettore.value) return;
      try { const r = await iscriviManuale(p.id, selettore.value);
        toast(r === 'lista_attesa' ? 'Iscritto in lista d\'attesa.' : 'Giocatore iscritto.');
        await riempiGestione(p, box, contenuto); return;
      } catch (e) { toast(e.message, 'errore'); }
    }}, ['Iscrivi']),
  ]));

  // Squadre (formazione)
  blocco.append(el('div', { class: 'sezione-titolo' }, [
    torneo
      ? '🧢 Squadre del torneo (tocca il nome: Verde → Rossa → Gialla → fuori) · 5 per squadra'
      : `🧢 Squadre (tocca: A→B→C→D→fuori). N=${p.num_squadre || 2} · max/g=${p.giocatori_per_squadra || 5}`]));
  const nSq = Math.max(2, Math.min(4, p.num_squadre || 2));
  const letters = ['A','B','C','D'].slice(0, nSq);
  const colonne = el('div', { class: 'squadre-grid', style: `grid-template-columns:repeat(${nSq},1fr)` });
  for (const lettera of letters) {
    const giocatori = squadre.filter(g => (g.squadra || '').toUpperCase() === lettera);
    const colori = torneo
      ? [SQUADRE_TORNEO[lettera].bg, SQUADRE_TORNEO[lettera].fg]
      : { A:['#e9f2fc','#2273d2'], B:['#f3ebfd','#7a3fd1'],
          C:['#e7f8ec','#0e7a3d'], D:['#fff1e0','#e05e00'] }[lettera];
    const col = el('div', { style: `background:${colori[0]};border-radius:12px;padding:10px;min-width:0` }, [
      el('div', { style: `font-weight:900;font-size:13px;margin-bottom:6px;color:${colori[1]}` },
        [`SQUADRA ${torneo ? nomeSq(lettera).toUpperCase() : lettera} (${giocatori.length})`]),
      ...giocatori.map(g => el('div', { class: 'riga', style: 'padding:4px 0;border:none' }, [
        avatar(g, 26),
        el('div', { class: 'riga-testo' }, [
          el('span', { style: 'font-size:13px' }, [nomeProfilo(g)]),
          g.ruolo === 'allenatore' ? el('span', { class: 'badge', style: 'margin-left:6px;font-size:10px' }, ['👔 Allenatore']) : null,
          g.ruolo === 'jolly' ? el('span', { class: 'badge badge-arancio', style: 'margin-left:6px;font-size:10px' }, ['🎭 Jolly']) : null,
        ]),
      ])),
    ]);
    colonne.append(col);
  }
  blocco.append(colonne);
  const chips = el('div', { class: 'elenco-checkbox', style: 'margin-top:8px' });
  if (iscritti.filter(x => !x.in_attesa).length >= 2) {
    for (const g of iscritti.filter(x => !x.in_attesa)) {
      const sqPresenti = squadre.filter(s => s.id === g.id);
      const labelSq = sqPresenti.length
        ? sqPresenti.map(s => `${nomeSq(s.squadra)}${s.ruolo === 'jolly' ? '🎭' : s.ruolo === 'allenatore' ? '👔' : ''}`).join('+')
        : '';
      const chip = el('span', { class: 'chip' + (sqPresenti.length ? ' sel' : '') },
        [`${nomeProfilo(g)} ${labelSq ? '(' + labelSq + ')' : ''}`]);
      chip.addEventListener('click', async () => {
        const cur = sqPresenti.length ? sqPresenti[0].squadra : null;
        const idx = cur ? letters.indexOf(cur) : -1;
        const prossima = idx === -1 ? letters[0] : (idx + 1 <= letters.length - 1 ? letters[idx+1] : null);
        await impostaSquadra(p.id, g.id, prossima);
        await riempiGestione(p, box, contenuto);
      });
      chips.append(chip);
    }
  }
  blocco.append(chips);
  blocco.append(el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:8px' }, [
    el('button', { class: 'btn btn-ghost btn-mini', onclick: async () => {
      try {
        const n = await generaSquadreBilate(p.id);
        toast(`Squadre bilanciate (${n} giocatori).`);
        await riempiGestione(p, box, contenuto); return;
      } catch (e) { toast(e.message, 'errore'); }
    }}, ['⚖️ Genera squadre bilanciate']),
  ]));

  // Jolly
  blocco.append(el('div', { class: 'sezione-titolo' }, ['🎭 Jolly (assegna a più squadre)']));
  const selJolly = el('select', { class: 'input', style: 'min-height:40px;max-width:200px' },
    [el('option', { value: '' }, ['— scegli giocatore —']),
     ...iscritti.filter(x => !x.in_attesa).map(g => el('option', { value: g.id }, [nomeProfilo(g)]))]);
  const cbA = el('input', { type: 'checkbox' }), cbB = el('input', { type: 'checkbox' }),
        cbC = el('input', { type: 'checkbox' }), cbD = el('input', { type: 'checkbox' });
  const cbBox = el('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;margin-top:6px' },
    ['A','B','C','D'].slice(0, nSq).map((l, i) => el('label',
      { style: 'display:flex;gap:4px;align-items:center;font-weight:600' },
      [[cbA, cbB, cbC, cbD][i], ' ' + nomeSq(l)])));
  blocco.append(el('div', { class: 'form-riga', style: 'flex-direction:column' }, [
    selJolly, cbBox,
    el('button', { class: 'btn btn-arancio btn-mini', onclick: async (e) => {
      e.target.disabled = true;
      try {
        const id = selJolly.value;
        if (!id) { toast('Scegli prima un giocatore.', 'errore'); e.target.disabled = false; return; }
        const squadreJolly = [cbA, cbB, cbC, cbD].slice(0, nSq)
          .map((cb, i) => cb.checked ? ['A','B','C','D'][i] : null).filter(Boolean);
        if (!squadreJolly.length) {
          await segnaJolly(p.id, id, null);
          toast('Jolly rimosso.');
        } else {
          await segnaJolly(p.id, id, squadreJolly);
          toast(`Jolly assegnato a: ${squadreJolly.map(nomeSq).join(', ')}.`);
        }
        await riempiGestione(p, box, contenuto); return;
      } catch (err) { toast(err.message, 'errore'); }
      e.target.disabled = false;
    }}, ['💾 Imposta jolly']),
  ]));

  // Allenatore
  blocco.append(el('div', { class: 'sezione-titolo' }, ['👔 Allenatore per squadra']));
  for (const lettera of letters) {
    // FIX: il coach ATTUALMENTE assegnato va letto da squadre/match_ruoli e
    // preselezionato nel menu. Prima la select partiva sempre da "— nessuno —"
    // e il bottone "rimuovi" leggeva l'id da un'opzione che non lo possedeva
    // mai, usando un UUID finto: la rimozione non funzionava per nessuno.
    const coachAttuale = squadre.find(g => (g.squadra || '').toUpperCase() === lettera && g.ruolo === 'allenatore');
    const selAll = el('select', { class: 'input', style: 'min-height:40px' }, [
      el('option', { value: '', ...(!coachAttuale ? { selected: '' } : {}) },
        [`— nessun allenatore per ${torneo ? 'la squadra ' : 'sq '}${nomeSq(lettera)} —`]),
      ...attivi.map(g => el('option',
        { value: g.id, ...(coachAttuale?.id === g.id ? { selected: '' } : {}) },
        [nomeProfilo(g)])),
    ]);
    blocco.append(el('div', { class: 'form-riga', style: 'align-items:center' }, [
      el('div', { class: 'campo', style: 'min-width:60px;font-weight:900' }, [torneo ? nomeSq(lettera) : `Sq ${lettera}`]),
      selAll,
      el('button', { class: 'btn btn-primary btn-mini', onclick: async (e) => {
        e.target.disabled = true;
        try {
          const nuovoId = selAll.value || null;
          if (coachAttuale && coachAttuale.id !== nuovoId) {
            // rimuove SEMPRE il coach realmente assegnato prima, usando il suo id vero
            await impostaAllenatore(p.id, coachAttuale.id, null);
          }
          if (nuovoId && nuovoId !== coachAttuale?.id) {
            await impostaAllenatore(p.id, nuovoId, lettera);
            toast(`Allenatore ${torneo ? nomeSq(lettera) : 'Sq ' + lettera} impostato.`);
          } else if (!nuovoId && coachAttuale) {
            toast(`Allenatore ${torneo ? nomeSq(lettera) : 'Sq ' + lettera} rimosso.`);
          } else {
            toast('Nessuna modifica.');
          }
          await riempiGestione(p, box, contenuto); return;
        } catch (err) { toast(err.message, 'errore'); }
        e.target.disabled = false;
      }}, ['Salva']),
    ]));
  }

  // MVP candidati
  blocco.append(el('div', { class: 'sezione-titolo' }, ['🌟 MVP — candidati della partita']));
  const candidatiBox = el('div', { class: 'elenco-checkbox' });
  function renderCandidati() {
    candidatiBox.innerHTML = '';
    if (!iscritti.filter(x => !x.in_attesa).length) {
      candidatiBox.append(el('div', { class: 'riga-sub' }, ['Nessun iscritto.']));
      return;
    }
    for (const g of iscritti.filter(x => !x.in_attesa)) {
      const isCand = candidatiMVPList.some(c => c.id === g.id);
      const chip = el('span', { class: 'chip' + (isCand ? ' sel' : ''), style: 'cursor:pointer' }, [
        nomeProfilo(g) + (isCand ? ' ✓' : ''),
      ]);
      chip.addEventListener('click', async () => {
        try {
          const nuovi = isCand
            ? candidatiMVPList.filter(c => c.id !== g.id).map(c => c.id)
            : [...candidatiMVPList.map(c => c.id), g.id];
          await setCandidatiMVP(p.id, nuovi);
          await riempiGestione(p, box, contenuto);
        } catch (err) { toast(err.message, 'errore'); }
      });
      candidatiBox.append(chip);
    }
  }
  renderCandidati(); // FIX: senza questa chiamata i candidati non comparivano mai
  blocco.append(candidatiBox);
  blocco.append(el('div', { class: 'riga-sub', style: 'margin-top:6px' },
    ['Solo i profili marcati "tuttofare" possono poi scegliere uno di questi come MVP.']));

  // Risultato e marcatori
  if (torneo) {
    sezioneRisultatiTorneo({ p, blocco, squadre, iscritti, golEsistenti, gareSalvate,
      ricarica: () => riempiGestione(p, box, contenuto) });
  } else {
    // Risultato e marcatori — FIX: ora genera UNA coppia di caselle gol per
    // ogni combinazione di squadre (1 con 2 squadre, 3 con 3, 6 con 4),
    // invece delle due sole caselle "Gol Squadra A/B" che bastavano solo
    // per le partite a 2 squadre.
    blocco.append(el('div', { class: 'sezione-titolo' }, ['🏁 Risultato e marcatori']));
    const coppie = [];
    for (let i = 0; i < letters.length; i++)
      for (let j = i + 1; j < letters.length; j++) coppie.push([letters[i], letters[j]]);

    const inputRisultati = new Map(); // "A|B" -> { a: <input>, b: <input> }
    blocco.append(el('div', { class: 'form' }, coppie.map(([x, y]) => {
      const esiste = risultatiMappa.get(`${x}|${y}`);
      const inA = el('input', { class: 'input', type: 'number', min: 0, max: 99,
        value: esiste?.gol_a ?? 0, style: 'min-height:40px' });
      const inB = el('input', { class: 'input', type: 'number', min: 0, max: 99,
        value: esiste?.gol_b ?? 0, style: 'min-height:40px' });
      inputRisultati.set(`${x}|${y}`, { a: inA, b: inB });
      return el('div', { class: 'form-riga' }, [
        el('div', { class: 'campo' }, [el('label', { class: 'campo-label' }, [`Gol Squadra ${x}`]), inA]),
        el('div', { class: 'campo' }, [el('label', { class: 'campo-label' }, [`Gol Squadra ${y}`]), inB]),
      ]);
    })));

    // FIX: gli allenatori non segnano gol — senza l'esclusione comparivano
    // anche loro nella lista marcatori (da quando squadrePartita() li include).
    const schierati = (squadre.length ? squadre : iscritti.filter(g => !g.in_attesa))
      .filter(g => g.ruolo !== 'allenatore');
    const inputGol = new Map(); const inputAuto = new Map();
    for (const g of schierati) {
      const esiste = golEsistenti.get(g.id); // FIX: precompila con i gol già salvati
      const n = el('input', { class: 'input', type: 'number', min: 0, max: 20,
        value: esiste?.gol || 0, style: 'min-height:36px;max-width:70px' });
      const a = el('input', { type: 'checkbox', ...(esiste?.autogol ? { checked: '' } : {}) });
      inputGol.set(g.id, n); inputAuto.set(g.id, a);
      blocco.append(el('div', { class: 'riga', style: 'padding:5px 0' }, [
        avatar(g, 28), el('div', { class: 'riga-testo' }, [
          el('span', { style: 'font-size:14px;font-weight:600' }, [nomeProfilo(g)]),
          el('span', { class: 'badge badge-grigio', style: 'margin-left:6px' }, [g.squadra || '?']),
        ]),
        el('label', { style: 'display:flex;align-items:center;gap:4px;font-size:12px' }, [a, ' autogol']),
        n,
      ]));
    }
    blocco.append(el('button', { class: 'btn btn-arancio btn-blocco', onclick: async (e) => {
      try {
        const marcatori = [];
        const golPerSquadra = {}; // 'A' -> gol totali assegnati ai suoi giocatori
        for (const [id, input] of inputGol) {
          const gol = Number(input.value) || 0;
          const autogolFlag = inputAuto.get(id).checked;
          const g = schierati.find(x => x.id === id);
          const miaSq = (g?.squadra || '').toUpperCase();
          // un autogol vale un punto per TUTTE le squadre avversarie di chi lo segna
          const avversarie = letters.filter(l => l !== miaSq);
          if (gol > 0) {
            marcatori.push({ user_id: id, gol, autogol: false });
            golPerSquadra[miaSq] = (golPerSquadra[miaSq] || 0) + gol;
          }
          if (autogolFlag) {
            marcatori.push({ user_id: id, gol: 1, autogol: true });
            // con più di 2 squadre non sappiamo A QUALE avversaria regalare il
            // punto: lo segnaliamo nel controllo invece di indovinare
            if (avversarie.length === 1) {
              golPerSquadra[avversarie[0]] = (golPerSquadra[avversarie[0]] || 0) + 1;
            }
          }
        }

        const risultati = coppie.map(([x, y]) => ({
          squadra_a: x, squadra_b: y,
          gol_a: Number(inputRisultati.get(`${x}|${y}`).a.value) || 0,
          gol_b: Number(inputRisultati.get(`${x}|${y}`).b.value) || 0,
        }));

        // CONTROLLO richiesto: la somma dei gol assegnati ai giocatori di ogni
        // squadra deve coincidere col totale dei gol di quella squadra in TUTTI
        // i risultati inseriti (una squadra può comparire in più coppie).
        const totaleUfficiale = {};
        for (const r of risultati) {
          totaleUfficiale[r.squadra_a] = (totaleUfficiale[r.squadra_a] || 0) + r.gol_a;
          totaleUfficiale[r.squadra_b] = (totaleUfficiale[r.squadra_b] || 0) + r.gol_b;
        }
        const discrepanze = letters.filter(l => (golPerSquadra[l] || 0) !== (totaleUfficiale[l] || 0));
        if (discrepanze.length || (letters.length > 2 && marcatori.some(m => m.autogol))) {
          const righe = discrepanze.map(l =>
            `Squadra ${l}: giocatori ${golPerSquadra[l] || 0} vs risultato ${totaleUfficiale[l] || 0}`);
          const continua = confirm(
            `⚠️ Controllo gol:\n${righe.join('\n') || 'nessuna discrepanza sui totali,'}` +
            `${letters.length > 2 && marcatori.some(m => m.autogol)
              ? '\nCon più di 2 squadre un autogol non viene assegnato automaticamente a una squadra avversaria specifica: verificalo tu manualmente nei risultati sopra.' : ''}` +
            `\n\nSalvare comunque?`);
          if (!continua) return;
        }

        e.target.disabled = true;
        await impostaRisultati(p.id, risultati, marcatori);
        toast('Risultato salvato, votazione aperta! ⭐');
        await riempiGestione(p, box, contenuto); return;
      } catch (err) { toast(err.message, 'errore'); }
      e.target.disabled = false;
    }}, [p.stato === 'giocata' ? '💾 Aggiorna risultato e marcatori' : '💾 Salva risultato e APRI votazione']));
  }

  // Votazione
  blocco.append(el('div', { class: 'sezione-titolo' }, ['⭐ Votazione']));
  if (p.stato === 'giocata') {
    blocco.append(el('div', { class: 'riga-sub' }, [
      p.votazione_aperta ? `Aperta — scade: ${fmtScadenza(p.votazione_scadenza)}` : 'Chiusa',
    ]));
    const azioni = el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:6px' });
    for (const [azione, etichetta, cls] of [
      ['apri',   '🔓 Apri',         'btn-ghost'],
      ['chiudi', '🔒 Chiudi ora',   'btn-pericolo'],
      ['riapri', '↻ Riapri',        'btn-ghost']]) {
      azioni.append(el('button', { class: `btn ${cls} btn-mini`, onclick: async () => {
        if (azione === 'chiudi' && !conferma('Chiudere la votazione ADESSO?')) return;
        try { await gestisciVotazione(p.id, azione); toast('Votazione aggiornata.');
          await riempiGestione(p, box, contenuto); return;
        } catch (e) { toast(e.message, 'errore'); }
      }}, [etichetta]));
    }
    blocco.append(azioni);
  } else {
    blocco.append(el('div', { class: 'riga-sub' }, ['La votazione si apre quando salvi il risultato di una partita giocata.']));
  }

  box.innerHTML = '';
  box.append(blocco);
}

/** Sezione "Risultati" per le partite in formato torneo: le 6 gare del
 *  calendario (andata/ritorno), classifica provvisoria in tempo reale,
 *  spareggio rigori e marcatori. I risultati si possono salvare anche a gare
 *  ancora in corso; con tutte e 6 compilate la partita si chiude e si apre la
 *  votazione (logica nella funzione SQL imposta_torneo). */
function sezioneRisultatiTorneo({ p, blocco, squadre, iscritti, golEsistenti, gareSalvate, ricarica }) {
  const gare = garePerNumero(gareSalvate);
  const lettere = ['A', 'B', 'C'];
  const valore = (inp) => (inp.value === '' ? null : Number(inp.value));

  blocco.append(el('div', { class: 'sezione-titolo' }, ["🏁 Risultati del torneo (6 gare da 18')"]));
  blocco.append(el('div', { class: 'riga-sub', style: 'margin-bottom:8px' }, [
    'Inserisci i gol man mano che si gioca, anche una gara alla volta. ' +
    'Quando tutte e 6 le gare hanno un risultato la partita si chiude e si apre la votazione.']));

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
      `Classifica (${r.giocate}/6 gare): ` +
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
        [`Gara ${g.numero} · ${g.turno === 'ritorno' ? 'Ritorno' : 'Andata'} — riposa ${nomeSquadraTorneo(g.riposa)}`]),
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
  blocco.append(el('div', { class: 'riga-sub' }, ['I marcatori si salvano quando le 6 gare sono complete.']));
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
        toast('Il torneo è già chiuso: per correggere un risultato compila tutte e 6 le gare.', 'errore'); return;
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
        : `Risultati salvati (${giocate}/6 gare).`);
      await ricarica(); return;
    } catch (err) { toast(err.message, 'errore'); }
    e.target.disabled = false;
  }}, [p.stato === 'giocata' ? '💾 Aggiorna risultati e marcatori' : '💾 Salva risultati (a 6 gare chiude e APRE la votazione)']));
}

/* ================= UTENTI ================= */
async function schedaUtenti(contenuto) {
  const profili = await listaProfili();
  contenuto.innerHTML = '';
  const cerca = el('input', { class: 'input', placeholder: '🔍 Cerca nome o email…', style: 'margin-bottom:12px' });
  const lista = el('div', { class: 'card' });
  contenuto.append(cerca, lista);
  function disegna() {
    const q = cerca.value.toLowerCase();
    lista.innerHTML = '';
    lista.append(el('div', { class: 'card-titolo' }, [`👤 Utenti (${profili.length})`]));
    for (const g of profili.filter(p =>
      !q || (p.nome + ' ' + p.cognome + ' ' + p.soprannome + ' ' + p.email).toLowerCase().includes(q))) {
      lista.append(rigaUtente(g, () => schedaUtenti(contenuto)));
    }
  }
  cerca.addEventListener('input', disegna);
  disegna();
}

function rigaUtente(g, onAggiorna) {
  const dettaglio = el('div', { style: 'display:none;width:100%' });
  const btnMod = el('button', { class: 'btn btn-ghost btn-mini' }, ['Modifica']);
  btnMod.addEventListener('click', () => {
    if (dettaglio.style.display === 'none') { dettaglio.style.display = ''; btnMod.textContent = 'Chiudi'; }
    else { dettaglio.style.display = 'none'; btnMod.textContent = 'Modifica'; }
  });

  const fNome = el('input', { class: 'input', value: g.nome, style: 'min-height:40px' });
  const fCognome = el('input', { class: 'input', value: g.cognome, style: 'min-height:40px' });
  const fSopr = el('input', { class: 'input', value: g.soprannome, style: 'min-height:40px' });
  const fEmail = el('input', { class: 'input', type: 'email', value: g.email, style: 'min-height:40px' });
  const fRuolo = el('select', { class: 'input', style: 'min-height:40px' },
    [['','—'],['portiere','Portiere'],['difensore','Difensore'],
     ['centrocampista','Centrocampista'],['attaccante','Attaccante']]
    .map(([v, t]) => el('option', { value: v, ...(g.ruolo_preferito === v ? { selected: '' } : {}) }, [t])));
  const fPiede = el('select', { class: 'input', style: 'min-height:40px' },
    [['','—'],['destro','Destro'],['sinistro','Sinistro'],['ambidestro','Ambidestro']]
    .map(([v, t]) => el('option', { value: v, ...(g.piede_preferito === v ? { selected: '' } : {}) }, [t])));
  const fFotoUrl = el('input', { class: 'input', value: g.foto_url || '',
    placeholder: 'URL foto (se non usi file picker)', style: 'min-height:40px' });

  // Anteprima + file picker per foto al posto d'altri (admin flow)
  const fotoBox = el('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' });
  const avatarAttuale = el('img', { src: g.foto_url || '', class: 'anteprima-foto', alt: 'foto attuale',
    style: 'width:72px;height:72px;border-radius:10px;object-fit:cover;background:#fff;border:2px solid var(--bordo)' });
  fotoBox.append(avatarAttuale, el('span', { class: 'riga-sub' }, ['👆 attuale']));
  const inputFotoAdmin = el('input', { class: 'input', type: 'file',
    accept: 'image/jpeg,image/png,image/webp', style: 'width:220px;padding:6px' });
  inputFotoAdmin.addEventListener('change', () => {
    fotoBox.querySelectorAll('.anteprima-admin-nuova').forEach(n => n.remove());
    if (inputFotoAdmin.files[0]) {
      const a = anteprimaImg(inputFotoAdmin.files[0], 72);
      a.classList.add('anteprima-admin-nuova');
      a.style.borderColor = 'var(--arancio)';
      fotoBox.append(a, el('span', { class: 'riga-sub anteprima-admin-nuova' }, ['👆 nuova']));
    }
  });
  const btnCaricaFotoAdmin = el('button', { class: 'btn btn-arancio btn-mini' },
    ['📷 Carica foto al posto suo']);
  btnCaricaFotoAdmin.addEventListener('click', async (ev) => {
    if (!inputFotoAdmin.files[0]) {
      toast('Seleziona prima un file.', 'errore'); return;
    }
    ev.target.disabled = true;
    try {
      const blobRidim = await ridimensiona(inputFotoAdmin.files[0], 600, 0.85);
      const url = await caricaFoto(g.id, blobRidim);
      await aggiornaProfilo(g.id, { foto_url: url });
      toast('Foto aggiornata per ' + nomeProfilo(g) + ' ✅');
      g.foto_url = url;
      inputFotoAdmin.value = '';
      fFotoUrl.value = url;
      fotoBox.querySelectorAll('.anteprima-admin-nuova').forEach(n => n.remove());
      avatarAttuale.src = url;
    } catch (e) {
      console.error('[admin upload foto]', e);
      toast('Errore: ' + e.message, 'errore');
    }
    ev.target.disabled = false;
  });

  dettaglio.append(el('div', { class: 'admin-blocco' }, [
    el('div', { class: 'form' }, [
      el('div', { class: 'form-riga' }, [
        el('div', { class: 'campo' }, [el('label',{class:'campo-label'},['Nome']), fNome]),
        el('div', { class: 'campo' }, [el('label',{class:'campo-label'},['Cognome']), fCognome]),
      ]),
      el('div', { class: 'campo' }, [el('label',{class:'campo-label'},['Soprannome']), fSopr]),
      el('div', { class: 'campo' }, [el('label',{class:'campo-label'},['Email']), fEmail]),
      el('div', { class: 'form-riga' }, [
        el('div', { class: 'campo' }, [el('label',{class:'campo-label'},['Ruolo']), fRuolo]),
        el('div', { class: 'campo' }, [el('label',{class:'campo-label'},['Piede']), fPiede]),
      ]),
      el('div', { class: 'campo' }, [
        el('label',{class:'campo-label'},['📷 Foto (URL o carica file)']),
        fFotoUrl, inputFotoAdmin, fotoBox,
        btnCaricaFotoAdmin,
      ]),
      el('button', { class: 'btn btn-primary btn-mini', onclick: async (e) => {
        e.target.disabled = true;
        try {
          const patch = { nome: fNome.value.trim(), cognome: fCognome.value.trim(),
            soprannome: fSopr.value.trim(), ruolo_preferito: fRuolo.value || null,
            piede_preferito: fPiede.value || null, foto_url: fFotoUrl.value.trim() || null };
          await aggiornaProfilo(g.id, patch);
          if (fEmail.value.trim() !== g.email) await cambiaEmail(g.id, fEmail.value.trim());
          toast('Utente aggiornato.'); Object.assign(g, patch, { email: fEmail.value.trim() });
          e.target.textContent = '✓ Salvato';
        } catch (err) { toast(err.message, 'errore'); }
        e.target.disabled = false;
      }}, ['Salva']),
      el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, [
        el('button', { class: 'btn btn-ghost btn-mini', onclick: async () => {
          await impostaAttivo(g.id, !g.attivo); toast(g.attivo ? 'Utente disattivato.' : 'Utente riattivato.');
          g.attivo = !g.attivo;
        }}, [g.attivo ? '🚫 Disattiva' : '✅ Riattiva']),
        el('button', { class: 'btn btn-ghost btn-mini', onclick: async () => {
          const nuova = prompt(`Nuova password per ${nomeProfilo(g)} (min 6 caratteri):`);
          if (!nuova) return;
          try { await resetPassword(g.id, nuova); toast('Password reimpostata.'); }
          catch (err) { toast(err.message, 'errore'); }
        }}, ['🔑 Reset password']),
        el('button', { class: 'btn btn-ghost btn-mini', onclick: async () => {
          try { await promuoviAdmin(g.id, !g.is_admin);
            toast(g.is_admin ? 'Permessi admin rimossi.' : 'Ora è admin!');
            g.is_admin = !g.is_admin;
          } catch (err) { toast(err.message, 'errore'); }
        }}, [g.is_admin ? '⬇️ Togli admin' : '⬆️ Promuovi admin']),
        el('button', {
          style: `background:${g.is_tuttofare ? '#0e7a3d;color:#fff' : ''};border:none;border-radius:9px;padding:4px 10px;font-size:12px;font-weight:800;cursor:pointer;min-height:32px`,
          onclick: async () => {
            try {
              await setTuttofare(g.id, !g.is_tuttofare);
              toast(g.is_tuttofare ? '"Tuttofare" rimosso.' : 'Ora è "tuttofare"! 🌟');
              g.is_tuttofare = !g.is_tuttofare;
            } catch (err) { toast(err.message, 'errore'); }
          }
        }, [g.is_tuttofare ? '🌟 Tuttofare ✓' : '🌟 Rendi tuttofare']),
        el('button', {
          style: `background:${g.is_cassiere ? '#0e7a3d;color:#fff' : ''};border:none;border-radius:9px;padding:4px 10px;font-size:12px;font-weight:800;cursor:pointer;min-height:32px`,
          onclick: async () => {
            try {
              await setCassiere(g.id, !g.is_cassiere);
              toast(g.is_cassiere ? '"Cassiere" rimosso.' : 'Ora è "cassiere"! 💰');
              g.is_cassiere = !g.is_cassiere;
            } catch (err) { toast(err.message, 'errore'); }
          }
        }, [g.is_cassiere ? '💰 Cassiere ✓' : '💰 Rendi cassiere']),
        el('button', { class: 'btn btn-pericolo btn-mini', onclick: async () => {
          if (!conferma(`Eliminare DEFINITIVAMENTE ${nomeProfilo(g)} e tutti i suoi dati?`)) return;
          try { await eliminaUtente(g.id); toast('Utente eliminato.');
            if (onAggiorna) onAggiorna();
          } catch (err) { toast(err.message, 'errore'); }
        }}, ['🗑 Elimina']),
      ]),
    ]),
  ]));

  return el('div', {}, [
    el('div', { class: 'riga' }, [
      avatar(g, 36),
      el('div', { class: 'riga-testo' }, [
        el('div', { class: 'riga-titolo' }, [nomeProfilo(g) +
          (g.is_admin ? ' ⭐admin' : '') +
          (g.is_tuttofare ? ' 🌟tuttofare' : '') +
          (g.is_cassiere ? ' 💰cassiere' : '') +
          (g.is_demo ? ' · demo' : '') + (!g.attivo ? ' · disattivo' : '')]),
        el('div', { class: 'riga-sub' }, [g.email]),
      ]),
      btnMod,
    ]),
    dettaglio,
  ]);
}

/* ================= VOTI ================= */
async function schedaVoti(contenuto) {
  const partite = await listaPartite();
  const giocate = partite.filter(p => p.stato === 'giocata').sort((a, b) => b.data.localeCompare(a.data));
  contenuto.innerHTML = '';
  if (!giocate.length) { contenuto.append(el('div', { class: 'card vuoto' }, ['Nessuna partita giocata'])); return; }
  const selettore = el('select', { class: 'input', style: 'margin-bottom:12px' },
    giocate.map(p => el('option', { value: p.id }, [fmtData(p.data) +
      (p.gol_squadra_a !== null ? ` (${p.gol_squadra_a}–${p.gol_squadra_b})` : ` (${p.num_squadre || 2} squadre)`)])));
  const box = el('div');
  contenuto.append(el('div', { class: 'card' }, [selettore]), box);

  async function disegna() {
    box.innerHTML = '';
    box.append(spinnerAdmin());
    const voti = await tuttiVoti(selettore.value);
    box.innerHTML = '';
    box.append(el('div', { class: 'card' }, [
      el('div', { class: 'card-titolo' }, [`⭐ ${voti.length} voti registrati (visibili solo a te, con commenti)`]),
      voti.length ? voti.map(v => rigaVotoAdmin(v)) : el('div', { class: 'vuoto' }, ['Nessun voto']),
    ]));
  }

  function rigaVotoAdmin(v) {
    const input = selectVoto(v.voto);
    const commento = el('input', { class: 'input', value: v.commento || '', placeholder: 'Commento', style: 'min-height:36px;font-size:13px' });
    const btnSalva = el('button', { class: 'btn btn-primary btn-mini' }, ['Salva']);
    btnSalva.addEventListener('click', async () => {
      if (!input.value) { toast('Scegli un voto', 'errore'); return; }
      btnSalva.disabled = true;
      try {
        await salvaVotoAdmin(selettore.value, v.votante.id, v.votato.id, input.value, commento.value);
        toast('Voto aggiornato.'); await disegna(); return;
      } catch (e) { toast(e.message, 'errore'); }
      btnSalva.disabled = false;
    });
    return el('div', { class: 'riga' }, [
      avatar(v.votante, 30),
      el('span', { class: 'riga-sub' }, ['→']),
      avatar(v.votato, 30),
      el('div', { class: 'riga-testo' }, [
        el('div', { class: 'riga-titolo', style: 'font-size:13.5px' },
          [`${nomeProfilo(v.votante)} → ${nomeProfilo(v.votato)}`]),
        commento,
      ]),
      el('div', { style: 'display:flex;flex-direction:column;gap:5px;align-items:stretch' }, [
        input,
        el('div', { style: 'display:flex;gap:4px' }, [
          btnSalva,
          el('button', { class: 'btn btn-pericolo btn-mini', onclick: async () => {
            if (!conferma('Eliminare questo voto?')) return;
            try { await eliminaVoto(v.id); toast('Voto eliminato.'); await disegna(); return; }
            catch (e) { toast(e.message, 'errore'); }
          }}, ['🗑']),
        ]),
      ]),
    ]);
  }

  selettore.addEventListener('change', disegna);
  await disegna();
}

/* ================= IMPOSTAZIONI ================= */
async function schedaImpostazioni(contenuto) {
  const imp = await getImpostazioni();
  contenuto.innerHTML = '';
  const fOre = el('input', { class: 'input', type: 'number', min: 1, max: 720, value: imp.votazione_ore });
  const fMin = el('input', { class: 'input', type: 'number', min: 0, max: 20, value: imp.min_partite_classifica });
  const fPosti = el('input', { class: 'input', type: 'number', min: 4, max: 30, value: imp.posti_default });
  const btn = el('button', { class: 'btn btn-primary btn-blocco' }, ['💾 Salva impostazioni']);
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      await salvaImpostazioni({ votazione_ore: Number(fOre.value),
        min_partite_classifica: Number(fMin.value), posti_default: Number(fPosti.value) });
      toast('Impostazioni salvate! Le votazioni future useranno questi valori.');
    } catch (e) { toast(e.message, 'errore'); }
    btn.disabled = false;
  });
  contenuto.append(el('div', { class: 'card' }, [
    el('div', { class: 'card-titolo' }, ['🛠️ Impostazioni generali']),
    el('div', { class: 'form' }, [
      el('div', { class: 'campo' }, [el('label',{class:'campo-label'},['Ore di apertura votazioni']), fOre]),
      el('div', { class: 'campo' }, [el('label',{class:'campo-label'},['Partite minime per la classifica']), fMin]),
      el('div', { class: 'campo' }, [el('label',{class:'campo-label'},['Posti predefiniti per partita']), fPosti]),
      btn,
    ]),
  ]));

  contenuto.append(el('div', { class: 'card' }, [
    el('div', { class: 'card-titolo' }, ['🧹 Dati di esempio (demo)']),
    el('div', { class: 'riga-sub' }, ['Elimina in un colpo solo tutte le partite e i profili di prova.']),
    el('button', { class: 'btn btn-pericolo btn-blocco', style: 'margin-top:10px', onclick: async () => {
      if (!conferma('Eliminare TUTTE le partite demo e i profili demo?')) return;
      try { await eliminaDatiDemo(); toast('Dati demo eliminati. ✅'); }
      catch (e) { toast(e.message, 'errore'); }
    }}, ['🗑 Elimina tutti i dati demo']),
  ]));
}
