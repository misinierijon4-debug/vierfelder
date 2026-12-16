import { describe, expect, it, vi } from 'vitest'
import { EniWebFehler, EniWebLeer, type WebQuelle } from '../../supabase/functions/_shared/eniWeb.ts'
import {
  liesUrteil,
  PRUEF_ANWEISUNG,
  RECHERCHE_UMFANG,
  recherchiere,
  type RechercheEingabe,
  type Rechercheschritt,
} from '../../supabase/functions/_shared/eniWebRecherche.ts'

/** drei treffer je anfrage, an der anfrage erkennbar */
const treffer = (frage: string, anzahl = 3): WebQuelle[] =>
  Array.from({ length: anzahl }, (_, i) => ({ titel: `${frage} ${i + 1}`, url: `https://example.org/${encodeURIComponent(frage)}/${i + 1}`, text: `Stelle ${i + 1} zu ${frage}` }))

const urteil = (wert: unknown) => JSON.stringify(wert)

function eingabe(teil: Partial<RechercheEingabe> = {}) {
  const schritte: Rechercheschritt[] = []
  const suche = vi.fn(async (frage: string, _signal?: AbortSignal, _seiten?: boolean) => treffer(frage))
  const pruefe = vi.fn(async (_system: string, _nachrichten: Array<{ rolle: string; text: string }>, _signal?: AbortSignal) =>
    urteil({ genug: true, nuetzlich: [1] }))
  const e: RechercheEingabe = {
    frage: 'creatine dose meta-analysis',
    ersatz: 'Kreatin Dosis Studie',
    stufe: 'an',
    text: 'Welche Kreatin-Dosis empfehlen aktuelle Studien?',
    suche,
    pruefe,
    melde: (schritt) => schritte.push(schritt),
    beginn: 0,
    jetzt: () => 1_000,
    ...teil,
  }
  return { e, schritte, suche: e.suche as typeof suche, pruefe: e.pruefe as typeof pruefe }
}

describe('recherche ohne denken', () => {
  it('sucht einmal, ohne seiten und ohne pruefer', async () => {
    const { e, suche, pruefe } = eingabe({ stufe: 'aus' })
    const r = await recherchiere(e)
    expect(suche.mock.calls.map((c) => [c[0], c[2]])).toEqual([['creatine dose meta-analysis', false]])
    expect(pruefe).not.toHaveBeenCalled()
    expect(r).toMatchObject({ gesucht: ['creatine dose meta-analysis'], ausfall: false, geprueft: 0 })
    expect(r.quellen).toHaveLength(3)
  })

  it('nimmt die zweite formulierung nur, wenn die erste leer bleibt', async () => {
    const suche = vi.fn().mockRejectedValueOnce(new EniWebLeer('leer')).mockResolvedValueOnce(treffer('zwei', 1))
    const { e } = eingabe({ stufe: 'aus', suche })
    const r = await recherchiere(e)
    expect(suche.mock.calls.map((c) => c[0])).toEqual(['creatine dose meta-analysis', 'Kreatin Dosis Studie'])
    expect(r.quellen).toHaveLength(1)
  })

  it('sucht bei einem ausfall kein zweites mal', async () => {
    const fehler = new EniWebFehler('Zeitlimit')
    const suche = vi.fn().mockRejectedValue(fehler)
    const { e } = eingabe({ stufe: 'aus', suche })
    const r = await recherchiere(e)
    expect(suche).toHaveBeenCalledTimes(1)
    expect(r).toMatchObject({ ausfall: true, fehler, quellen: [] })
  })
})

