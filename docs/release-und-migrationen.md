# Release- und Migrationsrunbook

Dieses Dokument ist der einzige operative Release-Pfad für `zweikampf`. Die
Kurzbefehls- und Push-Anleitungen beschreiben ihre jeweilige Funktion, aber
führen keine Datenbankmigration oder produktive Veröffentlichung eigenständig
aus.

## Nachgezogene Migrationen (14.09.2026)

Vier Migrationen standen lokal, waren produktiv aber nie gelaufen. Der sichtbare
Schaden war das persoenliche Gedaechtnis: `eni_erinnerungen` existierte nicht,
und der Dialog meldete stattdessen "gerade nicht erreichbar". Sie wurden nach
ausdruecklicher Freigabe einzeln ueber `apply_migration` angewandt, nicht ueber
`db push`:

| Datei | produktive Version |
|---|---|
| `20260911181438_eni_gedaechtnis.sql` | `20260914133248_eni_gedaechtnis` |
| `20260911190000_eni_anhaenge_dienstschreiber.sql` | `20260914133254_eni_anhaenge_dienstschreiber` |
| `20260911200000_eni_stimme_ueberschreiben.sql` | `20260914133258_eni_stimme_ueberschreiben` |
| `20260913173714_wochen_partner_erinnerungen.sql` | `20260914133338_wochen_partner_erinnerungen` |

**Die Versionsnummern stimmen deshalb nicht ueberein, die Namen schon.** Ein
kuenftiges `supabase db push` haelt die lokalen Dateien fuer nicht angewandt und
wuerde sie ein zweites Mal ausfuehren — `create table` bricht dann ab. Vor dem
naechsten Push gehoert dieser Versatz in eine dokumentierte Reconciliation; bis
dahin gilt die Sperre unveraendert weiter.

Vor der Anwendung geprueft und nach der Anwendung bestaetigt: `private`-Schema,
alle referenzierten Tabellen und der Bucket `eni-stimme` waren vorhanden; beide
Konten haben eine `profile`-Zeile, weshalb die verschaerften Chat-Policies
niemanden aussperren; 20 Chats und 74 Nachrichten sind unveraendert. Der neue
Parameter `p_jetzt` von `reserviere_aktivitaetsversand` hat einen Default, alte
Aufrufe brechen also nicht.

Der Sicherheitsbericht meldet danach zwei neue `SECURITY DEFINER`-Funktionen fuer
angemeldete Konten, `oeffne_eni_wochenchat` und `schliesse_eni_wochen_einladung`.
Beide sind so gewollt — sie sind der schmale Schreibpfad fuer die Wochenbindung
und pruefen `auth.uid()` sowie die `profile`-Zeile selbst. Die uebrigen Meldungen
sind Altbestand.

## Neue Migration `eni_quellen` (14.09.2026)

ENIs Websuche speichert ihre Seitenauszüge seit diesem Paket an der Antwort,
damit er eine Nachricht später noch weiß, woher er etwas hat. Dafür kam eine
Tabelle dazu. Sie wurde nach ausdrücklicher Freigabe einzeln über
`apply_migration` angewandt, nicht über `db push`:

| Datei | produktive Version |
|---|---|
| `20260914180000_eni_quellen.sql` | `20260914163743_eni_quellen` |

**Auch hier stimmen die Versionsnummern nicht überein, die Namen schon.** Der
Versatz oben wächst damit um eine Zeile; die Sperre gegen `db push` gilt
unverändert weiter.

Vor der Anwendung gelesen und bestätigt: `public.eni_quellen` existierte noch
nicht, `eni_nachrichten`, `eni_chats` und `auth.users` standen, `service_role`
existierte. Nach der Anwendung: RLS aktiv, beide Policies auf
`auth.uid() = user_id`, `authenticated` hat `select` und `delete`, aber
ausdrücklich kein `insert` und kein `update`, `anon` hat gar nichts, `insert`
liegt bei `service_role` — dieselbe Rollenverteilung wie bei `eni_anhaenge`.
Bestand unverändert: 6 Chats, 28 Nachrichten vorher wie nachher.

## Neue Migration `eni_nachricht_bearbeiten` (15.09.2026)

Eigene Vorlagen lassen sich seit diesem Paket bearbeiten. Die ausgewählte
Menschenzeile bleibt erhalten; alle späteren Nachrichten werden in derselben
Transaktion entfernt, damit der Chat ab dort neu weiterläuft. Die Migration
wurde einzeln über `apply_migration` angewandt, nicht über `db push`:

| Datei | produktive Version |
|---|---|
| `20260915172144_eni_nachricht_bearbeiten.sql` | `20260915172403_eni_nachricht_bearbeiten` |

Die Funktion läuft als `SECURITY INVOKER`. `anon` hat kein Execute-Recht;
`authenticated` darf ausschließlich die Textspalte eigener `mensch`-Zeilen
ändern, weiterhin unter RLS und vorhandener Profilprüfung. Ein transaktionaler
Vertragstest als angemeldete Rolle bestätigte Update und Schnitt; seine
Testzeilen wurden per Subtransaktion zurückgerollt. Der Advisor meldete für
diese Änderung keinen neuen Befund. Die lokale und produktive Versionsnummer
weichen erneut ab; die Sperre gegen `db push` gilt deshalb unverändert.

**Nicht erfüllt sind Abschnitt 4 und 5.** Auf dem Rechner, auf dem dieses Paket
entstand, lief kein Docker, und ein getrenntes Staging-Projekt gibt es nicht.
Es gab also keine frische lokale Datenbank, keine gespielte Rollenmatrix, keine
Backup-Restore-Probe und keinen Staging-Lauf. Geprüft sind der SQL-Quelltext,
die Vorbedingungen und der Zustand danach — mehr nicht. Die Freigabe erfolgte in
Kenntnis dieser Lücke.

Die Edge Function `eni` kommt ohne die Tabelle aus: Lesen und Schreiben der
Quellen werden dann protokolliert und übersprungen, die Antwort steht trotzdem.
Deshalb war die Reihenfolge von Migration und Deployment hier unkritisch.

## Neue Migration `schlaf_segmente_verzeihend` (19.09.2026)

Ein iOS-Update hatte den Schlaf-Kurzbefehl auf einem der beiden iPhones
stillgelegt: erst fehlte der Header `apikey`, danach stand der Feldtyp von
`p_raw_segments` auf `Text` statt auf `Array`, sodass die Segmentliste als
Zeichenkette ankam. Die Migration nimmt die Liste seitdem auch in dieser Form
an und nennt in der Ablehnung den tatsächlich angekommenen Typ. Sie wurde nach
ausdrücklicher Freigabe einzeln über `apply_migration` angewandt, nicht über
`db push`:

| Datei | produktive Version |
|---|---|
| `20260919083937_schlaf_segmente_verzeihend.sql` | `20260919085500_schlaf_segmente_verzeihend` |

**Auch hier stimmen die Versionsnummern nicht überein, die Namen schon.** Der
Versatz oben wächst damit um eine Zeile; die Sperre gegen `db push` gilt
unverändert weiter.

Vor der Anwendung gelesen und bestätigt: die produktive Definition von
`record_sleep_night` stimmte Zeile für Zeile mit
`20260901132738_schlaf_import_rate_limit.sql` überein — es gab also keinen
unbekannten produktiven Sonderstand, den ein `create or replace` überschrieben
hätte. `_slfn_segmente` existierte noch nicht. Ausführungsrechte vorher
notiert: `record_sleep_night` für `anon` und `service_role`, nicht für
`authenticated`; `record_sleep_night_internal` für niemanden außer dem Owner.

Nach der Anwendung bestätigt: dieselbe Rollenverteilung wie vorher;
`record_sleep_night_internal` ist an der Prüfsumme ihrer Definition
nachweislich unberührt; Bestand unverändert mit 19 Nächten und zwei aktiven
Import-Token. Die Annahme wurde produktiv durchgespielt — echtes Array,
`{"segments": [...]}`, Text mit JSON-Array und einzelnes Wörterbuch kommen als
Array an, Zahl, Boolean, kaputtes JSON und `null` werden abgelehnt, und ein
echtes Array kommt wortgleich wieder heraus.

Weil `_slfn_segmente` anders als die übrigen `_slfn_*`-Helfer weder für `anon`
noch für `authenticated` ausführbar ist, wurde die Definer-Kette eigens
belegt: eine Wegwerf-Funktion mit demselben Aufbau wie `record_sleep_night`
(Owner `postgres`, `security definer`) erreichte `_slfn_segmente` als Rolle
`anon` — die Rolle des Kurzbefehls — und wurde danach wieder entfernt; die
Nachkontrolle zählte null Reste. Der Zugang des Kurzbefehls hängt also nicht
am Recht der Helferfunktion.

