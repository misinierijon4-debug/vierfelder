# Wegweiser für Agenten

Diese Datei ersetzt das Absuchen des Repos. **Erst hier nachschlagen, dann
gezielt eine Datei öffnen.** Nur wenn die Antwort hier fehlt, breit suchen —
und danach diese Datei ergänzen.

Es gibt sie dreimal, damit jedes werkzeug sie findet: `CLAUDE.md` (Claude Code),
`AGENTS.md` (Codex) und `GEMINI.md` (Gemini CLI). Die drei dateien sind
zeichengleiche kopien — **keine symlinks**, weil git die unter Windows zu einer
9-byte-textdatei macht und das werkzeug dann still nichts liest.

**Immer `CLAUDE.md` bearbeiten**, danach `npm run sync:agentendoku`. Die CI
prüft mit `npm run check:agentendoku`, dass die drei gleich sind.

## Was das ist

`zweikampf` (Supabase-Projekt heißt `vierfelder`): eine private PWA für zwei
Personen (`erijon`, `koray`). Vier antippbare Bereiche — `lernen`, `gym`,
`boxen`, `lesen` — plus Gewicht, Schlaf, Noten, Duell und den KI-Assistenten
ENI. React 19 + TypeScript + Vite + Tailwind 4, Backend Supabase
(PostgREST, Realtime, Edge Functions auf Deno).

Sprache im Code: **deutsch**. Bezeichner, Dateinamen und Kommentare sind
deutsch, Kommentare meist kleingeschrieben. Neuer Code macht das genauso.

## Befehle

```bash
npm ci                 # einmalig
npm run dev            # localhost:5199
npm run typecheck      # tsc -b, kein Build
npm test               # vitest run (TZ=Europe/Berlin ist fix gesetzt)
npm run check:edge     # deno check der produktiven Edge Functions
npm run sync:agentendoku  # CLAUDE.md nach AGENTS.md + GEMINI.md uebernehmen
npm run check          # alles, was die CI prüft
```

Vor jedem Push mindestens `npm run typecheck && npm test`.
Bei Änderungen unter `supabase/functions/` zusätzlich `npm run check:edge`.

**JS-Budget immer mit dem Pages-Build messen**, nicht mit `build:web`: ohne
Supabase-Variablen fehlt der Supabase-Chunk (~72 KiB gzip), `check:dist` ist
dann grün, während der Pages-Deploy auf `main` am Gesamtbudget scheitert und die
App still auf der alten Fassung bleibt. Die CI auf dem Branch baut ebenso,
sieht aber nur den eigenen Stand: was parallel auf `main` landet, rechnet sie
nicht mit. Wird es knapp, vor dem Merge auf dem aktuellen `main` messen:

```bash
VITE_BASE=/vierfelder/ VITE_SUPABASE_URL=https://ogxwazageufvalkocywh.supabase.co \
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_Q7mZp2Lx9TfR4vWc8NbK3hYs6JdG1eU \
CHECK_NO_SERVER=1 npm run build:pages
```

Der Platzhalter ist so lang und so zufällig wie der echte Schlüssel und misst
auf wenige Byte genau (340038 statt 340042 mit dem echten). Der kurze `sb_publishable_x` maß rund 120 Byte zu
wenig (der Schlüssel steht in mehreren Chunks); so liefen #125 und #126 einzeln
grün durch die CI und zusammen 75 Byte über das Budget.

Nach dem Push auf `main` den Lauf `pages` in GitHub Actions prüfen (Ergebnis
des Laufs selbst, keine Zusammenfassung der Webseite).
Die CI (`.github/workflows/ci.yml`) fährt genau diese Reihenfolge:
`check:agentendoku → typecheck → test → check:edge → build:pages` (baut und
ruft `check:dist`).
Es gibt **keinen Linter** und **kein Formatierwerkzeug** — Stil der Nachbardatei
übernehmen.

## Wo was liegt

```
src/lib/          104 Dateien: gesamte Logik + Tests (*.test.ts neben der Datei)
src/components/    75 Dateien: Oberfläche, Unterordner eni/ noten/ schlaf/ duell/
supabase/migrations/   54 SQL-Dateien, Name: YYYYMMDDHHMMSS_thema.sql
supabase/functions/    Edge Functions (Deno), gemeinsamer Code in _shared/
supabase/schema.sql    Gesamtstand der Tabellen — schneller als Migrationen lesen
scripts/               Bau- und Prüfskripte (.mjs), von package.json aufgerufen
docs/                  Architektur, Datenschutz, Release-Runbook
skills/                Gestaltungsleitfäden des Redesigns (nur Lesestoff, kein Build)
```

Tabellen: `profile`, `eintraege`, `werte`, `einheiten`, `aufenthalte`,
`schlafnaechte`, `gewicht`, `duell_wetten`, `duell_ansagen`, `faecher`, `noten`,
`schlaf_import_tokens`, `wochenberichte`, `wochenbericht_texte`, `mahlzeiten`
(+ `eni_*` aus späteren Migrationen).

## Sprungtabelle: Aufgabe → Datei

