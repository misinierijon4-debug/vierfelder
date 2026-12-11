import { describe, expect, it, vi } from 'vitest'
import {
  behandleMahlzeitImport,
  berlinerTag,
  pruefeTag,
  type GespeicherteMahlzeit,
  type MahlzeitImportAbhaengigkeiten,
} from '../../supabase/functions/_shared/mahlzeitImport'

const SECRET = 'a'.repeat(64)
const ERIJON_ID = '11111111-1111-4111-8111-111111111111'
const FIXED_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const URL_ENDPOINT = 'https://projekt.functions.supabase.co/mahlzeit-import'

function umgebung(werte: Record<string, string | undefined>) {
  return vi.fn((name: string) => werte[name])
}

function abhaengigkeiten(
  overrides: {
    env?: Record<string, string | undefined>
    personId?: string | null
    personError?: { code?: string; message?: string } | null
    personStatus?: number
    saveError?: { code?: string; message?: string } | null
    saveStatus?: number
    jetzt?: Date
  } = {}
) {
  const env = umgebung({
    SUPABASE_URL: 'https://projekt.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_server_only',
    MAHLZEIT_IMPORT_SECRET: SECRET,
    ...overrides.env,
  })
  const findePerson = vi.fn(async () => ({
    id: overrides.personId === undefined ? ERIJON_ID : overrides.personId,
    error: overrides.personError ?? null,
    status: overrides.personStatus,
  }))
  const speichereMahlzeit = vi.fn(
    async (zeile: {
      id: string
      user_id: string
      tag: string
      name: string
      kcal: number
      protein: number | null
      quelle: 'extern'
    }) => {
      if (overrides.saveError || overrides.saveStatus === 0) {
        return {
          data: null,
          error: overrides.saveError ?? null,
          status: overrides.saveStatus,
        }
      }
      const gespeichert: GespeicherteMahlzeit = {
        id: zeile.id,
        tag: zeile.tag,
        name: zeile.name,
        kcal: zeile.kcal,
        protein: zeile.protein,
        quelle: zeile.quelle,
        erstellt: '2026-12-11T12:05:00.000Z',
      }
      return { data: gespeichert, error: null }
    }
  )
  const datenbank = vi.fn(() => ({ findePerson, speichereMahlzeit }))
  const deps: MahlzeitImportAbhaengigkeiten = {
    umgebung: env,
    datenbank,
    neueId: () => FIXED_ID,
    jetzt: () => overrides.jetzt ?? new Date('2026-12-11T12:00:00.000Z'),
  }
  return { deps, env, datenbank, findePerson, speichereMahlzeit }
}

