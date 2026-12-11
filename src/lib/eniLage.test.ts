import { describe, expect, it } from 'vitest'
import { baueLage, type LageDatenbank } from '../../supabase/functions/_shared/eniLage.ts'

type Tabellen = Record<string, Array<Record<string, unknown>>>

/** die Abfragekette der Lage: eq, gte, order, limit, danach awaiten */
function dbAus(tabellen: Tabellen, fehler: string[] = []): LageDatenbank {
  const db = {
    from(tabelle: string) {
      return {
        select() {
          let daten = [...(tabellen[tabelle] ?? [])]
          const api = {
            eq(spalte: string, wert: unknown) {
              daten = daten.filter((zeile) => zeile[spalte] === wert)
              return api
            },
            gte(spalte: string, wert: string) {
              daten = daten.filter((zeile) => String(zeile[spalte] ?? '') >= wert)
              return api
            },
            order(spalte: string, { ascending }: { ascending: boolean }) {
              daten.sort((a, b) => String(a[spalte]).localeCompare(String(b[spalte])) * (ascending ? 1 : -1))
              return api
            },
            limit(anzahl: number) {
              daten = daten.slice(0, anzahl)
              return api
            },
            then(aufloesen: (wert: unknown) => unknown) {
              return Promise.resolve(
                fehler.includes(tabelle)
                  ? { data: null, error: { message: `${tabelle} nicht lesbar` } }
                  : { data: daten, error: null },
              ).then(aufloesen)
            },
          }
          return api
        },
      }
    },
  }
  return db as unknown as LageDatenbank
}

const personen = new Map<string, 'erijon' | 'koray'>([
  ['u-erijon', 'erijon'],
  ['u-koray', 'koray'],
])

// donnerstag, 08.10.2026, 19 uhr in berlin; die woche beginnt am 05.10.
const JETZT = new Date('2026-10-08T17:00:00Z')

const einheit = (user: string, bereich: string, tag: string, wert: number | null = null) => ({
  user_id: user,
  bereich,
  tag,
  wert,
})

describe('Lage: Noten', () => {
  it('zeigt die Noten beider Personen, auch wenn eine sehr viel mehr eingetragen hat', async () => {
    const viele = Array.from({ length: 25 }, (_, i) => ({
      user_id: 'u-erijon',
      fach_id: 'f1',
      art: 'klausur',
      punkte: 10,
      datum: `2026-09-${String(i + 1).padStart(2, '0')}`,
    }))
    const lage = await baueLage(
      dbAus({
        faecher: [{ id: 'f1', user_id: 'u-erijon', name: 'Mathe' }, { id: 'f2', user_id: 'u-koray', name: 'Bio' }],
        // korays einzige Note ist die aelteste: unter den neuesten 20 insgesamt kam sie nie vor
        noten: [...viele, { user_id: 'u-koray', fach_id: 'f2', art: 'test', punkte: 13, datum: '2026-01-15' }],
      }),
      personen,
      JETZT,
    )
    expect(lage).toContain('Koray   Bio test 13')
  })

  it('meldet einen Ausfall der Noten, statt eine Person leer zu nennen', async () => {
    const lage = await baueLage(dbAus({}, ['noten']), personen, JETZT)
    expect(lage).toContain('Noten: nicht lesbar.')
  })
})

