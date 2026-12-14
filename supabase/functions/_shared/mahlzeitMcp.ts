import { formatKcal, pruefeEntwurf } from './mahlzeitEntwurf.ts'
import {
  EXTERN_QUELLE,
  MIN_SECRET_LAENGE,
  pruefeTag,
  sichereSupabaseUrl,
  vergleicheGeheimnis,
  ZIEL_PERSON,
  type DbFehler,
  type MahlzeitImportDatenbank,
} from './mahlzeitImport.ts'
import {
  duellStand,
  einheitEintragen,
  einheitZuruecknehmen,
  ladeKonten,
  TRACKER_ANLEITUNG,
  TRACKER_WERKZEUGE,
  type TrackerErgebnis,
  type TrackerKonten,
  type TrackerMcpDatenbank,
} from './trackerMcp.ts'

/**
 * MCP-Server fuer Claude (claude.ai, „Connector“): Claude traegt im Chat
 * Mahlzeiten fuer erijon ein, zeigt einen Tag an und loescht eigene Fehler.
 * Dazu kommt der Duell-Tracker (`trackerMcp.ts`): Wochenstand lesen und fuer
 * erijon heute eine getippte Einheit eintragen oder zuruecknehmen.
 *
 * Claude schickt bei einem eigenen Connector keinen eigenen Header mit. Das
 * Geheimnis steckt deshalb im Pfad: `/functions/v1/mahlzeit-mcp/<geheimnis>`.
 * Ein falscher oder fehlender Pfad antwortet 404, damit von aussen nicht
 * einmal zu sehen ist, dass hier ein Server steht. Das Geheimnis ist ein
 * anderes als das der Bruecke `mahlzeit-import` (`MAHLZEIT_MCP_SECRET`),
 * damit sich beide getrennt tauschen lassen.
 *
 * Transport: „Streamable HTTP“ ohne Sitzung und ohne SSE. Jede Anfrage ist
 * ein POST mit JSON-RPC, die Antwort ist schlichtes JSON. Wie bei
 * `mahlzeit-import` gibt es hier keine Deno-Globals, damit Vitest den ganzen
 * Weg pruefen kann.
 */

export const FUNCTION_NAME = 'mahlzeit-mcp'
export const MAX_MCP_BYTES = 64 * 1024

/** bekannte protokollstaende, neuester zuerst. unbekannte wuensche bekommen den neuesten */
export const PROTOKOLLE = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const

export type MahlzeitZeile = {
  id: string
  tag: string
  name: string
  kcal: number
  protein: number | null
  quelle: string
  erstellt: string
}

export type MahlzeitMcpDatenbank = MahlzeitImportDatenbank & TrackerMcpDatenbank & {
  ladeTag(userId: string, tag: string): Promise<{ data: MahlzeitZeile[] | null; error: DbFehler | null }>
  /** loescht nur, was die externe ki selbst eingetragen hat */
  loescheExtern(userId: string, id: string): Promise<{ geloescht: boolean; error: DbFehler | null }>
}

export type MahlzeitMcpAbhaengigkeiten = {
  umgebung(name: string): string | undefined
  datenbank(url: string, serviceKey: string): MahlzeitMcpDatenbank
  neueId?: () => string
  jetzt?: () => Date
}

type JsonRpcId = string | number | null
type Nachricht = { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown }
type Werkzeugergebnis = { content: { type: 'text'; text: string }[]; isError?: boolean } | TrackerErgebnis

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
}
const UUID_MUSTER = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const UHRZEIT = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' })

const ANLEITUNG = [
  'Kalorienzähler von Erijon (App „zweikampf“).',
  'Wenn Erijon erzählt oder per Foto zeigt, was er gegessen hat: schätze Kalorien und Protein selbst und trage die Mahlzeit mit mahlzeit_eintragen ein, eine Zeile je Mahlzeit.',
  'Nenne danach kurz die Schätzung und die Tagessumme. Für Fragen wie „wie viel hab ich heute gegessen?“ nimm mahlzeiten_anzeigen.',
  'Hast du dich vertan, lösche deinen Eintrag mit mahlzeit_loeschen und trage neu ein.',
  TRACKER_ANLEITUNG,
].join(' ')

const TAG_SCHEMA = {
  type: 'string',
  pattern: '^\\d{4}-\\d{2}-\\d{2}$',
  description: 'Datum JJJJ-MM-TT. Weglassen = heute (Europe/Berlin).',
}

