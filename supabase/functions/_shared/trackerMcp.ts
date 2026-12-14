import { BEREICHE, FELDER, istBereich } from './duellPunkte.ts'
import type { Bereich, Feld } from './duellPunkte.ts'
import { berlinerTag, pruefeTag, ZIEL_PERSON } from './mahlzeitImport.ts'
import type { DbFehler } from './mahlzeitImport.ts'
import {
  kalenderwoche,
  montagVon,
  PERSONEN,
  tagesquellen,
  wochenraster,
  wochenstand,
  wochentage,
} from './wochenstand.ts'
import type { JePerson, Person, Tagesquelle } from './wochenstand.ts'

/**
 * Der Duell-Tracker im Claude-Connector (`mahlzeit-mcp`): Wochenstand lesen,
 * fuer Erijon eine getippte Einheit eintragen oder zuruecknehmen. Gedacht fuer
 * das iPhone-Widget „Duell-Tafel“ in der Claude-App: ein Tipp, ein Aufruf,
 * und die Antwort ist schon der neue Stand.
 *
 * Geschrieben wird nur fuer erijon (`ZIEL_PERSON`) und nur heute, so wie die
 * App es zulaesst (`editierbar` gilt in App.tsx nur fuer `heuteKey`). Damit
 * kann nie die Zukunft und nie eine abgerechnete Woche veraendert werden.
 * Koray wird nur gelesen. Die Punkte rechnet `wochenstand`, dieselbe Funktion
 * wie in der Lage fuer ENI.
 */

type Zeile = Record<string, unknown>
type Lesen = Promise<{ data: Zeile[] | null; error: DbFehler | null }>

export type TrackerMcpDatenbank = {
  /** beide konten mit ihrer person */
  ladeProfile(): Promise<{ data: { id: string; person: string }[] | null; error: DbFehler | null; status?: number }>
  /** einheiten mit `tag` von bis bis (lokale tage, beide eingeschlossen) */
  ladeEinheiten(von: string, bis: string): Lesen
  /** aufenthalte mit `ankunft` ab `abIso` und vor `vorIso` */
  ladeAufenthalte(abIso: string, vorIso: string): Lesen
  /**
   * gewicht mit `tag` von bis bis; mit `mitQuelle` samt spalte `quelle`.
   * die spalte wird getrennt ausgerollt und fehlt in produktion noch.
   */
  ladeGewicht(von: string, bis: string, mitQuelle: boolean): Lesen
  /** ansagen, deren letzter tag `bis` zwischen von und bis liegt */
  ladeAnsagen(von: string, bis: string): Lesen
  /**
   * legt die einheit an, wenn ihre id frei ist, und liefert die zeile, die
   * unter der id steht — neu oder schon vorhanden. dieselbe id zweimal legt
   * nichts doppelt an.
   */
  legeEinheitAn(zeile: {
    id: string
    user_id: string
    bereich: Bereich
    tag: string
    wert: null
    erfasst: string
  }): Promise<{ data: Zeile | null; error: DbFehler | null; status?: number }>
  /** loescht genau diese einheit, nur wenn sie dem konto gehoert und keinen wert hat */
  loescheGetippteEinheit(userId: string, id: string): Promise<{ geloescht: boolean; error: DbFehler | null }>
}

export type Aenderung = 'eingetragen' | 'zurueckgenommen' | 'keine'

export type DuellStand = {
  stand: string
  heute: string
  woche: { kw: number; von: string; bis: string; restTage: number; maximum: number }
  punkte: JePerson<number>
  feldpunkte: JePerson<number>
  ansagepunkte: JePerson<number>
  heuteFelder: JePerson<Record<Feld, Tagesquelle>>
  ruecknehmbar: Record<Bereich, boolean>
  raster: JePerson<Record<Feld, boolean[]>>
  aenderung: Aenderung | null
}

/** fuenf felder an sieben tagen */
export const WOCHEN_MAXIMUM = FELDER.length * 7

