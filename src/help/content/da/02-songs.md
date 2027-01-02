---
title: Sange og biblioteket
summary: Tilføj, importér, find, transponér og redigér sange.
---

Hver sang i Gigboy gemmes som ren **ChordPro**-tekst, så dine sange er aldrig låst inde i appen: du kan altid downloade dem som almindelige filer.

## Biblioteket

**Biblioteket** er alle de sange, dit band ejer. Klik på en sang for at åbne den. Skiftet mellem liste og gitter øverst til højre ændrer, hvordan sangene vises.

![Bandets bibliotek.](library)

### Søg, sortér og filtrér

- Skriv i søgefeltet for at søge i **titel, kunstner, tags eller sprog**.
- Sorteringsmenuen sorterer sangene efter navn, kunstner, sprog eller dato for tilføjelse.
- **Filtre** indsnævrer listen efter toneart og tempo (langsom, mellem, livlig, hurtig).

![Filtrering efter toneart og tempo.](library-filters)

## Tilføj sange

Der er tre måder at få en sang ind på:

- **Skriv den**: tryk på **Ny sang** øverst i Biblioteket, og udfyld formularen (se [Skriv en sang](#skriv-en-sang)).
- **Importér filer**: tryk på **Importér** øverst i Biblioteket ("Importér sangfiler eller en zip-sikkerhedskopi"). Slip ChordPro- eller OnSong-filer ind, eller en hel `.zip`-sikkerhedskopi eller en SongbookPro-sikkerhedskopi (`.sbpbackup`), så konverterer Gigboy dem.
- **Indsæt et ark**: indsæt et akkordark fra Ultimate Guitar, Chordify eller CifraClub i tekstfeltet, så konverterer Gigboy det til ChordPro. Akkorder skrevet i solfège (Do Re Mi) genkendes også.

> **Tip:** Vælg en liste under **Gem i sangliste** i formularen, eller tilføj sangen, mens du ser en sangliste, så ligger den det rigtige sted med det samme.

## Læs en sang

![En sang: indstillinger, værktøjer og akkordarket.](song-view)

Over akkordarket har sangsiden to dele:

- **Indstillinger og værktøjer**: én række med **Toneart** og **Min capo**, en knap for hvert [værktøj](/help/practice-tools) (stemmeapparat, tempo, noter, optager og mere) og **Koncert** til sidst. Hver knaps navn står under den, og en prik på Noter, Optager eller Filer betyder, at sangen allerede har nogle. Tonearten er bandets, og capoen er din egen.
- **Handlinger**: tilføj til en liste, opdatér fra fil, download, historik, redigér og slet.

### Transponering, capo og akkordnavne

- **−** og **+** ved **Toneart** flytter alle akkorder en halv tone ned eller op, og feltet viser tonearten, du er i. Når du har flyttet den, fører **Original** under feltet dig tilbage. Tonearten er fælles: alle i bandet ser sangen i den. Medlemmer med kun læseadgang kan ikke ændre den. Tabulaturen flyttes også. Hvis en tone havner under den åbne streng, vises hele tabulaturen en oktav højere.
- **Min capo** er din egen og huskes på alle enheder. Alene ændrer den hverken toneart eller akkorder. Sæt flueben ved **Capo flytter sangen** for at transponere med den: sangen flyttes for hele bandet, og du beholder de akkorder og den tabulatur, du spiller, med båndene talt fra capoen. Går sangen i C, og du har capo på 2, ser du stadig C, og alle andre ser D. Hvis nogen ændrer tonearten bagefter, bliver den stående, når du tager capoen af. Medlemmer med læseadgang kan ikke flytte sangen.
- Spiller du et blæseinstrument? Vælg, hvad det er stemt i, under **Sange → Mit instrument er stemt i** i dine [indstillinger](/help/account-and-data#indstillinger). Så vises akkorderne, som du læser dem, og **Du læser** tager pladsen for **Min capo**: spiller bandet i C, læser en trompet D. Fjern fluebenet ved **Du læser** for at se bandets akkorder i stedet. Det gælder alle sange og koncerttilstand, til du sætter det igen. Det forudsætter, at arket har de akkorder, der klinger, ikke capo-greb.
- Trykker du på en akkord, vises diagrammet for dit instrument: guitar, ukulele eller klaver. Vælg dit, eller ingen, under **Sange → Akkorddiagrammer** i dine [indstillinger](/help/account-and-data#indstillinger).
- Akkorderne skrives med bogstaver (C D E) eller som solfège (Do Re Mi), som du vælger under **Sange → Akkordnavne** i dine [indstillinger](/help/account-and-data#indstillinger).

## Skriv en sang

Tryk på blyanten ved titlen, eller **Rediger** på sangsiden.

![Sangformularen.](song-edit)

Udfyld titel, kunstner, hvem der skrev musikken og teksten (**Musik**, **Tekst**), sprog, toneart, BPM, taktart, rytme, varighed og tags. Tilføj et YouTube- eller Spotify-link for at få en lille afspiller i sangens værktøjslinje. **Rytme** fortæller bandet, hvordan der tælles mellem slagene: **Lige**, **Synkoperede ottendedele** (1 & 2 &), **Synkoperede sekstendedele** (1 e & a) eller **Swing / shuffle**. Den står ved taktarten på sangsiden, og metronomen, indtællingen og klikket i koncerttilstand tilføjer de små slag.

Knapperne **− / +** ved tonearten sætter bandets transponering for sangen: alle ser den i den toneart, ligesom når du flytter **Toneart** på sangsiden. Selve arket ændres ikke.

![ChordPro-editoren.](song-edit-lyrics)

Tekstfeltet bruger ChordPro: sæt akkorderne i firkantede parenteser lige der, hvor de falder i teksten, som `[G]Amazing [C]grace`. Knapperne over feltet hjælper dig:

- **Akkord** markerer den valgte tekst som en akkord.
- **Intro, Vers, Omkvæd, C-stykke…** indsætter afsnitsmarkører.
- **Indsæt tab** og **Indsæt slagmønster** tilføjer en guitartab eller et slagmønster, der kan afspilles.
- `{hold: 16 bars, Guitarsolo}` på en linje for sig selv markerer et sted, hvor autorulningen i koncerttilstand står stille, i et antal takter (tidsberegnet efter BPM), sekunder (`{hold: 20s}`) eller indtil du trykker (`{hold}`). Se [Koncerttilstand](/help/concert-mode).
- **Forhåndsvisning** viser, hvordan sangen kommer til at se ud, og fortryd/annullér fortryd er altid ved hånden.

Dit arbejde **gemmes automatisk**, mens du skriver.

## Redigeringshistorik

Hver gemning bevares. Åbn **Historik** på en sang for at se, hvem der ændrede hvad, sammenligne to versioner linje for linje og gendanne en ældre.

## Slet og gendan

Når du sletter en sang, flyttes den til **Papirkurv** i sidepanelet. Sange, sanglister, sætlister og pressekits i papirkurven kan gendannes i 30 dage; derefter er de væk for altid.

## Download

**Download** på en sang giver dig en ren ChordPro-fil. Hvis du vil have det hele på én gang, så se [Din konto og dine data](/help/account-and-data).