export const WERKZEUGE = [
  {
    name: 'mahlzeit_eintragen',
    title: 'Mahlzeit eintragen',
    description:
      'Trägt eine Mahlzeit in Erijons Kalorienzähler ein. Kalorien und Protein schätzt du selbst (z. B. aus Foto oder Beschreibung), gerundet auf ganze Zahlen. Eine Mahlzeit = ein Aufruf. Antwort enthält die Tagessumme.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', minLength: 1, maxLength: 80, description: 'Kurzer Name, z. B. „Döner mit Pommes“.' },
        kcal: { type: 'number', minimum: 0, maximum: 5000, description: 'Geschätzte Kilokalorien.' },
        protein: { type: 'number', minimum: 0, maximum: 500, description: 'Geschätztes Protein in Gramm (optional).' },
        tag: TAG_SCHEMA,
      },
      required: ['name', 'kcal'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'mahlzeiten_anzeigen',
    title: 'Mahlzeiten eines Tages',
    description: 'Zeigt alle Mahlzeiten eines Tages mit Uhrzeit, Kalorien, Protein, Herkunft und id, dazu die Summe.',
    inputSchema: {
      type: 'object',
      properties: { tag: TAG_SCHEMA },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'mahlzeit_loeschen',
    title: 'Eigenen Eintrag löschen',
    description:
      'Löscht eine Mahlzeit, die über diesen Connector eingetragen wurde (Herkunft „externe KI“). Einträge aus der App oder von ENI bleiben unangetastet. Die id steht in der Antwort von mahlzeit_eintragen oder mahlzeiten_anzeigen.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'id der Mahlzeit (UUID).' } },
      required: ['id'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  },
  ...TRACKER_WERKZEUGE,
] as const

function antwort(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: body === null ? { 'cache-control': 'no-store', ...extra } : { ...JSON_HEADERS, ...extra },
  })
}

const nichtGefunden = () => antwort(404, { error: 'nicht gefunden.' })

/** das geheimnis aus `/mahlzeit-mcp/<geheimnis>`; alles andere (auch unterpfade) ist kein treffer */
export function geheimnisAusPfad(url: string): string | null {
  const teile = new URL(url).pathname.split('/').filter(Boolean)
  const stelle = teile.lastIndexOf(FUNCTION_NAME)
  if (stelle === -1 || teile.length !== stelle + 2) return null
  try {
    return decodeURIComponent(teile[stelle + 1]!)
  } catch {
    return null
  }
}

function text(t: string, isError = false): Werkzeugergebnis {
  return isError ? { content: [{ type: 'text', text: t }], isError: true } : { content: [{ type: 'text', text: t }] }
}

function proteinText(protein: number | null): string {
  return protein === null ? '' : `, ${protein} g protein`
}

function herkunft(quelle: string): string {
  if (quelle === 'extern') return 'externe KI'
  if (quelle === 'eni') return 'ENI'
  return 'von hand'
}

function summeText(zeilen: readonly MahlzeitZeile[]): string {
  const kcal = zeilen.reduce((s, z) => s + z.kcal, 0)
  const mitProtein = zeilen.filter((z) => z.protein !== null)
  const protein = mitProtein.reduce((s, z) => s + (z.protein ?? 0), 0)
  const anzahl = zeilen.length === 1 ? '1 mahlzeit' : `${zeilen.length} mahlzeiten`
  return `${formatKcal(kcal)} kcal${mitProtein.length ? `, ${protein} g protein` : ''} aus ${anzahl}`
}

/** eine verbindung je anfrage, erst wenn ein werkzeug sie braucht */
class Zugang {
  private db: MahlzeitMcpDatenbank | null = null
  private person: string | null = null
  private konten: TrackerKonten | null = null
  constructor(private readonly abh: MahlzeitMcpAbhaengigkeiten) {}

  private oeffne(): { db: MahlzeitMcpDatenbank } | { fehler: string } {
    if (!this.db) {
      const url = sichereSupabaseUrl(this.abh.umgebung('SUPABASE_URL'))
      const key = this.abh.umgebung('SUPABASE_SERVICE_ROLE_KEY')?.trim() ?? ''
      if (!url || !key) return { fehler: 'server ist nicht vollständig konfiguriert.' }
      try {
        this.db = this.abh.datenbank(url, key)
      } catch {
        return { fehler: 'server ist nicht vollständig konfiguriert.' }
      }
    }
    return { db: this.db }
  }

  async verbinde(): Promise<{ db: MahlzeitMcpDatenbank; userId: string } | { fehler: string }> {
    const offen = this.oeffne()
    if ('fehler' in offen) return offen
    if (!this.person) {
      try {
        const p = await offen.db.findePerson(ZIEL_PERSON)
        if (p.status === 0 || p.error || !p.id) return { fehler: 'zielkonto konnte nicht geladen werden.' }
        this.person = p.id
      } catch {
        return { fehler: 'datenbank ist nicht erreichbar.' }
      }
    }
    return { db: offen.db, userId: this.person }
  }