const UUID_MUSTER = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** dasselbe fuer das json-schema; `pattern` kennt keinen schalter fuer gross und klein */
const UUID_PATTERN = '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'

// ------------------------------------------------------------- werkzeuge

const TAG_SCHEMA = {
  type: 'string',
  pattern: '^\\d{4}-\\d{2}-\\d{2}$',
  description: 'Datum JJJJ-MM-TT. Weglassen = heute (Europe/Berlin).',
} as const

const BEREICH_SCHEMA = {
  type: 'string',
  enum: BEREICHE,
  description: 'Feld des Duells: lernen, gym (Training), boxen oder lesen.',
} as const

const ZAHLEN = {
  type: 'object',
  properties: { erijon: { type: 'integer' }, koray: { type: 'integer' } },
  required: ['erijon', 'koray'],
  additionalProperties: false,
} as const

const QUELLE = { type: ['string', 'null'], enum: ['getippt', 'gemessen', 'gemischt', null] } as const

const FELDER_SCHEMA = <T>(wert: T) => ({
  type: 'object',
  properties: Object.fromEntries(FELDER.map((feld) => [feld, wert])),
  required: [...FELDER],
  additionalProperties: false,
})

const JE_PERSON = <T>(wert: T) => ({
  type: 'object',
  properties: { erijon: wert, koray: wert },
  required: ['erijon', 'koray'],
  additionalProperties: false,
})

const SIEBEN_TAGE = { type: 'array', items: { type: 'boolean' }, minItems: 7, maxItems: 7 } as const

/** die form jeder erfolgreichen antwort der drei werkzeuge */
export const STAND_SCHEMA = {
  type: 'object',
  properties: {
    stand: { type: 'string', description: 'Zeitpunkt der Abfrage, UTC.' },
    heute: { type: 'string', description: 'Heutiger Tag in Europe/Berlin.' },
    woche: {
      type: 'object',
      properties: {
        kw: { type: 'integer' },
        von: { type: 'string', description: 'Montag.' },
        bis: { type: 'string', description: 'Sonntag.' },
        restTage: { type: 'integer', description: 'Tage nach heute bis Sonntag.' },
        maximum: { type: 'integer', description: 'Höchstmögliche Feldpunkte je Person.' },
      },
      required: ['kw', 'von', 'bis', 'restTage', 'maximum'],
      additionalProperties: false,
    },
    punkte: { ...ZAHLEN, description: 'Wertung der Woche wie im Duell der App: Feldpunkte plus Ansagepunkte.' },
    feldpunkte: { ...ZAHLEN, description: 'Ein Punkt je Feld und Tag.' },
    ansagepunkte: ZAHLEN,
    heuteFelder: { ...JE_PERSON(FELDER_SCHEMA(QUELLE)), description: 'Herkunft jedes Feldes heute; null = offen.' },
    ruecknehmbar: {
      type: 'object',
      properties: Object.fromEntries(BEREICHE.map((b) => [b, { type: 'boolean' }])),
      required: [...BEREICHE],
      additionalProperties: false,
      description: 'Ob einheit_zuruecknehmen für Erijon heute in diesem Feld etwas löschen würde.',
    },
    raster: { ...JE_PERSON(FELDER_SCHEMA(SIEBEN_TAGE)), description: 'Montag bis Sonntag, erledigt ja/nein.' },
    aenderung: { type: ['string', 'null'], enum: ['eingetragen', 'zurueckgenommen', 'keine', null] },
  },
  required: ['stand', 'heute', 'woche', 'punkte', 'feldpunkte', 'ansagepunkte', 'heuteFelder', 'ruecknehmbar', 'raster', 'aenderung'],
  additionalProperties: false,
} as const

