import { describe, expect, it } from 'vitest'
import {
  ansagePunkteDerWoche,
  kalenderwoche,
  montagVon,
  tagesquellen,
  wochenstand,
  wochentage,
} from '../../supabase/functions/_shared/wochenstand'
import { baueLage, type LageDatenbank } from '../../supabase/functions/_shared/eniLage'
import { duellStand, ladeKonten, type DuellStand, type TrackerMcpDatenbank } from '../../supabase/functions/_shared/trackerMcp'
import { berechneDuell } from './duell'
import { offeneAnsageWende, wochenAnsagePunkte, zaehltAusZustand, type Ansage } from './ansagen'
import { isoWeek, toKey } from './dates'
import { istGesetzt, quelle } from './tracker'
import { tickKey, type AreaId, type Aufenthalt, type Einheit, type UserId, type Zustand } from './types'

/**
 * Dieselbe Woche, viermal gerechnet: mit `wochenstand` direkt, in der Lage
 * fuer ENI, im Claude-Connector und in der App (`berechneDuell` mit
 * `wochenAnsagePunkte`). Alle vier muessen dieselbe Zahl nennen.
 */

const KONTO: Record<UserId, string> = { erijon: 'u-erijon', koray: 'u-koray' }
const PERSON = new Map<string, UserId>([['u-erijon', 'erijon'], ['u-koray', 'koray']])
const wer = (id: unknown) => PERSON.get(String(id)) ?? null

/** donnerstag, 17.12.2026, 19:30 in berlin */
const JETZT = new Date('2026-12-17T18:30:00.000Z')
const HEUTE = '2026-12-17'
const MONTAG = '2026-12-14'

type Rohdaten = {
  einheiten: Einheit[]
  aufenthalte: Aufenthalt[]
  gewicht: { user: UserId; tag: string; quelle: 'getippt' | 'gemessen' }[]
  ansagen: Ansage[]
}

const einheit = (id: string, user: UserId, area: AreaId, tag: string, wert: number | null, von: string | null = null): Einheit => ({
  id,
  user,
  area,
  tag,
  wert,
  erfasst: `${tag}T08:00:00.000Z`,
  von,
})

const sitzung = (id: string, user: UserId, bereich: AreaId, ankunft: string, minuten: number | null): Aufenthalt => ({
  id,
  user,
  bereich,
  ort: 'test',
  ankunft,
  abgang: minuten === null ? null : new Date(Date.parse(ankunft) + minuten * 60_000).toISOString(),
})