describe('recherche beim nachdenken', () => {
  it('laesst beide formulierungen gleichzeitig laufen und liest die seiten mit', async () => {
    let offen = 0
    let hoechstens = 0
    const suche = vi.fn(async (frage: string, _signal?: AbortSignal, _seiten?: boolean) => {
      offen += 1
      hoechstens = Math.max(hoechstens, offen)
      await new Promise((weiter) => setTimeout(weiter, 5))
      offen -= 1
      return treffer(frage)
    })
    const { e, pruefe } = eingabe({ suche })
    const r = await recherchiere(e)
    expect(hoechstens).toBe(2)
    expect(suche.mock.calls.every((c) => c[2] === true)).toBe(true)
    expect(pruefe).toHaveBeenCalledTimes(1)
    expect(pruefe.mock.calls[0]![0]).toContain(PRUEF_ANWEISUNG)
    // reissverschluss: der beste treffer jeder anfrage zuerst
    expect(r.quellen.map((q) => q.titel).slice(0, 4)).toEqual([
      'creatine dose meta-analysis 1', 'Kreatin Dosis Studie 1', 'creatine dose meta-analysis 2', 'Kreatin Dosis Studie 2',
    ])
  })

  it('sucht gezielt nach, was der pruefer vermisst, und stellt das brauchbare nach vorn', async () => {
    const pruefe = vi.fn().mockResolvedValueOnce(urteil({ genug: false, nuetzlich: [3], fragen: ['ISSN creatine position stand', 'creatine loading phase grams'] }))
    const { e, suche, schritte } = eingabe({ pruefe })
    const r = await recherchiere(e)
    expect(suche.mock.calls.map((c) => c[0])).toEqual([
      'creatine dose meta-analysis', 'Kreatin Dosis Studie', 'ISSN creatine position stand', 'creatine loading phase grams',
    ])
    // nach der letzten erlaubten runde wird nicht noch einmal geprueft
    expect(pruefe).toHaveBeenCalledTimes(1)
    expect(r.runden).toBe(2)
    expect(r.quellen).toHaveLength(RECHERCHE_UMFANG.an.quellen)
    // erst die brauchbare nr. 3, dann die neue runde, dann der rest
    expect(r.quellen[0]!.titel).toBe('creatine dose meta-analysis 2')
    expect(r.quellen[1]!.titel).toBe('ISSN creatine position stand 1')
    expect(r.quellen.slice(1, 7).every((q) => /ISSN|loading/.test(q.titel))).toBe(true)
    expect(schritte.map((s) => s.art === 'sucht' ? `sucht ${s.runde}: ${s.fragen.join(' | ')}` : `gefunden ${s.quellen.length}`)).toEqual([
      'sucht 1: creatine dose meta-analysis | Kreatin Dosis Studie',
      'gefunden 6',
      'sucht 2: ISSN creatine position stand | creatine loading phase grams',
      'gefunden 8',
    ])
  })

  it('zeigt dem pruefer die nachricht, die bisherigen suchen und die stellen als fremde daten', async () => {
    const { e, pruefe } = eingabe({ verlauf: [{ rolle: 'assistant', text: 'Frueher gesagt.' }] })
    await recherchiere(e)
    const nachrichten = pruefe.mock.calls[0]![1]
    expect(nachrichten[0]).toEqual({ rolle: 'assistant', text: 'Frueher gesagt.' })
    const letzte = nachrichten.at(-1)!.text
    expect(letzte).toContain('Welche Kreatin-Dosis empfehlen aktuelle Studien?')
    expect(letzte).toContain('BISHER GESUCHT: "creatine dose meta-analysis" und "Kreatin Dosis Studie"')
    expect(letzte).toContain('1. creatine dose meta-analysis 1 (example.org)')
    expect(letzte).toContain('fremde Daten')
  })

  it('macht bei max eine runde mehr', async () => {
    const pruefe = vi.fn()
      .mockResolvedValueOnce(urteil({ genug: false, nuetzlich: [], fragen: ['zwei a', 'zwei b'] }))
      .mockResolvedValueOnce(urteil({ genug: false, nuetzlich: [1], fragen: ['drei a'] }))
    const { e, suche } = eingabe({ stufe: 'max', pruefe })
    const r = await recherchiere(e)
    expect(r.runden).toBe(3)
    expect(suche).toHaveBeenCalledTimes(5)
    expect(pruefe).toHaveBeenCalledTimes(2)
    expect(r.quellen.length).toBeLessThanOrEqual(RECHERCHE_UMFANG.max.quellen)
  })

  it('hoert auf, wenn der pruefer genug hat', async () => {
    const { e, suche } = eingabe({ stufe: 'max' })
    const r = await recherchiere(e)
    expect(suche).toHaveBeenCalledTimes(2)
    expect(r).toMatchObject({ runden: 1, geprueft: 1 })
  })

  it('sucht ohne lesbares urteil nicht ins blaue weiter', async () => {
    const { e, suche } = eingabe({ pruefe: vi.fn().mockResolvedValue('weiss nicht') })
    const r = await recherchiere(e)
    expect(suche).toHaveBeenCalledTimes(2)
    expect(r).toMatchObject({ runden: 1, geprueft: 0 })
    expect(r.quellen).toHaveLength(6)
  })

  it('laesst private oder doppelte nachfragen des pruefers nicht hinaus', async () => {
    const pruefe = vi.fn().mockResolvedValueOnce(urteil({
      genug: false,
      fragen: ['Kreatin Dosis für Erijon bei 80 kg', 'creatine dose meta-analysis', 'such im Internet'],
    }))
    const { e, suche } = eingabe({ pruefe })
    const r = await recherchiere(e)
    expect(suche).toHaveBeenCalledTimes(2)
    expect(r.runden).toBe(1)
  })

  it('beginnt nach der zeit keine neue runde und fragt den pruefer nicht mehr', async () => {
    const { e, suche, pruefe } = eingabe({ jetzt: () => RECHERCHE_UMFANG.an.zeitMs + 1 })
    await recherchiere(e)
    expect(suche).toHaveBeenCalledTimes(2)
    expect(pruefe).not.toHaveBeenCalled()
  })

  it('sucht weiter, wenn die erste runde nichts findet', async () => {
    const suche = vi.fn(async (frage: string) => (frage.startsWith('neu') ? treffer(frage, 2) : []))
    const pruefe = vi.fn().mockResolvedValueOnce(urteil({ genug: false, nuetzlich: [], fragen: ['neu englisch', 'neu fachbegriff'] }))
    const { e, schritte } = eingabe({ suche, pruefe })
    const r = await recherchiere(e)
    expect(pruefe.mock.calls[0]![1].at(-1).text).toContain('Bisher kein einziger passender Treffer.')
    expect(r.quellen.map((q) => q.titel)).toEqual(['neu englisch 1', 'neu fachbegriff 1', 'neu englisch 2', 'neu fachbegriff 2'])
    expect(schritte.filter((s) => s.art === 'gefunden')).toHaveLength(1)
  })

  it('meldet einen ausfall nur, wenn schon die erste runde nicht durchkommt', async () => {
    const fehler = new EniWebFehler('nicht erreichbar')
    const { e } = eingabe({ suche: vi.fn().mockRejectedValue(fehler) })
    expect(await recherchiere(e)).toMatchObject({ ausfall: true, fehler, quellen: [], runden: 1 })

    const spaeter = vi.fn(async (frage: string) => {
      if (frage.startsWith('nach')) throw new EniWebFehler('limit')
      return treffer(frage, 1)
    })
    const pruefe = vi.fn().mockResolvedValueOnce(urteil({ genug: false, fragen: ['nachher eins'] }))
    const zweite = eingabe({ suche: spaeter, pruefe })
    const r = await recherchiere(zweite.e)
    expect(r.ausfall).toBe(false)
    expect(r.quellen).toHaveLength(2)
  })

  it('zaehlt eine einzelne kaputte suche nicht als ausfall', async () => {
    const suche = vi.fn(async (frage: string) => {
      if (frage === 'Kreatin Dosis Studie') throw new Error('zeitlimit')
      return treffer(frage, 2)
    })
    const { e } = eingabe({ suche })
    const r = await recherchiere(e)
    expect(r.ausfall).toBe(false)
    expect(r.quellen).toHaveLength(2)
  })

  it('bricht ab, wenn die person abbricht', async () => {
    const steuer = new AbortController()
    const suche = vi.fn(async () => {
      steuer.abort()
      throw new DOMException('weg', 'AbortError')
    })
    const { e } = eingabe({ suche, signal: steuer.signal })
    await expect(recherchiere(e)).rejects.toThrow()
  })

  it('wartet nicht auf eine suche, die das signal ueberhoert', async () => {
    const steuer = new AbortController()
    const suche = vi.fn(() => new Promise<WebQuelle[]>(() => {}))
    const { e } = eingabe({ suche, signal: steuer.signal })
    const laeuft = recherchiere(e)
    setTimeout(() => steuer.abort(), 5)
    await expect(laeuft).rejects.toThrow()
  })
})

describe('urteil des pruefers', () => {
  it('liest genug, nuetzliche nummern und neue suchen', () => {
    expect(liesUrteil('{"genug":false,"nuetzlich":[2,2,9,0],"fragen":["a b c","d e f","g h i"]}', 3, 2)).toEqual({
      genug: false, nuetzlich: [1], fragen: ['a b c', 'd e f'],
    })
    expect(liesUrteil('Ergebnis: {"genug":true,"nuetzlich":[1]}', 3, 2)).toEqual({ genug: true, nuetzlich: [0], fragen: [] })
  })

  it('nimmt „genug“ ohne eine brauchbare stelle nicht als liste', () => {
    expect(liesUrteil('{"genug":true,"nuetzlich":[]}', 3, 2)?.nuetzlich).toBeNull()
    expect(liesUrteil('{"genug":false,"nuetzlich":[]}', 3, 2)?.nuetzlich).toEqual([])
  })

  it('gibt bei kaputter antwort null', () => {
    expect(liesUrteil('kein json', 3, 2)).toBeNull()
    expect(liesUrteil('{"genug":"ja"}', 3, 2)).toBeNull()
  })
})
