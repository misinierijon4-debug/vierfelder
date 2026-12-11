import { pruefeEntwurf } from './mahlzeitEntwurf.ts'

/**
 * External bridge handler for importing AI-estimated meals for Erijon.
 * Keeps Deno globals out of the module so the full request flow can be tested
 * directly in Vitest and against an embedded PostgreSQL instance.
 */

export const ZIEL_PERSON = 'erijon'
export const EXTERN_QUELLE = 'extern' as const
export const MIN_SECRET_LAENGE = 32
export const MAX_PAYLOAD_BYTES = 16 * 1024

export type DbFehler = { code?: string; message?: string }

export type GespeicherteMahlzeit = {
  id: string
  tag: string
  name: string
  kcal: number
  protein: number | null
  quelle: typeof EXTERN_QUELLE
  erstellt: string
}

export type MahlzeitImportDatenbank = {
  findePerson(person: string): Promise<{ id: string | null; error: DbFehler | null; status?: number }>
  speichereMahlzeit(zeile: {
    id: string
    user_id: string
    tag: string
    name: string
    kcal: number
    protein: number | null
    quelle: typeof EXTERN_QUELLE
  }): Promise<{ data: GespeicherteMahlzeit | null; error: DbFehler | null; status?: number }>
}

export type MahlzeitImportAbhaengigkeiten = {
  umgebung(name: string): string | undefined
  datenbank(url: string, serviceKey: string): MahlzeitImportDatenbank
  neueId?: () => string
  jetzt?: () => Date
}

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
}

const UUID_MUSTER = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATUM_MUSTER = /^(\d{4})-(\d{2})-(\d{2})$/
const BERLIN_DATUM = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const VERBOTENE_QUERY_KEYS = ['secret', 'token', 'key', 't']

function antwort(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS })
}

/** Validates that the configured Supabase URL is HTTPS (or localhost HTTP for tests). */
export function sichereSupabaseUrl(roh: string | undefined): string | null {
  if (!roh?.trim()) return null
  try {
    const url = new URL(roh.trim())
    const lokal = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && lokal)) return null
    if (url.username || url.password || url.search || url.hash) return null
    return url.toString().replace(/\/$/, '')
  } catch {
    return null
  }
}

/** Constant-time equality over SHA-256 digests to avoid timing and length leaks. */
export async function vergleicheGeheimnis(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder()
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(a)),
    crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ])
  const bytesA = new Uint8Array(hashA)
  const bytesB = new Uint8Array(hashB)
  let diff = 0
  for (let i = 0; i < bytesA.length; i += 1) {
    diff |= bytesA[i]! ^ bytesB[i]!
  }
  return diff === 0
}

/** Extracts the bridge secret from x-mahlzeit-secret or a Bearer Authorization header. */
function liesGeheimnis(request: Request): string {
  const direkt = request.headers.get('x-mahlzeit-secret')?.trim()
  if (direkt) return direkt
  const auth = request.headers.get('authorization')?.trim() ?? ''
  const treffer = /^bearer\s+(.+)$/i.exec(auth)
  return treffer ? treffer[1]!.trim() : ''
}

/** Formats a Date as YYYY-MM-DD in Europe/Berlin local time. */
export function berlinerTag(jetzt: Date): string {
  return BERLIN_DATUM.format(jetzt)
}

/** Validates an optional YYYY-MM-DD calendar date, defaulting to today in Europe/Berlin. */
export function pruefeTag(
  roh: unknown,
  jetzt: Date
): { ok: true; tag: string } | { ok: false; grund: string } {
  if (roh === undefined || roh === null) return { ok: true, tag: berlinerTag(jetzt) }
  if (typeof roh !== 'string') return { ok: false, grund: 'tag muss das format JJJJ-MM-TT haben.' }
  const sauber = roh.trim()
  if (sauber === '') return { ok: true, tag: berlinerTag(jetzt) }
  const treffer = DATUM_MUSTER.exec(sauber)
  if (!treffer) return { ok: false, grund: 'tag muss das format JJJJ-MM-TT haben.' }
  const jahr = Number(treffer[1])
  const monat = Number(treffer[2])
  const tag = Number(treffer[3])
  const datum = new Date(Date.UTC(jahr, monat - 1, tag))
  const gueltig =
    datum.getUTCFullYear() === jahr &&
    datum.getUTCMonth() + 1 === monat &&
    datum.getUTCDate() === tag &&
    jahr >= 2020 &&
    jahr <= 2100
  if (!gueltig) return { ok: false, grund: 'tag ist kein gültiges kalenderdatum.' }
  return { ok: true, tag: sauber }
}

/** Validates an optional caller-supplied UUID for idempotent retries. */
function pruefeId(
  roh: unknown,
  neueId: () => string
): { ok: true; id: string } | { ok: false; grund: string } {
  if (roh === undefined || roh === null || roh === '') return { ok: true, id: neueId() }
  if (typeof roh !== 'string' || !UUID_MUSTER.test(roh.trim())) {
    return { ok: false, grund: 'id muss eine gültige UUID sein.' }
  }
  return { ok: true, id: roh.trim().toLowerCase() }
}