describe('Lage: Serie', () => {
  const einheiten = [
    // erijon: Mo bis Do lernen, also vier Tage in Folge einschliesslich heute
    ...['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08'].map((tag) => einheit('u-erijon', 'lernen', tag)),
    // koray: gym bis gestern, heute noch nicht; eine Luecke davor
    ...['2026-10-03', '2026-10-06', '2026-10-07'].map((tag) => einheit('u-koray', 'gym', tag)),
  ]

  it('zaehlt Tage in Folge, heute nur wenn erledigt', async () => {
    const lage = await baueLage(dbAus({ einheiten }), personen, JETZT)
    expect(lage).toMatch(/Erijon\s+lernen 4, gym 0, boxen 0, lesen 0, gewicht 0/)
    // gestern und vorgestern: zwei Tage, die Luecke am 05. beendet die Serie
    expect(lage).toMatch(/Koray\s+lernen 0, gym 2, boxen 0, lesen 0, gewicht 0/)
  })

  it('zaehlt ueber die Wochengrenze hinaus', async () => {
    const lage = await baueLage(
      dbAus({
        einheiten: ['2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07'].map((tag) =>
          einheit('u-erijon', 'lesen', tag),
        ),
      }),
      personen,
      JETZT,
    )
    expect(lage).toMatch(/Erijon\s+lernen 0, gym 0, boxen 0, lesen 6, gewicht 0/)
  })

  it('laesst die Wochenpunkte unveraendert, auch wenn mehr Tage gelesen werden', async () => {
    const lage = await baueLage(
      dbAus({ einheiten: [...einheiten, einheit('u-erijon', 'gym', '2026-09-20')] }),
      personen,
      JETZT,
    )
    expect(lage).toContain('Wochenstand (Erijon : Koray): 4:2.')
  })
})

describe('Lage: Zeit der Woche', () => {
  it('trennt gemessene und erfasste Minuten und addiert sie nie', async () => {
    const lage = await baueLage(
      dbAus({
        einheiten: [einheit('u-erijon', 'lernen', '2026-10-06', 90), einheit('u-erijon', 'lesen', '2026-10-07', 30)],
        aufenthalte: [
          // 60 minuten gemessen am dienstag
          { user_id: 'u-erijon', bereich: 'lernen', ankunft: '2026-10-06T14:00:00Z', abgang: '2026-10-06T15:00:00Z' },
          // zu kurz fuer einen Punkt: zaehlt auch nicht als Zeit
          { user_id: 'u-erijon', bereich: 'gym', ankunft: '2026-10-07T14:00:00Z', abgang: '2026-10-07T14:10:00Z' },
          // vorige woche
          { user_id: 'u-erijon', bereich: 'lernen', ankunft: '2026-10-01T14:00:00Z', abgang: '2026-10-01T16:00:00Z' },
        ],
      }),
      personen,
      JETZT,
    )
    expect(lage).toMatch(/Erijon\s+lernen 60 min gemessen, 90 min erfasst; lesen 30 Seiten erfasst/)
    expect(lage).toMatch(/Koray\s+nichts mit Minuten/)
  })
})

describe('Lage: abgeschlossene Wochen', () => {
  const wochen = [
    { woche: '2026-09-28', sieger: 'koray', grund: 'punkte', differenz: -3, punkte_erijon: 9, punkte_koray: 12 },
    { woche: '2026-09-21', sieger: 'erijon', grund: 'punkte', differenz: 3, punkte_erijon: 14, punkte_koray: 11 },
    { woche: '2026-09-14', sieger: 'erijon', grund: 'beleg', differenz: 0, punkte_erijon: 12, punkte_koray: 12 },
    // aeltere Fassung ohne Punkte: nur die Differenz steht fest
    { woche: '2026-09-07', sieger: 'unentschieden', grund: 'unentschieden', differenz: 0, punkte_erijon: null, punkte_koray: null },
  ]

  it('nennt das festgeschriebene Ergebnis, neueste zuerst, und die Bilanz', async () => {
    const lage = await baueLage(dbAus({ wochenabrechnung: wochen }), personen, JETZT)
    expect(lage).toContain('Woche ab 28.09. Koray (9:12); Woche ab 21.09. Erijon (14:11); Woche ab 14.09. Erijon (12:12, nach Beleg)')
    expect(lage).toContain('Woche ab 07.09. unentschieden (Differenz 0 fuer Erijon)')
    expect(lage).toContain('Bilanz aus 4 abgeschlossenen Wochen: Erijon 2 Siege, Koray 1, unentschieden 1.')
  })

  it('schweigt ohne Wochen und meldet einen Lesefehler', async () => {
    expect(await baueLage(dbAus({}), personen, JETZT)).not.toContain('Abgeschlossene Wochen')
    expect(await baueLage(dbAus({}, ['wochenabrechnung']), personen, JETZT)).toContain('Abgeschlossene Wochen: nicht lesbar.')
  })
})

