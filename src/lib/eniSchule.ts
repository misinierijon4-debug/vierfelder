/**
 * Schulaufgaben in ENIs Antworten: Karten je Aufgabe, Kästen und Ergebnisse.
 *
 * ENI schreibt sie als Container in Markdown, nicht als JSON wie das
 * Diagramm. In JSON müsste jeder Backslash einer LaTeX-Formel doppelt stehen,
 * und eine Ableitung voller `\Rightarrow` geht bei einem schnellen Modell
 * genau daran kaputt. So bleibt der Inhalt normales Markdown mit Formeln, und
 * vergisst ENI ein Zeichen, steht trotzdem lesbarer Text da.
 *
 * ```
 * :::aufgabe 1a Ist aac in K?
 * $$\begin{aligned} S &\Rightarrow aaPc \\ &\Rightarrow aac \end{aligned}$$
 * :::ergebnis richtig
 * $aac \in K$
 * :::
 * :::
 * ```
 *
 * Eine Zeile nur aus `:::` schließt den innersten offenen Container. Was das
 * Modell vergisst, fängt der Aufbau ab: eine neue Aufgabe schließt die offene,
 * ein Kasten schließt einen offenen Kasten (Kästen stehen nie in Kästen), und
 * am Ende des Textes ist alles zu. Beim Streamen ist das der Normalfall: eine
 * halbe Karte steht schon als Karte da.
 *
 * Die Prompt-Seite steht im Block SCHULE in
 * `supabase/functions/_shared/eniCharakter.ts`.
 */

export type KastenSorte = 'merke' | 'tipp' | 'achtung' | 'melden'

/** stimmt es, stimmt es nicht, oder ist es einfach ein ergebnis (x = 3) */
export type Urteil = 'richtig' | 'falsch' | null

export type Behaelter =
  | { art: 'aufgabe'; nummer: string; titel: string }
  | { art: 'kasten'; sorte: KastenSorte }
  | { art: 'ergebnis'; urteil: Urteil }

export type SchulTeil =
  | { art: 'text'; text: string }
  | { art: 'behaelter'; kopf: Behaelter; kinder: SchulTeil[] }

/** die beschriftung eines kastens, klein wie jedes etikett der app */
export const KASTEN_NAME: Record<KastenSorte, string> = {
  merke: 'merke',
  tipp: 'tipp',
  achtung: 'achtung',
  melden: 'wenn du drankommst',
}

/** wie das modell einen container nennen darf; es nimmt nicht immer das erste wort */
const NAMEN: Record<string, 'aufgabe' | 'ergebnis' | KastenSorte> = {
  aufgabe: 'aufgabe',
  teilaufgabe: 'aufgabe',
  ergebnis: 'ergebnis',
  resultat: 'ergebnis',
  merke: 'merke',
  merksatz: 'merke',
  definition: 'merke',
  regel: 'merke',
  tipp: 'tipp',
  hinweis: 'tipp',
  hilfe: 'tipp',
  achtung: 'achtung',
  vorsicht: 'achtung',
  fehler: 'achtung',
  warnung: 'achtung',
  melden: 'melden',
  sagen: 'melden',
}

const RICHTIG = new Set(['richtig', 'ja', 'wahr', 'korrekt', 'gueltig', 'gültig', '✓', '✔'])
const FALSCH = new Set(['falsch', 'nein', 'unwahr', 'ungueltig', 'ungültig', '✗', '✘', '×'])

const START = /^ {0,3}:{3,}[ \t]*([\p{L}]+)(.*)$/u
const ENDE = /^ {0,3}:{3,}[ \t]*$/
/** eine zeile, die mit `:::` anfaengt und noch nicht fertig gestreamt ist */
const ANGEFANGEN = /^ {0,3}:{1,}[ \t]*[\p{L}]*$/u
const FENCE_START = /^ {0,3}```/
const FENCE_ENDE = /^ {0,3}```\s*$/

/**
 * Die nummer vom blatt vor dem titel: `1a`, `1a)`, `1 a)`, `1.a`, `2`, `3.2`,
 * `a)`. Ein einzelner buchstabe zaehlt nur, wenn kein weiterer folgt, sonst
 * waere „2 Grammatik“ die aufgabe „2G“. Allein steht er nur klein: „A und B
 * vergleichen“ ist ein titel, keine aufgabe a.
 */
const NUMMER =
  /^(?:[Aa]ufgabe\s+)?(\d{1,2}(?:\.\d{1,2})?(?:\s?\.?\s?[a-zA-Z](?!\p{L}))?\)?|[a-z]\)?(?!\p{L}))(?:[\s.:·|–—-]+|$)/u

function liesAufgabe(rest: string): { nummer: string; titel: string } {
  const treffer = NUMMER.exec(rest)
  if (!treffer) return { nummer: '', titel: rest }
  const nummer = treffer[1]!
    .replace(/\s+/g, '')
    .replace(/\)$/, '')
    .replace(/(\d)\.(\p{L})/u, '$1$2')
    .toLowerCase()
  return { nummer, titel: rest.slice(treffer[0].length).trim() }
}