  /** fuer den tracker: beide konten, damit auch koray gelesen werden kann */
  readonly tracker = async (): Promise<TrackerKonten | { fehler: string }> => {
    if (this.konten) return this.konten
    const offen = this.oeffne()
    if ('fehler' in offen) return offen
    const konten = await ladeKonten(offen.db)
    if ('fehler' in konten) return konten
    this.konten = konten
    return konten
  }
}

async function tagesliste(db: MahlzeitMcpDatenbank, userId: string, tag: string): Promise<MahlzeitZeile[] | null> {
  try {
    const { data, error } = await db.ladeTag(userId, tag)
    return error || !data ? null : data
  } catch {
    return null
  }
}

async function eintragen(args: Record<string, unknown>, zugang: Zugang, abh: MahlzeitMcpAbhaengigkeiten, jetzt: Date) {
  const urteil = pruefeEntwurf({ name: args.name, kcal: args.kcal, protein: args.protein })
  if (!urteil.ok) return text(`nicht eingetragen: ${urteil.grund}`, true)
  const tag = pruefeTag(args.tag, jetzt)
  if (!tag.ok) return text(`nicht eingetragen: ${tag.grund}`, true)

  const verbunden = await zugang.verbinde()
  if ('fehler' in verbunden) return text(`nicht eingetragen: ${verbunden.fehler}`, true)
  const { db, userId } = verbunden

  const id = (abh.neueId ?? (() => crypto.randomUUID()))()
  const { name, kcal, protein } = urteil.entwurf
  try {
    const { data, error, status } = await db.speichereMahlzeit({
      id,
      user_id: userId,
      tag: tag.tag,
      name,
      kcal,
      protein,
      quelle: EXTERN_QUELLE,
    })
    if (status === 0) return text('nicht eingetragen: datenbank ist nicht erreichbar.', true)
    if (error || !data) return text('nicht eingetragen: mahlzeit konnte nicht gespeichert werden.', true)
  } catch {
    return text('nicht eingetragen: datenbank ist nicht erreichbar.', true)
  }

  const zeilen = await tagesliste(db, userId, tag.tag)
  const summe = zeilen ? ` tagessumme ${tag.tag}: ${summeText(zeilen)}.` : ''
  return text(`eingetragen: ${name}, ${formatKcal(kcal)} kcal${proteinText(protein)} am ${tag.tag} (id ${id}).${summe}`)
}

async function anzeigen(args: Record<string, unknown>, zugang: Zugang, jetzt: Date) {
  const tag = pruefeTag(args.tag, jetzt)
  if (!tag.ok) return text(tag.grund, true)
  const verbunden = await zugang.verbinde()
  if ('fehler' in verbunden) return text(verbunden.fehler, true)
  const zeilen = await tagesliste(verbunden.db, verbunden.userId, tag.tag)
  if (!zeilen) return text('mahlzeiten konnten nicht geladen werden.', true)
  if (!zeilen.length) return text(`am ${tag.tag} ist noch nichts eingetragen.`)
  const liste = zeilen.map((z) => {
    const zeit = Number.isNaN(Date.parse(z.erstellt)) ? '' : `${UHRZEIT.format(new Date(z.erstellt))} `
    return `- ${zeit}${z.name}: ${formatKcal(z.kcal)} kcal${proteinText(z.protein)} (${herkunft(z.quelle)}, id ${z.id})`
  })
  return text(`mahlzeiten am ${tag.tag}:\n${liste.join('\n')}\nsumme: ${summeText(zeilen)}.`)
}

async function loeschen(args: Record<string, unknown>, zugang: Zugang) {
  const id = typeof args.id === 'string' ? args.id.trim().toLowerCase() : ''
  if (!UUID_MUSTER.test(id)) return text('id muss eine gültige UUID sein.', true)
  const verbunden = await zugang.verbinde()
  if ('fehler' in verbunden) return text(verbunden.fehler, true)
  try {
    const { geloescht, error } = await verbunden.db.loescheExtern(verbunden.userId, id)
    if (error) return text('löschen hat nicht geklappt.', true)
    if (!geloescht) {
      return text('keine über diesen connector eingetragene mahlzeit mit dieser id. einträge aus der app oder von ENI löscht nur erijon selbst.', true)
    }
  } catch {
    return text('datenbank ist nicht erreichbar.', true)
  }
  return text(`gelöscht (id ${id}).`)
}

function rpcFehler(id: JsonRpcId, code: number, message: string) {
  return { jsonrpc: '2.0', id, error: { code, message } }
}

function rpcErgebnis(id: JsonRpcId, result: unknown) {
  return { jsonrpc: '2.0', id, result }
}

function istId(wert: unknown): wert is JsonRpcId {
  return wert === null || typeof wert === 'string' || (typeof wert === 'number' && Number.isFinite(wert))
}

