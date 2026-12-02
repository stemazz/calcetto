// Test autonomo della logica del triangolare "anti-freddo" (src/torneo.js).
// Esegui con:  node test/test-torneo.mjs
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import {
  CALENDARIO_TORNEO, CAMBI_PORTIERE, calendarioTorneo, cambiPortiere, quotaCampo, numeroGare,
  letterePerSquadre, classificaTorneo, turniPortiere, garePerNumero, etichettaGara,
} from '../src/torneo.js';

let n = 0;
const ok = (nome, fn) => { fn(); n++; console.log('OK  ', nome); };

// Costruisce le 6 gare dal calendario fisso, con i risultati indicati per numero
const gare = (ris) => CALENDARIO_TORNEO.map(c => ({
  ...c, gol_a: ris[c.numero]?.[0] ?? null, gol_b: ris[c.numero]?.[1] ?? null,
}));
const ordine = (r) => r.righe.map(x => x.sq).join('');

ok('calendario: 6 gare, ogni squadra gioca 4 e riposa 2', () => {
  assert.equal(CALENDARIO_TORNEO.length, 6);
  for (const sq of ['A', 'B', 'C']) {
    const giocate = CALENDARIO_TORNEO.filter(g => g.squadra_a === sq || g.squadra_b === sq).length;
    const riposi = CALENDARIO_TORNEO.filter(g => g.riposa === sq).length;
    assert.equal(giocate, 4, `${sq} gioca 4 gare`);
    assert.equal(riposi, 2, `${sq} riposa 2 gare`);
  }
});

ok('calendario: nessuna doppia sosta consecutiva', () => {
  for (let i = 1; i < CALENDARIO_TORNEO.length; i++)
    assert.notEqual(CALENDARIO_TORNEO[i].riposa, CALENDARIO_TORNEO[i - 1].riposa);
});

ok('calendario: ogni coppia si affronta esattamente 2 volte (andata e ritorno)', () => {
  const conta = {};
  for (const g of CALENDARIO_TORNEO) {
    const k = [g.squadra_a, g.squadra_b].sort().join('');
    conta[k] = (conta[k] || 0) + 1;
    assert.ok(![g.squadra_a, g.squadra_b].includes(g.riposa), 'chi riposa non gioca');
  }
  assert.deepEqual(conta, { AB: 2, AC: 2, BC: 2 });
  assert.equal(CALENDARIO_TORNEO.filter(g => g.turno === 'andata').length, 3);
});

ok('calendario: coincide con il PDF (Gialla=C, Rossa=B, Verde=A)', () => {
  const testo = CALENDARIO_TORNEO.map(g => etichettaGara(g));
  assert.equal(testo[0], 'Gara 1 · Andata — Gialla vs Rossa (riposa Verde)');
  assert.equal(testo[1], 'Gara 2 · Andata — Rossa vs Verde (riposa Gialla)');
  assert.equal(testo[2], 'Gara 3 · Andata — Gialla vs Verde (riposa Rossa)');
  assert.equal(testo[3], 'Gara 4 · Ritorno — Gialla vs Rossa (riposa Verde)');
  assert.equal(testo[4], 'Gara 5 · Ritorno — Verde vs Rossa (riposa Gialla)');
  assert.equal(testo[5], 'Gara 6 · Ritorno — Verde vs Gialla (riposa Rossa)');
});

ok('classifica: 3 punti vittoria, 1 pareggio, 0 sconfitta', () => {
  // g1 C-B 2-0 (C vince), g2 B-A 1-1 (pari)
  const r = classificaTorneo(gare({ 1: [2, 0], 2: [1, 1] }));
  const per = Object.fromEntries(r.righe.map(x => [x.sq, x]));
  assert.equal(per.C.pt, 3); assert.equal(per.B.pt, 1); assert.equal(per.A.pt, 1);
  assert.equal(per.C.v, 1); assert.equal(per.B.p, 1); assert.equal(per.B.n, 1);
  assert.equal(per.C.dr, 2); assert.equal(per.B.dr, -2); assert.equal(per.A.dr, 0);
  assert.equal(r.giocate, 2); assert.equal(r.completa, false); assert.equal(r.vincitore, null);
});

ok('classifica: a torneo non completo non c\'è vincitore né parità segnalata', () => {
  const r = classificaTorneo(gare({}));
  assert.equal(r.giocate, 0); assert.equal(r.vincitore, null); assert.deepEqual(r.parita, []);
});

ok('classifica: gare con gol null non contano (salvataggio parziale)', () => {
  const g = gare({ 1: [1, 0] });
  const r = classificaTorneo(g);
  assert.equal(r.giocate, 1);
});

