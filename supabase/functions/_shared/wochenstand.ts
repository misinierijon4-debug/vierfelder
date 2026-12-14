import { BEREICHE, FELDER, tafelAusZeilen } from './duellPunkte.ts'
import type { Bereich, Feld, Punktetafel, Punktquellen } from './duellPunkte.ts'

/**
 * Der Wochenstand des Duells auf dem Server: Feldpunkte aus der Tafel plus
 * Ansagepunkte. Die Lage fuer ENI und der Claude-Connector (`mahlzeit-mcp`)
 * rechnen beide hier, damit dieselbe Woche ueberall dieselbe Zahl ergibt —
 * und dieselbe wie im Duell der App (`berechneDuell` in src/lib/duell.ts mit
 * `wochenAnsagePunkte` aus src/lib/ansagen.ts).
 */

export type Person = 'erijon' | 'koray'
export const PERSONEN = ['erijon', 'koray'] as const
export type JePerson<T> = Record<Person, T>

type Zeile = Record<string, unknown>

function verschiebe(tag: string, tage: number): string {
  const datum = new Date(`${tag}T12:00:00Z`)
  datum.setUTCDate(datum.getUTCDate() + tage)
  return datum.toISOString().slice(0, 10)
}

/** montag der woche, in der `tag` liegt. tag ist yyyy-mm-dd. */
export function montagVon(tag: string): string {
  const datum = new Date(`${tag}T12:00:00Z`)
  return verschiebe(tag, -((datum.getUTCDay() + 6) % 7))
}

/** die sieben tage montag bis sonntag */
export function wochentage(montag: string): string[] {
  return Array.from({ length: 7 }, (_, i) => verschiebe(montag, i))
}

/** iso-kalenderwoche: die woche gehoert zu dem jahr, in dem ihr donnerstag liegt */
export function kalenderwoche(tag: string): number {
  const donnerstag = new Date(`${verschiebe(montagVon(tag), 3)}T12:00:00Z`)
  const neujahr = Date.UTC(donnerstag.getUTCFullYear(), 0, 1, 12)
  return 1 + Math.floor((donnerstag.getTime() - neujahr) / 86_400_000 / 7)
}

/**
 * Was die Ansagen einer Woche zur Wertung beitragen, wie in der App
 * (`ansagePunkte` in src/lib/ansagen.ts). Gezaehlt wird das Ergebnis, das der
 * Server festschreibt (`entscheide_duell_ansagen`, alle fuenf Minuten:
 * geschafft sofort, verfehlt mit der Frist Sonntag 18 Uhr).
 *
 * Version 2: geschafft → der Einsatz (gekontert doppelt) an die
 * herausgeforderte Person, verfehlt → an die ansagende, offen → nichts.
 * Version 1 (erste Fassung): −1 fuer den Ansager, +1 wenn verfehlt.
 * Zur Woche gehoert eine Ansage ueber ihren letzten Tag `bis`.
 */
export function ansagePunkteDerWoche(
  ansagen: Zeile[] | null | undefined,
  wer: (id: unknown) => Person | null,
  montag: string,
): JePerson<number> {
  const punkte = { erijon: 0, koray: 0 }
  for (const a of ansagen ?? []) {
    const von = wer(a.von)
    const an = wer(a.an)
    if (!von || !an || montagVon(String(a.bis)) !== montag) continue
    if (Number(a.version) === 2) {
      const einsatz = Number(a.einsatz ?? 1) * (a.reaktion === 'kontern' ? 2 : 1)
      if (a.ergebnis === 'geschafft') punkte[an] += einsatz
      else if (a.ergebnis === 'verfehlt') punkte[von] += einsatz
    } else {
      punkte[von] += a.ergebnis === 'verfehlt' ? 1 : -1
    }
  }
  return punkte
}

export type Wochenstand = {
  montag: string
  sonntag: string
  /** die punkte der woche, montag bis heute (eine vergangene woche ganz) */
  tafel: Punktetafel
  feldpunkte: JePerson<number>
  ansagepunkte: JePerson<number>
  /** feldpunkte plus ansagepunkte: die zahl, die die app im duell zeigt */
  punkte: JePerson<number>
}

