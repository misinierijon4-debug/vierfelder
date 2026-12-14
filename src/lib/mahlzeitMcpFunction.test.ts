import { describe, expect, it, vi } from 'vitest'
import {
  behandleMahlzeitMcp,
  geheimnisAusPfad,
  PROTOKOLLE,
  WERKZEUGE,
  type MahlzeitMcpAbhaengigkeiten,
  type MahlzeitZeile,
} from '../../supabase/functions/_shared/mahlzeitMcp'
import { TRACKER_WERKZEUGE } from '../../supabase/functions/_shared/trackerMcp'

const GEHEIM = 'g'.repeat(48)
const ERIJON = '11111111-1111-4111-8111-111111111111'
const KORAY = '22222222-2222-4222-8222-222222222222'
const NEU = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const BASIS = 'http://localhost:9999/mahlzeit-mcp'

type Zeile = Record<string, unknown>
/** die tabellen des duell-trackers, so wie supabase sie liefert */
type Tracker = {
  einheiten?: Zeile[]
  aufenthalte?: Zeile[]
  gewicht?: Zeile[]
  ansagen?: Zeile[]
  lesefehler?: boolean
  /** wie heute in produktion: `gewicht.quelle` ist noch nicht ausgerollt */
  ohneGewichtQuelle?: boolean
  /** jeder andere fehler beim gewicht */
  gewichtKaputt?: boolean
}

function aufbau(o: { env?: Record<string, string | undefined>; zeilen?: MahlzeitZeile[]; geloescht?: boolean; speichernFehler?: boolean; tracker?: Tracker } = {}) {
  const env: Record<string, string | undefined> = {
    SUPABASE_URL: 'https://projekt.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_server_only',
    MAHLZEIT_MCP_SECRET: GEHEIM,
    ...o.env,
  }
  const zeilen: MahlzeitZeile[] = [...(o.zeilen ?? [])]
  const findePerson = vi.fn(async () => ({ id: ERIJON, error: null }))
  const speichereMahlzeit = vi.fn(async (z: { id: string; user_id: string; tag: string; name: string; kcal: number; protein: number | null; quelle: 'extern' }) => {
    if (o.speichernFehler) return { data: null, error: { code: '500', message: 'kaputt' } }
    const zeile = { id: z.id, tag: z.tag, name: z.name, kcal: z.kcal, protein: z.protein, quelle: z.quelle, erstellt: '2026-12-11T12:30:00.000Z' }
    zeilen.push(zeile)
    return { data: zeile, error: null }
  })
  const ladeTag = vi.fn(async (_u: string, tag: string) => ({ data: zeilen.filter((z) => z.tag === tag), error: null }))
  const loescheExtern = vi.fn(async () => ({ geloescht: o.geloescht ?? true, error: null }))

  // duell-tracker: tabellen im speicher, gefiltert wie die abfragen in index.ts
  const t = {
    einheiten: [...(o.tracker?.einheiten ?? [])],
    aufenthalte: [...(o.tracker?.aufenthalte ?? [])],
    gewicht: [...(o.tracker?.gewicht ?? [])],
    ansagen: [...(o.tracker?.ansagen ?? [])],
  }
  const lesefehler = o.tracker?.lesefehler ? { code: '500', message: 'kaputt' } : null
  const zwischen = (wert: unknown, von: string, bis: string) => String(wert) >= von && String(wert) <= bis
  let neueZeile = 0
  const ladeProfile = vi.fn(async () => ({ data: [{ id: ERIJON, person: 'erijon' }, { id: KORAY, person: 'koray' }], error: null }))
  const ladeEinheiten = vi.fn(async (von: string, bis: string) => ({ data: t.einheiten.filter((e) => zwischen(e.tag, von, bis)), error: lesefehler }))
  const ladeAufenthalte = vi.fn(async (ab: string, vor: string) => ({
    data: t.aufenthalte.filter((a) => Date.parse(String(a.ankunft)) >= Date.parse(ab) && Date.parse(String(a.ankunft)) < Date.parse(vor)),
    error: null,
  }))
  const ladeGewicht = vi.fn(async (von: string, bis: string, mitQuelle: boolean) => {
    if (o.tracker?.gewichtKaputt) return { data: null, error: { code: '500', message: 'kaputt' } }
    if (mitQuelle && o.tracker?.ohneGewichtQuelle) {
      return { data: null, error: { code: '42703', message: 'column gewicht.quelle does not exist' } }
    }
    const zeilen = t.gewicht.filter((g) => zwischen(g.tag, von, bis))
    return { data: mitQuelle ? zeilen : zeilen.map(({ quelle: _quelle, ...rest }) => rest), error: null }
  })
  const ladeAnsagen = vi.fn(async (von: string, bis: string) => ({ data: t.ansagen.filter((a) => zwischen(a.bis, von, bis)), error: null }))
  const legeEinheitAn = vi.fn(async (zeile: { id: string; user_id: string; bereich: string; tag: string; wert: null; erfasst: string }) => {
    if (!t.einheiten.some((e) => e.id === zeile.id)) {
      t.einheiten.push({ ...zeile, von: null, erstellt: new Date(Date.parse('2026-12-17T18:30:00Z') + ++neueZeile * 1000).toISOString() })
    }
    return { data: t.einheiten.find((e) => e.id === zeile.id) ?? null, error: null }
  })
  const loescheGetippteEinheit = vi.fn(async (userId: string, id: string) => {
    const stelle = t.einheiten.findIndex((e) => e.id === id && e.user_id === userId && e.wert === null)
    if (stelle === -1) return { geloescht: false, error: null }
    t.einheiten.splice(stelle, 1)
    return { geloescht: true, error: null }
  })

  const datenbank = vi.fn(() => ({
    findePerson,
    speichereMahlzeit,
    ladeTag,
    loescheExtern,
    ladeProfile,
    ladeEinheiten,
    ladeAufenthalte,
    ladeGewicht,
    ladeAnsagen,
    legeEinheitAn,
    loescheGetippteEinheit,
  }))
  const deps: MahlzeitMcpAbhaengigkeiten = {
    umgebung: (n) => env[n],
    datenbank,
    neueId: () => NEU,
    jetzt: () => new Date('2026-12-11T12:00:00.000Z'),
  }
  return { deps, datenbank, findePerson, speichereMahlzeit, ladeTag, loescheExtern, t, legeEinheitAn, loescheGetippteEinheit }
}