export const TRACKER_WERKZEUGE = [
  {
    name: 'duell_stand',
    title: 'Duell-Stand der Woche',
    description:
      'Wochenstand Erijon gegen Koray (Montag bis Sonntag) wie im Duell der App: Punkte, Feldpunkte, Ansagepunkte, die fünf Felder von heute mit ihrer Herkunft und das Wochenraster. Antwort ist JSON.',
    inputSchema: {
      type: 'object',
      properties: { tag: { ...TAG_SCHEMA, description: 'Ein Tag der gewünschten Woche, JJJJ-MM-TT. Weglassen = diese Woche.' } },
      additionalProperties: false,
    },
    outputSchema: STAND_SCHEMA,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'einheit_eintragen',
    title: 'Einheit eintragen',
    description:
      'Trägt für Erijon heute eine getippte Einheit in einem Feld ein (ohne Minuten). Ein Feld zählt einen Punkt je Tag, egal wie viele Einheiten. Nur heute, nie für Koray. Mit derselben id zweimal aufgerufen, entsteht keine zweite Einheit. Antwort ist der neue Stand wie bei duell_stand.',
    inputSchema: {
      type: 'object',
      properties: {
        bereich: BEREICH_SCHEMA,
        id: { type: 'string', pattern: UUID_PATTERN, description: 'Optionale UUID gegen Doppeleinträge bei Wiederholung. Weglassen = der Server erzeugt eine.' },
        tag: { ...TAG_SCHEMA, description: 'Nur heute (Europe/Berlin) ist erlaubt. Weglassen = heute.' },
      },
      required: ['bereich'],
      additionalProperties: false,
    },
    outputSchema: STAND_SCHEMA,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'einheit_zuruecknehmen',
    title: 'Einheit zurücknehmen',
    description:
      'Löscht Erijons neueste getippte Einheit ohne Minuten oder Seiten in diesem Feld von heute. Einheiten mit Wert, Messungen, Gewicht und alles von Koray bleiben unangetastet. Gibt es nichts zu löschen, ist das kein Fehler: aenderung ist dann "keine". Antwort ist der neue Stand wie bei duell_stand.',
    inputSchema: {
      type: 'object',
      properties: {
        bereich: BEREICH_SCHEMA,
        tag: { ...TAG_SCHEMA, description: 'Nur heute (Europe/Berlin) ist erlaubt. Weglassen = heute.' },
      },
      required: ['bereich'],
      additionalProperties: false,
    },
    outputSchema: STAND_SCHEMA,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  },
] as const

export const TRACKER_ANLEITUNG =
  'Duell-Tracker: Erzählt Erijon im Chat, dass er heute gelernt, trainiert (gym), geboxt oder gelesen hat, darfst du das mit einheit_eintragen eintragen, ein Aufruf je Feld. Den Wochenstand gegen Koray zeigt duell_stand; einen Fehltipp von heute nimmt einheit_zuruecknehmen zurück.'

// ------------------------------------------------------------ ergebnisse

export type TrackerErgebnis =
  | { content: { type: 'text'; text: string }[]; structuredContent: DuellStand }
  | { content: { type: 'text'; text: string }[]; isError: true }

function fehler(text: string): TrackerErgebnis {
  return { content: [{ type: 'text', text }], isError: true }
}

function ergebnis(stand: DuellStand): TrackerErgebnis {
  return { content: [{ type: 'text', text: JSON.stringify(stand) }], structuredContent: stand }
}

// ---------------------------------------------------------------- zugang

export type TrackerKonten = { db: TrackerMcpDatenbank; wer: (id: unknown) => Person | null; erijon: string }

/** die verbindung je anfrage; liefert die datenbank und beide konten */
export type TrackerVerbindung = () => Promise<TrackerKonten | { fehler: string }>

export async function ladeKonten(db: TrackerMcpDatenbank): Promise<TrackerKonten | { fehler: string }> {
  try {
    const { data, error, status } = await db.ladeProfile()
    if (status === 0) return { fehler: 'datenbank ist nicht erreichbar.' }
    if (error || !data) return { fehler: 'konten konnten nicht geladen werden.' }
    const personen = new Map<string, Person>()
    for (const zeile of data) {
      if ((PERSONEN as readonly string[]).includes(zeile.person)) personen.set(String(zeile.id), zeile.person as Person)
    }
    const erijon = [...personen].find(([, person]) => person === ZIEL_PERSON)?.[0]
    if (!erijon) return { fehler: 'zielkonto konnte nicht geladen werden.' }
    return { db, wer: (id) => personen.get(String(id)) ?? null, erijon }
  } catch {
    return { fehler: 'datenbank ist nicht erreichbar.' }
  }
}