function daten(): Rohdaten {
  return {
    einheiten: [
      einheit('e0', 'erijon', 'lesen', '2026-12-13', null),
      einheit('e1', 'erijon', 'lernen', '2026-12-14', null),
      einheit('e2', 'erijon', 'lernen', '2026-12-15', 30),
      einheit('e3', 'erijon', 'lernen', '2026-12-15', null),
      einheit('e4', 'erijon', 'gym', HEUTE, null),
      einheit('e5', 'erijon', 'lernen', HEUTE, 45),
      einheit('e6', 'erijon', 'boxen', HEUTE, null, `${HEUTE}T16:00:00.000Z`),
      einheit('k2', 'koray', 'gym', HEUTE, null),
      einheit('k4', 'koray', 'lesen', HEUTE, 20),
      einheit('k7', 'koray', 'lernen', '2026-12-15', null),
    ],
    aufenthalte: [
      sitzung('1', 'erijon', 'gym', '2026-12-16T17:00:00.000Z', 50),
      sitzung('2', 'erijon', 'boxen', `${HEUTE}T15:00:00.000Z`, 45),
      sitzung('3', 'koray', 'gym', `${HEUTE}T06:00:00.000Z`, 60),
      sitzung('4', 'koray', 'lesen', `${HEUTE}T15:00:00.000Z`, 30),
      sitzung('5', 'koray', 'boxen', `${HEUTE}T16:00:00.000Z`, 15),
      sitzung('6', 'koray', 'boxen', '2026-12-15T16:00:00.000Z', null),
      // sonntag davor 23:40 bis montag 00:20: zaehlt in keiner woche
      sitzung('7', 'koray', 'gym', '2026-12-13T22:40:00.000Z', 40),
    ],
    gewicht: [
      { user: 'erijon', tag: MONTAG, quelle: 'getippt' },
      { user: 'erijon', tag: HEUTE, quelle: 'gemessen' },
      { user: 'koray', tag: '2026-12-15', quelle: 'getippt' },
    ],
    ansagen: [
      {
        id: 'a1', version: 2, von: 'koray', an: 'erijon', feld: 'gym', stufe: 'mutig', einsatz: 2,
        ab: '2026-12-15', bis: '2026-12-20', ziel: 2, erstelltAm: '2026-12-15T07:00:00.000Z',
        reaktion: { art: 'kontern', am: '2026-12-15T09:00:00.000Z' },
        entschieden: { ergebnis: 'geschafft', am: '2026-12-17T10:05:00.000Z' },
      },
      {
        id: 'a2', version: 2, von: 'erijon', an: 'koray', feld: 'lesen', stufe: 'sicher', einsatz: 1,
        ab: '2026-12-16', bis: '2026-12-20', ziel: 3, erstelltAm: '2026-12-16T08:00:00.000Z',
      },
      {
        id: 'a3', version: 1, von: 'koray', an: 'erijon', feld: 'boxen',
        ab: '2026-12-15', bis: '2026-12-19', ziel: 2, erstelltAm: '2026-12-14T19:00:00.000Z',
        entschieden: { ergebnis: 'verfehlt', am: '2026-12-17T07:00:00.000Z' },
      },
      {
        id: 'a4', version: 2, von: 'erijon', an: 'koray', feld: 'lesen', stufe: 'allin', einsatz: 3,
        ab: '2026-12-09', bis: '2026-12-13', ziel: 2, erstelltAm: '2026-12-09T07:00:00.000Z',
        entschieden: { ergebnis: 'geschafft', am: '2026-12-12T10:00:00.000Z' },
      },
    ],
  }
}

/** so wie supabase die zeilen liefert */
function zeilen(d: Rohdaten) {
  return {
    einheiten: d.einheiten.map((e) => ({
      id: e.id, user_id: KONTO[e.user], bereich: e.area, tag: e.tag, wert: e.wert, von: e.von ?? null, erfasst: e.erfasst, erstellt: e.erfasst,
    })),
    aufenthalte: d.aufenthalte.map((a) => ({ id: a.id, user_id: KONTO[a.user], bereich: a.bereich, ankunft: a.ankunft, abgang: a.abgang })),
    gewicht: d.gewicht.map((g) => ({ user_id: KONTO[g.user], tag: g.tag, kg: 80, quelle: g.quelle })),
    duell_ansagen: d.ansagen.map((a) => ({
      von: KONTO[a.von], an: KONTO[a.an], feld: a.feld, ziel: a.ziel, bis: a.bis,
      ergebnis: a.entschieden?.ergebnis ?? null, version: a.version ?? 1, stufe: a.stufe ?? null,
      einsatz: a.einsatz ?? 1, reaktion: a.reaktion?.art === 'kontern' ? 'kontern' : null, bezug: a.bezug ?? null,
    })),
  }
}

/** so wie die app den zustand aus denselben zeilen baut */
function zustand(d: Rohdaten): Zustand {
  const einheiten: Zustand['einheiten'] = {}
  for (const e of d.einheiten) (einheiten[tickKey(e.user, e.area, e.tag)] ??= []).push(e)
  return {
    einheiten,
    aufenthalte: d.aufenthalte,
    gewichte: Object.fromEntries(d.gewicht.map((g) => [`${g.user}|${g.tag}`, 80])),
    gewichtQuellen: Object.fromEntries(d.gewicht.map((g) => [`${g.user}|${g.tag}`, g.quelle])),
  }
}