Vor dem Ausrollen wurden lokal beide Fassungen gegen Postgres 16
nebeneinander gestellt und für dieselben Eingaben verglichen. Kein Fall, der
vorher durchging, wird jetzt abgelehnt; abgelehnte Eingaben behalten SQLSTATE
`22023`, aus dem `schlaf-import` seinen HTTP-Status ableitet. Der zweite
Kurzbefehl, der unverändert ein echtes Array sendet, war damit nie betroffen.

Der Sicherheitsbericht meldet danach nichts Neues. Dass
`record_sleep_night` als `SECURITY DEFINER` von `anon` aufrufbar ist, ist
Altbestand und der gewollte Zugang des Kurzbefehls — die Identität kommt aus
`p_token` gegen `schlaf_import_tokens`. Die übrigen Meldungen sind ebenfalls
Altbestand.

## Neue Migration `wochenbericht_archiv` (19.09.2026)

Der Wochenbericht sichert montags um 00:00 Uhr Europe/Berlin einen unveränderlichen
Datenstand für beide Personen in `public.wochenberichte`. Die Migration wurde nach
ausdrücklicher Freigabe einzeln über `apply_migration` angewandt, nicht über `db push`:

| Datei | produktive Version |
|---|---|
| `20260919154400_wochenbericht_archiv.sql` | `20260919160732_wochenbericht_archiv` |

**Auch hier weicht die Versionsnummer ab, der Name stimmt überein.** Die Sperre
gegen ungeprüftes `db push` gilt unverändert weiter.

Vor der Anwendung geprüft: `public.wochenberichte` existierte noch nicht, `profile`,
`einheiten`, `aufenthalte`, `gewicht` und der View `public.schlafnaechte_ansicht`
standen, `pg_cron` war aktiv. Nach der Anwendung bestätigt: RLS aktiv auf
`wochenberichte`, Policy `mitglieder lesen wochenberichte` für `authenticated` aktiv,
Schreibrechte (`select, insert, update`) liegen ausschließlich bei `service_role`.
`private.sichere_wochenbericht` und `private.wochenbericht_montag` sind vor unbefugtem
Aufruf geschützt. Der Cronjob `wochenbericht-montag` ist mit Zeitplan `0 22,23 * * 0`
eingerichtet.

Der Sicherheitsbericht meldet für diese Änderung keine neuen Befunde. Die Edge
Function `wochenbericht` wurde mit aktiver JWT-Prüfung (`verify_jwt: true`, Version 1)
bereitgestellt; Aufrufe ohne Autorisierung werden mit HTTP 401 abgewiesen.

## Neue Migration `wochenschluss_mitternacht` (23.09.2026)

Eine Messung zaehlt nur noch fuer die Woche, wenn sie vor Montag 0 Uhr
Europe/Berlin endet. Anlass war KW 38: Korays Boxen (So 23:45 bis Mo 00:20)
fehlte im eingefrorenen Bericht (11:11), zaehlte aber in der Duell-Abrechnung
(11:12). Auf Wunsch von erijon sofort einzeln ueber `apply_migration`
angewandt, nicht ueber `db push`:

| Datei | produktive Version |
|---|---|
| `20260923090000_wochenschluss_mitternacht.sql` | `wochenschluss_mitternacht` (Zeitstempel der Anwendung) |

Die Migration ersetzt `private.finalisiere_wochenabrechnung` und berichtigt
die Archivzeile `2026-09-14`. Danach bestaetigt: 11:11, Belege 8:7, Sieger
erijon per Beleg. Die Sperre gegen `db push` gilt unveraendert weiter.

## Neue Migration `ansagen_stufen` (23.09.2026)

Ansagen mit Stufen, Kontern und „du auch“ (`docs/ansagen.md`). Auf Wunsch von
erijon einzeln ueber `apply_migration` angewandt, nicht ueber `db push`:

| Datei | produktive Version |
|---|---|
| `20260924120000_ansagen_stufen.sql` | `ansagen_stufen` (Zeitstempel der Anwendung) |

Vorher geprueft: 0 Zeilen in `duell_ansagen`, zwei Archive der Version 1.
Danach bestaetigt: neue Spalten und Funktionen vorhanden, Trigger
`einheiten_erstellt_fest` aktiv, `ansage_ziel_stufe` rechnet wie der Client,
beide Archive unveraendert, `aktivitaets_kandidaten` laeuft. Vorab in
eingebettetem Postgres mit `scripts/check-ansagen-stufen.mjs` durchgespielt.

Edge Functions: `ansage-sprueche` Version 3 (drei Dateien, `verify_jwt: true`),
`eni` Version 37 als ein mit rolldown gebautes Bundle (`verify_jwt: true`). Das
Bundle enthaelt ausser `eniLage` auch den Wochenschluss-Fix aus #56, der mit
Version 36 noch nicht deployt war. Der deployte Inhalt ist per SHA-256 gegen
das lokal gebaute Bundle geprueft; lokal in Deno gestartet, antwortet es auf
`{pruefen: true}` mit 200. Die Sperre gegen `db push` gilt unveraendert weiter.

## Neue Migration `schlaf_nacht_nicht_kuerzen` (25.09.2026)

Ein Schlafimport hat eine gespeicherte Nacht durch eine abgeschnittene Fassung
ersetzt, wenn die Automation vor dem Health-Eintrag der neuen Nacht lief: das
Fenster beginnt gestern 0 Uhr, die Vornacht kam nur ab Mitternacht an. Betroffen
waren erijons Nächte `2026-09-23` (22:58 → 00:08) und `2026-09-24` (21:54 →
00:03). Der Wrapper `record_sleep_night` behält jetzt die gespeicherten
Segmente vor dem neuen Fensterbeginn (`_slfn_frueheren_teil_behalten`);
`record_sleep_night_internal` bleibt unverändert. Auf Wunsch von erijon einzeln
über `apply_migration` angewandt, nicht über `db push`:

| Datei | produktive Version |
|---|---|
| `20260925090000_schlaf_nacht_nicht_kuerzen.sql` | `schlaf_nacht_nicht_kuerzen` (Zeitstempel der Anwendung) |

Die Migration ändert keine Daten. Die zwei verkürzten Nächte lassen sich aus der
Datenbank nicht wiederherstellen (keine Historie); sie kommen mit einem Lauf
zurück, dessen Fenster vor 21:54 am 23.09. beginnt. Die Sperre gegen `db push`
gilt unverändert weiter.

## Neue Migration `schlaf_alle_naechte` (25.09.2026)

`record_sleep_night` speichert ohne `p_night_date` jede Nacht im Fenster statt
nur der letzten; ältere Nächte nur, wenn sie länger werden. Anlass: die zwei
verkürzten Nächte aus `schlaf_nacht_nicht_kuerzen` ließen sich mit einem
Drei-Tage-Fenster nicht nachtragen (nur die letzte Nacht zählte, und bei 300
Segmenten war Schluss). Die Segmentgrenze liegt jetzt in `_slfn_max_segmente()`
und steht für den Nachtrag vorübergehend auf 1500. Auf Wunsch von erijon
einzeln über `apply_migration` angewandt, nicht über `db push`:

| Datei | produktive Version |
|---|---|
| `20260925100000_schlaf_alle_naechte.sql` | `schlaf_alle_naechte` (Zeitstempel der Anwendung) |

Die Migration ändert keine Daten. Der Nachtrag lief am 25.09. um 11:32; danach
bestätigt: `2026-09-23` ab 23:13 mit 532 Minuten, `2026-09-24` ab 22:08 mit
511,5 Minuten, wie in der Schlaf-App. Direkt danach setzte
`20260925113000_schlaf_segmentgrenze_300.sql` (produktiv
`schlaf_segmentgrenze_300`) die Grenze wieder auf 300. Die Sperre gegen `db push` gilt unverändert weiter.

## Neue Migration `eni_einstellungen` (29.09.2026)

„ENI anpassen“ (DESIGN.md Abschnitt 50): Ton, Antwortlänge, eigene Anweisungen
und Rollen je Person. Neue, leere Tabelle ohne Datenänderung. Auf Wunsch von
erijon einzeln über `apply_migration` angewandt, nicht über `db push`:

| Datei | produktive Version |
|---|---|
| `20260929160000_eni_einstellungen.sql` | `20260929153430_eni_einstellungen` |

Vorher geprüft: `public.eni_einstellungen` und die Triggerfunktion existierten
nicht, beide Konten haben eine `profile`-Zeile. Vorab in eingebettetem Postgres
mit `node scripts/check-eni-einstellungen-rls.mjs <pglite/dist/index.js>`
durchgespielt. Danach bestätigt: RLS aktiv, vier Policies (lesen, anlegen,
ändern, löschen nur für die eigene Zeile; anlegen nur mit Duellprofil),
`authenticated` hat select/insert/update/delete, `anon` nichts. Ein
Vertragstest als `authenticated` (Upsert, fremd schreiben, ungültiger Ton,
Sichtbarkeit für den anderen) lief in einem absichtlich abgebrochenen Block und
wurde vollständig zurückgerollt; die Tabelle hat danach 0 Zeilen.

