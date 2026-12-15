import { liesModellStrom } from '../_shared/eniStream.ts'
import { createClient } from 'npm:@supabase/supabase-js@2.112.4'
import {
  ABLEHNUNG,
  behandleEni,
  MAX_TOKENS,
  type EniDatenbank,
  type ModellAnfrage,
} from '../_shared/eniModell.ts'
import type { Gegenstelle } from '../_shared/eniAnbieter.ts'
import { mitDenkschluss } from '../_shared/eniDenken.ts'
import {
  GESAMTFRIST_MS,
  mitWiederholung,
  Nochmal,
  retryAfter,
  vorruebergehend,
} from '../_shared/eniWiederholung.ts'

/**
 * ENIs modellverbindung. Welche Gegenstellen es gibt, steht in
 * `_shared/eniAnbieter.ts`; welche davon gerufen wird, entscheidet der
 * Handler. Hier steht nur, wie gerufen wird.
 *
 * Die Schluessel stehen ausschliesslich in der Umgebung dieser Function, einer
 * je Anbieter:
 *
 *   supabase secrets set DEEPSEEK_API_KEY=...
 *   supabase secrets set OPENROUTER_API_KEY=...
 *
 * Keiner darf je in das Browser-Bundle, in das Repository oder in eine
 * Antwort. Die Regeln, wer hier ueberhaupt hereindarf, stehen im gemeinsamen
 * Handler.
 *
 * Bewusst ein blankes `fetch` statt eines SDK: beide Gegenstellen sprechen
 * dasselbe OpenAI-Chatformat, ein einzelner POST mit JSON hin und JSON
 * zurueck. Genau deshalb ist der zweite Anbieter auch nur eine Zeile in der
 * Liste und keine zweite Funktion: ein npm-Paket dafuer waere ein halber
 * Node-Unterbau in einer Deno-Function, fuer nichts. Dieselbe Entscheidung wie
 * bei `webpush.ts`.
 *
 * Bilder gehen ueber dasselbe Modell und denselben Schluessel. `deepseek-flash`
 * nimmt seit August 2026 Bildbloecke im Chat-Format entgegen; der frueher dafuer
 * noetige Name `deepseek-v4-flash-vision-exp` ist zurueckgezogen und wird auf
 * Flash umgeleitet. Beim zweiten Anbieter steht das VL im Namen: auch er sieht
 * die Bloecke selbst.
 */

/** eine haengende gegenstelle darf die function nicht festhalten */
const FRIST_MS = 60_000

type ChatAntwort = {
  choices?: Array<{
    finish_reason?: string
    message?: { content?: string; reasoning?: string; reasoning_content?: string }
  }>
  /**
   * OpenRouter legt einen Fehler auch mal in einen 200er-Rumpf, statt ihn im
   * Status zu sagen. Ohne diese Zeile waere das eine leere Antwort ohne Grund.
   */
  error?: { message?: string; code?: number }
}

/**
 * Ein einzelner Aufruf. Frist, Abbruch und Denkgrenze stecken schon in
 * `signal`; das setzt `mitDenkschluss` (`_shared/eniDenken.ts`) zusammen.
 */
