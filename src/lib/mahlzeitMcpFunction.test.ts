import { describe, expect, it, vi } from 'vitest'
import {
  behandleMahlzeitMcp,
  geheimnisAusPfad,
  PROTOKOLLE,
  WERKZEUGE,
  type MahlzeitMcpAbhaengigkeiten,
  type MahlzeitZeile,
} from '../../supabase/functions/_shared/mahlzeitMcp'

const GEHEIM = 'g'.repeat(48)
const ERIJON = '11111111-1111-4111-8111-111111111111'
const NEU = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const BASIS = 'http://localhost:9999/mahlzeit-mcp'

function aufbau(o: { env?: Record<string, string | undefined>; zeilen?: MahlzeitZeile[]; geloescht?: boolean; speichernFehler?: boolean } = {}) {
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
  const datenbank = vi.fn(() => ({ findePerson, speichereMahlzeit, ladeTag, loescheExtern }))
  const deps: MahlzeitMcpAbhaengigkeiten = {
    umgebung: (n) => env[n],
    datenbank,
    neueId: () => NEU,
    jetzt: () => new Date('2026-12-11T12:00:00.000Z'),
  }
  return { deps, datenbank, findePerson, speichereMahlzeit, ladeTag, loescheExtern }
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

  it('listet genau drei werkzeuge mit schema', async () => {
    const { deps } = aufbau()
    const res = await behandleMahlzeitMcp(rpc({ jsonrpc: '2.0', id: 'a', method: 'tools/list' }), deps)
    const body = (await res.json()) as { result: { tools: { name: string; inputSchema: { type: string } }[] } }
    expect(body.result.tools.map((t) => t.name)).toEqual(['mahlzeit_eintragen', 'mahlzeiten_anzeigen', 'mahlzeit_loeschen'])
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