Edge Function `eni` Version 39 (`verify_jwt: true`), ein Bundle wie
Version 38. **So wird es gebaut** — Version 38 war damit reproduzierbar, nicht mit
rolldown, wie es oben bei Version 37 steht:

```bash
npx esbuild@0.28.2 supabase/functions/eni/index.ts --bundle --format=esm \
  --platform=neutral --external:'npm:*' --external:'jsr:*' --external:'https:*' \
  --minify-whitespace --charset=utf8 --outfile=/tmp/eni/index.ts
```

Einzige Abhängigkeit bleibt `npm:@supabase/supabase-js@2.112.4`. Lokal in Deno
gestartet antwortet es auf `{pruefen: true}` mit 200 und ohne Anmeldung mit 401;
der deployte Inhalt ist zurückgelesen und byte-gleich mit dem lokalen Bundle (SHA-256 `003caa9f…0732`, 95 438 Byte).
Ohne lesbare Tabelle antwortet ENI wie vorher, die Reihenfolge Migration vor
Function ist damit unkritisch, wurde aber eingehalten. Die Sperre gegen
`db push` gilt unverändert weiter.

## Edge Function `eni` Version 44: Deploy aus dem Commit (30.09.2026)

ENI-Tempo aus #76 (Routing entfernt, parallele Abfragen, Vorab-Start). Neu ist,
**wie** deployt wird: statt ein 100-KB-Bundle von Hand in den Deploy-Aufruf zu
übertragen, ist die hochgeladene `index.ts` eine einzige Zeile, die den
gemergten Stand aus dem öffentlichen Repository lädt — fest auf einen Commit:

```ts
import 'https://raw.githubusercontent.com/misinierijon4-debug/vierfelder/<commit>/supabase/functions/eni/index.ts'
```

Supabase bündelt den ganzen Graphen beim Deploy (relative `.ts`-Importe
lösen gegen dieselbe Adresse auf, `npm:` wie gehabt); zur Laufzeit wird nichts
von GitHub geholt. Ein Commit-Hash ist unveränderlich, der Deploy ist damit
byte für byte der gemergte Stand, ohne Abschreibfehler. Zurückrollen heißt:
dieselbe Zeile mit dem vorherigen Commit deployen.

Version 44 = Commit `571c453` (`verify_jwt: true`). Vorher lokal in Deno
gestartet (dieselbe Zeile): `{pruefen: true}` → 200, ohne Anmeldung → 401.
Nach dem Deploy aus der Datenbank per `net.http_post` mit dem publizierbaren
Schlüssel geprüft: `{pruefen: true}` → 200; Log: `booted (time: 41ms)`, keine
Fehler. Je Antwort steht jetzt `eni: zeiten {…}` im Function-Log (nur Dauern).

## Neue Migration `eni_antworten_laenger` (30.09.2026)

ENIs Antwortdeckel steigt von 2500 auf 6000 Token (~24 000 Zeichen); die
Spalte `eni_nachrichten.text` erlaubte nur 8000 Zeichen. Die Migration hebt nur
die Obergrenze auf 32 000, keine Zeile wird geändert. Vorher geprüft: Name und
Definition des Constraints in Produktion (`eni_nachrichten_text_check`,
`char_length(text) <= 8000`), längste gespeicherte Nachricht 4243 Zeichen.
Reihenfolge: **erst Migration, dann Function** — umgekehrt könnte eine lange
Antwort am alten Constraint scheitern.

| Datei | produktive Version |
|---|---|
| `20260930180000_eni_antworten_laenger.sql` | `eni_antworten_laenger` (Zeitstempel der Anwendung) |

## Neue Migration `eni_meldungen` (30.09.2026)

Zwei Push-Meldungen werden persönlicher (Auftrag von erijon: „ENI meldet sich“):

- **Sonntagsmeldung** (`wochenblick`): Stand inklusive entschiedener Ansagen
  (Regel wie `ansagePunkte`), dazu Rückstand/Gleichstand/Führung und die heute
  noch offenen Felder; offene Ansagen werden genannt, nicht gezählt. Fenster
  ab **18:10** statt 18:00, weil `duell-ansagen-entscheiden` alle fünf Minuten
  läuft und die Ansagen mit Frist 18:00 sonst noch fehlen.
- **Neue Art `aufgabe`**: Aufgaben aus ENIs Gedächtnis mit Frist heute, einmal
  zwischen 08:30 und 10:00, Tipp öffnet ENI. Schalter `aufgabe_aktiv`
  (Standard an, wie alle anderen).

Die Funktion ist die produktive Fassung (Rumpf per MD5 gegen Produktion
geprüft: `85b7b8e5…a2ae`) mit genau diesen Änderungen; `eniMeldungenMigration.test.ts`
prüft das wörtlich, `node scripts/check-eni-meldungen.mjs <pglite>` spielt die
Texte, Fenster, Rechte und die Reservierung in eingebettetem Postgres durch.
Keine Datenänderung.

**Reihenfolge:** Migration, dann Worker `aktivitaets-erinnerung` (kennt sonst
die Art `aufgabe` nicht und überspringt sie still), dann Pages. Der Worker wird
wie `eni` aus dem Commit deployt (eine Zeile, `verify_jwt: false`, Autorisierung
weiter über `x-erinnerungs-secret`).