function rpc(body: unknown, pfad = `${BASIS}/${GEHEIM}`, method = 'POST') {
  return new Request(pfad, {
    method,
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  })
}

function rufe(name: string, args: Record<string, unknown>, id = 7) {
  return rpc({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } })
}

async function ergebnis(res: Response) {
  const body = (await res.json()) as { result: { content: { text: string }[]; isError?: boolean } }
  return { text: body.result.content[0]!.text, isError: body.result.isError === true }
}

describe('mahlzeit-mcp: zugang', () => {
  it('liest das geheimnis nur aus genau einem pfadteil hinter dem function-namen', () => {
    expect(geheimnisAusPfad(`${BASIS}/abc`)).toBe('abc')
    expect(geheimnisAusPfad('https://x.supabase.co/functions/v1/mahlzeit-mcp/abc/')).toBe('abc')
    expect(geheimnisAusPfad(BASIS)).toBeNull()
    expect(geheimnisAusPfad(`${BASIS}/abc/.well-known/oauth-protected-resource`)).toBeNull()
  })

  it('antwortet ohne oder mit falschem geheimnis 404 und fasst die datenbank nicht an', async () => {
    const { deps, datenbank } = aufbau()
    for (const pfad of [BASIS, `${BASIS}/falsch`, `${BASIS}/${GEHEIM}x`, `${BASIS}/${GEHEIM}/.well-known/oauth-authorization-server`]) {
      const res = await behandleMahlzeitMcp(rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, pfad), deps)
      expect(res.status).toBe(404)
    }
    expect(datenbank).not.toHaveBeenCalled()
  })

  it('bleibt zu, wenn das servergeheimnis fehlt oder zu kurz ist', async () => {
    for (const wert of [undefined, 'kurz']) {
      const { deps } = aufbau({ env: { MAHLZEIT_MCP_SECRET: wert } })
      const res = await behandleMahlzeitMcp(rpc({ jsonrpc: '2.0', id: 1, method: 'ping' }, `${BASIS}/kurz`), deps)
      expect(res.status).toBe(503)
    }
  })

  it('kennt kein GET (kein sse-strom)', async () => {
    const { deps } = aufbau()
    const res = await behandleMahlzeitMcp(rpc(null, `${BASIS}/${GEHEIM}`, 'GET'), deps)
    expect(res.status).toBe(405)
    expect(res.headers.get('allow')).toBe('POST')
  })
})

describe('mahlzeit-mcp: protokoll', () => {
  it('handelt die version aus und nennt werkzeuge und anleitung', async () => {
    const { deps } = aufbau()
    const res = await behandleMahlzeitMcp(
      rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-ai', version: '1' } } }),
      deps
    )
    expect(res.status).toBe(200)
    const body = (await res.json()) as { id: number; result: { protocolVersion: string; capabilities: unknown; instructions: string } }
    expect(body.id).toBe(1)
    expect(body.result.protocolVersion).toBe('2025-06-18')
    expect(body.result.capabilities).toEqual({ tools: { listChanged: false } })
    expect(body.result.instructions).toContain('mahlzeit_eintragen')

    const unbekannt = await behandleMahlzeitMcp(rpc({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } }), deps)
    expect(((await unbekannt.json()) as { result: { protocolVersion: string } }).result.protocolVersion).toBe(PROTOKOLLE[0])
  })

  it('beantwortet benachrichtigungen mit 202 ohne inhalt', async () => {
    const { deps } = aufbau()
    const res = await behandleMahlzeitMcp(rpc({ jsonrpc: '2.0', method: 'notifications/initialized' }), deps)
    expect(res.status).toBe(202)
    expect(await res.text()).toBe('')
  })

  it('listet die drei essen-werkzeuge unveraendert und dahinter die drei des trackers', async () => {
    const { deps } = aufbau()
    const res = await behandleMahlzeitMcp(rpc({ jsonrpc: '2.0', id: 'a', method: 'tools/list' }), deps)
    const body = (await res.json()) as { result: { tools: { name: string; inputSchema: { type: string } }[] } }
    expect(body.result.tools.map((t) => t.name)).toEqual([
      'mahlzeit_eintragen',
      'mahlzeiten_anzeigen',
      'mahlzeit_loeschen',
      'duell_stand',
      'einheit_eintragen',
      'einheit_zuruecknehmen',
    ])
    expect(body.result.tools.every((t) => t.inputSchema.type === 'object')).toBe(true)
    expect(WERKZEUGE[0].inputSchema.properties.kcal.maximum).toBe(5000)
  })

  it('meldet kaputtes json, unbekannte methoden und werkzeuge als json-rpc-fehler', async () => {
    const { deps } = aufbau()
    const kaputt = await behandleMahlzeitMcp(
      new Request(`${BASIS}/${GEHEIM}`, { method: 'POST', body: '{nicht json' }),
      deps
    )
    expect(kaputt.status).toBe(400)
    expect(((await kaputt.json()) as { error: { code: number } }).error.code).toBe(-32700)

    const methode = await behandleMahlzeitMcp(rpc({ jsonrpc: '2.0', id: 3, method: 'resources/list' }), deps)
    expect(((await methode.json()) as { error: { code: number } }).error.code).toBe(-32601)

    const werkzeug = await behandleMahlzeitMcp(rufe('alles_loeschen', {}), deps)
    expect(((await werkzeug.json()) as { error: { code: number } }).error.code).toBe(-32602)
  })

  it('bearbeitet einen stapel und laesst benachrichtigungen darin aus', async () => {
    const { deps } = aufbau()
    const res = await behandleMahlzeitMcp(
      rpc([
        { jsonrpc: '2.0', method: 'notifications/initialized' },
        { jsonrpc: '2.0', id: 1, method: 'ping' },
      ]),
      deps
    )
    expect(await res.json()).toEqual([{ jsonrpc: '2.0', id: 1, result: {} }])
  })
})

