---
title: Sanger og biblioteket
summary: Legg til, importer, finn, transponer og rediger sanger.
---

Hver sang i Gigboy lagres som ren **ChordPro**-tekst, så sangene dine er aldri låst inne i appen: du kan alltid laste dem ned som vanlige filer.

## Biblioteket

**Biblioteket** er alle sangene bandet ditt eier. Klikk på en sang for å åpne den. Bryteren for liste/rutenett øverst til høyre endrer hvordan sangene vises.

![Bandets bibliotek.](library)

### Søk, sorter og filtrer

- Skriv i søkefeltet for å søke i **tittel, artist, stikkord eller språk**.
- Sorteringsmenyen sorterer sangene etter navn, artist, språk eller dato lagt til.
- **Filtre** snevrer inn listen etter toneart og tempo (rolig, middels, oppadgående, raskt).

![Filtrering etter toneart og tempo.](library-filters)

## Legge til sanger

Du har tre måter å få inn en sang på:

- **Skriv den**: trykk på **Ny sang** øverst i Biblioteket og fyll ut skjemaet (se [Skrive en sang](#skrive-en-sang)).
- **Importer filer**: trykk på **Importer** øverst i Biblioteket («Importer sangfiler eller en zip-sikkerhetskopi»). Slipp inn ChordPro- eller OnSong-filer, eller en hel `.zip`-sikkerhetskopi eller en SongbookPro-sikkerhetskopi (`.sbpbackup`), så gjør Gigboy dem om.
- **Lim inn et ark**: lim inn et akkordark fra Ultimate Guitar, Chordify eller CifraClub i tekstfeltet, så gjør Gigboy det om til ChordPro. Akkorder skrevet i solfège (Do Re Mi) gjenkjennes også.

> **Tips:** Velg en liste under **Lagre i sangliste** i skjemaet, eller legg til sangen mens du ser på en sangliste, så havner den rett på plass.

## Lese en sang

![En sang: innstillinger, verktøy og akkordarket.](song-view)

Over akkordarket har sangsiden to deler:

- **Innstillinger og verktøy**: én rad med **Toneart** og **Min capo**, en knapp for hvert [verktøy](/help/practice-tools) (stemmeapparat, tempo, notater, opptaker med mer) og **Konsert** til slutt. Navnet på hver knapp står under den, og en prikk på Notater, Opptaker eller Filer betyr at sangen allerede har noen. Tonearten er bandets, og capoen er din egen.
- **Handlinger**: legg til i en liste, oppdater fra fil, last ned, historikk, rediger og slett.

### Transponering, capo og akkordnavn

- **−** og **+** ved **Toneart** flytter alle akkordene ned eller opp en halvtone, og feltet viser tonearten du er i. Når du har flyttet den, tar **Original** under feltet deg tilbake. Tonearten er felles: alle i bandet ser sangen i den. De som bare har lesetilgang, kan ikke endre den. Tabulaturen flyttes også. Hvis en tone havner under den åpne strengen, vises hele tabulaturen en oktav høyere.
- **Min capo** er din egen og huskes på alle enheter. Alene endrer den verken toneart eller akkorder. Sett hake ved **Capo flytter sangen** for å transponere med den: sangen flyttes for hele bandet, og du beholder akkordene og tabulaturen du spiller, med båndene talt fra capoen. Går sangen i C og du har capo på 2, ser du fortsatt C, og alle andre ser D. Hvis noen endrer tonearten etterpå, blir den stående når du tar av capoen. Medlemmer med lesetilgang kan ikke flytte sangen.
- Spiller du blåseinstrument? Velg hva instrumentet er stemt i under **Sanger → Instrumentet mitt er stemt i** i [innstillingene](/help/account-and-data#innstillinger) dine. Da vises akkordene slik du leser dem, og **Du leser** tar plassen til **Min capo**: spiller bandet i C, leser en trompet D. Fjern haken ved **Du leser** for å se bandets akkorder i stedet. Det gjelder alle sanger og konsertmodus, til du setter den på igjen. Det forutsetter at arket har akkordene som klinger, ikke capo-grep.
- Trykker du på en akkord, vises diagrammet for instrumentet ditt: gitar, ukulele eller piano. Velg ditt, eller ingen, under **Sanger → Akkorddiagrammer** i [innstillingene](/help/account-and-data#innstillinger) dine.
- Akkordene skrives med bokstaver (C D E) eller som solfège (Do Re Mi), slik du velger under **Sanger → Akkordnavn** i [innstillingene](/help/account-and-data#innstillinger) dine.

## Skrive en sang

Trykk på blyanten ved tittelen, eller **Rediger** på sangsiden.

![Sangskjemaet.](song-edit)

Fyll inn tittel, artist, hvem som skrev musikken og teksten (**Musikk**, **Tekst**), språk, toneart, BPM, taktart, rytme, varighet og stikkord. Legg til en YouTube- eller Spotify-lenke for å få en liten spiller i sangens verktøylinje. **Rytme** forteller bandet hvordan det telles mellom slagene: **Rett**, **Synkoperte åttendedeler** (1 & 2 &), **Synkoperte sekstendedeler** (1 e & a) eller **Swing / shuffle**. Den står ved taktarten på sangsiden, og metronomen, inntellingen og klikket i konsertmodus legger til de små slagene.

Knappene **− / +** ved tonearten setter bandets transponering for sangen: alle ser den i den tonearten, akkurat som når du flytter **Toneart** på sangsiden. Selve arket endres ikke.

![ChordPro-redigereren.](song-edit-lyrics)

Tekstfeltet bruker ChordPro: sett akkordene i hakeparenteser akkurat der de faller i teksten, som `[G]Amazing [C]grace`. Knappene over feltet hjelper deg:

- **Akkord** markerer den valgte teksten som en akkord.
- **Intro, Vers, Refreng, Bro…** setter inn delmarkører.
- **Sett inn tab** og **Sett inn slagmønster** legger til en gitartab eller et slagmønster som kan spilles av.
- `{hold: 16 bars, Gitarsolo}` på en egen linje markerer et sted der autorullingen i konsertmodus står stille, i et antall takter (tidsberegnet etter BPM), sekunder (`{hold: 20s}`) eller til du trykker (`{hold}`). Se [Konsertmodus](/help/concert-mode).
- **Forhåndsvisning** viser hvordan sangen vil se ut, og angre/gjør om er alltid der.

Arbeidet ditt **autolagres** mens du skriver.

## Redigeringshistorikk

Hver lagring tas vare på. Åpne **Historikk** på en sang for å se hvem som endret hva, sammenligne to versjoner linje for linje og gjenopprette en eldre.

## Slette og gjenopprette

Når du sletter en sang, flyttes den til **Papirkurv** i sidepanelet. Sanger, sanglister, settlister og pressekit i papirkurven kan gjenopprettes i 30 dager; etter det er de borte for godt.

## Laste ned

**Last ned** på en sang gir deg en ren ChordPro-fil. For å ta med alt på én gang, se [Kontoen din og dataene dine](/help/account-and-data).