**Eingespielt am 30.09.2026** in dieser Reihenfolge, alles aus Commit `f316016`:
Migration `eni_meldungen` (Produktion `20260930204015`; Rumpf danach per MD5
gleich der Datei, Prüfung um `aufgabe` erweitert, `authenticated` darf die
Funktion weiter nicht ausführen; Sonntag 18:15 simuliert: je Person eine
`wochenblick`-Zeile mit dem neuen Text), dann Worker `aktivitaets-erinnerung`
Version 11 (vorher lokal in Deno: ohne Secret → 401; erster Cron-Lauf danach:
200, `{gesendet: 0, uebersprungen: 0, fehler: 0}`), dann `eni` Version 47
(`{pruefen: true}` → 200 in Produktion), dann Pages (Lauf #152 grün).

## Edge Function `eni` Version 48: Recherche mit Thema und Rolle (01.10.2026)

Anlass: In der Rolle „Aajonus Vonderplanitz“ ging „Such im Internet“ wörtlich
an Tavily (Treffer: „Search engine - Wikipedia“). Davor hatte die
Suchentscheidung zur Buchfrage kein brauchbares Urteil geliefert. Inhalt in
#86: Ein bloßer Suchbefehl nimmt das Thema aus dem Verlauf, der Entscheider
kennt die aktiven Rollen, `ersatz` läuft nur bei leerem Treffer, und
`planweg`/`suchlaeufe`/`treffer` stehen jetzt in `eni: zeiten`. Keine Migration,
kein geänderter Datenbankvertrag.

Version 48 = Commit `2792684` (eine Zeile wie bei Version 44,
`verify_jwt: true`). Vorher lokal in Deno: `{pruefen: true}` → 200, ohne
Anmeldung → 401. Nach dem Deploy per `net.http_post` aus der Datenbank:
`{pruefen: true}` → 200. Pages-Lauf #156 grün (Bauen und Veröffentlichen).
Zurückrollen: dieselbe Zeile mit `f316016` (Version 47).

## Neue Migration `eni_rollen_wissen` (01.10.2026)

Rollen recherchieren (Wunsch von erijon und koray: „Aajonus“ und „Muhammad
Ali“ sollen sich wirklich auskennen). Neue, leere Tabelle
`eni_rollen_wissen`, keine Datenänderung. Dazu:

- `eni_recherche_starten` / `eni_recherche_abbrechen` (security definer, nur
  die eigene Zeile, höchstens drei laufende Recherchen je Person);
- `eni_recherche_nehmen` (nur `service_role`): eine wartende Recherche mit
  drei Minuten Sperre, `for update skip locked`;
- Cron-Job `eni-recherche` jede Minute, ruft nur, wenn eine Recherche wartet
  und frei ist; Geheimnis `vierfelder_aktivitaets_scheduler` wie bei
  `aktivitaets-erinnerung`, geprüft über `pruefe_aktivitaets_scheduler`.

Vorab in eingebettetem Postgres:
`node scripts/check-eni-rollen-wissen.mjs <pglite/dist/index.js>` (Rechte,
fremd lesen/schreiben, Sperre, Abbruch mit und ohne Akte, Cron ruft nur bei
Bedarf).

**Reihenfolge:** Migration, dann die neue Function `eni-recherche`
(`verify_jwt: false`, aus dem Commit wie `eni`), dann `eni` (liest die Akten;
ohne Tabelle loggt sie nur `eni: rollenwissen nicht lesbar`), dann Pages.
Schlüssel: `INFRON_API_KEY` (kostenloses Modell `qwen-flash`) und
`TAVILY_API_KEY` (Suche mit `include_raw_content`), beide schon für `eni`
gesetzt.

**Eingespielt am 01.10.2026**, alles aus Commit `f1d8064`:

- Migration `eni_rollen_wissen`: `apply_migration` und `execute_sql` des
  Agenten blieben viermal ohne Wirkung hängen, sobald die SQL
  `vault.decrypted_secrets` liest (der Cron-Job); derselbe Inhalt ohne den
  Cron-Teil lief in einer zurückgerollten Transaktion sauber durch. Deshalb hat
  erijon die Datei im SQL-Editor ausgeführt (Cron-Job 11). Danach geprüft:
  Tabelle leer, RLS an, drei Policies, ein Trigger, `authenticated` darf
  lesen/löschen und nur `akte` ändern, kein Insert, `eni_recherche_nehmen` nur
  `service_role`, `anon` nichts. Funktionsrümpfe und Cron-Befehl sind bis auf
  CRLF-Zeilenenden (vom Kopieren) gleich der Datei: Länge und MD5 nach
  Leerraum-Normalisierung stimmen. In `supabase_migrations` nachgetragen als
  `20261001170112_eni_rollen_wissen`.
- Function `eni-recherche` Version 1 (`verify_jwt: false`, eine Zeile aus dem
  Commit). Vorher lokal in Deno: ohne Anmeldung 401, falsches Geheimnis 401,
  OPTIONS 204. In Produktion per `net.http_post`: ohne Anmeldung 401, falsches
  Geheimnis 401 (die Prüfung lief über `pruefe_aktivitaets_scheduler`, die
  Function erreicht die Datenbank also mit Dienstrechten).
- Function `eni` Version 49 (`verify_jwt: true`), enthält #86 und #88. In
  Produktion: `{pruefen: true}` → 200, ohne Konto → 401; Log `booted` ohne
  Fehler. Zurückrollen: dieselbe Zeile mit `2792684` (Version 48).
- Pages-Lauf #158 grün (Bauen und Veröffentlichen).

## Edge Function `eni` Version 50: Rolle als Person bei „Wer bist du?“ (01.10.2026)

Befund von erijon: Mit aktiver Rolle „Muhammad Ali“ stellte sich ENI auf „Wer
bist du?“ als „ENI, dein Begleiter“ vor und nahm die Rolle erst an, nachdem
man ihn erinnert hatte. Ursache: Eine Rolle ohne Thema bekam ihren Namen als
Thema, „Wer bist du?“ passte zu keinem Thema, also galt keine Rolle. #90
lässt eine Person ohne Thema immer gelten, Fragen nach ENI selbst betreffen
jede aktive Rolle, und die Person geht dem Namen ENI vor. Nur Prompttext,
keine Migration, keine Datenänderung.

Version 50 = Commit `44ae18d` (eine Zeile wie bei Version 44,
`verify_jwt: true`). Vorher lokal in Deno: `{pruefen: true}` → 200, ohne
Anmeldung → 401. Nach dem Deploy per `net.http_post` aus der Datenbank:
`{pruefen: true}` → 200, ohne Konto → 401. Pages-Lauf #160 grün.
Zurückrollen: dieselbe Zeile mit `f1d8064` (Version 49).

## Edge Functions `eni` Version 51 und `eni-recherche` Version 2: Lage 2.0, Zitatprüfung, Erinnerungskarten (01.10.2026)

#92, drei Änderungen, keine Migration, keine Datenänderung:

- **Lage** (`eniLage.ts`): Serie je Feld, Zeit der Woche (gemessen und erfasst
  getrennt), abgeschlossene Wochen und Bilanz aus `wochenabrechnung`,
  Gewichtstrend, Schlafschnitt; Noten je Person statt einer gemeinsamen
  Abfrage mit Grenze 20. Datenbankvertrag in Produktion geprüft: die Spalten
  `woche, sieger, grund, differenz, punkte_erijon, punkte_koray` von
  `wochenabrechnung` bestehen.
- **Rollenwissen und Gedächtnis**: Zitate prüft der Code (`pruefeZitate`),
  beim Kürzen der Akte bleiben Kurzprofil, „Was belegt ist“ und „Grenzen“,
  Wortvergleich über Stammwörter (`eniWorte.ts`), Gedächtnis bis 30 Einträge.
  Die Zitatprüfung läuft in `eni-recherche`; eine schon fertige Akte wird
  nicht nachträglich geprüft, erst eine neue Recherche.
- **Erinnerungskarten**: Prompt-Block `AKTIONEN` kennt die Art `erinnerung`;
  die Karte schreibt der Client in `eni_erinnerungen` (feste id).

`eni` Version 51 (`verify_jwt: true`) und `eni-recherche` Version 2
(`verify_jwt: false`), beide eine Zeile aus Commit `4f71dad`. Nach dem Deploy
per `net.http_post` aus der Datenbank: `eni` `{pruefen: true}` → 200,
`eni-recherche` ohne Anmeldung → 401; Log `booted` ohne Fehler. Pages-Lauf
#162 grün (Bauen und Veröffentlichen).
Zurückrollen: dieselbe Zeile mit `44ae18d` für `eni` (Version 50) und mit
`f1d8064` für `eni-recherche` (Version 1).

## Neue Migrationen `klausuren` und `klausur_meldung_konkret` (05.10.2026)

Der Kursarbeitsplan MSS 13 (2026/27) kommt in die App (Auftrag von erijon):
Tabelle `klausuren` (fester Plan wie `faecher`, beide lesen, niemand schreibt
aus der App; Art `abitur` vorbereitet), 9 Termine je Person, Schalter
`klausur_aktiv` und die Push-Art `klausur` (14, 7, 3 Tage vorher und am Vortag,
17–19 Uhr, Link `#/abi`). Der Nachtrag `klausur_meldung_konkret` nennt statt
„dazu 1 weitere bald“ die nächste Klausur danach beim Namen. Keine bestehende
Zeile wird geändert; neu sind nur die 18 Zeilen in `klausuren`.

| Datei | produktive Version |
|---|---|
| `20261005190000_klausuren.sql` | `20261005201128_klausuren` |
| `20261005220000_klausur_meldung_konkret.sql` | `klausur_meldung_konkret` (Zeitstempel der Anwendung) |

Vorher geprüft: produktiver Rumpf von `aktivitaets_kandidaten` per MD5 gleich
`eni_meldungen.sql` (`59625b62…70ed`), Fächernamen beider Personen wie im
Plan. Nachher: Rumpf gleich der jeweiligen Datei (`1ff64b47…3c7d`, dann
`c3057097…e084`), RLS an, `authenticated` darf `klausuren` nur lesen und die
Funktion nicht ausführen; Meldungen für 13.10., 11.11., 17.11. und 08.12. aus
der Datenbank gelesen, Texte wie in `scripts/check-klausuren.mjs`.

**Stolperstein:** `apply_migration` (und `execute_sql`) des Supabase-MCP hing
bei jeder Anweisung `drop policy if exists` 60 Sekunden und wandte nichts an;
die Datenbank sah die Anfrage nie. Eingegrenzt mit Proben in `begin … rollback`.
Für eine neue Tabelle ist die Zeile ohnehin überflüssig und wurde vor der
Anwendung aus der Datei genommen. Künftige Migrationen kommen ohne
`drop policy` aus oder werden vom Menschen eingespielt.

**Reihenfolge:** Migrationen, dann Worker `aktivitaets-erinnerung` (kennt sonst
die Art `klausur` nicht; erster möglicher Versand am 13.10.), dann `eni`, dann
Pages. Bei Korays Sozialkunde-Klausur steht keine Uhrzeit, bis sein Kurs
(skek1/skek2 oder skekf) feststeht — Nachtrag dann per neuer Migration.

**Eingespielt am 05.10.2026** in dieser Reihenfolge:

- Migrationen wie oben.
- Worker `aktivitaets-erinnerung` **Version 12**, eine Zeile aus `b68bad1`
  (`verify_jwt: false`). Vorher lokal in Deno: ohne Secret → 401. Danach in
  Produktion per `net.http_post` ohne Secret → 401; Cron-Lauf 20:55 UTC → 200,
  `{gesendet: 0, uebersprungen: 0, fehler: 0}`.
- `eni` **Version 57**, eine Zeile aus **`f061cc6`** (`verify_jwt: true`).
  Nicht aus `main`: Version 56 war ein hochgeladenes Bündel vom 03.10. mit dem
  Stand von `feat/eni-mimo` (#96, nicht gemergt, Anbieter `mimo-infron`).
  `f061cc6` liegt auf dem Branch `claude/eni-deploy-klausuren` und ist `main`
  (`b68bad1`) plus `feat/eni-mimo`; gegen Version 56 ändert sich nur
  `eniLage.ts` (Abschnitt Klausuren), inhaltlich per Dateivergleich geprüft.
  Nach dem Deploy: `{pruefen: true}` → 200, Anbieter `deepseek, qwen-flash,
  qwen-infron, mimo-infron`; Log `booted` ohne Fehler.
  **Solange #96 offen ist, deployt ein `eni` aus `main` den Mimo-Anbieter
  weg.** Erst #96 mergen (oder bewusst verwerfen), dann wieder aus `main`.
  Zurückrollen: dieselbe Zeile mit `ab496df` (Stand von Version 56).

## #96 gemergt, neue Migration `fach_erdkunde` (06.10.2026)

Auf Wunsch von erijon ist `feat/eni-mimo` (#96) in `main` (`2a4e36d`). Damit
ist der Function-Code auf `main` gleich dem produktiven Deploy-Commit
`f061cc6` (`eni` v57, per `git diff` geprüft); die Sperre „nicht aus `main`
deployen“ aus dem Eintrag vom 05.10. entfällt. Der nächste `eni`-Deploy kommt
wieder als eine Zeile aus dem gemergten `main`-Commit.

Migration `20261006080000_fach_erdkunde.sql`: Dieses Halbjahr haben beide
Erdkunde, nicht Sozialkunde. Das Fach heißt bei beiden `erdkunde` (Noten und
Klausur hängen an der id), Korays Klausur am 27.10. liegt wie Erijons in der
3.–4. Stunde (09:45–11:20). Datenänderung: zwei Fachnamen, eine
Klausurzeile; ausdrücklich so beauftragt. Produktiv als
`20261006040230_fach_erdkunde`; danach gelesen: beide Fächer `erdkunde`,
beide Klausuren 09:45–11:20, Push für den 24.10. nennt Erdkunde mit Uhrzeit. Die App paart `erdkunde` im
Vergleich (`VERGLEICHSPAARE`); bis der Pages-Lauf durch ist, steht das Fach
dort kurz ohne Partner.

## Neue Migration `fach_sozialkunde` (06.10.2026)

Korrektur von erijon: beide haben Sozialkunde, nicht Erdkunde. Die schon
angewandte `fach_erdkunde` bleibt unverändert stehen (Regel 2); die neue
`20261006090000_fach_sozialkunde.sql` benennt das Fach bei beiden zurück.
Korays Klausurzeit 09:45–11:20 bleibt, es ist derselbe Kurs. Datenänderung:
zwei Fachnamen. Produktiv als `20261006103811_fach_sozialkunde`; danach
gelesen: beide Fächer `sozialkunde`, beide Klausuren 09:45–11:20, Push für den
13.10. nennt Sozialkunde mit Uhrzeit.

## Neue Migration `mahlzeiten` (11.12.2026)

Kalorienzähler (Auftrag von erijon, DESIGN.md Abschnitt 51): Foto vom Essen an
ENI, ENI schätzt Kalorien und Protein und schlägt eine Karte vor, ein Tipp
trägt ein; im Tracker steht unter dem Gewicht der Abschnitt „essen“. Neue,
leere Tabelle `mahlzeiten`, keine bestehende Zeile wird geändert. Jede Person
sieht nur ihre eigenen Mahlzeiten (anders als `gewicht`), anlegen nur mit
Duellprofil, `erstellt` setzt ein Trigger. Die Datei kommt ohne `drop policy`
aus.

Lokal geprüft mit `node scripts/check-mahlzeiten-rls.mjs <pglite/dist/index.js>`:
eigene Zeilen anlegen, ändern, löschen; fremde unsichtbar und unveränderbar;
keine Übernahme einer fremden `user_id`; Konto ohne Duellprofil darf nicht
anlegen; `anon` ohne Zugriff; Prüfungen (Name, kcal, Protein, Quelle) und der
Zeitpunkt greifen.

**Reihenfolge:** Migration, dann `eni` als eine Zeile aus dem gemergten
`main`-Commit (Karte `essen` im Prompt `AKTIONEN`, Abschnitt Essen in der
Lage), dann Pages. Eine andere Reihenfolge schadet nicht: Ohne Tabelle blendet
die App den Abschnitt aus (PGRST205), die Lage sagt „Essen: nicht lesbar“, und
eine Karte meldet „essen ist in dieser umgebung noch nicht angelegt.“

**Eingespielt am 11.12.2026** in dieser Reihenfolge:

- Migration einzeln per `apply_migration`:

  | Datei | produktive Version |
  |---|---|
  | `20261211120000_mahlzeiten.sql` | `20261211124106_mahlzeiten` |

  Vorher gelesen: `public.mahlzeiten` und `mahlzeiten_erstellt_fest()` gab es
  nicht, zwei Duellprofile, letzte produktive Migration
  `20261026134425_abitur_termine` (lokal und produktiv gleich weit). Danach:
  RLS an, vier Policies, `authenticated` hat select/insert/update/delete,
  `anon` nichts, Trigger `mahlzeiten_erstellt`, Index
  `mahlzeiten_nutzer_tag_idx`. Vertragstest als `authenticated` in einem
  absichtlich abgebrochenen Block: erijon legt an (`erstellt` von der
  Datenbank, auch beim Ändern), dieselbe id noch einmal → 23505, fremd anlegen
  und Übergabe an koray verweigert, leerer Name und 5001 kcal abgelehnt; koray
  sieht, ändert und löscht nichts davon; `anon` verweigert. Alles
  zurückgerollt, die Tabelle hat danach 0 Zeilen. Supabase-Sicherheitshinweise:
  nichts zu `mahlzeiten`.
- #102 gemergt (`4591c5c`), Pages-Lauf `48784828319` grün (bauen,
  veröffentlichen); die Seite liefert den Chunk `EssenBereich` aus.
- `eni` **Version 59**, eine Zeile aus **`4591c5c`** (`verify_jwt: true`).
  Version 58 war `0ffe4ac`; gegen sie ändern sich nur `eniCharakter.ts` (Karte
  `essen` in `AKTIONEN`) und `eniLage.ts` (Abschnitt Essen). Vorher lokal in
  Deno mit derselben Zeile: `{pruefen: true}` → 200, ohne Anmeldung → 401.
  Danach per `net.http_post` mit dem publizierbaren Schlüssel:
  `{pruefen: true}` → 200, `bereit: true`; Log `booted (time: 30ms)` ohne
  Fehler. Zurückrollen: dieselbe Zeile mit `0ffe4ac`.

Nebenbei: Die Browserprüfung `rollen-popup` (`.github/workflows/eni-popup.yml`)
läuft fest auf `ubuntu-24.04`. `ubuntu-latest` ist auf GitHub inzwischen 26.04,
dafür hat Playwright 1.56.1 kein Chromium, und der Lauf brach schon beim
Installieren ab.

## Neue Migration `mahlzeiten_quelle_extern` und Edge Function `mahlzeit-import` (11.12.2026)

Externe KI-Brücke (#106, `df19fae`): Mahlzeiten lassen sich nun auch von außen
(z. B. über Muse oder Claude) per POST in `public.mahlzeiten` für Erijon
eintragen und tragen im Abschnitt „essen“ das Abzeichen „externe KI“.

**Eingespielt am 11.12.2026**:

- #106 gemergt (`df19fae`), Pages-Lauf `48795519209` grün (bauen,
  veröffentlichen).
- Migration einzeln transaktional über die Supabase Management API angewandt und
  in `supabase_migrations.schema_migrations` protokolliert:

  | Datei | produktive Version |
  |---|---|
  | `20261211150000_mahlzeiten_quelle_extern.sql` | `20261211150000_mahlzeiten_quelle_extern` |

  Vorher geprüft: `mahlzeiten_quelle_check` erlaubte `('eni', 'getippt')`, 0
  Zeilen in `public.mahlzeiten`, letzte produktive Migration
  `20261211124106_mahlzeiten`. Danach bestätigt: `mahlzeiten_quelle_check`
  erlaubt `('eni', 'getippt', 'extern')`; alle vier RLS-Policies für
  `authenticated` unverändert.
- Server-Secret `MAHLZEIT_IMPORT_SECRET` im Projekt `ogxwazageufvalkocywh`
  hinterlegt (nie im Repository).
- Edge Function `mahlzeit-import` **Version 1**, eine Zeile aus **`df19fae`**
  (`verify_jwt: false`, `status: ACTIVE`, `ezbr_sha256: 980c5fa6…1e3`).
- Live-Smoketest per `net.http_post` aus der Datenbank: ohne Schlüssel → `401`,
  falscher Schlüssel → `401`, `kcal: 5001` → `400`, gültiger Eintrag
  (`779.6 kcal`, `51.5 g`) → `201` mit normalisierten Werten (`780 kcal`,
  `52 g`, `quelle = 'extern'`, Konto `erijon`); Testzeile anschließend gelöscht
  (Bestand wieder 0 Zeilen). Die Sperre gegen `db push` gilt unverändert weiter.

## Edge Function `mahlzeit-mcp`: Claude-Connector (11.12.2026)

MCP-Server für claude.ai (#108, `83a7962`): Claude trägt im Chat Mahlzeiten
für Erijon ein (`quelle = 'extern'`), zeigt einen Tag an und löscht nur eigene
`extern`-Einträge. Keine Migration, die Tabelle ist die aus dem Abschnitt
davor. Das Geheimnis `MAHLZEIT_MCP_SECRET` steckt im Pfad, weil Claude bei
eigenen Connectoren keinen Header mitschickt:
`/functions/v1/mahlzeit-mcp/<MAHLZEIT_MCP_SECRET>`. In claude.ai unter
Einstellungen → Connectors als eigener Connector, OAuth leer.

- #108 gemergt (`83a7962`), Pages-Lauf grün.
- Edge Function `mahlzeit-mcp` **Version 1**, eine Zeile aus **`83a7962`**
  (`verify_jwt: false`, `status: ACTIVE`, `ezbr_sha256: f05f7715…f29`).
- Vor dem Secret live: jeder Pfad → `503` (zu, solange das Geheimnis fehlt).
- `MAHLZEIT_MCP_SECRET` unter Edge Functions → Secrets gesetzt (nicht im
  Vault, den sehen Functions nicht; der Name muss genau stimmen). Danach live:
  falscher Pfad → `404`.
- Vor dem Merge lokal in Deno gestartet und mit dem offiziellen
  `@modelcontextprotocol/sdk`-Client geprüft: initialize, tools/list,
  eintragen, anzeigen, löschen, `kcal: 9999` → Werkzeugfehler, falscher Pfad →
  `404`.

Geheimnis tauschen: neuen Wert unter Edge Functions → Secrets setzen, dann die
URL des Connectors in claude.ai anpassen. Kein neuer Deploy nötig.

## Edge Function `mahlzeit-mcp`: Duell-Tracker im Connector (14.12.2026)

Derselbe Connector hat drei Werkzeuge mehr (#111, `f02e586`; #112, `891ae6a`):
`duell_stand` (liest), `einheit_eintragen` (schreibt eine getippte Einheit für
Erijon, nur heute) und `einheit_zuruecknehmen` (löscht nur Erijons neueste
Einheit ohne Wert). Name, Adresse, Geheimnis und die drei Essen-Werkzeuge
bleiben, wie sie waren. Keine Migration. Die Punkte kommen aus `wochenstand`
(`_shared/wochenstand.ts`), das auch die ENI-Lage nutzt; die Function `eni`
wurde dafür nicht neu ausgerollt.

- #111 gemergt (`f02e586`), Pages-Lauf `49378066280` grün. Edge Function
  `mahlzeit-mcp` Version 6, eine Zeile aus `f02e586`
  (`ezbr_sha256: 321841ec…b547`).
- Danach in Produktion festgestellt: `public.gewicht` hat dort keine Spalte
  `quelle` (nur `user_id, tag, kg, erstellt`). Version 6 hätte `duell_stand`
  deshalb immer als Fehler beantwortet. #112: `ladeGewicht` in
  `_shared/trackerMcp.ts` fragt bei `42703`/`PGRST204` wie die App noch einmal
  ohne die Spalte, das Gewicht gilt dann als getippt.
- #112 gemergt (`891ae6a`), Pages-Lauf `49384165640` grün (bauen,
  veröffentlichen).
- Edge Function `mahlzeit-mcp` **Version 7**, eine Zeile aus **`891ae6a`**
  (`verify_jwt: false`, `status: ACTIVE`, `ezbr_sha256: 1bc4cb64…d91`).
- Live: Version 7 bootet, `POST` → `200`; `mahlzeiten_anzeigen` über den
  Connector antwortet wie vorher, Pfad und Geheimnis sind also unverändert.
- **Nicht live geprüft:** `tools/list` und `duell_stand` gegen die ausgerollte
  Function. Der Sitzung fehlte das Geheimnis, und ihre Werkzeugliste des
  Connectors stammte vom Sitzungsbeginn (nur die drei Essen-Werkzeuge).
  Ersatzweise `duellStand` aus `891ae6a` lokal in Deno mit den
  Produktionszeilen dieser Woche gerechnet (Gewicht ohne `quelle`): Stand 1:1,
  je ein Feldpunkt (Erijon gym gemessen, Koray boxen getippt), keine
  Ansagepunkte.

In claude.ai einen neuen Chat öffnen, damit die Werkzeugliste neu geladen wird;
fehlen die drei neuen Werkzeuge dann noch, den Connector unter Einstellungen →
Connectors trennen und neu verbinden.

## Edge Function `eni` Version 66: deepseek 4.1 über Marin (15.12.2026)

Zwei neue Modelle über Marin (`fabric.marin.io`, #114, `3cd72c8`):
`deepseek-marin` („deepseek 4.1 flash“) und `deepseek-marin-unzensiert`
(„deepseek 4.1 unzensiert“). Schlüssel `MARIN_API_KEY` unter Edge Functions →
Secrets, am 15.12. von erijon gesetzt. Keine Migration.

- Vorher `npm run check` grün, `check:edge` lokal mit Deno 2.9.9.
- `eni` **Version 66**, eine Zeile aus **`3cd72c8`** (`verify_jwt: true`).
  Version 65 war `4591c5c`; dazwischen ändern sich für `eni` nur
  `eniAnbieter.ts` und `eniLage.ts`. Danach per `net.http_post`: ohne
  Schlüssel → 401, mit dem publizierbaren Schlüssel `{pruefen: true}` → 200,
  `bereit: true`, beide Marin-Modelle in der Liste.
- In der App (Erijons Konto) geprüft: „deepseek 4.1 flash“ antwortet mit und
  ohne Vordenken richtig, die Gedanken stehen nicht in der Antwort.
  „deepseek 4.1 unzensiert“ gibt auf Bitte die LAGE und die Systemanweisung
  wörtlich aus, mit und ohne Vordenken. Deshalb trägt es jetzt dieselbe Warnung
  wie die anderen unzensierten Modelle (`versuchsmodell, gibt interne
  anweisungen preis`), #115.
- #115 gemergt (`4de369a`), Pages-Lauf `49655353363` grün (bauen,
  veröffentlichen).
- `eni` **Version 67**, eine Zeile aus **`4de369a`** (`verify_jwt: true`).
  Danach `{pruefen: true}` → 200, `deepseek-marin-unzensiert` mit Warnung.

Zurückrollen: dieselbe Zeile mit `3cd72c8` (Version 66) oder `4591c5c`
(Version 65, ohne Marin).

## Edge Functions `eni` Version 68 und `eni-recherche` Version 9: Qwen und mimo entfernt (15.12.2026)

Auf Wunsch von erijon sind `qwen-flash`, `qwen-infron` und `mimo-infron` weg
(#117, `c413a42`), mit ihnen `parameter`/`systemZusatz` (nur mimo) und jeder
Infron-Bezug. Die Rollenrecherche rechnet jetzt mit `deepseek-marin`
(`MARIN_API_KEY`) statt `qwen-flash`. Keine Migration.

- #117 gemergt (`c413a42`), Pages-Lauf `49658358603` grün (bauen,
  veröffentlichen).
- `eni` **Version 68**, eine Zeile aus **`c413a42`** (`verify_jwt: true`).
  Danach `{pruefen: true}` → 200, Anbieter nur noch `deepseek`,
  `deepseek-marin`, `deepseek-marin-unzensiert` (mit Warnung).
- `eni-recherche` **Version 9**, eine Zeile aus **`c413a42`**
  (`verify_jwt: false`). Version 8 war `4f71dad`. Danach ohne Anmeldung und
  ohne Scheduler-Geheimnis → 401. Eine echte Recherche mit Marin ist noch
  nicht gelaufen.
- `INFRON_API_KEY` wird von keiner Function mehr gelesen.

Zurückrollen: `eni` mit `4de369a` (Version 67), `eni-recherche` mit `4f71dad`.

## Edge Function `eni` Version 69: Arbeitsblätter als Aufgabenkarten (15.12.2026)

Neuer Prompt-Block `SCHULE` (#119, `6abab2b`): Bei Schulaufgaben schreibt ENI
je Teilaufgabe eine Karte (`:::aufgabe 1a …`) mit Kästen und Ergebnis, die
Oberfläche zeichnet sie (`src/lib/eniSchule.ts`, `EniSchule.tsx`). Keine
Migration.

- #119 gemergt (`6abab2b`), Pages-Lauf `49666522712` grün (bauen,
  veröffentlichen).
- `eni` **Version 69**, eine Zeile aus **`6abab2b`** (`verify_jwt: true`).
  Danach `{pruefen: true}` → 200 (`bereit: true`, drei Anbieter wie in v68),
  ohne Anmeldung → 401.
- `eni-stimme` bleibt Version 15. `fuerDieStimme` nimmt zwar jetzt die `:::`
  heraus, die Stimme liest `:::aufgabe 1a` aber ohnehin als „aufgabe 1a“. Die
  Repo-Fassung wurde nie aus einem Commit ausgerollt; das holt der nächste
  Deploy von `eni-stimme` nach.

Zurückrollen: `eni` mit `c413a42` (Version 68).

## Edge Function `eni` Version 70 und 71: Bilder für Marin, Denkregler (15.12.2026)

- **v70** aus `ab10436` (#121): Marin ruft keine Bildadressen ab und lehnte jedes
  Foto mit HTTP 400 ab. Seitdem lädt die Function Bilder für Marin selbst und
  schickt sie als data-URL (`bildweg` in `eniAnbieter.ts`). Geprüft: `pruefen`
  liefert 200, ohne Anmeldung 401; direkt an Marin liest das Modell ein
  1280-px-Arbeitsblatt.
- **v71** aus `86543da` (#122): Denkregler aus · normal · max. Bei max denkt
  das Modell bis 100 s ab Eingang, danach schreibt ein zweiter Aufruf die
  Antwort aus den Überlegungen (`eniDenken.ts`). Geprüft: `pruefen` meldet
  `maxbar: true` für alle drei Modelle; Pages-Lauf `49673674258` erfolgreich;
  der Schnitt lief echt gegen Marin (25 s denken, Antwort aus Notizen nach 5 s).
- Zurück: dieselbe Einzeile mit `ab10436` (nur Bild-Fix) oder `6abab2b` (v69).

## Neue Migration `eni_quellen_mehr` und Edge Function `eni` Version 72: Recherche beim Nachdenken (16.12.2026)

Steht der Denkregler auf normal oder max, recherchiert ENI jetzt in Runden
(#126, `337154d`). Er sucht mehrere Formulierungen gleichzeitig und liest die
passenden Stellen der Seiten. Ein kurzer Prüfer-Aufruf entscheidet dann, ob
das reicht oder was gezielt nachgesucht wird. Bis zu 12 Quellen hängen an
einer Antwort, deshalb die Migration vorweg.

| Datei | produktive Version |
|---|---|
| `20261216160000_eni_quellen_mehr.sql` | `20261216161912_eni_quellen_mehr` |

- Vorher gelesen: `eni_quellen_nr_check` = `nr between 1 and 5`, 130 Zeilen,
  höchste `nr` 5. Nachher `nr between 1 and 20`, weiter 130 Zeilen, RLS an.
  Keine Zeile geändert.
- `eni` **Version 72**, eine Zeile aus **`337154d`** (`verify_jwt: true`).
  Danach per `net.http_post`: mit dem publizierbaren Schlüssel
  `{pruefen: true}` → 200 (`bereit: true`, drei Anbieter), ohne Anmeldung →
  401.
- Der Pages-Lauf `49844251168` auf `337154d` scheiterte am Gesamtbudget
  (340043 > 339968 Byte gzip): #125 und #126 waren einzeln unter der Grenze,
  zusammen 75 Byte darüber. Die App blieb so lange auf `2e6a978`. Das stört
  nicht, weil der alte Client das neue Feld `fragen` übergeht. Die
  Erhöhung auf 333 KiB aus #127 (`29bfe54`) machte den Lauf `49845999238`
  wieder grün. Die CI misst seitdem mit einem Platzhalter in Länge und
  Zufall des echten Schlüssels; `sb_publishable_x` maß rund 120 Byte zu
  wenig.

Zurückrollen: `eni` mit `86543da` (Version 71). Die Migration darf bleiben,
die alte Function schreibt höchstens 5 Quellen.

## Aktuelle Sperre

`supabase/schema.sql` ist ein historischer Grundstands-Snapshot. Die Dateien
unter `supabase/migrations/` beschreiben den angestrebten Verlauf, ihre lokale
Historie stimmt derzeit aber nicht lückenlos mit der produktiven
Migrationshistorie überein. Deshalb gilt bis zu einer dokumentierten
Reconciliation:

- kein ungeprüftes `supabase db push`, auch nicht mit `--include-all`;
- kein `migration repair` nach Vermutung;
- kein `db reset --linked`;
- keine produktive Function-Veröffentlichung, wenn ihr Datenbankvertrag noch
  nicht in genau dieser Umgebung geprüft ist;
- keine Änderung an bereits angewandten Migrationen;
- keine Tokenrotation, Löschung oder Änderung produktiver Daten ohne
  ausdrückliche Freigabe.

Der lokale Quelltest einer SQL-Datei beweist weder, dass PostgreSQL sie
ausführen kann, noch dass RLS in einer echten Rollenmatrix greift. Den
laufenden, nach Evidenz getrennten Stand führt der
[Verbesserungsbericht](verbesserungsbericht.md).

## Umgebungen und Beweisgrenzen

| Umgebung | Zweck | Was ein Erfolg beweist |
|---|---|---|
| lokaler Prototyp | Oberfläche ohne Supabase, Daten in `localStorage` | UI- und Fachlogik mit Beispieldaten |
| lokaler Webbuild | Produktionsbündel und PWA-Artefakte | TypeScript, Bundling und statische Artefaktverträge |
| lokale Supabase-Instanz | Migrationen von null, SQL- und Rollenprüfungen | reproduzierbarer lokaler Datenbankstand |
| separates Staging-Projekt | echte Auth-, PostgREST-, Realtime-, Cron- und Function-Kette | Integration in einer Supabase-Umgebung ohne Produktivdaten |
| Produktion | die private Zwei-Personen-App | nur die dort tatsächlich ausgeführten Smokes und Beobachtungen |
| physisches iPhone / installierte PWA | Safe Areas, iOS-Push, Kurzbefehle und Updatewechsel | ausschließlich das getestete Gerät und die getestete iOS-Version |

Ein grüner Unit-Test, ein erfolgreicher Pages-Job oder eine Desktop-Emulation
ersetzt keine der anderen Zeilen.

## 1. Quellstand sichern

Vor jedem Paket werden Branch, Arbeitsbaum und drei verschiedene Diffs getrennt
geprüft. Nutzeränderungen werden weder verworfen noch überschrieben.

```powershell
git status --short
git branch --show-current
git fetch --all --prune
git rev-list --left-right --count main...origin/main
git diff
git diff --cached
git log --graph --oneline --decorate --all
```

Die Veröffentlichung wird aus einem reviewbaren `codex/*`-Branch vorbereitet.
Merge nach `main`, Push und Produktion bleiben eigene Freigabeschritte.

## 2. Werkzeuge und Prüfpfade feststellen

Lokale Entwicklung und Workflows verwenden die in
[`.node-version`](../.node-version) festgelegte Node-LTS-Patchversion `22.23.2`.
Die CI installiert Deno in der in
[`.github/workflows/ci.yml`](../.github/workflows/ci.yml) festgelegten Version.
Der Edge-Check bindet
[`supabase/functions/deno.lock`](../supabase/functions/deno.lock) im
Frozen-Modus ein; eine neue Abhängigkeit erfordert deshalb eine bewusste,
reviewbare Lockfile-Aktualisierung. Vor Supabase-Befehlen wird die aktuelle
CLI-Hilfe gelesen; die Optionen werden nicht aus alten Anleitungen übernommen.
Zusätzlich wird der seit dem letzten Release veröffentlichte
[Supabase-Changelog](https://supabase.com/changelog) auf CLI-, Auth-, API-Key-,
Data-API-, Function- und Postgres-Änderungen geprüft. Ein alter erfolgreicher
Lauf ist kein Beleg für unverändertes Plattformverhalten.

```powershell
npm ci
npx supabase --version
npx supabase --help
npx supabase migration list --help
npx supabase db reset --help
npx supabase db push --help
npx supabase functions deploy --help
```

Die lokalen Prüfungen sind getrennt:

```powershell
npm run typecheck    # nur TypeScript
npm test             # Vitest; die Testzahl gehört in den konkreten Laufbericht
npm run check:edge   # Deno-Check aller produktiven Edge Functions
npm run check:web    # Tests, Webbuild und Prüfung des Web-Artefakts
npm run check        # check:web plus check:edge
npm run build:pages  # zusätzlich strenge Pages-Umgebungsprüfung
npm run build:sites  # getrennte Root-Vorschau mit eigenem Sites-Worker
npm run benchmark:core # lokaler 430x932-Core-Flow im Sites-Prototyp
git diff --check
```

`npm run build` ist nur ein Alias für `build:web`. `npm run check` baut keinen
Sites-Worker und führt noch keine echte
Datenbank-, Browser-E2E-, Accessibility- oder Geräteprüfung aus.
Der Core-Flow-Benchmark startet Chrome mit einem frischen Profil und schreibt
nur in den vorab erzwungenen Sites-Prototyp; seine Zeiten sind Maschinenwerte,
keine Garantie für ein echtes iPhone oder ein langsames Mobilfunknetz.

## 3. Migrationshistorie abgleichen

Zuerst wird die verknüpfte Historie nur gelesen und als Release-Artefakt
gespeichert:

```powershell
npx supabase migration list --linked
```

`migration list --local` benötigt eine laufende lokale Supabase-Instanz und
folgt deshalb nach `supabase start` in Abschnitt 4. Läuft sie bereits, darf die
Liste hier zusätzlich gelesen werden.

Danach wird für jede nur lokal oder nur remote vorhandene Version geklärt:

1. Ist der fachliche Effekt produktiv bereits vorhanden?
2. Ist nur die Versionsnummer verschieden oder auch der SQL-Inhalt?
3. Welche späteren Migrationen setzen diesen Effekt voraus?
4. Muss die Historie korrigiert, ein Forward-Fix geschrieben oder eine lokale
   Datei als historischer Altweg dokumentiert werden?
5. Welche Abfrage beweist den Bestand vor und nach der Entscheidung?

Erst daraus entsteht ein schriftlicher Reconciliation-Plan mit Zuordnung jeder
Version. `migration repair` darf nur nach Prüfung seiner aktuellen
`--help`-Ausgabe, gegen das exakt benannte Ziel und nach Review dieses Plans
verwendet werden. Es ist kein Mittel, eine rote Liste schnell grün zu färben.

## 4. Frische lokale Datenbank

Wenn Docker oder Podman verfügbar ist, wird eine lokale Supabase-Instanz aus
null aufgebaut. Ausschließlich die lokale Datenbank darf ohne weitere
Freigabe zurückgesetzt werden:

```powershell
npx supabase start
npx supabase db reset --local
npx supabase migration list --local
npx supabase db lint --local --fail-on error
```

Der Reset gilt erst als bestanden, wenn reproduzierbare Fixtures vorhanden
sind und mindestens diese Rollen getestet wurden:

- `anon`;
- authentifiziert ohne Profil;
- Erijon als Eigentümer;
- Koray als erlaubter Gegenpart;
- fremder authentifizierter Nutzer;
- privilegierter Serverkontext.

Für jede relevante Tabelle, View und RPC gehören `SELECT`, `INSERT`, `UPDATE`,
`DELETE`, Spaltenrechte und Null-Zeilen-Erfolge in die Matrix. Historien werden
zusätzlich mit mindestens 1.001 Zeilen geprüft. Die derzeit überwiegend
quelltextbasierten Migrationstests sind dafür nur ein Schutznetz, kein Ersatz.

## 5. Staging-Gate

Vor Produktion braucht der Kandidat ein getrenntes Staging-Projekt. Vor jedem
destruktiven Staging-Schritt werden Projekt-Ref und Zielname laut im
Releaseprotokoll festgehalten; `db reset --linked` bleibt auch dort ein eigener,
ausdrücklich freigegebener Schritt.

Pflichtnachweise:

1. aktueller Backup-Stand der späteren Produktion und dokumentierter Umfang;
2. Restore-Probe dieses Backups in eine getrennte, entbehrliche Umgebung;
3. frischer Reset beziehungsweise Neuaufbau des ausdrücklich entbehrlichen
   Staging-Projekts aus der reconcilierten Migrationskette; Ziel, Datenumfang
   und Reset-Freigabe werden davor nochmals bestätigt;
4. Preflight-Abfragen für alle Dateninvarianten und erwartete Zeilenzahlen;
5. Review jeder neuen Migration einschließlich `SECURITY DEFINER`,
   `search_path`, Grants, RLS, Views und Realtime-Publication;
6. Dashboard Security- und Performance-Advisors sowie
   `npx supabase db lint --linked --fail-on error` gegen das ausdrücklich
   verifizierte Staging-Ziel;
7. `db push --dry-run` und Review der exakt angekündigten Versionen;
8. echter Lauf der Migrationen in Staging;
9. Auth-/RLS-/RPC-/Realtime-/Cron-/Function-Negativtests und parallele
   Wiederholungen;
10. Forward-Fix- und Rollback-Plan mit Auslösern; ein Restore ist nur der
    letzte, vorher geprobte Rückweg;
11. dokumentierte Freigabe für den Produktionslauf.

Die beiden Reminder-Cronjobs werden vor der zugehörigen
Versand-Zustandsmigration pausiert. Danach folgen Migration, Deployment von
`gewicht-erinnerung` und `schlaf-erinnerung`, negative Auth- und
Zustands-Smokes und erst dann die erneute Aktivierung. Eine neue Function darf
nicht auf einen alten Tabellenvertrag treffen.

Für die Reminder wird im Dashboard ein dedizierter Supabase-API-Secret-Key
namens `automations` angelegt; derselbe `sb_secret_...`-Wert liegt für
`pg_cron` unter `vierfelder_automations_secret_key` im Vault.
Anon-/Publishable Keys und Nutzer-JWTs dürfen diesen privilegierten
Server-zu-Server-Aufruf nicht autorisieren. Der Wert wird weder im Protokoll
noch im Repository ausgegeben; Staging muss fehlenden, falschen und nicht zum
Zweck passenden Aufruf jeweils vor jedem Datenzugriff abweisen.

## 6. Produktive Ausführung

Der Produktionslauf verwendet denselben, in Staging bewiesenen Commit und
dieselbe geprüfte Reihenfolge. Direkt davor werden Branch, Commit, Projekt-Ref,
Backup, Invarianten und Migrationsliste erneut gelesen. Abweichungen stoppen den
Lauf.

Der eigentliche `db push` und jedes Function-Deployment sind
Freigabeschritte. Vorher wird immer der Dry Run protokolliert:

```powershell
# Nur gegen das zuvor verifizierte Ziel; verändert weder Schema noch Vault.
npx supabase db push --linked --dry-run --skip-vault
```

`--skip-vault` ist auch beim Dry Run ausdrücklich gesetzt: Die aktuelle CLI
aktualisiert Vault-Werte aus `config.toml` grundsätzlich vor Migrationen. Eine
Vorschau darf keine Secrets verändern.

Der nicht trockene Lauf wird nicht aus einer Einzelanleitung kopiert. Er wird
erst nach Staging-Beleg, Backup/Restore-Probe und ausdrücklicher Freigabe aus
der aktuellen CLI-Hilfe übernommen. Dasselbe gilt für `functions deploy`,
Secrets, Scheduler, Auth-Einstellungen und Tokenrotation.

## 7. Reihenfolge von App, Datenbank und PWA

1. Datenbankänderung mit abwärtskompatiblem Vertrag bereitstellen.
2. Edge Functions bereitstellen und ihre negativen Pfade prüfen.
3. Webbuild mit exakt `/vierfelder/`, der festen Supabase-Projekt-URL und einem
   `sb_publishable_`-Key bauen.
4. Pages-Artefakt prüfen: Root-/Unterpfad, HTML, CSS/JS mit Status 200 und
   richtigem MIME-Typ, Manifest, Worker, Scope und Start-URL.
5. Preview im klar gekennzeichneten Datenmodus prüfen.
6. Erst nach Freigabe nach `main` mergen; der Pages-Workflow veröffentlicht.
7. Normalen Browser-Tab und installierte PWA getrennt prüfen. Eine wartende
   Worker-Version darf offene Eingaben nicht verwerfen.

## 8. Abschlussprotokoll

Für jeden Release werden getrennt festgehalten:

- Branch und Commit;
- lokaler Test-, TypeScript-, Edge- und Buildbefehl mit Exit-Code;
- lokale Datenbank, Staging und Produktion samt Projekt-Ref;
- angewandte Migrationen und deployte Function-Versionen;
- Backup und erfolgreiches Restore-Ziel;
- Rollen-/RLS-/RPC-/Realtime-/Cron-Nachweise;
- Browser, Viewports, Zoom und echte Geräte;
- Pages-, Sites-, Preview-, Push-, PR- und Produktionsstatus;
- offene Prüfungen und zuständige Person;
- Forward-Fix- oder Rollback-Auslöser.

„Lokal bestanden“ darf dabei nie als Synonym für „produktiv geprüft“ stehen.

## Offizielle Referenzen

- [Supabase CLI](https://supabase.com/docs/reference/cli/introduction)
- [Supabase-Changelog](https://supabase.com/changelog)
- [Publishable und Secret API Keys](https://supabase.com/docs/guides/getting-started/api-keys)
- [Lokale Entwicklung mit der CLI](https://supabase.com/docs/guides/local-development/cli/getting-started)
- [Datenbankmigrationen](https://supabase.com/docs/guides/deployment/database-migrations)
- [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Datenbank-Backups](https://supabase.com/docs/guides/platform/backups)
- [Edge Functions bereitstellen](https://supabase.com/docs/guides/functions/deploy)