describe('mahlzeit-mcp: werkzeuge', () => {
  it('traegt fuer erijon mit quelle extern ein und nennt die tagessumme', async () => {
    const vorher: MahlzeitZeile = { id: 'b', tag: '2026-12-11', name: 'Haferflocken', kcal: 420, protein: 15, quelle: 'eni', erstellt: '2026-12-11T07:00:00.000Z' }
    const { deps, datenbank, findePerson, speichereMahlzeit } = aufbau({ zeilen: [vorher] })
    const res = await behandleMahlzeitMcp(rufe('mahlzeit_eintragen', { name: ' Döner  mit Pommes ', kcal: 1049.6, protein: 44.6 }), deps)
    const { text, isError } = await ergebnis(res)

    expect(isError).toBe(false)
    expect(datenbank).toHaveBeenCalledWith('https://projekt.supabase.co', 'sb_secret_server_only')
    expect(findePerson).toHaveBeenCalledWith('erijon')
    expect(speichereMahlzeit).toHaveBeenCalledWith({
      id: NEU,
      user_id: ERIJON,
      tag: '2026-12-11',
      name: 'Döner mit Pommes',
      kcal: 1050,
      protein: 45,
      quelle: 'extern',
    })
    expect(text).toBe(
      `eingetragen: Döner mit Pommes, 1.050 kcal, 45 g protein am 2026-12-11 (id ${NEU}). tagessumme 2026-12-11: 1.470 kcal, 60 g protein aus 2 mahlzeiten.`
    )
  })

  it('nimmt den berliner tag, auch kurz nach mitternacht', async () => {
    const { deps, speichereMahlzeit } = aufbau()
    deps.jetzt = () => new Date('2026-12-11T23:30:00.000Z')
    await behandleMahlzeitMcp(rufe('mahlzeit_eintragen', { name: 'Snack', kcal: 200 }), deps)
    expect(speichereMahlzeit).toHaveBeenCalledWith(expect.objectContaining({ tag: '2026-12-12', protein: null }))
  })

  it('lehnt unplausible werte als werkzeugfehler ab, ohne zu schreiben', async () => {
    const { deps, speichereMahlzeit } = aufbau()
    for (const args of [{ name: 'Riesenpizza', kcal: 5001 }, { name: '', kcal: 100 }, { name: 'X', kcal: '500' }, { name: 'X', kcal: 100, tag: '2026-02-30' }]) {
      const { text, isError } = await ergebnis(await behandleMahlzeitMcp(rufe('mahlzeit_eintragen', args), deps))
      expect(isError).toBe(true)
      expect(text).toMatch(/^nicht eingetragen: /)
    }
    expect(speichereMahlzeit).not.toHaveBeenCalled()
  })

  it('meldet einen speicherfehler, statt erfolg zu behaupten', async () => {
    const { deps } = aufbau({ speichernFehler: true })
    const { text, isError } = await ergebnis(await behandleMahlzeitMcp(rufe('mahlzeit_eintragen', { name: 'Reis', kcal: 300 }), deps))
    expect(isError).toBe(true)
    expect(text).toContain('nicht gespeichert')
  })

  it('zeigt einen tag mit uhrzeit, herkunft und summe', async () => {
    const zeilen: MahlzeitZeile[] = [
      { id: 'b', tag: '2026-12-10', name: 'Haferflocken', kcal: 420, protein: 15, quelle: 'eni', erstellt: '2026-12-10T07:05:00.000Z' },
      { id: 'c', tag: '2026-12-10', name: 'Bowl', kcal: 780, protein: null, quelle: 'extern', erstellt: '2026-12-10T12:15:00.000Z' },
      { id: 'd', tag: '2026-12-10', name: 'Apfel', kcal: 80, protein: null, quelle: 'getippt', erstellt: '2026-12-10T15:00:00.000Z' },
    ]
    const { deps, ladeTag } = aufbau({ zeilen })
    const { text } = await ergebnis(await behandleMahlzeitMcp(rufe('mahlzeiten_anzeigen', { tag: '2026-12-10' }), deps))
    expect(ladeTag).toHaveBeenCalledWith(ERIJON, '2026-12-10')
    expect(text).toBe(
      [
        'mahlzeiten am 2026-12-10:',
        '- 08:05 Haferflocken: 420 kcal, 15 g protein (ENI, id b)',
        '- 13:15 Bowl: 780 kcal (externe KI, id c)',
        '- 16:00 Apfel: 80 kcal (von hand, id d)',
        'summe: 1.280 kcal, 15 g protein aus 3 mahlzeiten.',
      ].join('\n')
    )
  })

  it('sagt bei einem leeren tag, dass nichts eingetragen ist', async () => {
    const { deps } = aufbau()
    const { text } = await ergebnis(await behandleMahlzeitMcp(rufe('mahlzeiten_anzeigen', {}), deps))
    expect(text).toBe('am 2026-12-11 ist noch nichts eingetragen.')
  })

  it('loescht nur eigene eintraege und sagt, wenn es keiner ist', async () => {
    const id = 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA'
    const { deps, loescheExtern } = aufbau()
    const ok = await ergebnis(await behandleMahlzeitMcp(rufe('mahlzeit_loeschen', { id }), deps))
    expect(ok).toEqual({ text: `gelöscht (id ${id.toLowerCase()}).`, isError: false })
    expect(loescheExtern).toHaveBeenCalledWith(ERIJON, id.toLowerCase())

    const fremd = aufbau({ geloescht: false })
    const nein = await ergebnis(await behandleMahlzeitMcp(rufe('mahlzeit_loeschen', { id: NEU }), fremd.deps))
    expect(nein.isError).toBe(true)
    expect(nein.text).toContain('nur erijon selbst')

    const kaputt = aufbau()
    const ungueltig = await ergebnis(await behandleMahlzeitMcp(rufe('mahlzeit_loeschen', { id: '1; drop table' }), kaputt.deps))
    expect(ungueltig.isError).toBe(true)
    expect(kaputt.loescheExtern).not.toHaveBeenCalled()
  })
})