/** die abfragekette der lage: eq, gte, order, limit, danach awaiten */
function lageDb(tabellen: Record<string, Record<string, unknown>[]>): LageDatenbank {
  return {
    from(tabelle: string) {
      return {
        select() {
          let daten = [...(tabellen[tabelle] ?? [])]
          const api = {
            eq(spalte: string, wert: unknown) {
              daten = daten.filter((z) => z[spalte] === wert)
              return api
            },
            gte(spalte: string, wert: string) {
              daten = daten.filter((z) => String(z[spalte] ?? '') >= wert)
              return api
            },
            order() {
              return api
            },
            limit() {
              return api
            },
            then(aufloesen: (wert: unknown) => unknown) {
              return Promise.resolve({ data: daten, error: null }).then(aufloesen)
            },
          }
          return api
        },
      }
    },
  } as unknown as LageDatenbank
}

/** die lesenden abfragen des connectors */
function trackerDb(z: ReturnType<typeof zeilen>): TrackerMcpDatenbank {
  const zwischen = (w: unknown, von: string, bis: string) => String(w) >= von && String(w) <= bis
  return {
    ladeProfile: async () => ({ data: [...PERSON].map(([id, person]) => ({ id, person })), error: null }),
    ladeEinheiten: async (von, bis) => ({ data: z.einheiten.filter((e) => zwischen(e.tag, von, bis)), error: null }),
    ladeAufenthalte: async (ab, vor) => ({
      data: z.aufenthalte.filter((a) => Date.parse(a.ankunft) >= Date.parse(ab) && Date.parse(a.ankunft) < Date.parse(vor)),
      error: null,
    }),
    ladeGewicht: async (von, bis, _mitQuelle) => ({ data: z.gewicht.filter((g) => zwischen(g.tag, von, bis)), error: null }),
    ladeAnsagen: async (von, bis) => ({ data: z.duell_ansagen.filter((a) => zwischen(a.bis, von, bis)), error: null }),
    legeEinheitAn: async () => {
      throw new Error('liest nur')
    },
    loescheGetippteEinheit: async () => {
      throw new Error('liest nur')
    },
  }
}