async function einAufruf(
  anfrage: ModellAnfrage,
  anbieter: Gegenstelle,
  schluessel: string,
  signal: AbortSignal,
  onDenken: (teil: string) => void
): Promise<string> {
  const antwort = await fetch(anbieter.endpunkt, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${schluessel}`,
      'content-type': 'application/json',
    },
    signal,
    body: JSON.stringify({
      model: anbieter.modell,
      ...(anfrage.onText ? { stream: true } : {}),
      /**
       * Wer vordenkt, bekommt mehr Luft: denk-token sind ausgabe-token und
       * gehen von demselben Deckel ab.
       */
      max_tokens: anbieter.maxTokens ?? MAX_TOKENS,
      /**
       * Jede Gegenstelle nennt den Schalter fuers Vordenken anders. Wie er
       * heisst, in welcher Stellung er steht und warum, hat `mitVordenken`
       * schon entschieden; hier steht nur noch das Ergebnis.
       */
      ...anbieter.denken,
      messages: [
        { role: 'system', content: anfrage.system },
        ...anfrage.nachrichten.map((nachricht) => ({
          role: nachricht.rolle,
          /**
           * Ohne Bild bleibt der Inhalt ein blanker String. Das ist nicht nur
           * kuerzer, sondern die Form, die beide fuer den Kontext-Cache
           * wiedererkennt; ein Verlauf, der ploetzlich als Blockliste kommt,
           * waere ein Cache-Fehlschlag bei jeder Vorlage.
           */
          content:
            nachricht.bilder && nachricht.bilder.length > 0
              ? [
                  ...(nachricht.text === ''
                    ? []
                    : [{ type: 'text' as const, text: nachricht.text }]),
                  ...nachricht.bilder.map((url) => ({
                    type: 'image_url' as const,
                    /**
                     * Eine signierte Adresse aus dem Bucket, zehn Minuten
                     * gueltig. Das Modell holt das Bild selbst ab, statt dass es
                     * base64 durch diese Function laeuft: das waere ein Drittel
                     * mehr Daten auf beiden Seiten fuer dasselbe Bild. Nur wo
                     * die Gegenstelle keine Adressen abruft (Marin), steht
                     * hier schon die data-URL; das entscheidet `bildweg` in
                     * `eniAnbieter.ts`, nicht dieser Aufruf.
                     *
                     * Kein `detail: 'low'`. Ein Bild kostet ohnehin hoechstens
                     * 384 Token, egal wie es hereinkommt, und wer einen
                     * Screenshot vom Raster hinhaelt, will, dass ENI die Zahlen
                     * darauf lesen kann.
                     */
                    image_url: { url },
                  })),
                ]
              : nachricht.text,
        })),
      ],
    }),
  })

  if (!antwort.ok) {
    // Der Koerper kann den Schluessel nicht enthalten, aber sicherheitshalber
    // geht nur der Status weiter, nie die Antwort der Gegenstelle.
    const was = `${anbieter.id} antwortet ${antwort.status}`
    // Der Rumpf wird nicht gelesen, aber geschlossen: ein offener Koerper haelt
    // die Verbindung, und davon soll keine in die Wartezeit mitgehen.
    await antwort.body?.cancel()
    if (vorruebergehend(antwort.status)) throw new Nochmal(was, retryAfter(antwort))
    throw new Error(was)
  }

  if (anfrage.onText && antwort.headers.get('content-type')?.includes('text/event-stream')) {
    if (!antwort.body) throw new Error('Leerer Modellstream')
    return liesModellStrom(antwort.body, anfrage.onText, onDenken)
  }
  let inhalt: ChatAntwort
  try {
    inhalt = (await antwort.json()) as ChatAntwort
  } catch {
    throw new Nochmal(`${anbieter.id} antwortet mit unlesbarem JSON`)
  }
  if (inhalt.error) {
    // Auch hier nur der Code, nicht der Text der Gegenstelle.
    const code = inhalt.error.code ?? 0
    const was = `${anbieter.id} meldet fehler ${inhalt.error.code ?? '?'}`
    // OpenRouter legt die Grenze je Minute auch mal in einen 200er-Rumpf. Sie
    // bleibt dieselbe Grenze, also darf sie denselben zweiten Versuch haben.
    if (vorruebergehend(code)) throw new Nochmal(was)
    throw new Error(was)
  }
  const wahl = inhalt.choices?.[0]
  const gedacht = wahl?.message?.reasoning ?? wahl?.message?.reasoning_content
  if (typeof gedacht === 'string' && gedacht) onDenken(gedacht)

  if (wahl?.finish_reason === 'content_filter') {
    const fehler = new Error('vom filter abgelehnt')
    fehler.name = ABLEHNUNG
    throw fehler
  }
  if (
    wahl?.finish_reason === 'insufficient_system_resource' ||
    wahl?.finish_reason === 'aborted'
  ) {
    throw new Nochmal(`${anbieter.id} bricht ab: ${wahl.finish_reason}`)
  }

  // `length` heisst abgeschnitten. Der angefangene satz ist trotzdem mehr wert
  // als ein fehler, also geht er durch.
  const gesagt = wahl?.message?.content ?? ''

  // Leer und nicht abgeschnitten heisst: die Gegenstelle hat den Zug verpasst.
  // Bei `length` waere es kein Verpassen, sondern ein volles Denkbudget, und
  // ein zweiter Versuch endete genauso — der geht deshalb als leer durch, und
  // `mitDenkschluss` macht aus den Ueberlegungen noch eine Antwort.
  if (gesagt.trim() === '' && wahl?.finish_reason !== 'length') {
    throw new Nochmal(`${anbieter.id} antwortet leer`)
  }

  return gesagt
}

/**
 * Ein Versuch: ein Aufruf, bei Vordenken mit Denkgrenze. Ist die Denkzeit um,
 * bevor die Antwort anfaengt, schreibt ein zweiter Aufruf ohne Vordenken sie
 * aus den bisherigen Ueberlegungen.
 */
const einVersuch = (
  anfrage: ModellAnfrage,
  anbieter: Gegenstelle,
  schluessel: string,
  fristMs: number
): Promise<string> =>
  mitDenkschluss(
    (a, g, signal, onDenken) => einAufruf(a, g, schluessel, signal, onDenken),
    anfrage,
    anbieter,
    fristMs
  )

/**
 * Das Modell rufen und bei einem voruebergehenden Fehler noch einmal. Wann das
 * gilt und wie lange gewartet wird, steht in `_shared/eniWiederholung.ts`.
 */
const rufeModell = (anfrage: ModellAnfrage, anbieter: Gegenstelle, schluessel: string) =>
  mitWiederholung((frist) => einVersuch(anfrage, anbieter, schluessel, frist), {
    // wer vordenkt, bekommt die frist seiner stufe (`DENK_FRIST_MS`)
    fristMs: anbieter.fristMs ?? FRIST_MS,
    ...(anbieter.fristMs ? { gesamtfristMs: Math.max(anbieter.fristMs, GESAMTFRIST_MS) } : {}),
    signal: anfrage.signal,
    protokoll: (was) => console.log(`eni: ${was}`),
  })

Deno.serve((request) =>
  behandleEni(request, {
    umgebung: (name) => Deno.env.get(name),
    datenbank: (url, key, autorisierung) =>
      createClient(url, key, {
        global: { headers: { authorization: autorisierung } },
        auth: { autoRefreshToken: false, persistSession: false },
      }) as unknown as EniDatenbank,
    /**
     * Nur fuer das Insert in `eni_anhaenge`, siehe den Kommentar an
     * `dienstDatenbank`. Supabase legt diesen Schluessel selbst in die
     * Umgebung jeder Function; fehlt er, faellt das Insert auf das Token des
     * Aufrufers zurueck und meldet den Anhang ehrlich als nicht gespeichert.
     */
    dienstDatenbank: () => {
      const url = Deno.env.get('SUPABASE_URL')
      const dienstKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
      if (!url || !dienstKey) return null
      return createClient(url, dienstKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      }) as unknown as EniDatenbank
    },
    modell: rufeModell,
    protokoll: console,
  })
)
