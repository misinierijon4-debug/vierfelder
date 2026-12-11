import { describe, expect, it } from 'vitest'
import {
  formatKcal,
  ladeFenster,
  liesZahl,
  mahlzeitenAm,
  pruefeEntwurf,
  schnittVorHeute,
  summeAm,
  uhrzeit,
} from './mahlzeiten'
import type { Mahlzeit } from './mahlzeiten'

function mahlzeit(teil: Partial<Mahlzeit> & Pick<Mahlzeit, 'id' | 'tag' | 'kcal'>): Mahlzeit {
  return { name: teil.id, protein: null, quelle: 'eni', erstellt: `${teil.tag}T12:00:00+01:00`, ...teil }
}

describe('eine mahlzeit pruefen', () => {
  it('nimmt namen, kalorien und protein und rundet auf ganze zahlen', () => {
    expect(pruefeEntwurf({ name: '  Döner   mit Pommes ', kcal: 1049.6, protein: 44.5 })).toEqual({
      ok: true,
      entwurf: { name: 'Döner mit Pommes', kcal: 1050, protein: 45 },
    })
    expect(pruefeEntwurf({ name: 'Wasser', kcal: 0 })).toEqual({
      ok: true,
      entwurf: { name: 'Wasser', kcal: 0, protein: null },
    })
  })

  it('sagt bei leerem namen, unsinn und vertippern, was fehlt', () => {
    expect(pruefeEntwurf({ name: '   ', kcal: 300 })).toEqual({ ok: false, grund: 'was war es? der name fehlt.', feld: 'name' })
    expect(pruefeEntwurf({ name: 'x'.repeat(81), kcal: 300 })).toMatchObject({ ok: false, feld: 'name' })
    expect(pruefeEntwurf({ name: 'Pizza', kcal: '900' })).toEqual({ ok: false, grund: 'die kalorien sind keine zahl.', feld: 'kcal' })
    expect(pruefeEntwurf({ name: 'Pizza', kcal: 50_000 })).toEqual({ ok: false, grund: 'kalorien gehen von 0 bis 5.000.', feld: 'kcal' })
    expect(pruefeEntwurf({ name: 'Pizza', kcal: -1 })).toMatchObject({ ok: false, feld: 'kcal' })
    expect(pruefeEntwurf({ name: 'Pizza', kcal: 900, protein: 'viel' })).toMatchObject({ ok: false, feld: 'protein' })
    expect(pruefeEntwurf({ name: 'Pizza', kcal: 900, protein: 900 })).toMatchObject({ ok: false, feld: 'protein' })
  })
})

describe('eine getippte zahl lesen', () => {
  it('versteht deutsche tausender, einheiten und kommas', () => {
    expect(liesZahl('1050')).toBe(1050)
    expect(liesZahl('1.050')).toBe(1050)
    expect(liesZahl(' 1050 kcal ')).toBe(1050)
    expect(liesZahl('45 g')).toBe(45)
    expect(liesZahl('45gramm')).toBe(45)
    expect(liesZahl('12,5')).toBe(13)
  })

  it('gibt bei leer und unsinn null', () => {
    expect(liesZahl('')).toBeNull()
    expect(liesZahl('viel')).toBeNull()
    expect(liesZahl('-200')).toBeNull()
    expect(liesZahl('1.0.5')).toBeNull()
  })

  it('schreibt tausender mit punkt', () => {
    expect(formatKcal(1050)).toBe('1.050')
    expect(formatKcal(420)).toBe('420')
  })
})

describe('was heute gegessen wurde', () => {
  const liste = [
    mahlzeit({ id: 'mittag', tag: '2026-12-11', kcal: 1050, protein: 45, erstellt: '2026-12-11T12:05:00.000Z' }),
    mahlzeit({ id: 'frueh', tag: '2026-12-11', kcal: 420, protein: 15, erstellt: '2026-12-11T07:10:00.000Z' }),
    mahlzeit({ id: 'shake', tag: '2026-12-11', kcal: 150, erstellt: '2026-12-11T18:30:00.000Z' }),
    mahlzeit({ id: 'gestern', tag: '2026-12-10', kcal: 2000 }),
  ]

  it('ordnet nach der eintragung und zaehlt nur den tag', () => {
    expect(mahlzeitenAm(liste, '2026-12-11').map((m) => m.id)).toEqual(['frueh', 'mittag', 'shake'])
    expect(summeAm(liste, '2026-12-11')).toEqual({ kcal: 1620, protein: 60, mitProtein: 2, anzahl: 3 })
    expect(summeAm(liste, '2026-12-09')).toEqual({ kcal: 0, protein: 0, mitProtein: 0, anzahl: 0 })
  })

  it('zeigt die uhrzeit nur, wenn am selben tag eingetragen wurde', () => {
    expect(uhrzeit({ tag: '2026-12-11', erstellt: '2026-12-11T12:05:00.000Z' })).toBe('13:05')
    // abends das mittagessen von gestern nachgetragen: keine falsche zeit
    expect(uhrzeit({ tag: '2026-12-10', erstellt: '2026-12-11T20:00:00.000Z' })).toBeNull()
    expect(uhrzeit({ tag: '2026-12-11', erstellt: 'unsinn' })).toBeNull()
  })
})

describe('der schnitt der tage davor', () => {
  it('zaehlt nur tage mit eintraegen, ohne heute und ohne alles vor dem fenster', () => {
    const liste = [
      mahlzeit({ id: 'a', tag: '2026-12-10', kcal: 1800 }),
      mahlzeit({ id: 'b', tag: '2026-12-10', kcal: 600 }),
      mahlzeit({ id: 'c', tag: '2026-12-08', kcal: 2000 }),
      // heute zaehlt nicht, der tag ist nicht vorbei
      mahlzeit({ id: 'heute', tag: '2026-12-11', kcal: 300 }),
      // acht tage zurueck liegt vor dem fenster
      mahlzeit({ id: 'alt', tag: '2026-12-03', kcal: 5000 }),
    ]
    expect(schnittVorHeute(liste, '2026-12-11')).toEqual({ kcal: 2200, tage: 2 })
  })

  it('gibt ohne eintraege davor nichts statt null kalorien', () => {
    expect(schnittVorHeute([mahlzeit({ id: 'heute', tag: '2026-12-11', kcal: 300 })], '2026-12-11')).toBeNull()
  })

  it('laedt heute und die sieben tage davor, auch ueber den monatswechsel', () => {
    expect(ladeFenster('2026-12-11')).toBe('2026-12-04')
    expect(ladeFenster('2027-01-03')).toBe('2026-12-27')
  })
})
