// @vitest-environment jsdom
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { lokaleMahlzeiten, MahlzeitenFehler, neueMahlzeit, supabaseMahlzeiten } from './mahlzeitenSpeicher'
import type { Mahlzeit } from './mahlzeiten'

afterEach(() => localStorage.clear())

const JETZT = new Date('2026-12-11T12:05:00.000Z')

function mahlzeit(id: string, tag = '2026-12-11', kcal = 500): Mahlzeit {
  return neueMahlzeit(id, tag, { name: `essen ${id}`, kcal, protein: null }, 'getippt', JETZT)
}

describe('mahlzeiten im prototyp', () => {
  it('legt an, laedt ab einem tag und trennt die personen', async () => {
    const erijon = lokaleMahlzeiten('erijon')
    await erijon.legeAn(mahlzeit('a', '2026-12-11'))
    await erijon.legeAn({ ...mahlzeit('ext', '2026-12-11', 780), quelle: 'extern' })
    await erijon.legeAn(mahlzeit('alt', '2026-12-01'))
    await lokaleMahlzeiten('koray').legeAn(mahlzeit('k'))
    expect((await erijon.lade('2026-12-04')).map((m) => [m.id, m.quelle])).toEqual([
      ['a', 'getippt'],
      ['ext', 'extern'],
    ])
    expect((await lokaleMahlzeiten('koray').lade('2026-12-04')).map((m) => m.id)).toEqual(['k'])
  })

  it('legt dieselbe id kein zweites mal an', async () => {
    const speicher = lokaleMahlzeiten('erijon')
    await speicher.legeAn(mahlzeit('a', '2026-12-11', 500))
    await speicher.legeAn(mahlzeit('a', '2026-12-11', 900))
    expect(await speicher.lade('2026-12-01')).toEqual([mahlzeit('a', '2026-12-11', 500)])
  })

  it('aendert und loescht nur eigene mahlzeiten', async () => {
    const erijon = lokaleMahlzeiten('erijon')
    const koray = lokaleMahlzeiten('koray')
    await erijon.legeAn(mahlzeit('a'))
    await expect(koray.aendere({ ...mahlzeit('a'), kcal: 1 })).rejects.toThrow('gibt es nicht mehr')
    await koray.loesche('a')
    await erijon.aendere({ ...mahlzeit('a'), name: 'Döner', kcal: 1050, protein: 45 })
    expect(await erijon.lade('2026-12-01')).toEqual([{ ...mahlzeit('a'), name: 'Döner', kcal: 1050, protein: 45 }])
    await erijon.loesche('a')
    expect(await erijon.lade('2026-12-01')).toEqual([])
  })

  it('ueberschreibt einen beschaedigten speicher nicht still', async () => {
    localStorage.setItem('vierfelder.mahlzeiten.v1', '{kaputt')
    const speicher = lokaleMahlzeiten('erijon')
    await expect(speicher.lade('2026-12-01')).rejects.toThrow('beschädigt')
    await expect(speicher.legeAn(mahlzeit('a'))).rejects.toThrow('beschädigt')
    expect(localStorage.getItem('vierfelder.mahlzeiten.v1')).toBe('{kaputt')
  })
})

/** ein klient, der jede kette aufzeichnet und am ende `ergebnis` liefert */
function klientMit(ergebnis: { data?: unknown; error?: { code?: string; message?: string } | null }) {
  const aufrufe: Array<[string, unknown[]]> = []
  const kette: Record<string, unknown> = {}
  for (const name of ['select', 'insert', 'update', 'delete', 'eq', 'gte', 'order', 'limit']) {
    kette[name] = (...args: unknown[]) => {
      aufrufe.push([name, args])
      return kette
    }
  }
  kette.then = (fertig: (wert: unknown) => unknown) =>
    Promise.resolve({ data: ergebnis.data ?? null, error: ergebnis.error ?? null }).then(fertig)
  const klient = {
    from: vi.fn((tabelle: string) => {
      aufrufe.push(['from', [tabelle]])
      return kette
    }),
  }
  return { klient: klient as unknown as SupabaseClient, aufrufe }
}

describe('mahlzeiten mit anmeldung', () => {
  it('laedt nur die eigenen zeilen ab dem tag, aelteste zuerst', async () => {
    const zeilen = [
      { id: 'a', tag: '2026-12-11', name: 'Döner', kcal: 1050, protein: 45, quelle: 'eni', erstellt: '2026-12-11T12:05:00+00:00' },
      { id: 'b', tag: '2026-12-11', name: 'Bowl', kcal: 780, protein: 42, quelle: 'extern', erstellt: '2026-12-11T13:15:00+00:00' },
    ]
    const { klient, aufrufe } = klientMit({ data: zeilen })
    const mahlzeiten = await supabaseMahlzeiten('konto-1', klient).lade('2026-12-04')
    expect(mahlzeiten).toEqual(zeilen)
    expect(aufrufe).toContainEqual(['from', ['mahlzeiten']])
    expect(aufrufe).toContainEqual(['eq', ['user_id', 'konto-1']])
    expect(aufrufe).toContainEqual(['gte', ['tag', '2026-12-04']])
    expect(aufrufe).toContainEqual(['order', ['erstellt', { ascending: true }]])
  })

  it('schreibt beim anlegen die eigene konto-id und nimmt eine doppelte id als erledigt', async () => {
    const { klient, aufrufe } = klientMit({ error: { code: '23505', message: 'duplicate key' } })
    await supabaseMahlzeiten('konto-1', klient).legeAn({ ...mahlzeit('a'), quelle: 'eni' })
    expect(aufrufe).toContainEqual([
      'insert',
      [{ id: 'a', user_id: 'konto-1', tag: '2026-12-11', name: 'essen a', kcal: 500, protein: null, quelle: 'eni' }],
    ])
  })

  it('sagt, wenn die tabelle in dieser umgebung noch fehlt', async () => {
    const { klient } = klientMit({ error: { code: 'PGRST205', message: 'not found' } })
    const fehler = await supabaseMahlzeiten('konto-1', klient).lade('2026-12-04').catch((f: unknown) => f)
    expect(fehler).toBeInstanceOf(MahlzeitenFehler)
    expect((fehler as MahlzeitenFehler).fehlt).toBe(true)
  })

  it('meldet eine aenderung ohne getroffene zeile als fehler', async () => {
    const { klient, aufrufe } = klientMit({ data: [] })
    await expect(supabaseMahlzeiten('konto-1', klient).aendere(mahlzeit('a'))).rejects.toThrow('gibt es nicht mehr')
    expect(aufrufe).toContainEqual(['update', [{ name: 'essen a', kcal: 500, protein: null }]])
    expect(aufrufe).toContainEqual(['eq', ['user_id', 'konto-1']])
  })

  it('macht aus einem fehler beim loeschen einen satz', async () => {
    const { klient } = klientMit({ error: { code: 'XX000', message: 'kaputt' } })
    await expect(supabaseMahlzeiten('konto-1', klient).loesche('a')).rejects.toThrow('hat nicht geklappt')
  })

  it('verlangt eine anmeldung', async () => {
    await expect(supabaseMahlzeiten('konto-1', null).lade('2026-12-04')).rejects.toThrow('nur mit anmeldung')
  })
})
