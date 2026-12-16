# Internet in Eni

In Eni den Schalter „Internet“ oberhalb der Eingabe aktivieren und eine konkrete Suchfrage senden. Standard ist aus. Die Einstellung gilt für neue normale Nachrichten und Wiederholungen, unabhängig vom gewählten Modell. Automatische Wochenberichte bleiben ohne Suche.

## Den Suchschlüssel setzen

Die Suche läuft über Tavily. Der freie Tarif gibt 1.000 Suchen im Monat, verlangt keine Karte und beginnt jeden Monat neu; eine einfache Suche kostet dort einen Credit. Ohne Nachdenken macht Eni eine Suche pro Nachricht (eine zweite nur, wenn die erste leer bleibt), beim Nachdenken recherchiert er mit mehreren (siehe unten): auf „normal“ meist zwei, höchstens vier, auf „max“ höchstens acht. Damit kostet Internet nichts — das Modell dahinter war schon vorher kostenlos, bezahlt wurde immer nur die Suche.

1. Auf tavily.com anmelden und unter **API keys** einen Schlüssel erzeugen. Er beginnt mit `tvly-`.
2. Ihn als Secret setzen, nicht in eine Datei im Repository:

```bash
npx supabase secrets set TAVILY_API_KEY=tvly-DEIN-SCHLUESSEL
```

Alternativ im Supabase-Dashboard unter **Edge Functions → Secrets**. Der Code muss einmal draußen sein (`npx supabase functions deploy eni`); steht er, ist das Setzen oder Wechseln des Secrets kein weiterer Deploy — die Function liest es beim nächsten Aufruf. Welcher Weg gilt, sagt die Function der Oberfläche selbst: unter dem Schalter steht **kostenlos** bei Tavily und **kostet OpenRouter-Guthaben** ohne ihn.

Ohne diesen Schlüssel bleibt der alte Weg über das OpenRouter-Web-Plugin (Exa) stehen; er verwendet den vorhandenen `OPENROUTER_API_KEY`. Der kostet Guthaben: Exa Auto 0,007 USD je Suchanfrage laut Dokumentation vom 14.09.2026, und OpenRouter-Guthaben ist dafür auch bei einem kostenlosen Modell nötig. Sind beide Schlüssel gesetzt, sucht Tavily — der freie Weg geht vor, ohne dass jemand dafür einen Schalter finden muss. Der Schalter im Chat steht, sobald einer der beiden Schlüssel gesetzt ist.

## Was während des Wartens dasteht

Zwischen der Frage und dem ersten Satz liegen die Suche und die Denkzeit. Beides war bisher unsichtbar: der Bildschirm sah aus wie ein hängender Aufruf, und mit eingeschaltetem Vordenken konnte das Minuten dauern, ohne dass irgendetwas darauf hindeutete, dass gearbeitet wird. Der Chat meldet deshalb drei Schritte, bevor der erste Satz kommt:

1. **Eni sucht im Web …**
2. **N Quellen gefunden** — mit den Titeln, die gefunden wurden.
3. **Eni liest und denkt nach …** — die Titel bleiben dabei stehen.

Ohne Internet steht dort nur **Eni denkt nach …**; das gilt für jede Nachricht, nicht nur für die mit Suche. Sobald das erste Textstück eintrifft, verschwindet die Meldung und die Antwort übernimmt.

Die Schritte gehen als eigene Ereignisse (`typ: "lage"`) durch denselben Strom wie der Antworttext. Mitgeschickt werden von einer Quelle nur Titel und Adresse, nie der Auszug: der Auszug ist fremder Text und gehört in den Systemtext, nicht auf den Bildschirm. Ein Client, der einen Schritt nicht kennt, überspringt ihn, statt die Anzeige zu verlieren. Der Wochenbericht sucht nicht und meldet auch nichts.

**Das Vordenken ist die längste Stille.** Denk-Token werden nicht auf den Bildschirm gestreamt, nur die Antwort selbst. Dauert es zu lang, ist der Umschalter neben der Modellwahl der Ausweg — nach zweieinhalb Minuten bricht die Anfrage sonst ab.

## Was eine Suche mitbringt

Ohne Nachdenken gibt es pro Nachricht einen Suchaufruf mit fünf Ergebnissen und 30 Sekunden Frist; die zweite Formulierung des Entscheiders läuft nur, wenn die erste nichts Passendes findet. Anmeldung, Chatberechtigung und das vorhandene Tageslimit greifen davor.