// ------------------------------------------------------------ duell-tracker

/** donnerstag, 17.12.2026, 19:30 in berlin; die woche geht vom 14. bis 20. */
const DONNERSTAG = new Date('2026-12-17T18:30:00.000Z')
const ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

const einheit = (id: string, user_id: string, bereich: string, tag: string, wert: number | null, erstellt = `${tag}T08:00:00Z`) => ({
  id,
  user_id,
  bereich,
  tag,
  wert,
  von: null,
  erfasst: erstellt,
  erstellt,
})
const messung = (id: number, user_id: string, bereich: string, ankunft: string, minuten: number | null) => ({
  id,
  user_id,
  bereich,
  ankunft,
  abgang: minuten === null ? null : new Date(Date.parse(ankunft) + minuten * 60_000).toISOString(),
})

/** eine woche mit allem, was zaehlt und was nicht */
function woche(): Tracker {
  return {
    einheiten: [
      einheit('e0', ERIJON, 'lesen', '2026-12-13', null), // sonntag davor
      einheit('e1', ERIJON, 'lernen', '2026-12-14', null),
      einheit('e2', ERIJON, 'lernen', '2026-12-15', 30),
      einheit('e3', ERIJON, 'lernen', '2026-12-15', null), // zweite einheit, kein zweiter punkt
      einheit('e4', ERIJON, 'gym', '2026-12-17', null, '2026-12-17T10:00:00Z'),
      einheit('e5', ERIJON, 'lernen', '2026-12-17', 45),
      einheit('k2', KORAY, 'gym', '2026-12-17', null), // haken neben der messung: gedeckt
      einheit('k4', KORAY, 'lesen', '2026-12-17', 20),
      einheit('k7', KORAY, 'lernen', '2026-12-15', null),
      einheit('k8', KORAY, 'lernen', '2026-12-17', null),
    ],
    aufenthalte: [
      messung(1, ERIJON, 'gym', '2026-12-16T17:00:00Z', 50),
      messung(2, KORAY, 'gym', '2026-12-17T06:00:00Z', 60),
      messung(3, KORAY, 'lesen', '2026-12-17T15:00:00Z', 30),
      messung(4, KORAY, 'boxen', '2026-12-17T16:00:00Z', 15), // zu kurz
      messung(5, KORAY, 'boxen', '2026-12-15T16:00:00Z', null), // laeuft noch
    ],
    gewicht: [
      { user_id: ERIJON, tag: '2026-12-14', quelle: 'getippt' },
      { user_id: ERIJON, tag: '2026-12-17', quelle: 'gemessen' },
      { user_id: KORAY, tag: '2026-12-15', quelle: 'getippt' },
    ],
    ansagen: [
      // gekontert: der doppelte einsatz geht an erijon
      { von: KORAY, an: ERIJON, feld: 'gym', ziel: 2, bis: '2026-12-20', ergebnis: 'geschafft', version: 2, stufe: 'mutig', einsatz: 2, reaktion: 'kontern', bezug: null },
      { von: ERIJON, an: KORAY, feld: 'lesen', ziel: 3, bis: '2026-12-20', ergebnis: null, version: 2, stufe: 'sicher', einsatz: 1, reaktion: null, bezug: null },
      // erste fassung: verfehlt gibt dem ansager +1
      { von: KORAY, an: ERIJON, feld: 'boxen', ziel: 2, bis: '2026-12-19', ergebnis: 'verfehlt', version: 1, stufe: null, einsatz: 1, reaktion: null, bezug: null },
      // vorwoche
      { von: KORAY, an: ERIJON, feld: 'gym', ziel: 2, bis: '2026-12-13', ergebnis: 'geschafft', version: 2, stufe: 'allin', einsatz: 3, reaktion: null, bezug: null },
    ],
  }
}

