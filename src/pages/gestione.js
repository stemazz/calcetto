// ============================================================================
// GESTIONE PARTITE (per il "tuttofare") — pagina ridotta: il tuttofare vede
// SOLO i mini-tornei e può inserire i risultati delle gare e i marcatori.
// Niente iscrizioni, squadre, utenti, cassa, voti o altre impostazioni: quelle
// restano dell'admin. Il permesso è garantito anche dal database
// (imposta_torneo() accetta solo admin e tuttofare).
// ============================================================================
import { sonoAdminOTuttofare } from '../state.js';
import {
  listaPartite, iscrittiPartita, squadrePartita, marcatoriPartita, gareTorneo,
} from '../api.js';
import { el, fmtData, spinner, vuoto } from '../ui.js';
import { sezioneRisultatiTorneo } from './torneo-risultati.js';
import { giriPartita, numeroGare, DURATA_GARA_MIN } from '../torneo.js';

export async function renderizzaGestione(app) {
  if (!sonoAdminOTuttofare()) { location.hash = '#/home'; return; }
  app.append(spinner());
  const partite = (await listaPartite()).filter(p => p.formato === 'torneo' && p.stato !== 'annullata');
  app.innerHTML = '';

  app.append(el('div', { class: 'card' }, [
    el('div', { class: 'card-titolo' }, ['🏆 Gestione partite']),
    el('div', { class: 'riga-sub' }, [
      'Qui puoi inserire i risultati delle gare del mini-torneo e i marcatori. ' +
      'Le altre impostazioni (iscrizioni, squadre, utenti) sono solo dell\'admin.']),
  ]));

  if (!partite.length) {
    app.append(el('div', { class: 'card' }, [vuoto('Non ci sono mini-tornei da gestire.')]));
    return;
  }

  // prima le serate ancora da giocare (la più vicina in alto), poi le ultime già giocate
  const daGiocare = partite.filter(p => p.stato !== 'giocata').sort((a, b) => a.data.localeCompare(b.data));
  const giocate = partite.filter(p => p.stato === 'giocata').sort((a, b) => b.data.localeCompare(a.data)).slice(0, 5);

  for (const [titolo, elenco] of [['📅 Da giocare', daGiocare], ['✅ Già giocati (correzioni)', giocate]]) {
    if (!elenco.length) continue;
    const card = el('div', { class: 'card' }, [el('div', { class: 'card-titolo' }, [titolo])]);
    for (const p of elenco) card.append(rigaTorneo(p));
    app.append(card);
  }
}

function rigaTorneo(p) {
  const box = el('div', { style: 'display:none;margin-top:8px' });
  let aperto = false;
  const n = p.num_squadre || 3;
  const sub = `${p.luogo || '—'} · ${n} squadre × ${p.giocatori_per_squadra || 5} · ` +
    `${numeroGare(n, giriPartita(p))} gare da ${DURATA_GARA_MIN}'`;
  const bottone = el('button', { class: 'btn btn-arancio btn-mini' }, [
    p.stato === 'giocata' ? '✏️ Correggi' : '⚽ Inserisci risultati']);
  bottone.addEventListener('click', async () => {
    aperto = !aperto;
    box.style.display = aperto ? '' : 'none';
    if (aperto) await riempi(p, box);
  });
  return el('div', { style: 'border-top:1px solid var(--bordo);padding:10px 0' }, [
    el('div', { class: 'riga', style: 'border:none;padding:0' }, [
      el('div', { class: 'riga-testo' }, [
        el('div', { class: 'riga-titolo' }, [fmtData(p.data) + ' · ' + p.ora.slice(0, 5)]),
        el('div', { class: 'riga-sub' }, [sub]),
      ]),
      bottone,
    ]),
    box,
  ]);
}

async function riempi(p, box) {
  box.innerHTML = '';
  box.append(spinner());
  const [iscritti, squadre, gareSalvate] = await Promise.all([
    iscrittiPartita(p.id), squadrePartita(p.id), gareTorneo(p.id).catch(() => []),
  ]);
  const marcatori = p.stato === 'giocata' ? await marcatoriPartita(p.id).catch(() => []) : [];
  const golEsistenti = new Map(marcatori.map(m => [m.id, m]));
  box.innerHTML = '';
  if (!squadre.length) {
    box.append(el('div', { class: 'riga-sub' }, [
      'Le squadre non sono ancora state formate: chiedi all\'admin di assegnarle, poi potrai inserire i risultati.']));
  }
  const blocco = el('div', { class: 'admin-blocco' });
  box.append(blocco);
  sezioneRisultatiTorneo({ p, blocco, squadre, iscritti, golEsistenti, gareSalvate,
    // il salvataggio può cambiare lo stato della partita: si ridisegna la pagina
    ricarica: async () => { window.dispatchEvent(new HashChangeEvent('hashchange')); } });
}
