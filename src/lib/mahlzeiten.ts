import { addDays, fromKey, toKey } from './dates'

/**
 * Was jemand gegessen hat, grob geschaetzt.
 *
 * Ein Eintrag ist eine Mahlzeit, kein Lebensmittel: „Döner mit Pommes“ steht
 * in einer Zeile, nicht in dreien fuer Brot, Fleisch und Sosse. Die Zahl kommt
 * meist von ENI, die ein Foto ansieht und schaetzt, und genau so wird sie
 * behandelt: als ungefaehr. Gewogen wird hier nichts. Deshalb gibt es keine
 * Nachkommastellen und keine Naehrwerttabelle, nur Kalorien und, wo es sich
 * schaetzen laesst, Protein.
 *
 * Anders als Gewicht und Einheiten sieht jede Person nur ihre eigenen
 * Mahlzeiten (Migration `*_mahlzeiten.sql`). Essen ist kein Duellfeld und
 * zaehlt nicht in die Wochenwertung.
 */

/** woher die zahl kommt: ENIs schaetzung, bestaetigt per tipp, oder von hand */
export type MahlzeitQuelle = 'eni' | 'getippt'

export type Mahlzeit = {
  /** uuid vom client. bei ENI fest aus nachricht und stelle: ein zweiter tipp legt nichts doppelt an */
  id: string
  /** lokaler kalendertag, gebildet mit `toKey` */
  tag: string
  name: string
  kcal: number
  /** gramm. null heisst: nicht geschaetzt, nicht null gramm */
  protein: number | null
  quelle: MahlzeitQuelle
  /** iso-zeitpunkt der eintragung */
  erstellt: string
}

/** was man an einer mahlzeit aendern kann */
export type MahlzeitEntwurf = Pick<Mahlzeit, 'name' | 'kcal' | 'protein'>

export const NAME_MAX = 80
/** ein grosses festessen, keine tagesmenge. mehr ist ein vertipper */
export const KCAL_MAX = 5000
export const PROTEIN_MAX = 500

/** so viele tage vor heute fliessen in den schnitt */
export const SCHNITT_TAGE = 7

export type EntwurfFeld = 'name' | 'kcal' | 'protein'

export type EntwurfUrteil =
  | { ok: true; entwurf: MahlzeitEntwurf }
  /** `feld` sagt dem formular, welches eingabefeld falsch ist */
  | { ok: false; grund: string; feld: EntwurfFeld }

/**
 * Name, Kalorien und Protein pruefen. Dieselbe Regel fuer ENIs Vorschlag und
 * fuer die Eingabe von Hand, damit eine Karte nie etwas verspricht, was das
 * Formular danach nicht mehr speichern koennte.
 */
export function pruefeEntwurf(roh: { name: unknown; kcal: unknown; protein?: unknown }): EntwurfUrteil {
  const name = typeof roh.name === 'string' ? roh.name.trim().replace(/\s+/g, ' ') : ''
  if (!name) return { ok: false, grund: 'was war es? der name fehlt.', feld: 'name' }
  if (name.length > NAME_MAX) return { ok: false, grund: `der name hat höchstens ${NAME_MAX} zeichen.`, feld: 'name' }
  if (typeof roh.kcal !== 'number' || !Number.isFinite(roh.kcal)) {
    return { ok: false, grund: 'die kalorien sind keine zahl.', feld: 'kcal' }
  }
  const kcal = Math.round(roh.kcal)
  if (kcal < 0 || kcal > KCAL_MAX) return { ok: false, grund: `kalorien gehen von 0 bis ${formatKcal(KCAL_MAX)}.`, feld: 'kcal' }
  let protein: number | null = null
  if (roh.protein !== undefined && roh.protein !== null) {
    if (typeof roh.protein !== 'number' || !Number.isFinite(roh.protein)) {
      return { ok: false, grund: 'das protein ist keine zahl.', feld: 'protein' }
    }
    protein = Math.round(roh.protein)
    if (protein < 0 || protein > PROTEIN_MAX) return { ok: false, grund: `protein geht von 0 bis ${PROTEIN_MAX} g.`, feld: 'protein' }
  }
  return { ok: true, entwurf: { name, kcal, protein } }
}