type Stand = {
  stand: string
  heute: string
  woche: { kw: number; von: string; bis: string; restTage: number; maximum: number }
  punkte: Record<string, number>
  feldpunkte: Record<string, number>
  ansagepunkte: Record<string, number>
  heuteFelder: Record<string, Record<string, string | null>>
  ruecknehmbar: Record<string, boolean>
  raster: Record<string, Record<string, boolean[]>>
  aenderung: string | null
}

async function tracker(res: Response) {
  const body = (await res.json()) as {
    result: { content: { type: string; text: string }[]; structuredContent?: Stand; isError?: boolean }
  }
  return { ...body.result, text: body.result.content[0]!.text, isError: body.result.isError === true }
}

async function stand(res: Response): Promise<Stand> {
  const r = await tracker(res)
  expect(r.isError).toBe(false)
  return r.structuredContent!
}

/** ein kleiner json-schema-pruefer fuer genau die schluesselwoerter, die STAND_SCHEMA nutzt */
function abweichungen(schema: Record<string, unknown>, wert: unknown, pfad = '$'): string[] {
  const art = (w: unknown) => (w === null ? 'null' : Array.isArray(w) ? 'array' : Number.isInteger(w) ? 'integer' : typeof w)
  const typen = schema.type === undefined ? [] : ([] as unknown[]).concat(schema.type)
  if (typen.length && !typen.some((typ) => typ === art(wert) || (typ === 'number' && typeof wert === 'number'))) return [`${pfad}: typ ${art(wert)}`]
  const fehler: string[] = []
  if (Array.isArray(schema.enum) && !schema.enum.includes(wert)) fehler.push(`${pfad}: nicht in enum`)
  if (art(wert) === 'object') {
    const objekt = wert as Record<string, unknown>
    const eigenschaften = (schema.properties ?? {}) as Record<string, Record<string, unknown>>
    for (const schluessel of (schema.required ?? []) as string[]) if (!(schluessel in objekt)) fehler.push(`${pfad}.${schluessel} fehlt`)
    for (const [schluessel, unter] of Object.entries(objekt)) {
      if (eigenschaften[schluessel]) fehler.push(...abweichungen(eigenschaften[schluessel], unter, `${pfad}.${schluessel}`))
      else if (schema.additionalProperties === false) fehler.push(`${pfad}.${schluessel} ist zu viel`)
    }
  }
  if (Array.isArray(wert)) {
    if (typeof schema.minItems === 'number' && wert.length < schema.minItems) fehler.push(`${pfad}: zu kurz`)
    if (typeof schema.maxItems === 'number' && wert.length > schema.maxItems) fehler.push(`${pfad}: zu lang`)
    if (schema.items) wert.forEach((w, i) => fehler.push(...abweichungen(schema.items as Record<string, unknown>, w, `${pfad}[${i}]`)))
  }
  return fehler
}