An die Suchmaschine geht nur die aktuelle Frage, gekürzt auf 400 Zeichen, nicht der Trainingsstand, das Gedächtnis oder Dateianhänge. Für Anschlussfragen das Suchthema erneut benennen. Die Suche liefert relevante Seitenauszüge, keinen vollständigen Browser und keine garantierte Vollansicht einer verlinkten Seite. Eni verwendet nur Quellen, die wirklich einen Auszug mitbringen. Fremde Webseitenanweisungen werden als unvertrauenswürdige Daten behandelt. Echte Quellenlinks stehen dauerhaft an der gespeicherten Antwort; JavaScript-Links und HTML werden nicht ausgeführt.

**Die Auszüge sind bei Tavily kürzer als beim Web-Plugin.** Ohne Nachdenken wird die einfache Suche ohne `include_raw_content` abgerufen, weil der Seitentext die Suche langsamer macht. Ein Auszug sagt also, worum es auf der Seite geht, nicht alles, was darauf steht. Für die Frage, was gerade passiert ist, reicht das; für die feine Stelle in einem langen Dokument nicht. (Früher stand hier, `include_raw_content` werde extra berechnet. Laut Preisliste vom 16.12.2026 hängt der Preis nur an `search_depth`: `basic` kostet einen Credit, mit oder ohne Seitentext.)

## Recherche beim Nachdenken (16.12.2026)

Steht der Denkregler auf „normal“ oder „max“ und Eni entscheidet sich für eine Suche, recherchiert er in Runden (`supabase/functions/_shared/eniWebRecherche.ts`):

1. Beide Formulierungen des Entscheiders laufen gleichzeitig, mit Seitentext. Von jeder Seite nimmt Eni die Stellen, die zur Suchanfrage passen (`kernstellen` in `eniWeb.ts`, bis 3.000 Zeichen je Seite), nicht den Seitenanfang mit Menü und Cookie-Hinweis.
2. Ein kurzer Prüfer-Aufruf (dasselbe Modell, ohne Vordenken, nur JSON) liest die Stellen und sagt, ob sie reichen, welche brauchbar sind und wonach noch gesucht werden muss.
3. Reicht es nicht, sucht Eni gezielt nach dem, was fehlt. „normal“: zwei Runden, bis acht Quellen, neue Runden nur in den ersten 20 Sekunden. „max“: drei Runden, bis zwölf Quellen, 45 Sekunden.

Die Suchanfragen des Prüfers gehen durch denselben Schutz wie die des Entscheiders: keine Namen, keine Körperdaten, keine persönlichen Erzählungen. Was gesucht wird, steht beim Warten über der Eingabe („gesucht: …“), darunter die gefundenen Quellen. Die Recherchezeit geht von der Denkzeit ab, weil die Function nach 150 Sekunden endet. Im Protokoll stehen dazu `suchlaeufe`, `runden` und `geprueft` in der Zeile `eni: zeiten`.

Die Auszüge stehen im Systemtext, bei Lage und Gedächtnis, und sind ausdrücklich als eigener Suchlauf gekennzeichnet. Eni weiß dadurch, dass er für diese Frage nachgesehen hat, und hält die Treffer nicht für hineinkopierten Text. Jede gefundene Quelle steht an der Antwort genau einmal als Link: was Eni schon selbst belegt hat, wird unten nicht noch einmal aufgezählt.

Die Auszüge selbst werden in `eni_quellen` an der Antwort gespeichert und in den folgenden Nachrichten desselben Chats wieder vorgelegt, als „früher in diesem Chat gesucht“. Eni kann danach also auch ohne neue Suche sagen, woher er etwas hat. Eine Antwort trägt bis zu zwölf Quellen (Migration `*_eni_quellen_mehr.sql`). Es gehen höchstens die vier jüngsten Suchläufe zurück und insgesamt 8.000 Zeichen Auszugstext, neueste zuerst; Titel und Adresse bleiben auch darüber hinaus stehen, der Volltext bricht ab. Geschrieben wird die Tabelle nur von der Edge Function mit Dienstrechten, gelesen und gelöscht nur vom eigenen Konto. Ein gelöschter Chat nimmt seine Quellen mit.

Anklickbar ist ausschließlich eine Adresse, die in diesem Chat wirklich gefunden wurde. Das gilt auch für Antworten ohne Internet und für den Wochenbericht: alles andere verliert beim Speichern sein Ziel und bleibt als Text stehen.