function post(
  body: unknown,
  headers: Record<string, string> = { 'x-mahlzeit-secret': SECRET },
  url = URL_ENDPOINT
) {
  return new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

async function json(res: Response) {
  return (await res.json()) as Record<string, unknown>
}

describe('mahlzeit-import edge function', () => {
  it('stores a normalized meal for erijon with quelle extern', async () => {
    const { deps, datenbank, findePerson, speichereMahlzeit } = abhaengigkeiten()
    const res = await behandleMahlzeitImport(
      post({ name: '  Döner   mit Pommes ', kcal: 1049.6, protein: 44.5, tag: '2026-12-10' }),
      deps
    )

    expect(res.status).toBe(201)
    expect(datenbank).toHaveBeenCalledWith('https://projekt.supabase.co', 'sb_secret_server_only')
    expect(findePerson).toHaveBeenCalledWith('erijon')
    expect(speichereMahlzeit).toHaveBeenCalledWith({
      id: FIXED_ID,
      user_id: ERIJON_ID,
      tag: '2026-12-10',
      name: 'Döner mit Pommes',
      kcal: 1050,
      protein: 45,
      quelle: 'extern',
    })
    expect(await json(res)).toEqual({
      ok: true,
      mahlzeit: {
        id: FIXED_ID,
        tag: '2026-12-10',
        name: 'Döner mit Pommes',
        kcal: 1050,
        protein: 45,
        quelle: 'extern',
        erstellt: '2026-12-11T12:05:00.000Z',
      },
    })
  })

  it('defaults tag to Europe/Berlin local date across UTC midnight and allows missing protein', async () => {
    // 23:30 UTC on Dec 11 is already 00:30 CET on Dec 12 in Berlin.
    const { deps, speichereMahlzeit } = abhaengigkeiten({
      jetzt: new Date('2026-12-11T23:30:00.000Z'),
    })
    const res = await behandleMahlzeitImport(post({ name: 'Mitternachtssnack', kcal: 280 }), deps)

    expect(res.status).toBe(201)
    expect(speichereMahlzeit).toHaveBeenCalledWith(
      expect.objectContaining({
        tag: '2026-12-12',
        name: 'Mitternachtssnack',
        kcal: 280,
        protein: null,
        quelle: 'extern',
      })
    )
  })

  it('accepts Authorization Bearer secret and prefers x-mahlzeit-secret when both are present', async () => {
    const { deps } = abhaengigkeiten()

    const viaBearer = await behandleMahlzeitImport(
      post({ name: 'Skyr', kcal: 300 }, { authorization: `Bearer ${SECRET}` }),
      deps
    )
    expect(viaBearer.status).toBe(201)

    const viaHeaderWithAnon = await behandleMahlzeitImport(
      post(
        { name: 'Skyr', kcal: 300 },
        { 'x-mahlzeit-secret': SECRET, authorization: 'Bearer some-other-token' }
      ),
      deps
    )
    expect(viaHeaderWithAnon.status).toBe(201)
  })

  it('rejects missing or wrong secrets before touching the database', async () => {
    const { deps, datenbank } = abhaengigkeiten()

    const missing = await behandleMahlzeitImport(post({ name: 'Apfel', kcal: 80 }, {}), deps)
    expect(missing.status).toBe(401)

    const wrong = await behandleMahlzeitImport(
      post({ name: 'Apfel', kcal: 80 }, { 'x-mahlzeit-secret': 'b'.repeat(64) }),
      deps
    )
    expect(wrong.status).toBe(401)
    expect(datenbank).not.toHaveBeenCalled()
  })

  it('rejects secrets in query parameters and non-POST methods', async () => {
    const { deps, datenbank } = abhaengigkeiten()

    const getRes = await behandleMahlzeitImport(new Request(URL_ENDPOINT, { method: 'GET' }), deps)
    expect(getRes.status).toBe(405)

    const queryRes = await behandleMahlzeitImport(
      post({ name: 'Apfel', kcal: 80 }, { 'x-mahlzeit-secret': SECRET }, `${URL_ENDPOINT}?secret=${SECRET}`),
      deps
    )
    expect(queryRes.status).toBe(400)
    expect(datenbank).not.toHaveBeenCalled()
  })

  it('fails closed when server secret or supabase config is missing or too short', async () => {
    const shortSecret = abhaengigkeiten({ env: { MAHLZEIT_IMPORT_SECRET: 'too-short' } })
    const res1 = await behandleMahlzeitImport(
      post({ name: 'Apfel', kcal: 80 }, { 'x-mahlzeit-secret': 'too-short' }),
      shortSecret.deps
    )
    expect(res1.status).toBe(503)
    expect(shortSecret.datenbank).not.toHaveBeenCalled()

    const noKey = abhaengigkeiten({ env: { SUPABASE_SERVICE_ROLE_KEY: '' } })
    const res2 = await behandleMahlzeitImport(post({ name: 'Apfel', kcal: 80 }), noKey.deps)
    expect(res2.status).toBe(503)
  })

  it.each([
    ['malformed json', '{kaputt', 400, undefined],
    ['non-object json', '["apfel"]', 400, undefined],
    ['empty name', { name: '   ', kcal: 300 }, 400, 'name'],
    ['overlong name', { name: 'x'.repeat(81), kcal: 300 }, 400, 'name'],
    ['non-numeric kcal', { name: 'Pizza', kcal: '900' }, 400, 'kcal'],
    ['negative kcal', { name: 'Pizza', kcal: -1 }, 400, 'kcal'],
    ['excessive kcal', { name: 'Pizza', kcal: 5001 }, 400, 'kcal'],
    ['non-numeric protein', { name: 'Pizza', kcal: 900, protein: 'viel' }, 400, 'protein'],
    ['excessive protein', { name: 'Pizza', kcal: 900, protein: 501 }, 400, 'protein'],
    ['invalid tag format', { name: 'Pizza', kcal: 900, tag: '11.12.2026' }, 400, 'tag'],
    ['non-existent calendar date', { name: 'Pizza', kcal: 900, tag: '2026-02-30' }, 400, 'tag'],
    ['invalid custom id', { name: 'Pizza', kcal: 900, id: 'not-a-uuid' }, 400, 'id'],
  ])('validates %s using the shared meal rules', async (_label, body, status, feld) => {
    const { deps, datenbank } = abhaengigkeiten()
    const res = await behandleMahlzeitImport(post(body), deps)
    expect(res.status).toBe(status)
    const parsed = await json(res)
    if (feld) expect(parsed.feld).toBe(feld)
    expect(datenbank).not.toHaveBeenCalled()
  })

  it('rejects oversized payloads with 413', async () => {
    const { deps, datenbank } = abhaengigkeiten()
    const res = await behandleMahlzeitImport(post({ name: 'x'.repeat(20_000), kcal: 100 }), deps)
    expect(res.status).toBe(413)
    expect(datenbank).not.toHaveBeenCalled()
  })

  it('maps duplicate ids to 409 and transport errors to 502', async () => {
    const dup = abhaengigkeiten({ saveError: { code: '23505', message: 'duplicate key' } })
    const dupRes = await behandleMahlzeitImport(
      post({ id: FIXED_ID, name: 'Reis', kcal: 600 }),
      dup.deps
    )
    expect(dupRes.status).toBe(409)
    expect(await json(dupRes)).toMatchObject({ code: 'duplikat' })

    const net = abhaengigkeiten({ saveStatus: 0 })
    const netRes = await behandleMahlzeitImport(post({ name: 'Reis', kcal: 600 }), net.deps)
    expect(netRes.status).toBe(502)

    const noProfile = abhaengigkeiten({ personId: null })
    const profRes = await behandleMahlzeitImport(post({ name: 'Reis', kcal: 600 }), noProfile.deps)
    expect(profRes.status).toBe(500)
  })
})

describe('tag helper', () => {
  it('formats Berlin local dates and rejects impossible calendar dates', () => {
    expect(berlinerTag(new Date('2026-07-01T22:30:00.000Z'))).toBe('2026-07-02')
    expect(pruefeTag('2024-02-29', new Date('2026-12-11T12:00:00Z'))).toEqual({
      ok: true,
      tag: '2024-02-29',
    })
    expect(pruefeTag('2026-02-29', new Date('2026-12-11T12:00:00Z')).ok).toBe(false)
  })
})