describe('Lage: Gewichtstrend und Schlafschnitt', () => {
  it('zeigt einen Trend erst ab einer Woche Abstand', async () => {
    const lage = await baueLage(
      dbAus({
        gewicht: [
          { user_id: 'u-erijon', tag: '2026-09-14', kg: 82.6 },
          { user_id: 'u-erijon', tag: '2026-10-08', kg: 81.4 },
          // koray hat nur zwei Werte an aufeinanderfolgenden Tagen: kein Trend
          { user_id: 'u-koray', tag: '2026-10-07', kg: 90 },
          { user_id: 'u-koray', tag: '2026-10-08', kg: 89.5 },
        ],
      }),
      personen,
      JETZT,
    )
    expect(lage).toContain('Erijon  14.09. 82,6 auf 08.10. 81,4: minus 1,2 kg')
    expect(lage).not.toMatch(/Koray\s+07\.10\. 90,0 auf/)
  })

  it('rechnet den Schlafschnitt aus den gezeigten Naechten', async () => {
    const lage = await baueLage(
      dbAus({
        schlafnaechte_ansicht: [
          { user_id: 'u-erijon', nacht: '2026-10-07', schlaf_minuten: 420, nachtwert: 70 },
          { user_id: 'u-erijon', nacht: '2026-10-06', schlaf_minuten: 360, nachtwert: 60 },
        ],
      }),
      personen,
      JETZT,
    )
    expect(lage).toContain('(Schnitt 6,5h aus 2 Naechten)')
  })
})

describe('Lage: Klausuren', () => {
  const faecher = [
    { id: 'eg', user_id: 'u-erijon', name: 'geschichte', kursart: 'lk' },
    { id: 'es', user_id: 'u-erijon', name: 'sozialkunde', kursart: 'gk' },
    { id: 'ed', user_id: 'u-erijon', name: 'deutsch', kursart: 'gk' },
    { id: 'kg', user_id: 'u-koray', name: 'geschichte', kursart: 'lk' },
    { id: 'ks', user_id: 'u-koray', name: 'sozialkunde', kursart: 'gk' },
  ]
  const klausur = (user: string, fach: string, datum: string, beginn: string | null = null, ende: string | null = null) =>
    ({ user_id: user, fach_id: fach, art: 'klausur', kurs: null, datum, beginn, ende, bemerkung: '' })

  it('nennt die kommenden Klausuren beider Personen mit Abstand, Zeit und gemeinsamen Terminen', async () => {
    const lage = await baueLage(
      dbAus({
        faecher,
        klausuren: [
          klausur('u-erijon', 'ed', '2026-09-30', '08:45:00', '11:20:00'),
          klausur('u-erijon', 'ed', '2026-10-05', '08:45:00', '11:20:00'),
          klausur('u-erijon', 'es', '2026-10-27', '09:45:00', '11:20:00'),
          klausur('u-erijon', 'eg', '2026-11-18', '08:00:00', '12:00:00'),
          klausur('u-koray', 'ks', '2026-10-27'),
          klausur('u-koray', 'kg', '2026-11-18', '08:00:00', '12:00:00'),
        ],
      }),
      personen,
      JETZT,
    )
    expect(lage).toContain('Erijon  Di 27.10. sozialkunde (in 19 Tagen, 09:45-11:20); Mi 18.11. geschichte LK (in 41 Tagen, 08:00-12:00)')
    expect(lage).toContain('Koray   Di 27.10. sozialkunde (in 19 Tagen, Uhrzeit offen)')
    // eine Woche zurueck steht sie als geschrieben da, aeltere fallen weg
    expect(lage).toContain('zuletzt geschrieben: Mo 05.10. deutsch (vor 3 Tagen, 08:45-11:20)')
    expect(lage).not.toContain('30.09.')
    expect(lage).toContain('Am selben Tag im selben Fach: 27.10. sozialkunde, 18.11. geschichte.')
  })

  it('nennt Abiturpruefungen mit schriftlich oder muendlich aus dem Plan', async () => {
    const abi = (user: string, fach: string, datum: string, bemerkung: string) =>
      ({ ...klausur(user, fach, datum), art: 'abitur', bemerkung })
    const lage = await baueLage(
      dbAus({
        faecher,
        klausuren: [
          abi('u-erijon', 'eg', '2027-01-18', 'schriftlich'),
          abi('u-erijon', 'ed', '2027-03-15', 'mündlich, 15. oder 16.03.'),
        ],
      }),
      personen,
      JETZT,
    )
    expect(lage).toContain('Mo 18.01. Abiturpruefung geschichte LK (in 102 Tagen, Uhrzeit offen, schriftlich)')
    expect(lage).toContain('Mo 15.03. Abiturpruefung deutsch (in 158 Tagen, Uhrzeit offen, mündlich, 15. oder 16.03.)')
  })

  it('meldet einen Ausfall, statt Termine zu schaetzen', async () => {
    expect(await baueLage(dbAus({ faecher }, ['klausuren']), personen, JETZT)).toContain('Klausuren: nicht lesbar.')
    expect(await baueLage(dbAus({ faecher }), personen, JETZT)).toContain('Erijon  keine mehr im Plan')
  })
})