ok('spareggio 2: gli scontri diretti battono la differenza reti', () => {
  // A e B chiudono a 7 punti. B ha vinto lo scontro diretto (4 pt vs 1) ma A ha differenza reti migliore.
  const r = classificaTorneo(gare({
    1: [0, 1],  // C-B   0-1  B vince
    2: [1, 0],  // B-A   1-0  B vince
    3: [0, 3],  // C-A   0-3  A vince
    4: [1, 0],  // C-B   1-0  C vince
    5: [1, 1],  // A-B   1-1  pari
    6: [3, 0],  // A-C   3-0  A vince
  }));
  const per = Object.fromEntries(r.righe.map(x => [x.sq, x]));
  assert.equal(per.A.pt, 7); assert.equal(per.B.pt, 7); assert.equal(per.C.pt, 3);
  assert.ok(per.A.dr > per.B.dr, 'A ha la differenza reti migliore');
  assert.equal(ordine(r), 'BAC');
  assert.equal(r.completa, true); assert.equal(r.vincitore, 'B'); assert.deepEqual(r.parita, []);
});

ok('spareggio 3: a pari punti e scontri diretti decide la differenza reti', () => {
  // Giri completi di vittorie: ognuno 6 punti, scontri diretti uguali; cambia solo la differenza reti.
  const r = classificaTorneo(gare({
    1: [0, 1],  // C-B   B vince 1-0
    2: [0, 1],  // B-A   A vince 1-0
    3: [1, 0],  // C-A   C vince 1-0
    4: [0, 1],  // C-B   B vince 1-0
    5: [1, 0],  // A-B   A vince 1-0
    6: [0, 4],  // A-C   C vince 4-0
  }));
  const per = Object.fromEntries(r.righe.map(x => [x.sq, x]));
  assert.equal(per.A.pt, 6); assert.equal(per.B.pt, 6); assert.equal(per.C.pt, 6);
  assert.equal(ordine(r), 'CBA'); // C: +4-... ordinamento per differenza reti
  assert.ok(per.C.dr > per.B.dr && per.B.dr > per.A.dr);
});

ok('spareggio 4: a pari differenza reti decidono i gol fatti', () => {
  // Tutti pareggi: stessi punti, scontri diretti pari, differenza reti 0 per tutti.
  // A segna di più (3+1+1) di B (3+1) e di C (solo 0-0): decidono i gol fatti.
  const r = classificaTorneo(gare({
    1: [0, 0],  // C-B   0-0
    2: [3, 3],  // B-A   3-3
    3: [0, 0],  // C-A   0-0
    4: [0, 0],  // C-B   0-0
    5: [1, 1],  // A-B   1-1
    6: [1, 1],  // A-C   1-1
  }));
  const per = Object.fromEntries(r.righe.map(x => [x.sq, x]));
  assert.equal(per.A.pt, per.B.pt);
  assert.equal(per.A.dr, per.B.dr);
  assert.ok(per.A.gf > per.B.gf, 'A ha segnato di più');
  assert.ok(per.B.gf > per.C.gf, 'B ha segnato più di C');
  assert.equal(ordine(r), 'ABC');
  assert.equal(r.vincitore, 'A'); assert.deepEqual(r.parita, []);
});

ok('parità totale al 1° posto: serve il rigore, poi lo spareggio decide', () => {
  const tutteZero = gare({ 1: [0, 0], 2: [0, 0], 3: [0, 0], 4: [0, 0], 5: [0, 0], 6: [0, 0] });
  const senza = classificaTorneo(tutteZero);
  assert.equal(senza.completa, true);
  assert.deepEqual(senza.parita.sort(), ['A', 'B', 'C']);
  assert.equal(senza.vincitore, null);
  const con = classificaTorneo(tutteZero, 'B');
  assert.deepEqual(con.parita, []);
  assert.equal(con.vincitore, 'B');
  assert.equal(con.righe[0].sq, 'B');
});

ok('spareggio ignorato se la squadra indicata non è tra le pari al 1° posto', () => {
  const r = classificaTorneo(gare({ 1: [0, 3], 2: [0, 3], 3: [0, 3], 4: [0, 3], 5: [0, 3], 6: [0, 3] }), 'C');
  // C-B: B vince; B-A: A vince; C-A: A vince; C-B: B vince; A-B: B vince; A-C: C vince -> nessuna parità in testa
  assert.deepEqual(r.parita, []);
  assert.ok(r.vincitore);
});

ok('turni portiere: 5 cambi a 0\'00" 3\'30" 7\'00" 10\'30" 14\'00", ognuno para una volta', () => {
  assert.deepEqual(CAMBI_PORTIERE, ["0'00\"", "3'30\"", "7'00\"", "10'30\"", "14'00\""]);
  const t = turniPortiere(['Mazzu', 'Marchino', 'Sarde', 'Amir', 'Andre Bazza']);
  assert.equal(t.length, 5);
  assert.equal(new Set(t.map(x => x.giocatore)).size, 5);
  assert.equal(t[0].tempo, "0'00\"");
  assert.deepEqual(turniPortiere([]), []);
  // squadra con un numero diverso di giocatori: un turno ciascuno, a intervalli regolari
  const t4 = turniPortiere(['W', 'X', 'Y', 'Z']);
  assert.deepEqual(t4.map(x => x.tempo), ["0'00\"", "4'30\"", "9'00\"", "13'30\""]);
  assert.deepEqual(cambiPortiere(6), ["0'00\"", "3'00\"", "6'00\"", "9'00\"", "12'00\"", "15'00\""]);
});