| Thema | Zuerst öffnen |
| --- | --- |
| Zustand, optimistisches Schreiben, Rücknahme | `src/lib/store.ts` (1735 Z.) |
| Supabase-Zugriff, Realtime, Anmeldung | `src/lib/supabase.ts` (2086 Z.) |
| Prototypmodus ohne Supabase | `src/lib/lokal.ts` |
| Backend-Interface (beide Modi erfüllen es) | `src/lib/backend.ts` |
| Ticks, Einheiten, Wochenwertung | `src/lib/tracker.ts` |
| **Punktezählung des Duells, eine Stelle für alle** | `supabase/functions/_shared/duellPunkte.ts`; Wochenstand = Feldpunkte plus Ansagepunkte (Montag bis heute, vergangene Woche ganz) für ENI-Lage und Claude-Connector: `wochenstand` in `_shared/wochenstand.ts`, Test `src/lib/wochenstand.test.ts` hält gleich mit `berechneDuell` der App |
| Wochenschluss: Messung über Sonntag 24 Uhr zählt nicht | `vorWochenschluss` in `src/lib/training.ts`, `endetInDerWoche` in `duellPunkte.ts`, Migration `*_wochenschluss_mitternacht.sql` |
| **Fokus an/aus, Einheitenzählung** | `supabase/functions/_shared/fokus.ts`, `supabase/functions/fokus/index.ts`, `src/lib/fokusFunction.test.ts`, `FOKUS-KURZBEFEHL.md` |
| Anzeige von Einheiten und Quelle | `src/components/Raster.tsx`, `src/components/Tagesdetail.tsx` |
| Tastaturfokus in Dialogen (**nicht** das Fokus-Feature) | `src/lib/dialogFokus.ts` |
| Standort/Aufenthalt → Ticks | `src/lib/training.ts` |
| Gewicht (Schnitt, Achse, Parsen) | `src/lib/gewicht.ts`, `src/components/Gewichtsdiagramm.tsx` |
| **Essen, Kalorienzähler** (Foto an ENI → Schätzung als Karte → ein Tipp trägt ein; externe KI-Brücke für Erijon; eigener Tab „essen“ zwischen „schlaf“ und „abi“; nur für einen selbst sichtbar, auch nicht für den Gegner) | Rechnung und Prüfung (Summe, Schnitt der 7 Tage davor, deutsche Zahlen) `src/lib/mahlzeiten.ts` (teilt `pruefeEntwurf` über `supabase/functions/_shared/mahlzeitEntwurf.ts`); Speichern in beiden Modi `src/lib/mahlzeitenSpeicher.ts` (eigener Speicher, nicht im `Backend`/Store: kein Realtime, keine Wertung); Oberfläche `src/components/essen/EssenBereich.tsx` = Inhalt des Tabs `essen` in `App.tsx` (nachgeladen, nicht im Startbündel; lädt seine Zeilen erst, wenn der Tab sichtbar wird, und bei jedem Öffnen des Tabs und beim Zurückkommen in die App neu; kennzeichnet `quelle = 'extern'` als „externe KI“); Karte: Art `essen` in `src/lib/eniAktion.ts` (`fuehreEssenAus`), Prompt `AKTIONEN` in `eniCharakter.ts` (Schätzregeln), Tagessumme für ENI im Abschnitt Essen von `eniLage.ts` (beides wirkt erst nach Deploy der Function `eni`); Externe Brücke: `supabase/functions/mahlzeit-import/index.ts`, Handler `_shared/mahlzeitImport.ts` (`verify_jwt: false`, Secret `MAHLZEIT_IMPORT_SECRET`, schreibt als Erijon mit `quelle = 'extern'`), Test `src/lib/mahlzeitImportFunction.test.ts` + `node scripts/check-mahlzeit-import.mjs <pglite>`; Claude-Connector (MCP, Claude trägt im Chat ein, zeigt an, löscht nur eigene `extern`-Einträge): `supabase/functions/mahlzeit-mcp/index.ts`, Handler `_shared/mahlzeitMcp.ts` (Streamable HTTP ohne Sitzung/SSE, `verify_jwt: false`, Secret `MAHLZEIT_MCP_SECRET` steckt im Pfad `/functions/v1/mahlzeit-mcp/<secret>`, falscher Pfad → 404), Test `src/lib/mahlzeitMcpFunction.test.ts`; Tabelle + RLS: Migration `*_mahlzeiten.sql` + `*_mahlzeiten_quelle_extern.sql`, Prüfung `node scripts/check-mahlzeiten-rls.mjs <pglite>`. Fehlt die Tabelle (PGRST205), zeigt der Tab nur einen Hinweis ohne Knopf. |
| **Claude-Connector: Duell-Tracker** (Widget „Duell-Tafel“ in der Claude-App; derselbe Connector „zweikampf: essen“, drei weitere Werkzeuge `duell_stand`, `einheit_eintragen`, `einheit_zuruecknehmen`; Antwort `structuredContent` + dasselbe JSON als Text, `outputSchema` `STAND_SCHEMA`) | Handler `supabase/functions/_shared/trackerMcp.ts` (in `mahlzeitMcp.ts` eingehängt, Datenbankzugriff in `mahlzeit-mcp/index.ts`), Test `src/lib/mahlzeitMcpFunction.test.ts`. Punkte nur über `wochenstand` (`_shared/wochenstand.ts`), Herkunft heute über `tagesquellen` (wie `quelle` in `tracker.ts`). Geschrieben wird nur für Erijon und nur heute (wie `editierbar` in `App.tsx`): Einheit mit `wert` null, dieselbe id zweimal = eine Zeile (`upsert` mit `ignoreDuplicates`, danach zurücklesen); Rücknahme löscht nur Erijons neueste Einheit ohne Wert, sonst `aenderung: "keine"`. `gewicht.quelle` fehlt in Produktion noch (Stand 14.12.2026): `ladeGewicht` in `trackerMcp.ts` fällt bei `42703`/`PGRST204` wie die App auf die Abfrage ohne Spalte zurück, das Gewicht gilt dann als getippt. Keine Migration. Deploy wie `mahlzeit-mcp` in `docs/release-und-migrationen.md`. |
| Schlafphasen, Hypnogramm | `src/lib/schlafPhasen.ts`, `src/lib/nachtkurve.ts` |
| Schlafimport (Health) | `supabase/functions/schlaf-import/index.ts`, Nachtwahl und Upsert in der Datenbank (`record_sleep_night` → `_internal`); gespeicherte Nacht nie kürzen: Migration `*_schlaf_nacht_nicht_kuerzen.sql`; jede Nacht im Fenster, Segmentgrenze `_slfn_max_segmente()`: `*_schlaf_alle_naechte.sql` |
| Noten, MSS-Regeln Abi 2027 | `src/lib/noten.ts`, `src/components/noten/` |
| **Klausuren** (fester Kursarbeitsplan MSS 13 beider Personen, Countdown oben im Tab „abi“, Push 14/7/3/1 Tag vorher 17–19 Uhr, ENI kennt die Termine) | Tabelle + Push-Art `klausur`: Migration `*_klausuren.sql`, Text der Meldung `*_klausur_meldung_konkret.sql`, Fach heißt `sozialkunde` (kurz `erdkunde` per `*_fach_erdkunde.sql`, zurück mit `*_fach_sozialkunde.sql`; Globs immer mit `fach_`-Präfix, `*_erdkunde.sql` trifft auch `*_sozialkunde_ohne_erdkunde.sql`) (Abiturprüfungen als Art `abitur`: drei LK schriftlich, 4. Prüfungsfach mündlich, `*_abitur_termine.sql`, Prototyp `ABITURPLAN`; Anzeige „abi …“ über `abiText`; neue Termine nur per Migration; **kein `drop policy` in Migrationen: das Supabase-MCP hängt daran 60 s und wendet nichts an**), Prüfung `node scripts/check-klausuren.mjs <pglite>`; Prototyp-Plan `src/lib/klausurplan.ts` (Test hält ihn gleich der Migration); Rechnung `src/lib/klausuren.ts`; Anzeige `src/components/noten/Klausuren.tsx`, nächster Termin in `Fachzeile.tsx` und `Fachdetail.tsx`, Punkt am Tab bei ≤ 3 Tagen (`hinweise` in `TabLeiste.tsx`); Push-Link `#/abi` (`useAbiAdresse` in `eniRoute.ts`); ENI: Abschnitt Klausuren in `eniLage.ts`, Einstieg „lernplan für …“ im leeren Chat (`klausur` in `DuellKontext`, `EniLeer` in `EniStrom.tsx`). Der Tab heißt „abi“, die id bleibt `noten`. |
| Duell, Wetten, Druckstatus | `src/lib/duell.ts`, `src/components/duell/` |
| **Ansagen** (Herausforderung mit Stufe, Kontern, „du auch“): Regeln und Client-Rechnung | `src/lib/ansagen.ts`, `docs/ansagen.md` |
| Ansagen: Server (Ziel je Stufe, Reaktion, Einfrieren So 18 Uhr, Abrechnung v3, Push) | Migration `*_ansagen_stufen.sql` (erste Fassung: `*_duell_ansagen.sql`; Reaktion kostet eine Ansage: `*_ansagen_reaktion_kostet.sql`), Prüfskript `scripts/check-ansagen-stufen.mjs` |
| Ansagen: Oberfläche und ENI-Sprüche | `src/components/duell/AnsagenBereich.tsx`, `AnsageKarte.tsx`, `AnsageSheet.tsx`, `AnsageHinweis.tsx`, Texte `src/lib/ansageAnzeige.ts`, `src/lib/ansageSprueche.ts`, `supabase/functions/_shared/ansageSprueche.ts` |
| Rivalitäts-Badge, Freitext-Zuordnung, Tonfall (classifier.dev) | `src/lib/duellBadge.ts` (Startpfad), `src/lib/duellKlassifizierung.ts` (nachgeladen), `src/components/duell/RivalitaetsTicker.tsx` |
| **ENI Leseposition und Stream-Abschluss** | `src/components/eni/useEniScroll.ts` hält die Leseposition beim Hochscrollen; Knopf zur neuesten Antwort (runder Pfeil rechts über der Eingabe) in `EniApp.tsx`. Die Höhe der Hülle setzt `useEniViewport.ts`, immer die gemeldete (nie die Bildschirmhöhe: iOS zeichnet darunter nichts). Meldet die Homescreen-App nach der ersten Tastatur bis zu 100 px zu wenig (`verschluckteHoehe`), zieht die Hülle das von `--app-safe-bottom` ab und holt die Höhe per kurzem `display: none` zurück (beim Öffnen, nach Fokusverlust, nie solange in ENI etwas fokussiert ist); über der Tastatur ist `--app-safe-bottom` null. Ans Ende gezogen wird nur, wenn sich die Höhe ändert, nie bei bloßem Fokuswechsel. Bereits gestreamte Antworten werden dort beim Speichern nicht nochmals als frische Wortanimation markiert. Tests neben dem Hook und in `EniApp.test.tsx`. |
| **ENI Menüs und kurze Rollennamen** | `EniMenue.tsx` sperrt ausblendende Menüs, `menueBewegung.ts` teilt den Takt; `eni-menue` / `eni-menue-zeile` in `src/index.css` teilen die Form. `EniRollenwahl.tsx` kürzt nur unveränderte Vorlagennamen sichtbar; gespeicherte und zugängliche Namen bleiben vollständig. |
| **ENI eigene Nachricht bearbeiten** (Stift unter der Nachricht holt den Text ins Eingabefeld; kein zweites Feld im Verlauf) | Kopfzeile, Haken, Escape, keine neuen Anhänge: `bearbeitung`/`folgenText` in `src/components/eni/EniEingabe.tsx`; Entwurf zur Seite legen und zurückholen, Neu absenden über `bearbeiteVorlage`: `oeffneBearbeitung`, `holeEntwurfZurueck`, `vorlegenOderBearbeiten` in `EniApp.tsx`; Markierung „wird bearbeitet“ und blasse Folgezeilen (`bearbeitetId`, `data-faellt-weg`) in `EniStrom.tsx`; Tests in `EniEingabe.test.tsx`, `EniStrom.test.tsx`, `EniApp.test.tsx`, Browser in `scripts/check-eni-eingabe-browser.mjs`. |
| **ENI Eingabeleiste auf schmalen Geräten** | `EniEingabe.tsx`: eine Werkzeugleiste unter dem Text (Anhang, Diktat, Rollen … Modell, Senden), keine Modellzeile darüber; Stopp ersetzt beim Antworten Senden, Diktatvorschau steht unter den Werkzeugen. Modellknopf `EniModellwahl.tsx` zeigt `kurzName` und die Denkstufe je nach Containerbreite der Leiste (`@container`), sein Menü hängt an der Leiste (rechts). `EniRollenwahl.tsx` kürzt lange Namen im verfügbaren Platz. Browserprüfung mit synthetischen Daten: `scripts/check-eni-eingabe-browser.mjs` (320–1280px, auch geringe Höhe). |
| ENI (KI-Assistent) Oberfläche | `src/components/eni/EniApp.tsx` (1136 Z.) |
| **ENI anpassen** (Ton, Antwortlänge, eigene Anweisungen, Rollen wie „Ernährungsberater“) | Seite `src/components/eni/EniEinstellungen.tsx`, Laden/Speichern + Vorschau `src/lib/eniEinstellungen.ts`, Vorlagen + Prompt-Block `supabase/functions/_shared/eniEinstellungen.ts` (gelesen in `eniModell.ts`), Tabelle `eni_einstellungen` (Migration `*_eni_einstellungen.sql`, RLS-Prüfung `scripts/check-eni-einstellungen-rls.mjs`) |
| **Rolle als Person, „Wer bist du?“** (ENI ist dann z. B. Muhammad Ali, nicht „ENI, dein Begleiter“; Person ohne Thema gilt immer) | Blöcke `ROLLEN`, `PERSONEN`, `WER BIST DU` in `einstellungenText` (`supabase/functions/_shared/eniEinstellungen.ts`), Verweis darauf in `WESEN` (`eniCharakter.ts`); Tests `src/lib/eniEinstellungen.test.ts`. Wirkt erst nach Deploy der Function `eni`. |
| **Rollen recherchieren** (ENI liest sich in eine Person wie Aajonus oder Muhammad Ali ein und legt eine Akte an; nur Webrecherche, kein Buch-Upload) | Schritte, Prompts, Akte: `supabase/functions/_shared/eniRecherche.ts`; Worker, Tavily mit ganzem Seitentext, Wikipedia, Modell `deepseek-marin` (deepseek 4.1 flash über Marin, `MARIN_API_KEY`): `_shared/eniRechercheHandler.ts` + Function `eni-recherche` (`verify_jwt: false`, Cron jede Minute mit dem Scheduler-Geheimnis von `aktivitaets-erinnerung`); Tabelle, Start/Abbruch, Sperre: Migration `*_eni_rollen_wissen.sql`, Prüfung `node scripts/check-eni-rollen-wissen.mjs <pglite>`; Akte im Chat (Abschnitte passend zur Nachricht, Regel gegen erfundene Zitate): `_shared/eniRollenWissen.ts`, gelesen in `eniModell.ts`; Zitate prüft der Code (`pruefeZitate` in `eniRecherche.ts`, gegen die gelesene Seite und gegen die Notizen; Buchtitel und Kurzes bleiben), beim Kürzen der Akte bleiben Kurzprofil, „Was belegt ist“ und „Grenzen“ (`GESCHUETZT`); Wortvergleich über Stammwörter (`_shared/eniWorte.ts`, erste fünf Buchstaben, auch für `waehleWissen`); Oberfläche `src/components/eni/EniRollenWissen.tsx`, App-Seite `src/lib/eniRollenWissen.ts` |
| **Rollenknopf am Chat** (kleines Popup, eigene Rollen, dieselbe Auswahl wie in „ENI anpassen“) | `src/components/eni/EniRollenwahl.tsx`, Slot in `EniEingabe.tsx`; Speicherereignis `EINSTELLUNGEN_GESPEICHERT` in `src/lib/eniEinstellungen.ts` hält beide Ansichten synchron. |
| **ENI-Gedächtnis** (Menüpunkt „das weiß ENI über mich“, Zeile in „ENI anpassen“, „merken“ im Chat): Seite, Formular, was „ruht“ | `src/components/eni/EniWissenDialog.tsx`, `EniWissenEditor.tsx`, Ordnen/Fristen `src/lib/eniWissenAnsicht.ts`, Speichern `src/lib/eniWissen.ts`, Regel `wirktNoch` + Auswahl für den Prompt `supabase/functions/_shared/eniWissen.ts`, Browser-Smoke `scripts/check-eni-wissen-browser.mjs` |
| **ENI-Lage** (die Zahlen im Prompt: Wochenstand, Ansagen, Serie je Feld, Zeit der Woche, abgeschlossene Wochen und Bilanz, Gewichtstrend, Schlafschnitt, Noten je Person) | `supabase/functions/_shared/eniLage.ts`, Tests `src/lib/eniLage.test.ts`. Wochenstand und Ansagepunkte kommen aus `wochenstand` (`_shared/wochenstand.ts`), gemeinsam mit dem Claude-Connector. Gemessene und erfasste Minuten werden nie addiert (beides kann denselben Termin meinen); abgeschlossene Wochen werden aus `wochenabrechnung` gelesen, nicht neu gerechnet; die Serie nutzt dieselbe `tafelAusZeilen` wie der Wochenstand, nur fünf Wochen breit. Wirkt erst nach Deploy der Function `eni`. |
| ENI Modell, Stream, Websuche | `supabase/functions/_shared/eni*.ts`, `supabase/functions/eni/index.ts`. Modelle stehen in `eniAnbieter.ts`: `deepseek`, `deepseek-marin`, `deepseek-marin-unzensiert` (Qwen und mimo über Infron am 15.12.2026 entfernt), Schlüssel in `ENI-SCHLUESSEL.md`. Bilder: Feld `bildweg` je Modell — Marin ruft keine Adressen ab (HTTP 400), dort lädt `eniModell.ts` das Bild und schickt es als data-URL (`alsDatenAdresse`) |
| **ENI Denkregler** (aus · normal · max im Modellmenü; Denkzeit bis 45 s / 100 s ab Eingang, dann Antwort aus den Überlegungen, weil die Function nach 150 s stirbt) | Rasten, Stellungen, Fristen `DENKZEIT_MS`/`DENK_FRIST_MS`, `liesDenkstufe` in `supabase/functions/_shared/eniAnbieter.ts`; Schnitt und Antwort aus Notizen `_shared/eniDenken.ts` (Test `src/lib/eniDenken.test.ts`), Überlegungen aus dem Strom `liesModellStrom` (`eniStream.ts`), Aufruf in `eni/index.ts`; Oberfläche `src/components/eni/EniModellwahl.tsx`, Zustand und Merken (`eni.denkt`: `aus`/`an`/`max`) `EniApp.tsx` + `src/lib/eniAntwort.ts`. Der Client schickt `denkstufe` und daneben `denkt: true` für ältere Functions. |
| **ENI Chatgedächtnis und Antwortlänge** (wie viel Verlauf mitgeht, wie lang eine Antwort sein darf) | `KONTEXT_NACHRICHTEN`, `VERLAUF_ZEICHEN_BUDGET`, `imVerlaufsbudget`, `MAX_TOKENS` in `supabase/functions/_shared/eniModell.ts`; Spaltengrenze `eni_nachrichten.text` in Migration `*_eni_antworten_laenger.sql` (muss vor der Function stehen) |
| **Function `eni` ausrollen** | `docs/release-und-migrationen.md`, Abschnitt „Version 44: Deploy aus dem Commit“ — eine Zeile, die den gemergten Commit von raw.githubusercontent.com lädt; kein Bundle abschreiben |
| **Im Chat automatisch merken und korrigieren** (natuerliche Bitte auch am Satzende; „das“ bezieht sich nur auf die letzte Nutzerangabe; kurze Korrekturen bearbeiten die im Chat bestaetigte eigene Erinnerung, Bestätigung erst nach Schreibvorgang) | `supabase/functions/_shared/eniMerken.ts`, Speicherweg in `eniModell.ts`, Tests `src/lib/eniMerken.test.ts` und `eniModellFunction.test.ts`. Persönliches Wissen wird unabhängig vom Routing geladen, damit Vorlieben auch bei Sachfragen wirken. |
| **ENI automatische Websuche** (kein Schalter; Aktualität, Rückfragen, privater Suchtext, 6-Sekunden-Entscheidung) | `supabase/functions/_shared/eniSuchplan.ts`, Handler `eniModell.ts`, Tests `src/lib/eniSuchplan.test.ts` und `eniModellFunction.test.ts`. Die Entscheidung läuft parallel zur schon begonnenen Antwort (siehe ENI-Tempo). Ein bloßes „such im Internet“ (`ohneGegenstand`) geht nie wörtlich raus, das Thema kommt aus dem Verlauf; der Entscheider kennt die aktiven Rollen (`suchplanRollen`, „dein Buch“ = Werk der Person) und darf eine zweite Formulierung `ersatz` liefern, die nur bei leerem Treffer (`EniWebLeer`) läuft. Wie entschieden wurde, steht als `planweg` in `eni: zeiten` (`verworfen` = lesbar, aber vom Schutz abgelehnt; `unlesbar` = kein JSON). Mit Denken folgt die Recherche in Runden (Zeile darunter). |
| **ENI recherchiert beim Nachdenken** (mehrere Suchen wie Claude/ChatGPT: Runde 1 Frage + Ersatz parallel mit Seitentext, ein Prüfer sagt `genug`/`nuetzlich`/`fragen`, dann gezielt nachsuchen; normal 2 Runden/8 Quellen/20 s, max 3/12/45 s; ohne Denken die schnelle Suche wie bisher) | `supabase/functions/_shared/eniWebRecherche.ts` (`recherchiere`, `RECHERCHE_UMFANG`, `PRUEF_ANWEISUNG`), passende Stellen einer Seite `kernstellen` + `include_raw_content` über `sucheWeb(…, { seiten: true })` in `eniWeb.ts`, Aufruf in `eniModell.ts`; Lage `sucht` trägt `fragen`, die Oberfläche sammelt sie mit `naechsterWartestand` (`src/lib/eniAntwort.ts`) und zeigt „gesucht: …“ über der Eingabe (`EniApp.tsx`). Bis 12 Quellen je Antwort: Migration `*_eni_quellen_mehr.sql` (`nr` 1–20, muss vor der Function stehen). Tests `src/lib/eniWebRecherche.test.ts`, `eniModellFunction.test.ts` („recherche beim nachdenken“), `eniQuellenMigration.test.ts`. Wirkt erst nach Deploy der Function `eni`. |
| **ENI Antwortstil / Lesbarkeit** (Telegrammstil, „unmenschlich“, zu viel Fett) | Prompt: Block `LESBARKEIT` und Längenregel in `STIMME` in `supabase/functions/_shared/eniCharakter.ts` (Test `src/lib/eniCharakter.test.ts`, wirkt erst nach Deploy der Function `eni`). Darstellung: `StrukturierterText` in `src/components/eni/EniStrom.tsx` — nur ein kurzer erster Satz (`KERNSATZ_MAX`) steht als halbfette Schlagzeile. |
| **ENI-Tempo** (was vor dem ersten Wort passiert: parallele Abfragen, Kontext nebenher, Vorab-Start mit Puffer) | `behandleEni` in `supabase/functions/_shared/eniModell.ts` (`kontextBereit`, `beginneVorab`), Tests „ENI beginnt, waehrend die suchentscheidung noch laeuft“ in `src/lib/eniModellFunction.test.ts`. Messung: Zeile `eni: zeiten {…}` im Function-Log (nur Dauern). Ein vorgeschaltetes Intent-Routing gibt es nicht mehr — es kostete 2–3 s und lieferte nie ein Urteil. |
| ENI Sprachausgabe/Diktat | `src/lib/eniStimme.ts`, `src/lib/eniDiktat.ts` |
| **ENI beim Lernen: Formeln, Tabellen, Abfragen** | Formeln: LaTeX→MathML in `src/lib/eniFormel.ts` (kein KaTeX, Budget; unbekannter Befehl → ganze Formel als Quelltext, also dort ergänzen), Zellabstand und Ausrichtung von Matrizen/`cases`/`aligned` per CSS in `src/index.css` (die `-webkit-`-Ausrichtung gilt nur der Zelle, ihre Kinder stehen links, sonst zerlegt Safari die Zeile; `0{,}03` ist eine Zahl), Darstellung, Fettdruck um Formeln und Markdown-Tabellen in `src/components/eni/EniStrom.tsx`; Prompt-Block `LERNEN` in `supabase/functions/_shared/eniCharakter.ts` (wirkt erst nach Deploy der Function `eni`); Einstieg „frag mich ab“ im leeren Chat |
| **ENI bei Schulaufgaben: Aufgabenkarten** (Foto vom Arbeitsblatt → Karte je Aufgabe, Kästen merke/achtung/tipp/„wenn du drankommst“, Ergebnis grün/rot, Sprungleiste `1a 1b …` schwebt als Pille rechts oben, kurzes Ergebnis steht neben dem Etikett: `data-kurz`) | Prompt-Block `SCHULE` in `supabase/functions/_shared/eniCharakter.ts` (wirkt erst nach Deploy der Function `eni`; Test `src/lib/eniCharakter.test.ts` hält sein Beispiel zeichenbar); Zerlegung der `:::`-Container, Kopieren/Vorlesen ohne Zeichen `src/lib/eniSchule.ts`; Karten, Kästen, Leiste `src/components/eni/EniSchule.tsx`, eingehängt in `StrukturierterText` (`EniStrom.tsx`); Farben `--richtig`/`--falsch` und `.eni-kasten` in `src/index.css`; Begründung `DESIGN.md` Abschnitt 54; Browser `scripts/check-eni-schule-browser.mjs` (mit `ENI_BROWSER=webkit` wie Safari; WebKit nach `PLAYWRIGHT_BROWSERS_PATH=<ordner> npx playwright install webkit` in einen eigenen Ordner). Wörter einer formalen Sprache (`$aaabc$`) gelten als Formel: `siehtAusWieText` in `eniFormel.ts`. |
| ENI Wochenvorlage (Wortlaut wird wiedererkannt) | `supabase/functions/_shared/eniVorlagen.ts` |
| **ENI schlägt Einträge vor** (Einheit, Gewicht, Ansage, Erinnerung, Essen; Karte mit Knopf, erst der Tipp schreibt) | Format und Prüfung `src/lib/eniAktion.ts` (feste id je Vorschlag → kein Doppeleintrag), Karte `src/components/eni/EniAktionKarte.tsx`, Block ```` ```aktion ```` in `EniStrom.tsx`, Backend kommt über `EniTor` aus `App.tsx` und wird vor der ersten Aktion einmal `laden()`; Prompt-Block `AKTIONEN` in `eniCharakter.ts`. Der Server schreibt nie selbst. Vierte Art `erinnerung` (Aufgabe mit Frist → Push am Morgen, oder Merken von Kontext, Vorliebe, Methode): Prüfung `liesFrist`/`pruefeAktion`, Schreiben `fuehreErinnerungAus` + `legeErinnerungAn` (`src/lib/eniWissen.ts`, feste id, Doppeltipp ist kein Fehler); Stil-Erinnerungen schlägt ENI nicht vor. Ein ausdrücklicher Merkauftrag geht weiter über `eniMerken.ts`, nicht über die Karte. Fünfte Art `essen` (Foto oder Beschreibung einer Mahlzeit): Prüfung über `pruefeEntwurf` aus `mahlzeiten.ts`, Schreiben `fuehreEssenAus` → `mahlzeitenSpeicher`. |
| **Wochenbericht: Zahlen** (rechnet der Client, nie ENI) | `src/lib/wochenbericht.ts` |
| Wochenbericht: Blatt, Diagramme, Zeile im Kalender | `src/components/wochenbericht/` (Zeile: `BerichtZeile.tsx`, dort auch `KALENDER_SPALTEN`) |
| Wochenbericht: Archiv, Montag-Abschluss und ENI-Texte | `src/lib/wochenberichtArchiv.ts`, `supabase/functions/wochenbericht/index.ts`, `supabase/functions/_shared/wochenberichtHandler.ts`, `docs/wochenbericht.md` |
| **Wochenbericht: letzte Nacht nachtragen, Montagsmeldung** | Migration `*_wochenbericht_nachtrag_push_und_persoenliche_texte.sql`, `src/lib/wochenberichtNachtragMigration.test.ts`, `scripts/check-wochenbericht-archiv.mjs` |
| Wochenbericht: gemeinsames Textschema | `supabase/functions/_shared/wochenberichtTexte.ts` (Client-Reexport: `src/lib/wochenberichtTexte.ts`) |
| Adressen der App (`#/eni`, `#/bericht`) | `src/lib/eniRoute.ts` |
| **ENI als eigenes Homescreen-Symbol** (`/vierfelder/eni.html`, eigenes Manifest und Zeichen) | Plugin `eniEinstieg` in `vite.config.ts` (leitet `eni.html` aus der gebauten `index.html` ab), `public/eni.webmanifest`, Zeichen `eni-*.png` aus `scripts/icons.py`, Prüfung in `scripts/check-web-build.mjs` |
| Push, Erinnerungen, VAPID | `src/lib/push.ts`, `src/lib/erinnerung.ts`, `supabase/functions/_shared/versand.ts` |
| Push-Arten, Sendefenster, Schalter | `supabase/functions/_shared/aktivitaetsVersand.ts`, `src/lib/aktivitaetsErinnerung.ts` |
| **Neue Push-Art bauen** — Migration **und** Worker, sonst still übersprungen | `docs/wochenbericht.md` („Der Worker musste mit") |
| **ENI meldet sich** (Sonntagsstand mit offenen Feldern und Ansagepunkten ab 18:10; fällige Aufgaben aus ENIs Gedächtnis 08:30–10:00) | Migration `*_eni_meldungen.sql` (CTEs `ansage_punkte`, `offene_felder`, `alter_wochenblick`, `faellige_aufgaben`), Fenster in `istNochImFenster` (`aktivitaetsVersand.ts`), Schalter `aufgabe_aktiv` in `src/lib/aktivitaetsErinnerung.ts`; Prüfung `src/lib/eniMeldungenMigration.test.ts` und `node scripts/check-eni-meldungen.mjs <pglite>` |
| Kalenderraster (Tracker + Schlaf) | `src/lib/kalender.ts` |
| **Gestaltung: Karten, Palette, Radien** (warm statt flacher Anzeigetafel; vier Radien 6/10/14/20, kein fünfter; `--kreide-38` ist kein Textwert; Ränder von Bedienelementen ≥ 3:1) | Tokens und Klassen `.karte`, `.karte-interaktiv`, `.karte-aktiv`, `.feld-badge`, `.chip-aktion` in `src/index.css`; Begründung `DESIGN.md` Abschnitt 52 (schlägt Abschnitte 1–2); `theme-color` steht in `index.html`, `vite.config.ts` und `public/eni.webmanifest` |
| Animationsdauern (alle an einer Stelle) | `src/lib/motion.ts` |
| Tabs, oberste Verdrahtung | `src/App.tsx`, `src/components/TabLeiste.tsx`. Der offene Tab liegt in `App`, nicht in `Tracker`: ENI baut `Tracker` ab, der Rückweg landet wieder im selben Tab. Platz in der Leiste (fünf Tabs, Zeichen ab 375 px, darunter nur Wörter, unter 280 px Raster): Kommentar an `TAB_SYMBOLE`, vor einem sechsten Tab im Browser nachmessen. |
| Typen (`AreaId`, `UserId`, `AppTab`, …) | `src/lib/types.ts` — **klein, immer zuerst lesen** |
| **Tempo:** Sitzungsindex, Tabs im Baum (`<Activity>`), `memo` | `src/lib/training.ts` (`sitzungsindex`), `src/App.tsx`, `scripts/benchmark-core-flow.mjs` |

Suchbefehl statt Stöbern: `git grep -n "begriff" -- src supabase`.

**Namensfalle:** `dialogFokus.ts` ist die Fokusfalle für Dialoge (Tastatur,
`inert`, `aria-hidden`) und hat **nichts** mit dem Fokus-Modus zu tun. Der
Fokus-Modus kommt vom iOS-Kurzbefehl in die Edge Function `fokus`; die
Oberfläche zeigt nur das Ergebnis aus `einheiten`/`aufenthalte`.

## Regeln

1. **Tests liegen neben der Datei** (`tracker.ts` → `tracker.test.ts`). Eine
   Logikänderung ohne angepassten Test ist unvollständig. Tests nie
   überspringen oder abschalten.
2. **Migrationen sind unveränderlich.** Eine angewandte Datei in
   `supabase/migrations/` nie bearbeiten — neue Datei mit neuem Zeitstempel.
   Ablauf steht in `docs/release-und-migrationen.md`.
3. **Edge Functions laufen auf Deno**, nicht auf Node: Importe mit `.ts`-Endung,
   keine npm-Pakete ohne Eintrag in `supabase/functions/deno.lock`. Der Lockfile
   läuft im Frozen-Modus.
4. **Nie ein `service_role`- oder `sb_secret_`-Geheimnis in eine `VITE_*`-
   Variable.** Vite liefert `VITE_*` an jeden Browser aus. Servergeheimnisse
   gehören in die Function-/Vault-Konfiguration.
5. **Zwei Datenmodi.** Ohne `VITE_SUPABASE_URL` + `VITE_SUPABASE_PUBLISHABLE_KEY`
   startet der Prototypmodus (`lokal.ts`). Ein Pages-Produktionsbau lässt diesen
   Rückfall nicht zu. Neue Backend-Funktionen müssen in **beiden** Modi laufen.
6. **Zeit ist lokale Zeit.** Tagesschlüssel kommen aus `toKey` in
   `src/lib/dates.ts`, nie aus UTC-Zerlegung. Die Tests laufen fix in
   `Europe/Berlin`.
7. **Nur zwei Nutzer.** RLS trennt `erijon` und `koray`. Bei neuen Tabellen
   RLS-Regeln mitschreiben; Prüfskripte dafür liegen in `scripts/check-*-rls.mjs`.
8. **Tempo wächst nicht mit der Historie.** Was je Render oft gefragt wird
   (`istGesetzt`, `streak`, Raster, Kalender, Bericht), läuft nie je Aufruf
   durch alle `aufenthalte` oder `einheiten`: Tagesfragen zu Messungen
   beantwortet der Index in `training.ts`. Alle Tabs bleiben als eigene
   `<Activity>` im Baum — Tests und Skripte prüfen deshalb auf Sichtbarkeit,
   nicht nur auf Vorhandensein. Kinder mit `memo` brauchen stabile Handler
   (`useCallback`/`useMemo`), sonst rendern sie trotzdem bei jedem Tap.

## Commits und Branch

Commit-Stil: `typ(bereich): kleingeschriebene aussage` — z. B.
`fix(eni): zeige webquellen nur einmal`, `feat(noten): …`, `docs(release): …`.
Arbeit läuft auf einem Branch mit Pull Request. **Wunsch von erijon:** Wenn
die Änderung klar ist und `npm run check` (plus nötige Prüfskripte) grün ist,
kommt sie **direkt auf `main`** — PR mergen bzw. ohne Rückfrage einspielen.
Nur bei Zweifeln, offenen Fragen oder riskanten Eingriffen (Produktivdaten,
Migrationen mit Datenänderung) erst nachfragen.

## Weiterführend (nur bei Bedarf öffnen — die Dateien sind groß)

- `README.md` — Aufbau, Supabase-Einrichtung, Hosting
- `docs/architektur-und-datenschutz.md` — Datenfluss, Offline-Vertrag, Rollenmatrix
- `docs/release-und-migrationen.md` — Release- und Migrationsrunbook
- `DESIGN.md` (113 KB) — Gestaltungsentscheidungen, **nur gezielt greppen**
- `BENACHRICHTIGUNGEN.md` — Push und VAPID
- `FOKUS-KURZBEFEHL.md`, `SCHLAF-KURZBEFEHL.md`, `GEWICHT-KURZBEFEHL.md` — iOS-Kurzbefehle
