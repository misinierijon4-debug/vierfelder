# ENI: die Modellverbindung einrichten

Alles ist gebaut. Es fehlt genau eine Sache, und die machst du selbst: den
API-Schlüssel setzen. **Einer reicht.** Setzt du mehrere, kannst du in der App
oben im Kopf umschalten, mit wem du gerade redest.

**Schick den Schlüssel niemandem.** Nicht in einen Chat, nicht in eine Datei im
Repository, nicht in eine `.env`, die committet wird. Er gehört an genau eine
Stelle: in die Secrets deines Supabase-Projekts. Von dort liest ihn nur die Edge
Function, und die läuft auf dem Server. Im Browser-Bundle taucht er nie auf.

## 1. Schlüssel holen

Zwei Anbieter stehen zur Wahl. Du brauchst nicht beide.

**DeepSeek Flash.** Auf platform.deepseek.com anmelden, unter **API keys** einen
neuen Schlüssel erzeugen. Er beginnt mit `sk-`. Du siehst ihn genau einmal.
Kostet Geld, aber wenig: siehe *Was das kostet* weiter unten.

**deepseek 4.1 flash und deepseek 4.1 unzensiert über Marin.** Beide laufen
über denselben Marin-Schlüssel (`MARIN_API_KEY`), einen zweiten brauchst du
nicht. Die unzensierte Fassung trägt im Menü die Warnung *versuchsmodell, gibt
interne anweisungen preis*: am 15.12.2026 gab sie auf Bitte die LAGE und die
Systemanweisung wörtlich aus. Die Rollenrecherche rechnet ebenfalls mit
`deepseek 4.1 flash` und braucht deshalb denselben Schlüssel.

Qwen 3.8 Flash, Qwen 3.8 unzensiert und mimo 2.6 unzensiert über Infron sind
seit dem 15.12.2026 entfernt; `INFRON_API_KEY` wird nicht mehr gelesen.
`ling 3.0` über OpenRouter gibt es schon länger nicht mehr.

Ob und wie lange es erst nachdenkt, ist kein zweiter Eintrag, sondern ein Regler
neben der Modellwahl — siehe *Vordenken* weiter unten. Der gilt für alle Modelle.

## 2. Schlüssel setzen

### Im Dashboard