/** Complete, runtime-independent request handler for the mahlzeit-import Edge Function. */
export async function behandleMahlzeitImport(
  request: Request,
  abhaengigkeiten: MahlzeitImportAbhaengigkeiten
): Promise<Response> {
  if (request.method !== 'POST') {
    return antwort(405, { error: 'nur POST ist erlaubt.' })
  }

  // Reject secrets passed in query parameters so they do not end up in access logs.
  const params = new URL(request.url).searchParams
  if (VERBOTENE_QUERY_KEYS.some((key) => params.has(key))) {
    return antwort(400, {
      error: 'der schlüssel gehört in den header x-mahlzeit-secret, nicht in die URL.',
    })
  }

  // Fail closed when the server secret is missing or unexpectedly short.
  const erwartet = abhaengigkeiten.umgebung('MAHLZEIT_IMPORT_SECRET')?.trim() ?? ''
  if (erwartet.length < MIN_SECRET_LAENGE) {
    return antwort(503, { error: 'server ist nicht vollständig konfiguriert.' })
  }

  const gesendet = liesGeheimnis(request)
  if (!gesendet || !(await vergleicheGeheimnis(gesendet, erwartet))) {
    return antwort(401, { error: 'schlüssel fehlt oder ist ungültig.' })
  }

  const angekuendigt = Number(request.headers.get('content-length') ?? 0)
  if (Number.isFinite(angekuendigt) && angekuendigt > MAX_PAYLOAD_BYTES) {
    return antwort(413, { error: 'anfrage ist zu groß.' })
  }

  let body: Record<string, unknown>
  try {
    const roh = await request.text()
    if (new TextEncoder().encode(roh).byteLength > MAX_PAYLOAD_BYTES) {
      return antwort(413, { error: 'anfrage ist zu groß.' })
    }
    const geparst: unknown = JSON.parse(roh)
    if (!geparst || typeof geparst !== 'object' || Array.isArray(geparst)) {
      return antwort(400, { error: 'body muss ein JSON-objekt sein.' })
    }
    body = geparst as Record<string, unknown>
  } catch {
    return antwort(400, { error: 'body ist kein gültiges JSON.' })
  }

  // Apply the exact same validation rules as the web app's pruefeEntwurf.
  const entwurfUrteil = pruefeEntwurf({
    name: body.name,
    kcal: body.kcal,
    protein: body.protein,
  })
  if (!entwurfUrteil.ok) {
    return antwort(400, { error: entwurfUrteil.grund, feld: entwurfUrteil.feld })
  }

  const jetzt = abhaengigkeiten.jetzt ? abhaengigkeiten.jetzt() : new Date()
  const tagUrteil = pruefeTag(body.tag, jetzt)
  if (!tagUrteil.ok) {
    return antwort(400, { error: tagUrteil.grund, feld: 'tag' })
  }

  const neueId = abhaengigkeiten.neueId ?? (() => crypto.randomUUID())
  const idUrteil = pruefeId(body.id, neueId)
  if (!idUrteil.ok) {
    return antwort(400, { error: idUrteil.grund, feld: 'id' })
  }

  const url = sichereSupabaseUrl(abhaengigkeiten.umgebung('SUPABASE_URL'))
  const serviceKey = abhaengigkeiten.umgebung('SUPABASE_SERVICE_ROLE_KEY')?.trim() ?? ''
  if (!url || !serviceKey) {
    return antwort(503, { error: 'server ist nicht vollständig konfiguriert.' })
  }

  let db: MahlzeitImportDatenbank
  try {
    db = abhaengigkeiten.datenbank(url, serviceKey)
  } catch {
    return antwort(503, { error: 'server ist nicht vollständig konfiguriert.' })
  }

  let personAntwort: { id: string | null; error: DbFehler | null; status?: number }
  try {
    personAntwort = await db.findePerson(ZIEL_PERSON)
  } catch {
    return antwort(502, { error: 'datenbank ist nicht erreichbar.' })
  }

  if (personAntwort.status === 0) {
    return antwort(502, { error: 'datenbank ist nicht erreichbar.' })
  }
  if (personAntwort.error || !personAntwort.id) {
    return antwort(500, { error: 'zielkonto konnte nicht geladen werden.' })
  }

  let speicherAntwort: { data: GespeicherteMahlzeit | null; error: DbFehler | null; status?: number }
  try {
    speicherAntwort = await db.speichereMahlzeit({
      id: idUrteil.id,
      user_id: personAntwort.id,
      tag: tagUrteil.tag,
      name: entwurfUrteil.entwurf.name,
      kcal: entwurfUrteil.entwurf.kcal,
      protein: entwurfUrteil.entwurf.protein,
      quelle: EXTERN_QUELLE,
    })
  } catch {
    return antwort(502, { error: 'datenbank ist nicht erreichbar.' })
  }

  if (speicherAntwort.status === 0) {
    return antwort(502, { error: 'datenbank ist nicht erreichbar.' })
  }
  if (speicherAntwort.error) {
    if (speicherAntwort.error.code === '23505') {
      return antwort(409, { error: 'dieser eintrag existiert bereits.', code: 'duplikat' })
    }
    return antwort(500, { error: 'mahlzeit konnte nicht gespeichert werden.' })
  }
  if (!speicherAntwort.data) {
    return antwort(500, { error: 'mahlzeit wurde nicht bestätigt.' })
  }

  return antwort(201, { ok: true, mahlzeit: speicherAntwort.data })
}