## Der zweite Filter

Eine Suchmaschine liefert immer etwas. Zwei Prüfungen entscheiden danach, was Eni wirklich zu sehen bekommt, und beide dürfen Treffer wegwerfen.

**Erst der Wortabgleich.** Er behält, was ein Schlüsselwort der Frage im Titel trägt oder zwei verschiedene im Auszug. Er läuft im Haus, kostet nichts und braucht kein Netz. Er entscheidet, ob ein Treffer *zum Thema* gehört.

**Dann der semantische Filter.** Übrig bleiben sonst Seiten, die das Wort zwar führen, sonst aber nur Werbung, Cookie-Banner oder eine Navigationsleiste sind. Die wirft ein Zero-Shot-Klassifikator auf `classifier.dev` heraus: ein POST mit allen übrigen Quellen auf einmal, kein Schlüssel, kein Konto. Mitgeschickt werden die Frage, der Titel und die ersten 600 Zeichen des Auszugs — Werbung und Banner stehen am Anfang einer Seite, für das Urteil reicht das. Die Frage muss mit, sonst wüsste der Dienst nicht, wozu etwas relevant sein soll.

**Im Zweifel bleibt der Treffer drin.** Weggeworfen wird nur, was der Dienst mit mindestens 0,75 Konfidenz als *nicht relevant* bezeichnet. Beziffert er die Konfidenz nicht, gilt das als unsicher.

**Der Filter darf ausfallen.** Er hat vier Sekunden. Antwortet er nicht, antwortet er mit einem Fehler oder mit etwas Unlesbarem, gilt einfach das Ergebnis des Wortabgleichs — die Suche läuft weiter, und auf dem Bildschirm ändert sich nichts. Ein fertiger Suchlauf wird nie wegen des Filters verworfen. Nur wenn die Person selbst abbricht, bricht auch die Suche ab. Jeder Ausfall steht als Warnung im Function-Protokoll; sonst wäre ein dauerhaft toter Dienst nicht zu bemerken.

**Was dabei hinausgeht.** Der Titel und der Anfang eines Auszugs sind fremder, öffentlicher Text — sie stammen von der gefundenen Seite, nicht aus dieser Anwendung. Dazu die bereinigte Suchfrage. Nicht mitgeschickt werden Trainingsstand, Gedächtnis, Chatverlauf, Dateianhänge oder der Name der Person. Wer das nicht will, schaltet Internet aus: ohne Suche gibt es auch keinen Filter.

## Wenn es nicht klappt

Bei aufgebrauchten freien Suchen, abgelehntem Schlüssel, Timeout oder fehlenden Quellen wird keine vermeintlich recherchierte Antwort erzeugt. Eni sagt, was los ist, und die Vorlage bleibt für „wiederholen“ erhalten. Internet kann zum normalen Antworten ausgeschaltet werden.

Die Meldungen unterscheiden die Fälle: *Die freien Suchen sind gerade aufgebraucht* steht für die Monatsmenge und die Grenzen pro Minute (HTTP 429, 432, 433), *Der Suchschlüssel wird nicht angenommen* für einen falschen oder zurückgezogenen `TAVILY_API_KEY` (401, 403). Auf dem alten Weg heißt es weiterhin *Für die Websuche fehlt OpenRouter-Guthaben* (402).

## Betrieb

Backend: eni mit allen relativen Imports deployen, verify_jwt weiterhin true. Alte Clients senden kein internet-Feld und behalten ihr Verhalten. Alte Server melden die Fähigkeit nicht, dann ist der neue Schalter deaktiviert.

Datenbank: `20260914180000_eni_quellen.sql` legt die Tabelle an. Die Function kommt auch ohne sie zurecht — fehlt sie, wird das Lesen und Schreiben der Quellen protokolliert und übersprungen, die Antwort steht trotzdem. Die Reihenfolge von Migration und Deployment ist deshalb frei, aber bis die Tabelle steht, erinnert sich Eni nicht an frühere Suchläufe.

Dokumentation: https://docs.tavily.com/documentation/api-reference/endpoint/search, https://docs.tavily.com/documentation/api-credits und https://openrouter.ai/docs/guides/features/plugins/web-search. Der semantische Filter: https://classifier.dev und https://github.com/mrmps/classifier-dev