describe('mahlzeit-mcp: duell-tracker', () => {
  it('beschreibt die drei werkzeuge mit annotations, eingabe und ausgabeschema', async () => {
    const { deps } = aufbau()
    const res = await behandleMahlzeitMcp(rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }), deps)
    const { result } = (await res.json()) as {
      result: { tools: { name: string; annotations: unknown; inputSchema: { required?: string[]; properties: Record<string, { enum?: string[] }> }; outputSchema?: { type: string } }[] }
    }
    const werkzeug = (name: string) => result.tools.find((t) => t.name === name)!
    expect(werkzeug('duell_stand').annotations).toEqual({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false })
    expect(werkzeug('einheit_eintragen').annotations).toEqual({ readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false })
    expect(werkzeug('einheit_zuruecknehmen').annotations).toEqual({ readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false })
    for (const name of ['einheit_eintragen', 'einheit_zuruecknehmen']) {
      expect(werkzeug(name).inputSchema.required).toEqual(['bereich'])
      expect(werkzeug(name).inputSchema.properties.bereich!.enum).toEqual(['lernen', 'gym', 'boxen', 'lesen'])
      expect(werkzeug(name).outputSchema?.type).toBe('object')
    }
    expect(Object.keys(werkzeug('duell_stand').inputSchema.properties)).toEqual(['tag'])
    // die essen-werkzeuge haben kein ausgabeschema und bleiben wie sie waren
    expect(result.tools.slice(0, 3).every((t) => t.outputSchema === undefined)).toBe(true)

    const init = await behandleMahlzeitMcp(rpc({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2025-06-18' } }), deps)
    const { result: info } = (await init.json()) as { result: { instructions: string; serverInfo: { name: string; title: string } } }
    expect(info.serverInfo).toMatchObject({ name: 'zweikampf-essen', title: 'zweikampf: essen' })
    expect(info.instructions).toContain('einheit_eintragen')
    expect(info.instructions).toMatch(/gelernt, trainiert \(gym\), geboxt oder gelesen/)
  })

  it('nennt den wochenstand mit feld- und ansagepunkten, heute, raster und ruecknehmbar', async () => {
    const { deps } = aufbau({ tracker: woche() })
    deps.jetzt = () => DONNERSTAG
    const s = await stand(await behandleMahlzeitMcp(rufe('duell_stand', {}), deps))

    expect(s.stand).toBe('2026-12-17T18:30:00Z')
    expect(s.heute).toBe('2026-12-17')
    expect(s.woche).toEqual({ kw: 51, von: '2026-12-14', bis: '2026-12-20', restTage: 3, maximum: 35 })
    expect(s.feldpunkte).toEqual({ erijon: 7, koray: 5 })
    expect(s.ansagepunkte).toEqual({ erijon: 4, koray: 1 })
    expect(s.punkte).toEqual({ erijon: 11, koray: 6 })
    expect(s.heuteFelder).toEqual({
      erijon: { lernen: 'getippt', gym: 'getippt', boxen: null, lesen: null, gewicht: 'gemessen' },
      koray: { lernen: 'getippt', gym: 'gemessen', boxen: null, lesen: 'gemischt', gewicht: null },
    })
    // lernen heute hat minuten: nichts, was die ruecknahme anfassen duerfte
    expect(s.ruecknehmbar).toEqual({ lernen: false, gym: true, boxen: false, lesen: false })
    expect(s.aenderung).toBeNull()
    const F = false
    const T = true
    expect(s.raster.erijon).toEqual({
      lernen: [T, T, F, T, F, F, F],
      gym: [F, F, T, T, F, F, F],
      boxen: [F, F, F, F, F, F, F],
      lesen: [F, F, F, F, F, F, F],
      gewicht: [T, F, F, T, F, F, F],
    })
    expect(s.raster.koray).toEqual({
      lernen: [F, T, F, T, F, F, F],
      gym: [F, F, F, T, F, F, F],
      boxen: [F, F, F, F, F, F, F],
      lesen: [F, F, F, T, F, F, F],
      gewicht: [F, T, F, F, F, F, F],
    })
  })

  it('zaehlt das gewicht als fuenftes feld, nach seiner quelle', async () => {
    const { deps } = aufbau({
      tracker: {
        gewicht: [
          { user_id: ERIJON, tag: '2026-12-16', quelle: 'getippt' },
          { user_id: ERIJON, tag: '2026-12-17', quelle: 'getippt' },
          { user_id: KORAY, tag: '2026-12-17', quelle: 'gemessen' },
          { user_id: KORAY, tag: '2026-12-17', kg: 80 }, // ohne quelle: getippt, kein zweiter punkt
        ],
      },
    })
    deps.jetzt = () => DONNERSTAG
    const s = await stand(await behandleMahlzeitMcp(rufe('duell_stand', {}), deps))
    expect(s.feldpunkte).toEqual({ erijon: 2, koray: 1 })
    expect(s.raster.erijon.gewicht).toEqual([false, false, true, true, false, false, false])
    expect(s.heuteFelder.erijon.gewicht).toBe('getippt')
    expect(s.heuteFelder.koray.gewicht).toBe('gemessen')
    // das gewicht wird nie ueber den tracker eingetragen oder zurueckgenommen
    expect(Object.keys(s.ruecknehmbar)).toEqual(['lernen', 'gym', 'boxen', 'lesen'])
  })

  it('laeuft auch ohne die spalte gewicht.quelle und nennt das gewicht dann getippt', async () => {
    const { deps } = aufbau({ tracker: { ...woche(), ohneGewichtQuelle: true } })
    deps.jetzt = () => DONNERSTAG
    const s = await stand(await behandleMahlzeitMcp(rufe('duell_stand', {}), deps))
    expect(s.feldpunkte).toEqual({ erijon: 7, koray: 5 })
    expect(s.raster.erijon.gewicht).toEqual([true, false, false, true, false, false, false])
    expect(s.heuteFelder.erijon.gewicht).toBe('getippt')

    // ein anderer lesefehler bleibt ein fehler und wird nicht verschluckt
    const kaputt = aufbau({ tracker: { ...woche(), gewichtKaputt: true } })
    kaputt.deps.jetzt = () => DONNERSTAG
    const r = await tracker(await behandleMahlzeitMcp(rufe('duell_stand', {}), kaputt.deps))
    expect(r.isError).toBe(true)
  })

  it('wechselt die woche erst um mitternacht von sonntag auf montag', async () => {
    const daten: Tracker = {
      einheiten: [
        einheit('s1', ERIJON, 'lesen', '2026-12-20', null),
        einheit('m1', ERIJON, 'lernen', '2026-12-21', null),
      ],
      // sonntag 23:40 bis montag 00:20: beim wochenschluss noch offen, zaehlt nirgends
      aufenthalte: [messung(9, ERIJON, 'boxen', '2026-12-20T22:40:00Z', 40)],
    }
    const sonntag = aufbau({ tracker: daten })
    sonntag.deps.jetzt = () => new Date('2026-12-20T22:30:00Z') // sonntag 23:30
    const so = await stand(await behandleMahlzeitMcp(rufe('duell_stand', {}), sonntag.deps))
    expect(so.heute).toBe('2026-12-20')
    expect(so.woche).toEqual({ kw: 51, von: '2026-12-14', bis: '2026-12-20', restTage: 0, maximum: 35 })
    expect(so.feldpunkte.erijon).toBe(1)
    expect(so.raster.erijon.lesen[6]).toBe(true)
    expect(so.heuteFelder.erijon).toMatchObject({ lesen: 'getippt', boxen: null })

    const montag = aufbau({ tracker: daten })
    montag.deps.jetzt = () => new Date('2026-12-20T23:30:00Z') // montag 00:30
    const mo = await stand(await behandleMahlzeitMcp(rufe('duell_stand', {}), montag.deps))
    expect(mo.heute).toBe('2026-12-21')
    expect(mo.woche).toEqual({ kw: 52, von: '2026-12-21', bis: '2026-12-27', restTage: 6, maximum: 35 })
    expect(mo.feldpunkte.erijon).toBe(1)
    expect(mo.raster.erijon.lernen[0]).toBe(true)
    expect(mo.raster.erijon.boxen).toEqual([false, false, false, false, false, false, false])
    expect(mo.heuteFelder.erijon).toMatchObject({ lernen: 'getippt', lesen: null, boxen: null })

    // die alte woche bleibt lesbar; heute steht trotzdem fuer montag da
    const alt = await stand(await behandleMahlzeitMcp(rufe('duell_stand', { tag: '2026-12-20' }), montag.deps))
    expect(alt.woche).toMatchObject({ von: '2026-12-14', bis: '2026-12-20', restTage: 0 })
    expect(alt.raster.erijon.lesen[6]).toBe(true)
    expect(alt.heuteFelder.erijon.lernen).toBe('getippt')

    // und eintragen geht in der neuen woche nur fuer montag
    const zurueck = await tracker(await behandleMahlzeitMcp(rufe('einheit_eintragen', { bereich: 'lesen', tag: '2026-12-20' }), montag.deps))
    expect(zurueck.isError).toBe(true)
    expect(montag.legeEinheitAn).not.toHaveBeenCalled()
  })

  it('traegt fuer erijon ein, und dieselbe id zweimal gibt keine zweite zeile und keinen fehler', async () => {
    const { deps, t, legeEinheitAn } = aufbau({ tracker: woche() })
    deps.jetzt = () => DONNERSTAG
    const erster = await stand(await behandleMahlzeitMcp(rufe('einheit_eintragen', { bereich: 'boxen', id: ID.toUpperCase() }), deps))
    const zweiter = await stand(await behandleMahlzeitMcp(rufe('einheit_eintragen', { bereich: 'boxen', id: ID }), deps))

    expect(legeEinheitAn).toHaveBeenCalledWith({
      id: ID,
      user_id: ERIJON,
      bereich: 'boxen',
      tag: '2026-12-17',
      wert: null,
      erfasst: '2026-12-17T18:30:00.000Z',
    })
    expect(t.einheiten.filter((e) => e.id === ID)).toHaveLength(1)
    for (const s of [erster, zweiter]) {
      expect(s.aenderung).toBe('eingetragen')
      expect(s.feldpunkte).toEqual({ erijon: 8, koray: 5 })
      expect(s.punkte).toEqual({ erijon: 12, koray: 6 })
      expect(s.heuteFelder.erijon.boxen).toBe('getippt')
      expect(s.ruecknehmbar.boxen).toBe(true)
      expect(s.raster.erijon.boxen[3]).toBe(true)
    }
  })

  it('erzeugt ohne id eine und ueberschreibt nie eine fremde einheit mit derselben id', async () => {
    const ohne = aufbau({ tracker: woche() })
    ohne.deps.jetzt = () => DONNERSTAG
    await stand(await behandleMahlzeitMcp(rufe('einheit_eintragen', { bereich: 'lesen' }), ohne.deps))
    expect(ohne.legeEinheitAn).toHaveBeenCalledWith(expect.objectContaining({ id: NEU, bereich: 'lesen', user_id: ERIJON }))

    const fremd = aufbau({ tracker: { einheiten: [einheit(ID, KORAY, 'lesen', '2026-12-17', null)] } })
    fremd.deps.jetzt = () => DONNERSTAG
    const r = await tracker(await behandleMahlzeitMcp(rufe('einheit_eintragen', { bereich: 'lesen', id: ID }), fremd.deps))
    expect(r.isError).toBe(true)
    expect(r.text).toContain('gehört schon zu einer anderen einheit')
    expect(fremd.t.einheiten).toEqual([einheit(ID, KORAY, 'lesen', '2026-12-17', null)])
  })

  it('nimmt nur erijons einheiten ohne wert zurueck, neueste zuerst, und sagt sonst "keine"', async () => {
    const { deps, t, loescheGetippteEinheit } = aufbau({
      tracker: {
        einheiten: [
          einheit('x1', ERIJON, 'lernen', '2026-12-17', null, '2026-12-17T08:00:00Z'),
          einheit('x2', ERIJON, 'lernen', '2026-12-17', null, '2026-12-17T09:00:00Z'),
          einheit('x3', ERIJON, 'lernen', '2026-12-17', 30, '2026-12-17T10:00:00Z'),
          einheit('x4', ERIJON, 'lernen', '2026-12-16', null), // gestern
          einheit('y1', KORAY, 'lernen', '2026-12-17', null, '2026-12-17T11:00:00Z'),
        ],
        aufenthalte: [messung(1, ERIJON, 'gym', '2026-12-17T06:00:00Z', 60)],
        gewicht: [{ user_id: ERIJON, tag: '2026-12-17', quelle: 'getippt' }],
      },
    })
    deps.jetzt = () => DONNERSTAG
    const zuruecknehmen = async (bereich: string) => stand(await behandleMahlzeitMcp(rufe('einheit_zuruecknehmen', { bereich }), deps))

    const eins = await zuruecknehmen('lernen')
    expect(eins.aenderung).toBe('zurueckgenommen')
    expect(t.einheiten.map((e) => e.id)).toEqual(['x1', 'x3', 'x4', 'y1'])
    expect(eins.ruecknehmbar.lernen).toBe(true)

    const zwei = await zuruecknehmen('lernen')
    expect(zwei.aenderung).toBe('zurueckgenommen')
    expect(t.einheiten.map((e) => e.id)).toEqual(['x3', 'x4', 'y1'])
    expect(zwei.ruecknehmbar.lernen).toBe(false)
    // die einheit mit minuten traegt den tag weiter
    expect(zwei.heuteFelder.erijon.lernen).toBe('getippt')
    expect(zwei.feldpunkte.erijon).toBe(eins.feldpunkte.erijon)

    const drei = await zuruecknehmen('lernen')
    expect(drei.aenderung).toBe('keine')
    expect(t.einheiten.map((e) => e.id)).toEqual(['x3', 'x4', 'y1'])

    // eine messung ist keine getippte einheit; das gewicht ist gar kein bereich
    const gym = await zuruecknehmen('gym')
    expect(gym.aenderung).toBe('keine')
    expect(gym.heuteFelder.erijon.gym).toBe('gemessen')
    expect(loescheGetippteEinheit).toHaveBeenCalledTimes(2)
    expect(loescheGetippteEinheit.mock.calls.every(([user]) => user === ERIJON)).toBe(true)
  })

  it('gibt bei ungueltigem bereich oder tag einen werkzeugfehler und schreibt nichts', async () => {
    const { deps, datenbank, legeEinheitAn, loescheGetippteEinheit } = aufbau({ tracker: woche() })
    deps.jetzt = () => DONNERSTAG
    const faelle: [string, Record<string, unknown>][] = [
      ['duell_stand', { tag: '2026-13-01' }],
      ['duell_stand', { tag: 'heute' }],
      ['einheit_eintragen', {}],
      ['einheit_eintragen', { bereich: 'gewicht' }],
      ['einheit_eintragen', { bereich: 'schach' }],
      ['einheit_eintragen', { bereich: 'gym', tag: '2026-12-18' }], // zukunft
      ['einheit_eintragen', { bereich: 'gym', tag: '2026-12-16' }], // vorbei
      ['einheit_eintragen', { bereich: 'gym', tag: '2026-02-30' }],
      ['einheit_eintragen', { bereich: 'gym', id: '1; drop table' }],
      ['einheit_zuruecknehmen', { bereich: 'Lesen' }],
      ['einheit_zuruecknehmen', { bereich: 'lesen', tag: '2026-12-16' }],
    ]
    for (const [name, args] of faelle) {
      const r = await tracker(await behandleMahlzeitMcp(rufe(name, args), deps))
      expect(r.isError, `${name} ${JSON.stringify(args)}`).toBe(true)
      expect(r.structuredContent).toBeUndefined()
    }
    expect(datenbank).not.toHaveBeenCalled()
    expect(legeEinheitAn).not.toHaveBeenCalled()
    expect(loescheGetippteEinheit).not.toHaveBeenCalled()
  })

  it('meldet einen lesefehler, statt eine zahl zu erfinden', async () => {
    const { deps } = aufbau({ tracker: { ...woche(), lesefehler: true } })
    deps.jetzt = () => DONNERSTAG
    const r = await tracker(await behandleMahlzeitMcp(rufe('duell_stand', {}), deps))
    expect(r.isError).toBe(true)
    expect(r.text).toContain('nicht geladen')
  })

  it('antwortet mit structuredContent, demselben json als text, passend zum ausgabeschema und unter 16 kb', async () => {
    const { deps } = aufbau({ tracker: woche() })
    deps.jetzt = () => DONNERSTAG
    const schema = TRACKER_WERKZEUGE[0].outputSchema as unknown as Record<string, unknown>
    for (const [name, args] of [
      ['duell_stand', {}],
      ['einheit_eintragen', { bereich: 'lesen', id: ID }],
      ['einheit_zuruecknehmen', { bereich: 'gym' }],
      ['einheit_zuruecknehmen', { bereich: 'boxen' }],
    ] as const) {
      const r = await tracker(await behandleMahlzeitMcp(rufe(name, args), deps))
      expect(r.isError).toBe(false)
      expect(r.content).toHaveLength(1)
      expect(r.content[0]!.type).toBe('text')
      expect(JSON.parse(r.text)).toEqual(r.structuredContent)
      expect(new TextEncoder().encode(r.text).byteLength).toBeLessThan(16 * 1024)
      expect(abweichungen(schema, r.structuredContent)).toEqual([])
    }
  })
})