1. [Secrets im Vierfelder-Projekt öffnen](https://supabase.com/dashboard/project/ogxwazageufvalkocywh/functions/secrets).
2. Als **Name** `MARIN_API_KEY` (oder `DEEPSEEK_API_KEY`) und als **Value**
   deinen Schlüssel eintragen.
3. **Save** drücken und ENI neu öffnen (gegebenenfalls die App neu laden).

Beim Setzen oder Wechseln eines Secrets ist kein neuer Deploy nötig. Die
Oberfläche liest die Auswahl vom Server; ohne gesetzten Schlüssel erscheint das
Modell nicht.

Quelle: [Supabase Secrets](https://supabase.com/docs/guides/functions/secrets).

### Andere Anbieter und CLI

In der Projektwurzel. Das `npx` davor gehört dazu: der Supabase-CLI ist hier
nicht global installiert, sondern wird vom Projekt geholt.

```bash
npx supabase secrets set DEEPSEEK_API_KEY=sk-DEIN-SCHLUESSEL
```

```bash
npx supabase secrets set MARIN_API_KEY=DEIN-MARIN-SCHLUESSEL
```

Alternativ im Supabase-Dashboard unter **Edge Functions → Secrets**.

**Im Menü steht nur der Name, keine Beschreibung darunter.** Es beantwortet die
Frage „wer spricht", und drei Erklärzeilen haben sie lauter beantwortet als
nötig — was ein Modell kann und was es kostet, steht hier in dieser Datei. Die
Namen sind entsprechend kurz: `deepseek`, `deepseek 4.1 flash`,
`deepseek 4.1 unzensiert`.

Jeder Schlüssel steht für sich. ENI zeigt nur die Modelle mit gesetztem
Schlüssel. Bei mehreren erscheint die Liste; die Wahl bleibt auf diesem Gerät
gemerkt. Der Denk-Umschalter steht auch dann da, wenn nur ein Schlüssel gesetzt
ist — bei einem einzigen Modell ist die Stellung die einzige offene Frage.

Ein weiteres Modell dazuzunehmen ist ein Eintrag in
`supabase/functions/_shared/eniAnbieter.ts` plus ein Secret. Alle Gegenstellen
sprechen dasselbe OpenAI-Chatformat; sie streiten sich nur darüber, wie man das
Vordenken stellt, und genau das steht als Feld in der Zeile — einmal für aus und
einmal für an. Wer nichts anzubieten hat, schreibt `an: null`, und dann steht
der Umschalter für dieses Modell gar nicht erst da.

Optional, wenn dir die Standardgrenze von 60 Vorlagen pro Person und Tag zu hoch
oder zu niedrig ist:

```bash
npx supabase secrets set ENI_TAGESLIMIT=40
```

## 3. Fertig

Mehr ist nicht zu tun. Die Tabellen `eni_chats` und `eni_nachrichten` sind am
10.09.2026 angelegt (Migration `20260910165310_eni_verlauf`), und die Edge
Function `eni` ist ausgerollt und antwortet. Sie meldet nur so lange
`bereit: false`, wie kein Schlüssel gesetzt ist.

Wenn du die Function später änderst:

```bash
npx supabase functions deploy eni
```

## 3a. Bilder und Dateien

Dafür kommen zwei Dinge dazu, und beide gehen in einem Rutsch:

```bash
npx supabase db push && npx supabase functions deploy eni
```

Die Migration `20260910211500_eni_anhaenge` legt die Tabelle `eni_anhaenge` an
und den privaten Bucket `eni-anhaenge` dazu. Der Bucket ist nicht öffentlich:
jedes Bild liegt unter `<konto>/<chat>/`, und die Policy lässt nur das eigene
Konto an diesen Ordner. Angezeigt wird es über eine signierte Adresse, und das
Modell bekommt eine, die nach zehn Minuten abläuft.

Kein weiterer Schlüssel. Alle wählbaren Modelle lesen Bilder selbst.
`deepseek-flash` kann es, seit DeepSeek im
August 2026 die Bildeingabe in Flash gezogen hat; der alte Sondername
`deepseek-v4-flash-vision-exp` ist zurückgezogen. Ein Bild kostet höchstens 384
Token, unabhängig davon, wie groß es ankommt.

Marin (`deepseek 4.1 flash`, auch unzensiert) ruft keine Adressen ab: auf eine
signierte Adresse antwortet es mit HTTP 400 („remote image URLs are not
fetched“). Für diese Modelle lädt die Function das Bild selbst aus dem Bucket
und schickt es als base64 mit. Welcher Weg gilt, steht je Modell im Feld
`bildweg` in `supabase/functions/_shared/eniAnbieter.ts`.

Was geht: JPEG, PNG, WebP, GIF und HEIC vom Telefon, dazu Textdateien wie `.md`,
`.csv`, `.txt`, `.json` und Quelltext. Bilder werden vor dem Hochladen auf 1280
Pixel gerechnet, was nebenbei die EXIF-Daten wegwirft, also auch den GPS-Punkt.
Aus Textdateien wird auf dem Gerät der Text gelesen und mitgeschickt, nicht die
Datei selbst.

Was nicht geht: PDF. Beide Modelle nehmen nur die Bildformate an, und eine
PDF-Bibliothek im Browser wäre rund ein Achtel des gesamten JavaScript-Budgets
dieser App für eine Sache, die ein Screenshot auch erledigt. Die Oberfläche sagt
das mit genau diesem Satz, statt die Datei stumm abzulehnen.

## 3b. Diktieren

Dafür ist nichts einzurichten und nichts zu bezahlen. Das Mikrofon in ENIs
Eingabe benutzt die Spracherkennung, die im Browser selbst steckt; keines der
Chatmodelle hat eine Transkription, und jede Gegenstelle, die eine hätte, wäre
ein weiterer Schlüssel und ein weiterer Ort, an dem eine Tonaufnahme liegt.

Umsonst heißt nicht auf dem Gerät: Chrome schickt den Ton an Google, Safari an
Apple. Deshalb steht während der Aufnahme eine Zeile unter dem Feld, die genau
das sagt, nach derselben Regel wie die Zeile im Kopf. Aufgenommen und
gespeichert wird nichts; was zurückkommt, ist Text im Eingabefeld, den man vor
dem Vorlegen noch ändern kann.

Beim ersten Tippen holt die App die normale Mikrofonfreigabe des Browsers. Der
Browser beziehungsweise iOS verwaltet diese Berechtigung; ein eigenes
`localStorage`-Häkchen dürfte sie weder erteilen noch nach einem Widerruf
übergehen. Die freigegebene Audiospur wird danach direkt an die Spracherkennung
gegeben. Damit startet ENI keine zweite Berechtigungsrunde. Nach dem Diktat wird
die Spur geschlossen, damit das Mikrofon nicht unbemerkt offen bleibt. Wenn das
Gerät diese neuere Spur-Übergabe noch nicht unterstützt, fällt die App auf die
bisherige Browser-Erkennung zurück.

Firefox hat diese Schnittstelle nicht. Dort ist der Knopf nicht grau, sondern
weg.

## 3c. ENIs Stimme

Zwei Fassungen, wie überall in ENI: eine echte und eine, die einspringt.

### Die echte Stimme (Gemini-API über AI Studio)

Die Sprachausgabe des Browsers klingt blechern, und auf dem iPhone lässt sich
daran nichts ändern: dort sind alle ihre Stimmen lokal und alt. Wer ENI wirklich
zuhören soll, braucht eine neuronale Stimme.

Bewusst die Gemini-API und **nicht** Google Cloud Text-to-Speech, obwohl beide
von Google kommen und dieselben Stimmen haben: für Cloud TTS verlangt Google ein
Rechnungskonto mit Einzahlung, für einen Schlüssel aus AI Studio nicht. Die
Stimme ist dieselbe, der Weg dahin ist kostenlos.

**1. Schlüssel holen.** Auf aistudio.google.com anmelden, **Get API key** →
**Create API key**. Fertig. Keine Karte, keine Einzahlung, kein Projekt in der
Cloud-Konsole.

**2. Schlüssel setzen und ausrollen.**

```bash
npx supabase secrets set GEMINI_API_KEY=DEIN-SCHLUESSEL
```

```bash
npx supabase db push && npx supabase functions deploy eni-stimme
```

Die Migration `20260910224500_eni_stimme` legt den privaten Bucket `eni-stimme`
an. Mehr ist nicht zu tun; die Zeile im Kopf sagt danach, dass ENIs Stimme von
Google kommt.

**3. Eine andere Stimme, wenn dir Charon nicht gefällt.** Geschmack bei einer
Stimme kann kein Code für dich entscheiden, also steht sie in der Umgebung:

```bash
npx supabase secrets set ENI_STIMME=Fenrir
```

Männerstimmen sind unter anderem Charon (Vorgabe, ruhig und tief), Fenrir, Orus,
Puck, Umbriel, Enceladus und Iapetus. Anhören kannst du sie vorher direkt in AI
Studio, ohne irgendetwas umzustellen.

### Vordenken

**Alle Modelle können erst nachdenken, und der Regler gilt für alle.** Er sitzt unter der Modellliste, hinter einer Haarlinie: das sind zwei
Fragen — wer spricht, und nimmt er sich Zeit. Er hat drei Rasten: **aus**,
**normal** und **max**. Steht er nicht auf aus, sagt es die Zeile an der Eingabe
mit (`deepseek · denkt` bzw. `· denkt max`). Die Stellung bleibt beim Wechsel des
Modells stehen und wird auf diesem Gerät gemerkt.

Jede Gegenstelle nennt den Schalter anders:

| Modell | aus | normal | max | Ausgabedeckel normal / max |
| --- | --- | --- | --- | --- |
| `deepseek` | `thinking: {type:'disabled'}` | `thinking: {type:'enabled'}` + `reasoning_effort: 'low'` | dasselbe mit `reasoning_effort: 'max'` | 8000 / 40000 |
| `deepseek 4.1 flash` | `chat_template_kwargs: {thinking:false}` | `chat_template_kwargs: {thinking:true}` | dazu `reasoning_effort: 'max'` | 16000 / 40000 |
| `deepseek 4.1 unzensiert` | `chat_template_kwargs: {thinking:false}` | `chat_template_kwargs: {thinking:true}` | dazu `reasoning_effort: 'max'` | 16000 / 40000 |

**Die Denkzeit hat eine Grenze, und die setzt die Function.** Supabase beendet
sie im Free-Plan nach 150 Sekunden. Gedacht wird deshalb höchstens 45 Sekunden
(normal) bzw. 100 Sekunden (max), gezählt ab Eingang der Anfrage. Hat die Antwort
bis dahin nicht angefangen, schneidet die Function das Denken ab, und ein
zweiter, schneller Aufruf ohne Vordenken schreibt die Antwort aus den bisherigen
Überlegungen (`supabase/functions/_shared/eniDenken.ts`). Dasselbe, wenn das
Denken den Ausgabedeckel aufgebraucht hat. Gemessen am 15.12.2026 an einer
schweren Matheaufgabe: Marin schreibt etwa 250 Denk-Token pro Sekunde; low bis
high lagen alle bei 8 000 bis 15 000 Token, `max` hatte nach 126 Sekunden 32 000
und noch kein Wort Antwort. Bei Marin wirkt `reasoning_effort` also nur auf max.

**Warum bei DeepSeek `low`.** DeepSeek kennt `low`/`high`/`max` mit Vorgabe
`high` und rechnet die Denk-Token als Ausgabe-Token ab. Dort kostet Nachdenken
Geld, also die kleinste Stufe. Genau das steht auch unter dem Umschalter,
sobald DeepSeek gewählt ist. Marin übergeht `thinking: disabled` und denkt
trotzdem vor (gemessen am 15.12.2026); nur `chat_template_kwargs` schaltet dort
verlässlich.

**Die Gedanken siehst du nie.** Bei allen kommen sie in
`reasoning_content` beziehungsweise `reasoning` zurück, nie in `content`. Die
Function sammelt sie nur, um nach dem Schnitt daraus die Antwort schreiben zu
lassen; an den Browser gehen sie nicht.

**Was du merkst, ist die Stille.** Beim Streamen kommt während des Denkens
nichts an. Die Frist je Versuch ist 60 Sekunden ohne Denken, 75 Sekunden bei
normal und 130 Sekunden bei max; auf max steht im Chat „ENI denkt gründlich
nach …“, damit zwei Minuten Stille nicht nach einem Hänger aussehen.

**Wer vorher `ling 3.0` gewählt hatte**, fällt auf dem Gerät auf den ersten
angebotenen Anbieter zurück und wählt dort einfach neu.

## Was das kostet

Nichts. Die Sprachausgabe der Gemini-API läuft im kostenlosen Kontingent, ohne
hinterlegte Zahlungsweise; es gilt eine Anfragegrenze pro Minute und pro Tag,
keine Rechnung. Dazu kommt: **jeder Ton wird genau einmal erzeugt**. Er liegt
danach im Bucket, und dieselbe Antwort noch einmal zu hören fragt die
Gegenstelle gar nicht erst.

Der Client schickt nie Text, sondern nur die ID einer Nachricht. Was gesprochen
wird, liest die Function selbst aus der Datenbank, und nur, wenn die Zeile von
ENI stammt. So kann kein Client in einer Schleife Romane vorlesen lassen.

**Was wirklich knapp werden kann, ist der Speicher, nicht das Kontingent.** Die
Gegenstelle liefert rohes PCM, und daraus wird ein WAV: rund 48 KB je Sekunde,
also etwa ein halbes Megabyte für eine normale Antwort und ein paar Megabyte für
eine lange Erklärung. Der freie Supabase-Speicher sind 1 GB, das reicht für rund
tausend gesprochene Antworten. Wird es je eng, kannst du den Bucket `eni-stimme`
im Dashboard gefahrlos leeren: die Töne entstehen beim nächsten Anhören neu, und
kaputt geht dabei nichts.

MP3 wäre zwanzigmal kleiner, bräuchte aber einen Kodierer in der Edge Function.
Ein WAV-Kopf sind vierundvierzig Byte, die man selbst schreiben kann — das war
der Tausch.

### Der Rückfall (Browser)

Ohne Schlüssel, ohne Netz, in der Stimmenprobe und bei deiner eigenen, gerade
erst getippten Zeile spricht die Sprachausgabe des Browsers. Die arbeitet dafür
auf fast jedem Gerät lokal — der Ton entsteht auf dem Telefon und geht
nirgendwohin.

Von allen deutschen Stimmen des Geräts gewinnt die beste: erweiterte und
Premium-Fassungen vor kompakten, dann lokal vor Netz, dann die Männerstimme.
Auf dem iPhone lohnt es sich, unter **Einstellungen → Bedienungshilfen →
Gesprochene Inhalte → Stimmen → Deutsch** eine Premium-Stimme zu laden; die App
nimmt sie danach von selbst.

### Wie du sie hörst

- Der Lautsprecher neben ENIs Namen liest genau diese eine Antwort vor. Noch
  einmal drücken hält an.
- Der Schalter oben im Kopf lässt ihn von selbst vorlesen, sobald eine Antwort
  kommt. Das merkt sich die App.

### Wenn du die Stimme zurückziehen willst

```bash
npx supabase secrets unset GEMINI_API_KEY
```

ENI fällt dann von selbst auf die Sprachausgabe des Browsers zurück. Kaputt geht
nichts; die schon erzeugten Töne bleiben im Bucket liegen und werden weiter
abgespielt.

## 4. Prüfen

```bash
npm run check:eni
```

Das fragt die ausgerollte Function, ob ihr Schlüssel angekommen ist, und sagt
dir im Klartext, was noch fehlt. Der Schlüssel selbst taucht dabei nirgends
auf: die Function antwortet nur mit ja oder nein.

Oder direkt in der App: ENI öffnen. Oben im Kopf steht die Zeile, die sagt, was gerade läuft:

- `lokale stimmenprobe. noch keine modellverbindung.` → der Schlüssel ist nicht
  angekommen, oder die Function ist nicht ausgerollt.
- `deepseek über supabase. was du hier schreibst, verlässt dein gerät.` →
  es läuft. Statt `deepseek` steht dort der Name des Modells, das gerade
  gewählt ist.

Diese Zeile ist nicht Deko. Sie ist die einzige Stelle, an der die Oberfläche
sagt, ob deine Sätze das Gerät verlassen und wohin, und sie wird aus einer
echten Prüfung gespeist, nicht aus einer Vermutung. Dasselbe steht im
Info-Dialog hinter dem **i**.

## 4a. Das Modell wechseln

Unten an der Eingabe steht, wer gerade spricht. Ein Druck öffnet die Liste, ein
Druck wählt. Der Verlauf bleibt stehen — es wechselt nur, wer die nächste
Antwort formt. Darunter, hinter einer Haarlinie, sitzt **erst nachdenken** mit
den Rasten aus, normal und max; das Menü bleibt beim Tippen offen, damit du die
Raste einrasten siehst. Während
ENI gerade antwortet, ist der Knopf gesperrt: mitten im Satz wechselt niemand.

Die Wahl merkt sich dieses Gerät. Ziehst du später einen Schlüssel zurück, fällt
sie stillschweigend auf das verbliebene Modell zurück, statt in einen Fehler zu
laufen, den niemand erklären kann.

Der Browser kennt dabei nur eine Kurz-id und einen Namen. Adresse, Modellname
und Schlüssel kennt ausschließlich die Edge Function, und eine id, die es nicht
gibt, beantwortet sie mit 400, statt irgendwohin zu telefonieren.

## Was das kostet

Pro Vorlage gehen ENIs Charakter, der Wochenstand aus dem Tracker und die
letzten 24 Nachrichten des Chats mit. Das sind grob 1500 bis 2500 Eingabetoken
und selten mehr als 500 Ausgabetoken. Das Vordenken ist überall aus, bis du es
anschaltest: ENI ist eine Haltung, keine Rechenaufgabe, und die Denk-Token
zählen gegen dasselbe Ausgabelimit.

Die Marin-Modelle rechnet Marin ab; die Preise stehen in deinem Marin-Konto.
Stößt eine Gegenstelle an eine Grenze pro Minute, ist die meist nach Sekunden
wieder offen: ENI fragt deshalb von selbst noch einmal nach, bis zu dreimal,
mit ein paar Sekunden Pause dazwischen. Erst wenn auch das nichts bringt, steht im Chat *ENI hat nicht
geantwortet* — die Vorlage bleibt dann stehen, und **wiederholen** daneben holt
nur die Antwort nach, ohne den Satz ein zweites Mal zu schicken. Hält die
Drosselung länger an, etwa weil eine Tagesgrenze beim Anbieter erreicht ist,
ist der Umschalter der Ausweg.

`deepseek-flash` kostet. Die aktuellen Preise stehen auf platform.deepseek.com;
DeepSeek rechnet Treffer im Kontext-Cache günstiger ab, und ENIs Charakter steht
bei jeder Vorlage unverändert vorn, ist also genau so ein Treffer. **Der
Denk-Umschalter ist hier die einzige Stelle, die die Rechnung bewegt**: Denk-Token
gehen als Ausgabe-Token durch. Deshalb steht dort `low` und nicht die Vorgabe
`high`, und deshalb sagt die Zeile unter dem Umschalter es auch.

Die Tagesgrenze aus Schritt 2 ist die harte Bremse, falls ein Handy verloren
geht oder ein Client in eine Schleife läuft. Sie zählt Vorlagen, nicht Modelle:
umschalten umgeht sie nicht.

**Die Websuche hat einen eigenen Schlüssel, und der kostet nichts.**
`TAVILY_API_KEY` gibt 1.000 Suchen im Monat, ohne hinterlegte Karte. Beim
Nachdenken recherchiert ENI mit mehreren Suchen je Frage (bei „normal“ bis
vier, bei „max“ bis acht). Ist er nicht gesetzt, sucht ENI über das OpenRouter-Web-Plugin, und das kostet
Guthaben. Einrichtung und Grenzen stehen in
[ENI-INTERNET.md](ENI-INTERNET.md).

## Wenn du einen Schlüssel zurückziehen willst

```bash
npx supabase secrets unset DEEPSEEK_API_KEY
```

```bash
npx supabase secrets unset OPENROUTER_API_KEY
```

Nimmst du einen weg, verschwindet nur dieses Modell aus der Liste. Nimmst du
beide weg, fällt ENI von selbst auf die lokale Stimmenprobe zurück, und die
Zeile im Kopf sagt es wieder. Kaputt geht dabei nichts, der Verlauf bleibt
stehen.

Der Suchschlüssel steht für sich:

```bash
npx supabase secrets unset TAVILY_API_KEY
```

Damit sucht ENI wieder über OpenRouter, solange dessen Schlüssel steht — und
ohne beide verschwindet nur der Internet-Schalter. Das Reden bleibt davon
unberührt.