/**
 * Eine getippte Zahl lesen: „1050“, „1.050“, „1050 kcal“, „45 g“, „12,5“.
 * „1.050“ ist im Deutschen tausendundfuenfzig und nicht eins komma null
 * fuenf. Leer oder Unsinn ist null; gerundet wird auf ganze Zahlen.
 */
export function liesZahl(text: string): number | null {
  const sauber = text
    .trim()
    .toLowerCase()
    .replace(/(kcal|kalorien|gramm|g)$/, '')
    .replace(/\s/g, '')
  if (sauber === '') return null
  const ohneTausender = /^\d{1,3}(\.\d{3})+$/.test(sauber) ? sauber.replace(/\./g, '') : sauber
  const mitPunkt = ohneTausender.replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(mitPunkt)) return null
  return Math.round(Number(mitPunkt))
}

const GANZ = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 })

/** 1050 wird „1.050“ */
export function formatKcal(kcal: number): string {
  return GANZ.format(kcal)
}

/** die mahlzeiten eines tages, in der reihenfolge, in der sie eingetragen wurden */
export function mahlzeitenAm(mahlzeiten: readonly Mahlzeit[], tag: string): Mahlzeit[] {
  return mahlzeiten
    .filter((m) => m.tag === tag)
    .sort((a, b) => a.erstellt.localeCompare(b.erstellt) || a.id.localeCompare(b.id))
}

export type Tagessumme = {
  kcal: number
  /** summe der geschaetzten gramm */
  protein: number
  /** bei wie vielen eintraegen protein geschaetzt war */
  mitProtein: number
  anzahl: number
}

export function summeAm(mahlzeiten: readonly Mahlzeit[], tag: string): Tagessumme {
  const summe: Tagessumme = { kcal: 0, protein: 0, mitProtein: 0, anzahl: 0 }
  for (const m of mahlzeiten) {
    if (m.tag !== tag) continue
    summe.anzahl += 1
    summe.kcal += m.kcal
    if (m.protein !== null) {
      summe.protein += m.protein
      summe.mitProtein += 1
    }
  }
  return summe
}

/**
 * Der Schnitt der Tage vor heute, nur ueber Tage mit Eintraegen. Ein Tag ohne
 * Eintrag ist kein Tag ohne Essen, er ist nur nicht gezaehlt worden; und heute
 * ist noch nicht vorbei. Beides zoege den Schnitt nach unten und machte ihn
 * schoener, als er ist.
 */
export function schnittVorHeute(
  mahlzeiten: readonly Mahlzeit[],
  heute: string,
  tage = SCHNITT_TAGE
): { kcal: number; tage: number } | null {
  const von = toKey(addDays(fromKey(heute), -tage))
  const jeTag = new Map<string, number>()
  for (const m of mahlzeiten) {
    if (m.tag < von || m.tag >= heute) continue
    jeTag.set(m.tag, (jeTag.get(m.tag) ?? 0) + m.kcal)
  }
  if (jeTag.size === 0) return null
  const summe = [...jeTag.values()].reduce((a, b) => a + b, 0)
  return { kcal: Math.round(summe / jeTag.size), tage: jeTag.size }
}

/**
 * Die Uhrzeit einer Mahlzeit, soweit sie etwas sagt. Wer abends das Mittagessen
 * von gestern nachtraegt, hat um 21 Uhr eingetragen und nicht um 21 Uhr
 * gegessen; dann steht keine Zeit da statt einer falschen.
 */
export function uhrzeit(m: Pick<Mahlzeit, 'tag' | 'erstellt'>): string | null {
  const zeitpunkt = new Date(m.erstellt)
  if (Number.isNaN(zeitpunkt.getTime()) || toKey(zeitpunkt) !== m.tag) return null
  return `${String(zeitpunkt.getHours()).padStart(2, '0')}:${String(zeitpunkt.getMinutes()).padStart(2, '0')}`
}

/** ab welchem tag geladen wird: heute und die tage, die der schnitt braucht */
export function ladeFenster(heute: string): string {
  return toKey(addDays(fromKey(heute), -SCHNITT_TAGE))
}
