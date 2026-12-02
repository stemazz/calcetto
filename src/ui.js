// ============================================================================
// Utilità di interfaccia: creazione elementi, date, toast, avatar, ecc.
// ============================================================================
import { numeroGare, giriPartita, DURATA_GARA_MIN } from './torneo.js';

/** Crea un elemento DOM: el('div', {class:'card', onclick: fn}, [figli...]) */
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined) node.setAttribute(k, v);
  }
  for (const c of [].concat(children).flat(Infinity)) { 
    if (c === null || c === undefined) continue;
    node.append(c.nodeType ? c : document.createTextNode(c));
  }
  return node;
}

const GIORNI = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
const MESI = ['gennaio','febbraio','marzo','aprile','maggio','giugno',
              'luglio','agosto','settembre','ottobre','novembre','dicembre'];

/** '2026-03-14' -> 'sab 14 marzo' */
export function fmtData(iso) {
  if (!iso) return '';
  const [a, m, g] = iso.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1, g));
  return `${GIORNI[d.getUTCDay()]} ${g} ${MESI[m - 1]}`;
}

/** '2026-03-14' -> 'marzo 2026' */
export function fmtMese(iso) {
  const [, m, a] = iso.split('-').map(Number);
  return `${MESI[m - 1]} ${a}`;
}

/** Oggi in formato ISO locale (aaaa-mm-gg) */
export function oggiISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Nome visualizzato di un profilo */
export function nomeProfilo(p) {
  if (!p) return '—';
  return p.soprannome || `${p.nome} ${p.cognome}`.trim() || p.nome;
}

/** Iniziali per l'avatar se non c'è la foto */
export function iniziali(p) {
  const n = nomeProfilo(p);
  return n.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
}

/** Avatar con foto o iniziali su sfondo verde */
export function avatar(p, size = 40) {
  if (p?.foto_url) {
    return el('img', { class: 'avatar', src: p.foto_url, alt: nomeProfilo(p),
      style: `width:${size}px;height:${size}px` });
  }
  return el('div', { class: 'avatar avatar-iniziali', style: `width:${size}px;height:${size}px;font-size:${size * 0.4}px` },
    [iniziali(p)]);
}

/** Notifica breve in basso */
export function toast(msg, tipo = 'ok') {
  const t = el('div', { class: `toast toast-${tipo}` }, [msg]);
  document.body.append(t);
  setTimeout(() => t.classList.add('visibile'), 10);
  setTimeout(() => { t.classList.remove('visibile'); setTimeout(() => t.remove(), 300); }, 3200);
}

/** Spinner di caricamento */
export function spinner() {
  return el('div', { class: 'spinner' }, ['⏳ Caricamento…']);
}

/** Messaggio di stato vuoto */
export function vuoto(msg) {
  return el('div', { class: 'vuoto' }, [msg]);
}

/** <select> per i voti da 1 a 10 a mezzi punti */
export function selectVoto(valore = '') {
  const s = el('select', { class: 'input select-voto' }, [el('option', { value: '' }, ['— voto —'])]);
  for (let v = 10; v >= 1; v -= 0.5) {
    const label = Number.isInteger(v) ? String(v) : v.toFixed(1);
    s.append(el('option', { value: label, ...(String(valore) === label ? { selected: '' } : {}) }, [label]));
  }
  return s;
}

/** Formatta una scadenza in italiano */
export function fmtScadenza(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return d.toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

// ============================================================================
// RIDIMENSIONA immagine via canvas → JPEG (qualità 0.85) max 600×600.
// Risolve due problemi:
//   1) foto troppo pesanti (alcune sono 5-10 MB) → upload più rapido
//   2) PNG/WEBP con alpha channel → convertiti a JPEG uniforme
// Fallback: se canvas fallisce, restituisce il file originale.
// ============================================================================
export async function ridimensiona(fileOrBlob, latoMax = 600, qualita = 0.85) {
  if (!fileOrBlob) throw new Error('file mancante');
  // se l'immagine è già piccola e già JPEG, lasciala passare (ottimizzazione)
  try {
    const bitmap = await createImageBitmap(fileOrBlob);
    const w0 = bitmap.width, h0 = bitmap.height;
    const rapporto = Math.min(1, latoMax / Math.max(w0, h0));
    const w = Math.round(w0 * rapporto), h = Math.round(h0 * rapporto);
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    // sfondo bianco per evitare JPEG con bordi neri (da PNG con alpha)
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(b => b ? resolve(b) : reject(new Error('canvas.toBlob vuoto')), 'image/jpeg', qualita);
    });
    const sizeKb = Math.round(blob.size / 1024);
    console.log(`[ridimensiona] ${w0}×${h0} → ${w}×${h} (${sizeKb} KB)`);
    return new File([blob], (fileOrBlob.name || 'foto') + '.jpg', { type: 'image/jpeg' });
  } catch (err) {
    console.warn('[ridimensiona] canvas fallito, passo il file originale:', err);
    if (fileOrBlob instanceof Blob && fileOrBlob.type) return fileOrBlob;
    throw err;
  }
}

/** Anteprima locale di un file immagine da URL.createObjectURL */
export function anteprimaImg(file, size = 90) {
  if (!file) return null;
  const url = URL.createObjectURL(file);
  return el('img', { src: url, alt: 'anteprima', class: 'anteprima-foto',
    style: `width:${size}px;height:${size}px;object-fit:cover;border-radius:10px;
            border:2px solid var(--verde);margin-top:6px;background:#fff`,
    onload: () => setTimeout(() => URL.revokeObjectURL(url), 30000) });
}