/** eine json-rpc-nachricht; null heisst: keine antwort (benachrichtigung oder antwort des clients) */
async function bearbeite(
  roh: unknown,
  zugang: Zugang,
  abh: MahlzeitMcpAbhaengigkeiten,
  jetzt: Date
): Promise<unknown | null> {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return rpcFehler(null, -32600, 'ungültige anfrage.')
  const n = roh as Nachricht
  if (typeof n.method !== 'string') return null
  const hatId = 'id' in n && n.id !== undefined
  if (!hatId) return null
  if (!istId(n.id)) return rpcFehler(null, -32600, 'ungültige id.')
  const id = n.id
  const params = n.params && typeof n.params === 'object' && !Array.isArray(n.params) ? (n.params as Record<string, unknown>) : {}

  switch (n.method) {
    case 'initialize': {
      const gewuenscht = params.protocolVersion
      const protocolVersion = PROTOKOLLE.find((v) => v === gewuenscht) ?? PROTOKOLLE[0]
      return rpcErgebnis(id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'zweikampf-essen', title: 'zweikampf: essen', version: '1.1.0' },
        instructions: ANLEITUNG,
      })
    }
    case 'ping':
      return rpcErgebnis(id, {})
    case 'tools/list':
      return rpcErgebnis(id, { tools: WERKZEUGE })
    case 'tools/call': {
      const name = params.name
      const args =
        params.arguments && typeof params.arguments === 'object' && !Array.isArray(params.arguments)
          ? (params.arguments as Record<string, unknown>)
          : {}
      if (name === 'mahlzeit_eintragen') return rpcErgebnis(id, await eintragen(args, zugang, abh, jetzt))
      if (name === 'mahlzeiten_anzeigen') return rpcErgebnis(id, await anzeigen(args, zugang, jetzt))
      if (name === 'mahlzeit_loeschen') return rpcErgebnis(id, await loeschen(args, zugang))
      if (name === 'duell_stand') return rpcErgebnis(id, await duellStand(args, zugang.tracker, jetzt))
      if (name === 'einheit_eintragen') {
        return rpcErgebnis(id, await einheitEintragen(args, zugang.tracker, jetzt, abh.neueId ?? (() => crypto.randomUUID())))
      }
      if (name === 'einheit_zuruecknehmen') return rpcErgebnis(id, await einheitZuruecknehmen(args, zugang.tracker, jetzt))
      return rpcFehler(id, -32602, `unbekanntes werkzeug: ${String(name)}`)
    }
    default:
      return rpcFehler(id, -32601, `unbekannte methode: ${n.method}`)
  }
}

/** vollstaendiger, laufzeitunabhaengiger handler der edge function `mahlzeit-mcp` */
export async function behandleMahlzeitMcp(request: Request, abh: MahlzeitMcpAbhaengigkeiten): Promise<Response> {
  const erwartet = abh.umgebung('MAHLZEIT_MCP_SECRET')?.trim() ?? ''
  if (erwartet.length < MIN_SECRET_LAENGE) return antwort(503, { error: 'server ist nicht vollständig konfiguriert.' })

  const gesendet = geheimnisAusPfad(request.url)
  if (!gesendet || !(await vergleicheGeheimnis(gesendet, erwartet))) return nichtGefunden()

  // ohne sse-strom: GET und DELETE gibt es hier nicht (erlaubt laut spezifikation)
  if (request.method !== 'POST') return antwort(405, { error: 'nur POST ist erlaubt.' }, { allow: 'POST' })

  const angekuendigt = Number(request.headers.get('content-length') ?? 0)
  if (Number.isFinite(angekuendigt) && angekuendigt > MAX_MCP_BYTES) {
    return antwort(413, rpcFehler(null, -32600, 'anfrage ist zu groß.'))
  }
  let geparst: unknown
  try {
    const roh = await request.text()
    if (new TextEncoder().encode(roh).byteLength > MAX_MCP_BYTES) {
      return antwort(413, rpcFehler(null, -32600, 'anfrage ist zu groß.'))
    }
    geparst = JSON.parse(roh)
  } catch {
    return antwort(400, rpcFehler(null, -32700, 'kein gültiges JSON.'))
  }

  const zugang = new Zugang(abh)
  const jetzt = abh.jetzt ? abh.jetzt() : new Date()

  if (Array.isArray(geparst)) {
    if (!geparst.length) return antwort(400, rpcFehler(null, -32600, 'leerer stapel.'))
    const antworten: unknown[] = []
    for (const teil of geparst) {
      const a = await bearbeite(teil, zugang, abh, jetzt)
      if (a !== null) antworten.push(a)
    }
    return antworten.length ? antwort(200, antworten) : antwort(202, null)
  }

  const a = await bearbeite(geparst, zugang, abh, jetzt)
  return a === null ? antwort(202, null) : antwort(200, a)
}
