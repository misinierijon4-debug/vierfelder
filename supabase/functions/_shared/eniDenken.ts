import type { Gegenstelle } from './eniAnbieter.ts'
import type { ModellAnfrage } from './eniModell.ts'

/**
 * Denken mit Zeitgrenze.
 *
 * Ein Modell, das vordenkt, schreibt erst seine Ueberlegungen und dann die
 * Antwort. Wie lange das Denken dauert, entscheidet es selbst — und auf der
 * hoechsten Stufe dauert es laenger, als eine Function leben darf: gemessen am
 * 15.12.2026 hatte Marin auf `max` nach 126 Sekunden 32 000 Denk-Token
 * geschrieben und noch kein Wort Antwort. Supabase beendet die Function im
 * Free-Plan nach 150 Sekunden. Ohne Grenze endete jede solche Frage in einem
 * Fehler, und die ganze Denkzeit waere verloren.
 *
 * Deshalb gilt: gedacht wird bis `denkBis`. Steht bis dahin noch kein Wort der
 * Antwort, wird der Aufruf abgebrochen, und ein zweiter, schneller Aufruf ohne
 * Vordenken bekommt die bisherigen Ueberlegungen als Notiz mit und schreibt
 * daraus die Antwort. Dasselbe, wenn das Denken das Token-Budget aufgebraucht
 * hat und die Antwort leer blieb. Die Zeit war dann nicht umsonst; sie steckt
 * in den Notizen.
 *
 * Hat die Antwort einmal angefangen, wird nichts mehr abgeschnitten: ein
 * halber Satz auf dem Bildschirm ist schlimmer als zehn Sekunden Warten.
 */

/**
 * So viel der Ueberlegungen geht in den zweiten Aufruf, vom Ende her gezaehlt:
 * dort stehen die Zwischenergebnisse, am Anfang meist nur das Lesen der
 * Aufgabe. 60 000 Zeichen sind grob 15 000 Token — das liest die Gegenstelle
 * in ein, zwei Sekunden.
 */
export const NOTIZEN_MAX_ZEICHEN = 60_000

/**
 * Weniger Denkzeit als das lohnt keinen Anlauf mit Vordenken mehr. Das trifft
 * einen zweiten Versuch nach einem Fehler: dann wird gleich ohne Denken
 * geantwortet, statt sofort wieder abgeschnitten zu werden.
 */
export const MIN_DENKZEIT_MS = 5_000

/** ein einzelner aufruf der gegenstelle, wie `eni/index.ts` ihn ausfuehrt */
export type Aufruf = (
  anfrage: ModellAnfrage,
  anbieter: Gegenstelle,
  signal: AbortSignal,
  /** bekommt jedes stueck der ueberlegungen, sobald es da ist */
  onDenken: (teil: string) => void
) => Promise<string>

/** dieselbe gegenstelle ohne vordenken: fuer die antwort aus den notizen */
export function ohneDenken(anbieter: Gegenstelle): Gegenstelle {
  const { denkBis: _denkBis, denkzeitMs: _denkzeitMs, maxTokens: _maxTokens, ...rest } = anbieter
  return { ...rest, denken: anbieter.ohneDenken, denkt: false, stufe: 'aus' }
}

/**
 * Die Ueberlegungen an die letzte Nachricht des Menschen haengen. Nicht als
 * eigene Zeile: zwei Menschzeilen hintereinander liest die Gegenstelle als
 * Frage mit Nachtrag, und dann beantwortet sie womoeglich die Notiz.
 */
export function mitNotizen(anfrage: ModellAnfrage, gedacht: string): ModellAnfrage {
  const notizen =
    gedacht.length > NOTIZEN_MAX_ZEICHEN ? `…${gedacht.slice(-NOTIZEN_MAX_ZEICHEN)}` : gedacht
  const hinweis =
    '\n\n[Deine eigenen Vorueberlegungen zu dieser Nachricht, nicht vom Menschen geschrieben. ' +
    'Die Zeit zum Nachdenken ist um. Schreib jetzt die Antwort, so gut es mit diesen Ueberlegungen geht. ' +
    'Erwaehne die Ueberlegungen nicht und zitiere sie nicht. Ist eine Rechnung noch offen, rechne sie kurz zu Ende; ' +
    'ist etwas unsicher geblieben, sag das ehrlich.]\n' +
    notizen.trim()
  const nachrichten = [...anfrage.nachrichten]
  for (let i = nachrichten.length - 1; i >= 0; i -= 1) {
    if (nachrichten[i]!.rolle === 'user') {
      nachrichten[i] = { ...nachrichten[i]!, text: `${nachrichten[i]!.text}${hinweis}` }
      return { ...anfrage, nachrichten }
    }
  }
  return { ...anfrage, nachrichten: [...nachrichten, { rolle: 'user', text: hinweis.trim() }] }
}

/** die denkzeit ist um, und es gibt nichts, woraus sich eine antwort machen liesse */
function zuLange(): Error {
  const fehler = new Error('denkzeit um, keine ueberlegungen')
  fehler.name = 'TimeoutError'
  return fehler
}

/**
 * Einen Aufruf mit Denkgrenze ausfuehren. Ohne Vordenken oder ohne `denkBis`
 * ist das genau ein Aufruf, wie bisher.
 */
export async function mitDenkschluss(
  aufruf: Aufruf,
  anfrage: ModellAnfrage,
  anbieter: Gegenstelle,
  fristMs: number,
  /** nur fuer tests: eine kuerzere mindestdenkzeit, damit sie nicht sekunden warten */
  minDenkzeitMs: number = MIN_DENKZEIT_MS
): Promise<string> {
  const frist = AbortSignal.timeout(fristMs)
  const signal = (...weitere: AbortSignal[]) =>
    AbortSignal.any([...(anfrage.signal ? [anfrage.signal] : []), frist, ...weitere])

  if (!anbieter.denkt || anbieter.denkBis === undefined) {
    return aufruf(anfrage, anbieter, signal(), () => {})
  }
  const denkzeit = anbieter.denkBis - Date.now()
  if (denkzeit < minDenkzeitMs) {
    return aufruf(anfrage, ohneDenken(anbieter), signal(), () => {})
  }

  const schluss = new AbortController()
  let gedacht = ''
  let geantwortet = false
  /*
    Immer mit Strom, auch wenn der Aufrufer keinen will: nur so laesst sich
    sehen, ob die Antwort schon angefangen hat, und nur so sind die
    Ueberlegungen da, wenn abgeschnitten wird.
  */
  const beobachtet: ModellAnfrage = {
    ...anfrage,
    onText: (teil) => {
      geantwortet = true
      anfrage.onText?.(teil)
    },
  }
  const wecker = setTimeout(() => {
    if (!geantwortet) schluss.abort()
  }, denkzeit)

  try {
    const text = await aufruf(beobachtet, anbieter, signal(schluss.signal), (teil) => {
      gedacht += teil
    })
    // Leer nach dem Denken heisst: das Budget war vor dem ersten Wort weg.
    if (text.trim() !== '' || gedacht.trim() === '') return text
  } catch (ursache) {
    if (anfrage.signal?.aborted || !schluss.signal.aborted || geantwortet) throw ursache
    if (gedacht.trim() === '') throw zuLange()
  } finally {
    clearTimeout(wecker)
  }

  return aufruf(mitNotizen(anfrage, gedacht), ohneDenken(anbieter), signal(), () => {})
}