describe('Lage: Essen', () => {
  const essen = (tag: string, name: string, kcal: number, protein: number | null, stunde = 12) => ({
    user_id: 'u-erijon',
    tag,
    name,
    kcal,
    protein,
    erstellt: `${tag}T${String(stunde).padStart(2, '0')}:00:00Z`,
  })

  it('nennt heute mit Summe und Eintraegen und den Schnitt der Tage davor, nur ueber Tage mit Eintraegen', async () => {
    const lage = await baueLage(
      dbAus({
        mahlzeiten: [
          essen('2026-10-08', 'Haferflocken mit Banane', 420, 15, 6),
          essen('2026-10-08', 'Döner mit Pommes', 1050, 45, 11),
          essen('2026-10-08', 'Cola', 140, null, 12),
          essen('2026-10-07', 'Pizza', 2400, 90),
          essen('2026-10-05', 'Reis mit Hähnchen', 2000, 120),
        ],
      }),
      personen,
      JETZT,
    )
    expect(lage).toContain('Mahlzeiten sind privat')
    expect(lage).toContain('Erijon  heute etwa 1610 kcal, mindestens 60 g Protein aus 3 Eintraegen (kcal je Eintrag): Haferflocken mit Banane 420, Döner mit Pommes 1050, Cola 140')
    expect(lage).toContain('die 7 Tage davor: Schnitt etwa 2200 kcal an 2 Tagen mit Eintraegen')
    expect(lage).toContain('Die Zahlen sind Schaetzungen, keine Messung')
    expect(lage).not.toMatch(/Koray\s+heute/)
  })

  it('sagt ehrlich, wenn nichts eingetragen oder nichts lesbar ist', async () => {
    expect(await baueLage(dbAus({}), personen, JETZT)).toContain('in den letzten 8 Tagen nichts eingetragen')
    const gestern = await baueLage(dbAus({ mahlzeiten: [essen('2026-10-07', 'Pizza', 2400, null)] }), personen, JETZT)
    expect(gestern).toContain('Erijon  heute noch nichts eingetragen')
    expect(gestern).toContain('Schnitt etwa 2400 kcal an 1 Tag mit Eintraegen')
    const kaputt = await baueLage(dbAus({}, ['mahlzeiten']), personen, JETZT)
    expect(kaputt).toContain('Essen: nicht lesbar. Keine Tagessumme und keinen Schnitt nennen')
  })
})