// ----------------------------------------------------------------- lesen

type TrackerZeilen = { einheiten: Zeile[]; aufenthalte: Zeile[]; gewicht: Zeile[]; ansagen: Zeile[] }

function verschiebe(tag: string, tage: number): string {
  const datum = new Date(`${tag}T12:00:00Z`)
  datum.setUTCDate(datum.getUTCDate() + tage)
  return datum.toISOString().slice(0, 10)
}

/** fehlende spalte, von postgres oder aus dem schema-cache von postgrest */
const FEHLENDE_SPALTE = new Set(['42703', 'PGRST204'])

/**
 * `gewicht.quelle` wird getrennt ausgerollt, wie die App es in supabase.ts
 * behandelt: fehlt die Spalte, gilt jede Zahl als getippt, statt dass der
 * ganze Stand scheitert. Kommt die Spalte, wird sie ohne Deploy gelesen.
 */
async function ladeGewicht(db: TrackerMcpDatenbank, von: string, bis: string) {
  const mit = await db.ladeGewicht(von, bis, true)
  if (mit.error && FEHLENDE_SPALTE.has(String(mit.error.code ?? ''))) return db.ladeGewicht(von, bis, false)
  return mit
}

/**
 * Die drei Tabellen der Tafel fuer lokale Tage von bis bis. Aufenthalte mit
 * einem Tag Puffer in UTC: ein berliner Tag beginnt am Vorabend um 22 oder
 * 23 Uhr UTC. Was ausserhalb liegt, laesst die Tafel von selbst weg.
 */
async function ladeZeitraum(db: TrackerMcpDatenbank, von: string, bis: string) {
  const [einheiten, aufenthalte, gewicht] = await Promise.all([
    db.ladeEinheiten(von, bis),
    db.ladeAufenthalte(`${verschiebe(von, -1)}T00:00:00Z`, `${verschiebe(bis, 1)}T00:00:00Z`),
    ladeGewicht(db, von, bis),
  ])
  if (einheiten.error || aufenthalte.error || gewicht.error || !einheiten.data || !aufenthalte.data || !gewicht.data) return null
  return { einheiten: einheiten.data, aufenthalte: aufenthalte.data, gewicht: gewicht.data }
}

/** die woche und, wenn heute nicht in ihr liegt, zusaetzlich heute */
async function ladeLage(db: TrackerMcpDatenbank, montag: string, heute: string): Promise<TrackerZeilen | null> {
  const sonntag = verschiebe(montag, 6)
  const zeitraeume: [string, string][] = [[montag, sonntag]]
  if (heute < montag || heute > sonntag) zeitraeume.push([heute, heute])
  try {
    const [teile, ansagen] = await Promise.all([
      Promise.all(zeitraeume.map(([von, bis]) => ladeZeitraum(db, von, bis))),
      db.ladeAnsagen(montag, sonntag),
    ])
    if (teile.some((teil) => teil === null) || ansagen.error || !ansagen.data) return null
    const gesehen = new Set<string>()
    const aufenthalte = teile.flatMap((teil) => teil!.aufenthalte).filter((a) => {
      // die puffer zweier zeitraeume koennen sich ueberlappen
      const schluessel = a.id === undefined ? `${a.user_id}|${a.bereich}|${a.ankunft}` : String(a.id)
      if (gesehen.has(schluessel)) return false
      gesehen.add(schluessel)
      return true
    })
    return {
      einheiten: teile.flatMap((teil) => teil!.einheiten),
      aufenthalte,
      gewicht: teile.flatMap((teil) => teil!.gewicht),
      ansagen: ansagen.data,
    }
  } catch {
    return null
  }
}