describe('wochenstand: kalender', () => {
  it('findet montag und die sieben tage, auch ueber den jahreswechsel', () => {
    expect(montagVon('2026-12-20')).toBe('2026-12-14')
    expect(montagVon('2026-12-21')).toBe('2026-12-21')
    expect(montagVon('2027-01-01')).toBe('2026-12-28')
    expect(wochentage('2026-12-28')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'])
  })

  it('nennt dieselbe kalenderwoche wie die app', () => {
    for (const tag of ['2026-01-01', '2026-06-15', '2026-12-14', '2026-12-20', '2026-12-21', '2026-12-31', '2027-01-04', '2027-12-31', '2028-01-01']) {
      expect(kalenderwoche(tag), tag).toBe(isoWeek(new Date(`${tag}T12:00:00`)))
    }
    expect(kalenderwoche('2026-12-17')).toBe(51)
  })
})

describe('wochenstand: ansagepunkte', () => {
  const z = zeilen(daten())

  it('zaehlt nur die ansagen, deren letzter tag in der woche liegt', () => {
    expect(ansagePunkteDerWoche(z.duell_ansagen, wer, MONTAG)).toEqual({ erijon: 4, koray: 1 })
    expect(ansagePunkteDerWoche(z.duell_ansagen, wer, '2026-12-07')).toEqual({ erijon: 0, koray: 3 })
    expect(ansagePunkteDerWoche(null, wer, MONTAG)).toEqual({ erijon: 0, koray: 0 })
  })

  it('gibt einer laufenden ansage der ersten fassung −1 fuer den ansager', () => {
    const laufend = [{ von: 'u-erijon', an: 'u-koray', bis: '2026-12-19', ergebnis: null, version: 1 }]
    expect(ansagePunkteDerWoche(laufend, wer, MONTAG)).toEqual({ erijon: -1, koray: 0 })
  })
})

describe('wochenstand: bis heute', () => {
  it('zaehlt keinen tag nach heute, eine vergangene woche aber ganz', () => {
    const freitag = { einheiten: [{ user_id: 'u-erijon', bereich: 'gym', tag: '2026-12-18' }] }
    expect(wochenstand(freitag, wer, toKey, HEUTE, HEUTE).feldpunkte.erijon).toBe(0)
    expect(wochenstand(freitag, wer, toKey, HEUTE, '2026-12-20').feldpunkte.erijon).toBe(1)
    expect(wochenstand(freitag, wer, toKey, HEUTE, '2026-12-23').feldpunkte.erijon).toBe(1)
    // eine woche, die noch nicht begonnen hat, steht bei null
    expect(wochenstand(freitag, wer, toKey, '2026-12-18', '2026-12-13').punkte).toEqual({ erijon: 0, koray: 0 })
  })
})

describe('wochenstand: eine woche, eine zahl', () => {
  it('nennt in wochenstand, ENI-lage, connector und app dieselben punkte', async () => {
    const d = daten()
    const z = zeilen(d)

    // 1. direkt
    const direkt = wochenstand({ ...z, ansagen: z.duell_ansagen }, wer, toKey, HEUTE, HEUTE)
    expect(direkt.feldpunkte).toEqual({ erijon: 8, koray: 4 })
    expect(direkt.ansagepunkte).toEqual({ erijon: 4, koray: 1 })
    expect(direkt.punkte).toEqual({ erijon: 12, koray: 5 })

    // 2. die lage fuer ENI
    const lage = await baueLage(lageDb(z), PERSON, JETZT)
    expect(lage).toContain('Wochenstand (Erijon : Koray): 12:5.')
    expect(lage).toContain('Davon Ansagen: Erijon +4, Koray +1.')

    // 3. der connector
    const konten = await ladeKonten(trackerDb(z))
    const antwort = await duellStand({}, async () => konten, JETZT)
    expect('structuredContent' in antwort).toBe(true)
    const connector = (antwort as { structuredContent: DuellStand }).structuredContent
    expect(connector.punkte).toEqual(direkt.punkte)
    expect(connector.feldpunkte).toEqual(direkt.feldpunkte)
    expect(connector.ansagepunkte).toEqual(direkt.ansagepunkte)

    // 4. die app
    const app = zustand(d)
    const zaehlt = zaehltAusZustand(app)
    const woche = wochentage(MONTAG)
    const duell = berechneDuell(app, woche, HEUTE, 'erijon', {
      punkte: wochenAnsagePunkte(zaehlt, d.ansagen, MONTAG, JETZT),
      wende: offeneAnsageWende(zaehlt, d.ansagen, MONTAG, JETZT),
    })
    expect({ erijon: duell.wocheIch, koray: duell.wocheEr }).toEqual(direkt.punkte)
    expect({ erijon: duell.ansageIch, koray: duell.ansageEr }).toEqual(direkt.ansagepunkte)

    // und das raster des connectors ist das der app, haken fuer haken
    for (const person of ['erijon', 'koray'] as const) {
      for (const feld of ['lernen', 'gym', 'boxen', 'lesen', 'gewicht'] as const) {
        expect(connector.raster[person][feld], `${person} ${feld}`).toEqual(woche.map((tag) => istGesetzt(app, person, feld, tag)))
      }
    }
  })

  it('nennt fuer heute dieselbe herkunft wie die app', () => {
    const d = daten()
    const app = zustand(d)
    const server = tagesquellen(zeilen(d), wer, toKey, HEUTE)
    for (const person of ['erijon', 'koray'] as const) {
      for (const feld of ['lernen', 'gym', 'boxen', 'lesen', 'gewicht'] as const) {
        expect(server[person][feld], `${person} ${feld}`).toBe(quelle(app, person, feld, HEUTE))
      }
    }
    expect(server.erijon).toEqual({ lernen: 'getippt', gym: 'getippt', boxen: 'gemischt', lesen: null, gewicht: 'gemessen' })
    expect(server.koray).toEqual({ lernen: null, gym: 'gemessen', boxen: null, lesen: 'gemischt', gewicht: null })
  })
})