// ============================================================================
// Esportazione calendario (.ics) — "Aggiungi al calendario" su una partita
// ============================================================================

/** Scappa i caratteri speciali richiesti dal formato iCalendar (RFC 5545) */
function escapeICS(testo) {
  return String(testo || '').replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\n/g, '\\n');
}

/** aaaa-mm-gg + hh:mm (locali) -> stringa iCalendar "aaaammggThhmmss" */
function fmtICS(data, ora) {
  const d = new Date(`${data}T${ora}`);
  const n = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}${n(d.getMonth() + 1)}${n(d.getDate())}T${n(d.getHours())}${n(d.getMinutes())}00`;
}

/** Genera il contenuto testuale di un file .ics per una partita (durata: 90 minuti) */
export function generaICS(p) {
  const inizio = fmtICS(p.data, p.ora);
  const dFine = new Date(new Date(`${p.data}T${p.ora}`).getTime() + 90 * 60000);
  const n = (x) => String(x).padStart(2, '0');
  const fine = `${dFine.getFullYear()}${n(dFine.getMonth() + 1)}${n(dFine.getDate())}T${n(dFine.getHours())}${n(dFine.getMinutes())}00`;
  const adesso = fmtICS(new Date().toISOString().slice(0, 10), new Date().toTimeString().slice(0, 5));
  const righe = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Calcetto tra Amici//IT', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${p.id}@calcetto-tra-amici`,
    `DTSTAMP:${adesso}`,
    `DTSTART:${inizio}`,
    `DTEND:${fine}`,
    `SUMMARY:${escapeICS('⚽ Calcetto' + (p.luogo ? ' — ' + p.luogo : ''))}`,
    p.luogo ? `LOCATION:${escapeICS(p.luogo)}` : null,
    'DESCRIPTION:Partita organizzata con Calcetto tra Amici',
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean);
  return righe.join('\r\n');
}

/** Scarica il file .ics della partita (apre il flusso "aggiungi a Google/Apple Calendar") */
export function scaricaICS(p) {
  const blob = new Blob([generaICS(p)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: `calcetto-${p.data}.ics` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// ============================================================================
// Condividi su WhatsApp — "wa.me/?text=" apre la rubrica/i gruppi di WhatsApp
// con il messaggio già scritto, pronto da inviare con un tap (nessun account
// business, nessun costo, nessun numero: è solo un link speciale).
// ============================================================================

// Emoji scritte come escape \u{...} invece che come carattere letterale nel
// file: a runtime producono lo STESSO identico testo, ma il file .js resta
// fatto di soli caratteri ASCII. Questo lo rende immune al bug più comune
// delle "�" al posto delle emoji: un editor o uno strumento che risalva il
// file con una codifica diversa da UTF-8 (es. ANSI/Windows-1252 su Windows)
// spezza i caratteri multi-byte delle emoji scritte letteralmente, ma non
// può rompere un escape che è già puro testo ASCII.
const PALLONE = '\u{26BD}', CALENDARIO = '\u{1F4C5}', PIN = '\u{1F4CD}',
      PERSONE = '\u{1F465}', PUNTA_DITO = '\u{1F449}';

/** Testo pronto per invitare all'iscrizione a una partita */
export function testoInvitoPartita(p) {
  const link = `${location.origin}${location.pathname}#/partita/${p.id}`;
  const righe = [
    `${PALLONE} Nuova partita di calcetto!`,
    `${CALENDARIO} ${fmtData(p.data)} alle ${p.ora.slice(0, 5)}`,
    p.luogo ? `${PIN} ${p.luogo}` : null,
    `${PERSONE} Posti disponibili: ${p.max_giocatori}`,
    p.formato === 'torneo'
      ? `🏆 Mini-torneo serale: ${p.num_squadre || 3} squadre da ${p.giocatori_per_squadra || 5}, ` +
        `${numeroGare(p.num_squadre || 3, giriPartita(p))} gare da ${DURATA_GARA_MIN}' con voti e ruoli, poi cena tutti insieme!`
      : null,
    '',
    `Iscriviti qui ${PUNTA_DITO} ${link}`,
  ].filter(Boolean);
  return righe.join('\n');
}

/** Apre WhatsApp (app su mobile, Web/app su desktop) con il testo già pronto:
 *  l'utente scegli a chi/quale gruppo inviarlo con un tap.
 *  NOTA: usiamo un vero <a href> cliccato via codice invece di window.open().
 *  Il sintomo riportato (emoji -> "�" da computer e dall'app installata sul
 *  telefono, ma corrette nel browser mobile) indica che il problema non è
 *  nella codifica del testo (già verificata byte per byte), ma in COME il
 *  link viene passato a WhatsApp: a seconda del contesto (popup via script,
 *  protocollo registrato dall'app desktop/PWA, ecc.) chi riceve il link può
 *  prendere un percorso diverso per leggerlo. Un elemento <a> vero e
 *  cliccato è il modo più "standard" di aprire un link e quello con più
 *  probabilità di essere gestito allo stesso modo ovunque. */
export function condividiWhatsApp(testo) {
  const a = el('a', {
    href: `https://api.whatsapp.com/send?text=${encodeURIComponent(testo)}`,
    target: '_blank', rel: 'noopener',
  });
  document.body.append(a);
  a.click();
  a.remove();
}
