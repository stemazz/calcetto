# ⚽ Guida rapida per l'Admin (1 pagina)

## 1️⃣ Aggiungere una partita
**Area Admin (⚙️) → 📅 Partite → Nuova partita**
1. Scegli **data**, **ora**, **campo/luogo** e **posti massimi** (es. 10).
2. Tocca **Crea partita**: la partita appare subito nel calendario di tutti, sulla Home e ognuno può iscriversi.
- Se i posti si esauriscono, gli iscritti successivi finiscono **in lista d'attesa** e entrano automaticamente quando qualcuno si cancella.
- Puoi anche iscrivere tu un giocatore: Gestisci → sezione Iscritti → scegli dal menu a tendina.

## 2️⃣ Formare le squadre
**Area Admin → 📅 Partite → Gestisci (sulla partita)**
- Tocca il **nome di un giocatore** nei chip: assegnato alla Squadra A → Squadra B → rimosso.
- Oppure tocca **⚖️ Genera squadre bilanciate**: il sistema equilibrA le due squadre in base alla media voti di carriera.
- Le squadre appaiono nella pagina Dettaglio partita di tutti.

## 3️⃣ Inserire il risultato e aprire le votazioni
**Gestisci partita → 🏁 Risultato e marcatori**
1. Scrivi i **gol delle due squadre** e, per ogni giocatore schierato, il **numero di gol** (spunta "autogol" dove serve).
2. Tocca **💾 Salva risultato e APRI votazione**: la votazione si apre automaticamente per tutti i partecipanti e scade da sola dopo le ore impostate (default 48, modificabile in Impostazioni).
- I giocatori votano **solo gli avversari**, da 1 a 10 anche a mezzi punti (6.5), con commento facoltativo.

## 4️⃣ Chiudere / riaprire una votazione
**Gestisci partita → ⭐ Votazione**
- **🔒 Chiudi**: chiude subito (es. tutti hanno già votato).
- **↻ Riapri**: riapre con una nuova finestra di 48 ore.
- Le votazioni scadute si chiudono da sole al prossimo avvio dell'app.

## 5️⃣ Modificare o cancellare un voto
**Area Admin → ⭐ Voti → scegli la partita dal menu**
- Vedi **chi ha votato chi** (anonimo per gli altri giocatori, non per te).
- Per ogni voto: cambia il punteggio o il commento e tocca **Salva**, oppure **🗑** per eliminarlo. Le statistiche si aggiornano da sole.

## 6️⃣ Modificare un utente
**Area Admin → 👤 Utenti → cerca il nome → Modifica**
- Correggi **nome, soprannome, email, foto, ruolo, piede**.
- **🔑 Reset password**: imposta tu una nuova password (es. se un amico la dimentica).
- **🚫 Disattiva**: esclude dal gioco senza cancellare la storia. **🗑 Elimina**: rimozione definitiva.
- **⬆️ Promuovi admin**: dà pieno accesso alla persona (usa con cautela).

## 7️⃣ Impostazioni generali
**Area Admin → 🛠️ Impostazioni**
- **Ore di apertura votazioni** (default 48).
- **Partite minime per la classifica** (default 3: chi ha meno partite non compare).
- **Posti predefiniti** per le nuove partite.
- **🧹 Elimina tutti i dati demo** in un colpo solo.

---
💡 **Tutto il resto** (iscriversi, votare, vedere statistiche) i giocatori lo fanno da soli
dalla app: Home → iscrizione rapida; menu ⭐ Voti → vota gli avversari; menu 📊 Statistiche.

## 8️⃣ Mini-torneo serale (3–6 squadre)
**Prima volta:** esegui nel SQL Editor di Supabase, in quest'ordine, `supabase/migration-torneo.sql` e poi `supabase/migration-torneo-flessibile.sql` (entrambe idempotenti, si possono rilanciare).

1. **Crea la partita:** Admin → Nuova partita → *Formato* = "Mini-torneo serale". Scegli:
   - **N° squadre (3–6)** e **giocatori per squadra (3–12)**: i posti si calcolano da soli (es. 3 × 5 = 15 giocatori, 4 × 5 = 20).
   - **Calendario:** *andata e ritorno* oppure *solo andata*. Con 3 squadre e andata/ritorno sono le 6 gare del documento; con 4 squadre "solo andata" sono 6 gare, "andata e ritorno" 12; con 5 squadre 10 o 20.
   Il riepilogo sotto il form mostra quante gare escono.
2. **Squadre e ruoli:** come per le partite normali (Verde, Rossa, Gialla, Blu, Arancio, Viola = A–F). Allenatore/Jolly/Giocatore funzionano come prima. Squadre, giocatori e calendario si possono cambiare finché non ci sono risultati.
3. **Pagina della partita:** tutti vedono il calendario con i risultati, la classifica (3/1/0 punti; parità: scontri diretti, differenza reti, gol fatti, rigori), la quota campo (la prima non paga, gli altri versano 10 € a testa) e i cambi portiere.
4. **Risultati:** Admin → Gestisci partita → "Risultati del torneo". Si salva anche una gara alla volta. Con parità al 1° posto scegli chi ha vinto i rigori.
5. **A gare complete** la partita passa a "giocata", si apre la votazione (si vota solo chi era in squadra avversaria; gli allenatori sono votabili da tutti) e si salvano i marcatori. Le statistiche (V/P/S) contano ogni gara.

### Il tuttofare può inserire i risultati
I profili marcati "tuttofare" (Admin → Utenti → 🌟) vedono nell'intestazione il pulsante ⚙️ **Gestione partite**: una pagina ridotta con SOLO i mini-tornei, dove possono inserire i risultati delle gare e i marcatori (e correggerli). Non possono creare/modificare partite, iscrizioni, squadre, utenti, cassa o impostazioni: il blocco è anche nel database.
