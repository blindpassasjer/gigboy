---
title: I brani e la libreria
summary: Aggiungi, importa, trova, trasponi e modifica i brani.
---

Ogni brano in Gigboy è salvato come semplice testo **ChordPro**, quindi i tuoi brani non restano mai bloccati nell'app: puoi sempre scaricarli come normali file.

## La libreria

La **Libreria** contiene tutti i brani della tua band. Clicca su un brano per aprirlo. Il selettore elenco/griglia in alto a destra cambia il modo in cui i brani vengono mostrati.

![La libreria della band.](library)

### Cercare, ordinare e filtrare

- Scrivi nella casella di ricerca per cercare per **titolo, artista, tag o lingua**.
- Il menu di ordinamento ordina i brani per nome, artista, lingua o data di aggiunta.
- **Filtri** restringe l'elenco per tonalità e per tempo (lento, medio, movimentato, veloce).

![Filtrare per tonalità e tempo.](library-filters)

## Aggiungere brani

Hai tre modi per aggiungere un brano:

- **Scriverlo**: premi **Nuovo brano** in cima alla Libreria e compila il modulo (vedi [Scrivere un brano](#scrivere-un-brano)).
- **Importare file**: premi **Importa** in cima alla Libreria ("Importa file di brani o un backup zip"). Trascina file ChordPro o OnSong, oppure un intero backup `.zip` o un backup di SongbookPro (`.sbpbackup`), e Gigboy li converte.
- **Incollare uno spartito**: incolla un foglio di accordi da Ultimate Guitar, Chordify o CifraClub nella casella del testo e Gigboy lo converte in ChordPro. Vengono riconosciuti anche gli accordi scritti con il solfeggio (Do Re Mi).

> **Suggerimento:** Scegli una lista in **Salva nella lista di brani** nel modulo, oppure aggiungi il brano mentre stai guardando una lista di brani, per archiviarlo subito.

## Leggere un brano

![Un brano: impostazioni, strumenti e lo spartito.](song-view)

Sopra lo spartito, la pagina del brano ha due parti:

- **Impostazioni e strumenti**: una riga con **Tonalità** e **Il mio capotasto**, un pulsante per ogni [strumento](/help/practice-tools) (accordatore, tempo, note, registratore e altro) e **Concerto** in fondo. Il nome di ogni pulsante è scritto sotto, e un puntino su Note, Registratore o File indica che il brano ne ha già. La tonalità è della band, il capotasto è solo tuo.
- **Azioni**: aggiungere a una lista, aggiornare da file, scaricare, cronologia, modificare ed eliminare.

### Trasposizione, capotasto e nomi degli accordi

- **−** e **+** accanto a **Tonalità** spostano ogni accordo giù o su di un semitono, e la casella mostra la tonalità in cui sei. Dopo averla cambiata, **Originale** sotto la casella ti riporta a quella di partenza. La tonalità è condivisa: tutta la band vede il brano in quella tonalità. Chi ha solo accesso in lettura non può cambiarla. Anche le intavolature si spostano: se una nota finisse sotto la corda a vuoto, tutta l'intavolatura viene mostrata un'ottava sopra.
- **Il mio capotasto** è solo tuo e viene ricordato su tutti i dispositivi. Da solo non cambia né la tonalità né gli accordi. Spunta **Il capotasto sposta il brano** per trasporre con il capotasto: il brano si sposta per tutta la band e tu mantieni gli accordi e le intavolature che suoni, con i tasti contati dal capotasto. Con il brano in Do e il capotasto al 2, vedi ancora Do e gli altri vedono Re. Se qualcuno cambia la tonalità in seguito, togliere il capotasto non la modifica. Chi ha accesso in sola lettura non può spostare il brano.
- Suoni un fiato? Scegli in che tonalità è il tuo strumento in **Brani → Il mio strumento è in** nelle tue [preferenze](/help/account-and-data#preferenze). Gli accordi appaiono come li leggi tu, e **Tu leggi** prende il posto de **Il mio capotasto**: con la band in Do, una tromba legge Re. Togli la spunta a **Tu leggi** per vedere gli accordi della band. Vale per tutti i brani e in modalità concerto, finché non la rimetti. Presuppone che lo spartito contenga gli accordi che suonano, non le posizioni con il capotasto.
- Toccando un accordo compare il suo diagramma per il tuo strumento: chitarra, ukulele o pianoforte. Scegli il tuo, o nessuno, in **Brani → Diagrammi degli accordi** nelle tue [preferenze](/help/account-and-data#preferenze).
- Gli accordi sono scritti con le lettere (C D E) o in solfeggio (Do Re Mi), come scegli in **Brani → Nomi degli accordi** nelle tue [preferenze](/help/account-and-data#preferenze).

## Scrivere un brano

Premi la matita accanto al titolo, oppure **Modifica** nella pagina del brano.

![Il modulo del brano.](song-edit)

Compila titolo, artista, chi ha scritto musica e testo (**Musica**, **Testo**), lingua, tonalità, BPM, tempo (metro), andamento ritmico, durata e tag. Aggiungi un link di YouTube o Spotify per avere un piccolo player nella barra degli strumenti del brano. **Andamento ritmico** dice alla band come contare tra un movimento e l'altro: **Dritto**, **Crome sincopate** (1 & 2 &), **Semicrome sincopate** (1 e & a) o **Swing / shuffle**. Compare accanto al metro nella pagina del brano, e il metronomo, il conteggio e il clic della modalità concerto aggiungono i piccoli battiti.

I pulsanti **− / +** accanto alla tonalità impostano la trasposizione della band per il brano: tutti lo vedono in quella tonalità, proprio come quando cambi **Tonalità** nella pagina del brano. Lo spartito in sé non cambia.

![L'editor ChordPro.](song-edit-lyrics)

La casella del testo usa ChordPro: metti gli accordi tra parentesi quadre proprio dove cadono nel testo, come `[G]Amazing [C]grace`. I pulsanti sopra la casella ti aiutano:

- **Accordo** segna il testo selezionato come accordo.
- **Intro, Strofa, Ritornello, Bridge…** inseriscono i marcatori di sezione.
- **Inserisci tablatura** e **Inserisci ritmica** aggiungono una tablatura o uno schema ritmico che si può riprodurre.
- `{hold: 16 bars, Assolo di chitarra}` su una riga a sé segna un punto in cui lo scorrimento automatico della modalità concerto si ferma, per un numero di battute (calcolate dal BPM), di secondi (`{hold: 20s}`) o finché non tocchi (`{hold}`). Vedi [Modalità concerto](/help/concert-mode).
- **Anteprima** mostra come apparirà il brano, e annulla/ripeti sono sempre disponibili.

Il tuo lavoro viene **salvato automaticamente** mentre scrivi.

## Cronologia delle modifiche

Ogni salvataggio viene conservato. Apri la **Cronologia** di un brano per vedere chi ha cambiato cosa, confrontare due versioni riga per riga e ripristinarne una precedente.

## Eliminare e ripristinare

Eliminare un brano lo sposta nel **Cestino** nella barra laterale. Brani, liste di brani, scalette e cartelle stampa nel cestino si possono ripristinare per 30 giorni; dopo spariscono definitivamente.

## Scaricare

**Scarica** su un brano ti dà un semplice file ChordPro. Per portare via tutto in una volta, vedi [Il tuo account e i tuoi dati](/help/account-and-data).