const ohneWert = (e: Zeile) => (e.wert ?? null) === null

/** erijons getippte einheiten ohne wert in diesem feld an diesem tag, neueste zuerst */
function loeschbare(zeilen: TrackerZeilen, konten: TrackerKonten, bereich: Bereich, tag: string): Zeile[] {
  const zeit = (e: Zeile) => String(e.erstellt ?? e.erfasst ?? '')
  return zeilen.einheiten
    .filter((e) => String(e.user_id) === konten.erijon && e.bereich === bereich && String(e.tag) === tag && ohneWert(e))
    .sort((a, b) => zeit(b).localeCompare(zeit(a)) || String(b.id).localeCompare(String(a.id)))
}

/** baut die antwort aus den gelesenen zeilen. rechnet nichts selbst, was `wochenstand` weiss */
export function baueDuellStand(
  zeilen: TrackerZeilen,
  konten: TrackerKonten,
  tag: string,
  jetzt: Date,
  aenderung: Aenderung | null,
): DuellStand {
  const heute = berlinerTag(jetzt)
  const stand = wochenstand(zeilen, konten.wer, berlinerTag, tag, heute)
  return {
    stand: jetzt.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    heute,
    woche: {
      kw: kalenderwoche(stand.montag),
      von: stand.montag,
      bis: stand.sonntag,
      restTage: wochentage(stand.montag).filter((t) => t > heute).length,
      maximum: WOCHEN_MAXIMUM,
    },
    punkte: stand.punkte,
    feldpunkte: stand.feldpunkte,
    ansagepunkte: stand.ansagepunkte,
    heuteFelder: tagesquellen(zeilen, konten.wer, berlinerTag, heute),
    ruecknehmbar: Object.fromEntries(
      BEREICHE.map((bereich) => [bereich, loeschbare(zeilen, konten, bereich, heute).length > 0]),
    ) as Record<Bereich, boolean>,
    raster: wochenraster(stand),
    aenderung,
  }
}

// ------------------------------------------------------------- werkzeuge

/** nur heute: das laesst auch die app zu */
function nurHeute(roh: unknown, jetzt: Date): { ok: true; tag: string } | { ok: false; grund: string } {
  const tag = pruefeTag(roh, jetzt)
  if (!tag.ok) return tag
  const heute = berlinerTag(jetzt)
  if (tag.tag > heute) return { ok: false, grund: `${tag.tag} liegt in der zukunft. einheiten gibt es nur für heute (${heute}).` }
  if (tag.tag < heute) return { ok: false, grund: `${tag.tag} ist vorbei. wie in der app gehen einheiten nur für heute (${heute}).` }
  return tag
}

function pruefeBereich(roh: unknown): { ok: true; bereich: Bereich } | { ok: false; grund: string } {
  return istBereich(roh) ? { ok: true, bereich: roh } : { ok: false, grund: 'bereich muss lernen, gym, boxen oder lesen sein.' }
}

const NICHT_GELADEN = 'stand konnte nicht geladen werden.'

export async function duellStand(args: Zeile, verbinde: TrackerVerbindung, jetzt: Date): Promise<TrackerErgebnis> {
  const tag = pruefeTag(args.tag, jetzt)
  if (!tag.ok) return fehler(tag.grund)
  const konten = await verbinde()
  if ('fehler' in konten) return fehler(konten.fehler)
  const zeilen = await ladeLage(konten.db, montagVon(tag.tag), berlinerTag(jetzt))
  if (!zeilen) return fehler(NICHT_GELADEN)
  return ergebnis(baueDuellStand(zeilen, konten, tag.tag, jetzt, null))
}