ok('garePerNumero: unisce calendario fisso e risultati salvati', () => {
  const m = garePerNumero([{ numero: 2, gol_a: 4, gol_b: 1 }]);
  assert.equal(m.length, 6);
  assert.equal(m[1].gol_a, 4); assert.equal(m[1].gol_b, 1);
  assert.equal(m[0].gol_a, null);
});

// ---------------------------------------------------------------- FLESSIBILE
for (const sq of [3, 4, 5, 6]) for (const giri of [1, 2]) {
  ok(`calendario ${sq} squadre, ${giri} giro/i: tutte contro tutte, ${giri} volta/e ciascuna`, () => {
    const cal = calendarioTorneo(sq, giri);
    assert.equal(cal.length, numeroGare(sq, giri));
    assert.deepEqual(cal.map(g => g.numero), cal.map((_, i) => i + 1));
    const lettere = letterePerSquadre(sq);
    const conta = {};
    for (const g of cal) {
      assert.ok(lettere.includes(g.squadra_a) && lettere.includes(g.squadra_b));
      assert.notEqual(g.squadra_a, g.squadra_b);
      if (g.riposa) assert.ok(![g.squadra_a, g.squadra_b].includes(g.riposa));
      const k = [g.squadra_a, g.squadra_b].sort().join('');
      conta[k] = (conta[k] || 0) + 1;
    }
    assert.equal(Object.keys(conta).length, sq * (sq - 1) / 2);
    assert.ok(Object.values(conta).every(v => v === giri));
  });
}

ok('4 squadre × 5 = 20 giocatori: 6 gare (solo andata) o 12 (andata e ritorno)', () => {
  assert.equal(calendarioTorneo(4, 1).length, 6);
  assert.equal(calendarioTorneo(4, 2).length, 12);
});

ok('quota campo: la prima non paga (3×5 → 10 paganti; 4×5 → 15 paganti)', () => {
  assert.deepEqual(quotaCampo(3, 5), { paganti: 10, euro: 10, totale: 100 });
  assert.equal(quotaCampo(4, 5).paganti, 15);
});

ok('classifica a 4 squadre: ordine per punti, scontri diretti e spareggio', () => {
  const cal = calendarioTorneo(4, 1);
  // A vince tutto (9 pt), B batte C e D, C batte D, D perde sempre
  const forza = { A: 4, B: 3, C: 2, D: 1 };
  const gare4 = cal.map(g => ({ ...g,
    gol_a: forza[g.squadra_a] > forza[g.squadra_b] ? 2 : 0,
    gol_b: forza[g.squadra_b] > forza[g.squadra_a] ? 2 : 0 }));
  const r = classificaTorneo(gare4);
  assert.deepEqual(r.righe.map(x => x.sq), ['A', 'B', 'C', 'D']);
  assert.equal(r.vincitore, 'A'); assert.equal(r.completa, true);
  assert.equal(r.righe[0].pt, 9);
  // tutti pari 0-0: parità tra 4, lo spareggio decide
  const pari = cal.map(g => ({ ...g, gol_a: 0, gol_b: 0 }));
  assert.deepEqual(classificaTorneo(pari).parita, ['A', 'B', 'C', 'D']);
  assert.equal(classificaTorneo(pari, 'C').vincitore, 'C');
  // gara non giocata → non completa
  gare4[0].gol_a = null; gare4[0].gol_b = null;
  assert.equal(classificaTorneo(gare4).completa, false);
});

ok('garePerNumero con 4 squadre', () => {
  const m = garePerNumero([{ numero: 5, gol_a: 1, gol_b: 0 }], 4, 1);
  assert.equal(m.length, 6); assert.equal(m[4].gol_a, 1); assert.equal(m[0].gol_a, null);
});

ok('il calendario JS coincide con torneo_calendario() di SQL (se esiste test/calendari-sql.tsv)', () => {
  const f = new URL('./calendari-sql.tsv', import.meta.url);
  if (!existsSync(f)) return;
  for (const riga of readFileSync(f, 'utf8').trim().split('\n')) {
    const [chiave, json] = riga.split('\t');
    const [sq, giri] = chiave.split('-').map(Number);
    assert.deepEqual(JSON.parse(json), calendarioTorneo(sq, giri), `calendario ${chiave}`);
  }
});

console.log(`\n${n} test torneo superati`);