/**
 * Der Stand der Woche, in der `tag` liegt, gezaehlt von Montag bis `heute`;
 * eine vergangene Woche ganz bis Sonntag. Ein Tag, der noch nicht war, bringt
 * keinen Punkt. Die App zaehlt die ganze Woche (`wocheGesamt`), kommt aber auf
 * dieselbe Zahl: Zeilen mit einem Tag nach heute entstehen nirgends — die App
 * traegt nur heute ein, ENI nur heute und davor, Messungen kommen in Echtzeit.
 * Eine Messung, die erst nach Sonntag 24 Uhr endet, faellt in
 * `tafelAusZeilen` heraus. Fehlen die Ansagen (`null`), zaehlen sie 0.
 */
export function wochenstand(
  quellen: Punktquellen & { ansagen?: Zeile[] | null },
  wer: (id: unknown) => Person | null,
  tagVon: (zeitpunkt: Date) => string,
  tag: string,
  heute: string,
): Wochenstand {
  const montag = montagVon(tag)
  const sonntag = verschiebe(montag, 6)
  const tafel = tafelAusZeilen(quellen, wer, tagVon, montag, heute < sonntag ? heute : sonntag)
  const ansagepunkte = ansagePunkteDerWoche(quellen.ansagen, wer, montag)
  const feldpunkte = { erijon: tafel.anzahl('erijon'), koray: tafel.anzahl('koray') }
  return {
    montag,
    sonntag,
    tafel,
    feldpunkte,
    ansagepunkte,
    punkte: {
      erijon: feldpunkte.erijon + ansagepunkte.erijon,
      koray: feldpunkte.koray + ansagepunkte.koray,
    },
  }
}

/** wie ein feld an einem tag zustande kam, wie `TagesQuelle` in src/lib/types.ts */
export type Tagesquelle = 'getippt' | 'gemessen' | 'gemischt' | null

/**
 * Die Herkunft jedes Feldes an einem Tag, wie `quelle` in src/lib/tracker.ts:
 * eine zaehlende Messung ist `gemessen`, eine Einheit `getippt`, beides
 * `gemischt`. Ein Haken ohne Wert und ohne eigene Zeit neben einer Messung
 * desselben Tages belegt dieselbe Sitzung und macht den Tag nicht gemischt.
 * Beim Gewicht entscheidet die Spalte `quelle`; fehlt sie, gilt `getippt`.
 */
export function tagesquellen(
  quellen: Punktquellen,
  wer: (id: unknown) => Person | null,
  tagVon: (zeitpunkt: Date) => string,
  tag: string,
): JePerson<Record<Feld, Tagesquelle>> {
  // dieselbe regel fuer messungen wie beim zaehlen: nur die tafel weiss sie
  const gemessen = tafelAusZeilen({ aufenthalte: quellen.aufenthalte }, wer, tagVon, tag, tag)
  const leer = (): Record<Feld, Tagesquelle> => ({ lernen: null, gym: null, boxen: null, lesen: null, gewicht: null })
  const ergebnis: JePerson<Record<Feld, Tagesquelle>> = { erijon: leer(), koray: leer() }

  for (const person of PERSONEN) {
    for (const bereich of BEREICHE) {
      const hatMessung = gemessen.anzahl(person, bereich, tag) > 0
      const einheiten = (quellen.einheiten ?? []).filter(
        (e) => wer(e.user_id) === person && e.bereich === bereich && String(e.tag) === tag,
      )
      const gedeckt = (e: Zeile) => hatMessung && !e.von && (e.wert === null || e.wert === undefined || Number(e.wert) === 0)
      const eigene = einheiten.some((e) => !gedeckt(e))
      ergebnis[person][bereich] = hatMessung && eigene
        ? 'gemischt'
        : hatMessung
          ? 'gemessen'
          : einheiten.length > 0
            ? 'getippt'
            : null
    }
    const waage = (quellen.gewicht ?? []).find((g) => wer(g.user_id) === person && String(g.tag) === tag)
    ergebnis[person].gewicht = waage ? (waage.quelle === 'gemessen' ? 'gemessen' : 'getippt') : null
  }
  return ergebnis
}

/** je person und feld sieben haken, montag bis sonntag */
export function wochenraster(stand: Wochenstand): JePerson<Record<Feld, boolean[]>> {
  const tage = wochentage(stand.montag)
  const zeile = (person: Person) =>
    Object.fromEntries(FELDER.map((feld) => [feld, tage.map((t) => stand.tafel.anzahl(person, feld, t) > 0)])) as Record<Feld, boolean[]>
  return { erijon: zeile('erijon'), koray: zeile('koray') }
}

export type { Bereich, Feld }