export async function einheitEintragen(
  args: Zeile,
  verbinde: TrackerVerbindung,
  jetzt: Date,
  neueId: () => string,
): Promise<TrackerErgebnis> {
  const bereich = pruefeBereich(args.bereich)
  if (!bereich.ok) return fehler(`nicht eingetragen: ${bereich.grund}`)
  const tag = nurHeute(args.tag, jetzt)
  if (!tag.ok) return fehler(`nicht eingetragen: ${tag.grund}`)
  let id: string
  if (args.id === undefined || args.id === null || args.id === '') id = neueId()
  else if (typeof args.id === 'string' && UUID_MUSTER.test(args.id.trim())) id = args.id.trim().toLowerCase()
  else return fehler('nicht eingetragen: id muss eine gültige UUID sein.')

  const konten = await verbinde()
  if ('fehler' in konten) return fehler(`nicht eingetragen: ${konten.fehler}`)

  try {
    const { data, error, status } = await konten.db.legeEinheitAn({
      id,
      user_id: konten.erijon,
      bereich: bereich.bereich,
      tag: tag.tag,
      wert: null,
      erfasst: jetzt.toISOString(),
    })
    if (status === 0) return fehler('nicht eingetragen: datenbank ist nicht erreichbar.')
    if (error || !data) return fehler('nicht eingetragen: einheit konnte nicht gespeichert werden.')
    // dieselbe id unter einer anderen einheit: nichts ueberschreiben, ehrlich melden
    if (String(data.user_id) !== konten.erijon || data.bereich !== bereich.bereich || String(data.tag) !== tag.tag) {
      return fehler('nicht eingetragen: diese id gehört schon zu einer anderen einheit.')
    }
  } catch {
    return fehler('nicht eingetragen: datenbank ist nicht erreichbar.')
  }

  const zeilen = await ladeLage(konten.db, montagVon(tag.tag), tag.tag)
  // geschrieben ist sie; ein wiederholter aufruf mit derselben id ist sicher
  if (!zeilen) return fehler(`eingetragen (id ${id}), aber der ${NICHT_GELADEN}`)
  return ergebnis(baueDuellStand(zeilen, konten, tag.tag, jetzt, 'eingetragen'))
}

export async function einheitZuruecknehmen(args: Zeile, verbinde: TrackerVerbindung, jetzt: Date): Promise<TrackerErgebnis> {
  const bereich = pruefeBereich(args.bereich)
  if (!bereich.ok) return fehler(`nichts zurückgenommen: ${bereich.grund}`)
  const tag = nurHeute(args.tag, jetzt)
  if (!tag.ok) return fehler(`nichts zurückgenommen: ${tag.grund}`)

  const konten = await verbinde()
  if ('fehler' in konten) return fehler(`nichts zurückgenommen: ${konten.fehler}`)
  const montag = montagVon(tag.tag)
  let zeilen = await ladeLage(konten.db, montag, tag.tag)
  if (!zeilen) return fehler(`nichts zurückgenommen: ${NICHT_GELADEN}`)

  const kandidat = loeschbare(zeilen, konten, bereich.bereich, tag.tag)[0]
  if (!kandidat) return ergebnis(baueDuellStand(zeilen, konten, tag.tag, jetzt, 'keine'))

  try {
    const { geloescht, error } = await konten.db.loescheGetippteEinheit(konten.erijon, String(kandidat.id))
    if (error) return fehler('nichts zurückgenommen: löschen hat nicht geklappt.')
    if (geloescht) {
      const ohne = { ...zeilen, einheiten: zeilen.einheiten.filter((e) => e !== kandidat) }
      return ergebnis(baueDuellStand(ohne, konten, tag.tag, jetzt, 'zurueckgenommen'))
    }
  } catch {
    return fehler('nichts zurückgenommen: datenbank ist nicht erreichbar.')
  }

  // inzwischen geaendert oder weg (z. b. in der app): frisch lesen, nichts behaupten
  zeilen = await ladeLage(konten.db, montag, tag.tag)
  if (!zeilen) return fehler(`nichts zurückgenommen: ${NICHT_GELADEN}`)
  return ergebnis(baueDuellStand(zeilen, konten, tag.tag, jetzt, 'keine'))
}