/** `:::name rest`; `rest` ist, was in der kopfzeile hinter dem namen steht */
export function liesStart(zeile: string): { kopf: Behaelter; inhalt: string; einzeilig: boolean } | null {
  const treffer = START.exec(zeile)
  if (!treffer) return null
  const art = NAMEN[treffer[1]!.toLowerCase()]
  if (!art) return null

  // `:::ergebnis: richtig` und `::: aufgabe – 2b` kommen auch vor
  let rest = treffer[2]!.trim().replace(/^[:–—-]\s*/, '')
  // `:::merke Kurzer Satz :::` ist ein ganzer kasten in einer zeile
  const einzeilig = /\s:{3,}$/.test(rest)
  if (einzeilig) rest = rest.replace(/\s*:{3,}$/, '')

  if (art === 'aufgabe') {
    return { kopf: { art: 'aufgabe', ...liesAufgabe(rest) }, inhalt: '', einzeilig }
  }
  if (art === 'ergebnis') {
    const [erstes = '', ...uebrige] = rest.split(/\s+/)
    const wort = erstes.toLowerCase().replace(/[:,.]$/, '')
    const urteil: Urteil = RICHTIG.has(wort) ? 'richtig' : FALSCH.has(wort) ? 'falsch' : null
    const neutral = wort === 'neutral'
    const inhalt = urteil || neutral ? uebrige.join(' ') : rest
    return { kopf: { art: 'ergebnis', urteil }, inhalt: inhalt.replace(/^[:–—-]\s*/, ''), einzeilig }
  }
  return { kopf: { art: 'kasten', sorte: art }, inhalt: rest, einzeilig }
}

/** steht in dieser zeile ein container, den die oberflaeche zeichnet? */
export function istSchulzeile(zeile: string): boolean {
  return liesStart(zeile) !== null
}

/**
 * Text in Container zerlegen. Codebloecke bleiben unangetastet: ein `:::` in
 * einem Codebeispiel ist Code. Was in keinem Container steht, kommt als
 * `text` zurueck und geht an die normale Zerlegung in Absaetze, Listen,
 * Formeln und Tabellen.
 */
export function teileSchulbloecke(text: string): SchulTeil[] {
  const wurzel: SchulTeil[] = []
  const stapel: Array<{ kopf: Behaelter; kinder: SchulTeil[] }> = []
  let zeilen: string[] = []
  let imCode = false

  const ziel = () => (stapel.length > 0 ? stapel[stapel.length - 1]!.kinder : wurzel)
  const schliesseText = () => {
    const stueck = zeilen.join('\n')
    if (stueck.trim() !== '') ziel().push({ art: 'text', text: stueck })
    zeilen = []
  }

  const alle = text.split('\n')
  alle.forEach((zeile, i) => {
    if (imCode) {
      zeilen.push(zeile)
      if (FENCE_ENDE.test(zeile)) imCode = false
      return
    }
    if (FENCE_START.test(zeile)) {
      imCode = true
      zeilen.push(zeile)
      return
    }

    const start = liesStart(zeile)
    if (start) {
      schliesseText()
      // aufgaben stehen nie in aufgaben, kaesten nie in kaesten
      if (start.kopf.art === 'aufgabe') stapel.length = 0
      else if (stapel.length > 0 && stapel[stapel.length - 1]!.kopf.art !== 'aufgabe') stapel.pop()
      const knoten = { kopf: start.kopf, kinder: [] as SchulTeil[] }
      ziel().push({ art: 'behaelter', ...knoten })
      stapel.push(knoten)
      if (start.inhalt) zeilen.push(start.inhalt)
      if (start.einzeilig) {
        schliesseText()
        stapel.pop()
      }
      return
    }

    if (ENDE.test(zeile)) {
      schliesseText()
      stapel.pop()
      return
    }

    // die letzte zeile im strom kann ein halber kopf sein: `:::auf`
    if (i === alle.length - 1 && ANGEFANGEN.test(zeile) && zeile.trim().startsWith(':')) return

    zeilen.push(zeile)
  })
  schliesseText()
  return wurzel
}

/**
 * Derselbe Text ohne Containerzeichen, fuer Kopieren und Vorlesen: aus
 * `:::aufgabe 1a Titel` wird „Aufgabe 1a: Titel“, aus `:::merke` „Merke:“,
 * die schliessenden `:::` fallen weg.
 */
export function ohneSchulzeichen(text: string): string {
  let imCode = false
  const aus: string[] = []
  for (const zeile of text.split('\n')) {
    if (imCode) {
      aus.push(zeile)
      if (FENCE_ENDE.test(zeile)) imCode = false
      continue
    }
    if (FENCE_START.test(zeile)) {
      imCode = true
      aus.push(zeile)
      continue
    }
    if (ENDE.test(zeile)) continue
    const start = liesStart(zeile)
    if (!start) {
      aus.push(zeile)
      continue
    }
    const { kopf, inhalt } = start
    if (kopf.art === 'aufgabe') {
      const name = kopf.nummer ? `Aufgabe ${kopf.nummer}` : 'Aufgabe'
      aus.push(kopf.titel ? `${name}: ${kopf.titel}` : name)
      continue
    }
    const name =
      kopf.art === 'ergebnis'
        ? kopf.urteil ? `Ergebnis (${kopf.urteil})` : 'Ergebnis'
        : kopf.sorte === 'melden' ? 'Wenn du drankommst' : `${kopf.sorte[0]!.toUpperCase()}${kopf.sorte.slice(1)}`
    aus.push(inhalt ? `${name}: ${inhalt}` : `${name}:`)
  }
  return aus.join('\n')
}

/**
 * Die Beschriftung jeder Aufgabe in der Sprungleiste: die Nummer vom Blatt,
 * sonst die Stelle in der Antwort. Doppelte Nummern bleiben doppelt; dann hat
 * das Blatt sie so.
 */
export function leistenNamen(nummern: string[]): string[] {
  return nummern.map((nummer, i) => nummer || String(i + 1))
}
