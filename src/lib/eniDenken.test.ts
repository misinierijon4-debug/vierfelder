import { describe, expect, it } from 'vitest'
import {
  MIN_DENKZEIT_MS,
  NOTIZEN_MAX_ZEICHEN,
  mitDenkschluss,
  mitNotizen,
  ohneDenken,
  type Aufruf,
} from '../../supabase/functions/_shared/eniDenken.ts'
import { ANBIETER, mitVordenken, type Gegenstelle } from '../../supabase/functions/_shared/eniAnbieter.ts'
import type { ModellAnfrage } from '../../supabase/functions/_shared/eniModell.ts'

const MARIN = ANBIETER.find((a) => a.id === 'deepseek-marin')!

/** eine gegenstelle auf `max`, die ab jetzt noch `ms` denken darf */
function aufMax(ms: number): Gegenstelle {
  return { ...mitVordenken(MARIN, 'max'), denkBis: Date.now() + ms }
}

function anfrage(weitere: Partial<ModellAnfrage> = {}): ModellAnfrage {
  return {
    system: 'sys',
    nachrichten: [
      { rolle: 'user', text: 'vorher' },
      { rolle: 'assistant', text: 'antwort' },
      { rolle: 'user', text: 'loes 1a' },
    ],
    ...weitere,
  }
}

type Ruf = { anfrage: ModellAnfrage; anbieter: Gegenstelle }

/**
 * Eine Gegenstelle, die erst denkt und dann antwortet. Gedacht wird in
 * Stuecken alle `takt` ms; ein Abbruch kommt als AbortError, wie bei `fetch`.
 */
function gegenstelle(optionen: {
  /** so viele gedankenstuecke, bevor die antwort kommt */
  denkstuecke: number
  takt?: number
  antwort?: string
  /** was der zweite aufruf (ohne denken) antwortet */
  ausNotizen?: string
}) {
  const rufe: Ruf[] = []
  const aufruf: Aufruf = async (a, g, signal, onDenken) => {
    rufe.push({ anfrage: a, anbieter: g })
    if (!g.denkt) {
      a.onText?.(optionen.ausNotizen ?? 'aus notizen')
      return optionen.ausNotizen ?? 'aus notizen'
    }
    for (let i = 0; i < optionen.denkstuecke; i += 1) {
      await new Promise((weiter) => setTimeout(weiter, optionen.takt ?? 5))
      if (signal.aborted) {
        const fehler = new Error('abgebrochen')
        fehler.name = 'AbortError'
        throw fehler
      }
      onDenken(`gedanke ${i}. `)
    }
    const text = optionen.antwort ?? ''
    if (text) a.onText?.(text)
    return text
  }
  return { aufruf, rufe }
}

describe('denken mit zeitgrenze', () => {
  it('ruft ohne vordenken genau einmal, wie bisher', async () => {
    const { aufruf, rufe } = gegenstelle({ denkstuecke: 0, ausNotizen: 'direkt' })
    const text = await mitDenkschluss(aufruf, anfrage(), mitVordenken(MARIN, 'aus'), 10_000)
    expect(text).toBe('direkt')
    expect(rufe).toHaveLength(1)
  })

  it('schneidet nichts ab, wenn die antwort rechtzeitig kommt', async () => {
    const { aufruf, rufe } = gegenstelle({ denkstuecke: 2, antwort: 'fertig gedacht' })
    const text = await mitDenkschluss(aufruf, anfrage(), aufMax(30_000), 10_000)
    expect(text).toBe('fertig gedacht')
    expect(rufe).toHaveLength(1)
    expect(rufe[0]!.anbieter.denken).toEqual({
      chat_template_kwargs: { thinking: true },
      reasoning_effort: 'max',
    })
  })

  it('laesst nach der denkzeit aus den ueberlegungen antworten', async () => {
    const { aufruf, rufe } = gegenstelle({ denkstuecke: 10_000, takt: 1, antwort: 'nie' })
    const sichtbar: string[] = []
    const text = await mitDenkschluss(
      aufruf,
      anfrage({ onText: (teil) => sichtbar.push(teil) }),
      aufMax(60),
      10_000,
      20
    )

    expect(text).toBe('aus notizen')
    expect(sichtbar).toEqual(['aus notizen'])
    expect(rufe).toHaveLength(2)
    // der zweite aufruf denkt nicht und hat kein eigenes token-budget
    const zweiter = rufe[1]!
    expect(zweiter.anbieter).toMatchObject({ denkt: false, stufe: 'aus', denken: { chat_template_kwargs: { thinking: false } } })
    expect(zweiter.anbieter.maxTokens).toBeUndefined()
    expect(zweiter.anbieter.denkBis).toBeUndefined()
    // die notizen haengen an der letzten nachricht des menschen, nicht dahinter
    const letzte = zweiter.anfrage.nachrichten.at(-1)!
    expect(letzte.rolle).toBe('user')
    expect(letzte.text.startsWith('loes 1a\n\n[Deine eigenen Vorueberlegungen')).toBe(true)
    expect(letzte.text).toContain('gedanke 0.')
    expect(zweiter.anfrage.nachrichten).toHaveLength(3)
  })

  it('macht auch dann eine antwort, wenn das token-budget beim denken alle war', async () => {
    const { aufruf, rufe } = gegenstelle({ denkstuecke: 3, antwort: '' })
    const text = await mitDenkschluss(aufruf, anfrage(), aufMax(30_000), 10_000)
    expect(text).toBe('aus notizen')
    expect(rufe).toHaveLength(2)
    expect(rufe[1]!.anfrage.nachrichten.at(-1)!.text).toContain('gedanke 2.')
  })

  it('meldet zu lange, wenn bis zum schnitt nichts gedacht wurde', async () => {
    const aufruf: Aufruf = (_a, _g, signal) =>
      new Promise((_weiter, scheitern) => {
        signal.addEventListener('abort', () => {
          const fehler = new Error('abgebrochen')
          fehler.name = 'AbortError'
          scheitern(fehler)
        })
      })
    const fehler = await mitDenkschluss(aufruf, anfrage(), aufMax(40), 10_000, 20).catch((e) => e)
    expect(fehler).toBeInstanceOf(Error)
    expect((fehler as Error).name).toBe('TimeoutError')
  })

  it('denkt nicht mehr, wenn die denkzeit schon fast um ist', async () => {
    const { aufruf, rufe } = gegenstelle({ denkstuecke: 5, antwort: 'nie' })
    const text = await mitDenkschluss(aufruf, anfrage(), aufMax(MIN_DENKZEIT_MS - 1_000), 10_000)
    expect(text).toBe('aus notizen')
    expect(rufe).toHaveLength(1)
    expect(rufe[0]!.anbieter.denkt).toBe(false)
    // ohne ueberlegungen gibt es auch keine notiz
    expect(rufe[0]!.anfrage.nachrichten.at(-1)!.text).toBe('loes 1a')
  })

  it('rettet nichts, wenn der mensch selbst abbricht', async () => {
    const abbruch = new AbortController()
    const { aufruf, rufe } = gegenstelle({ denkstuecke: 10_000, takt: 1 })
    const laeuft = mitDenkschluss(aufruf, anfrage({ signal: abbruch.signal }), aufMax(30_000), 10_000)
    setTimeout(() => abbruch.abort(), 20)
    await expect(laeuft).rejects.toThrow('abgebrochen')
    expect(rufe).toHaveLength(1)
  })
})

describe('notizen fuer die antwort', () => {
  it('nimmt bei sehr langen ueberlegungen das ende, wo die ergebnisse stehen', () => {
    const lang = `${'a'.repeat(NOTIZEN_MAX_ZEICHEN)}ERGEBNIS`
    const text = mitNotizen(anfrage(), lang).nachrichten.at(-1)!.text
    expect(text).toContain('ERGEBNIS')
    expect(text.length).toBeLessThan(NOTIZEN_MAX_ZEICHEN + 600)
  })

  it('laesst die bilder der letzten nachricht dran', () => {
    const mitBild = anfrage({
      nachrichten: [{ rolle: 'user', text: 'blatt', bilder: ['data:image/jpeg;base64,eA=='] }],
    })
    const letzte = mitNotizen(mitBild, 'p = 0,03').nachrichten.at(-1)!
    expect(letzte.bilder).toEqual(['data:image/jpeg;base64,eA=='])
    expect(letzte.text).toContain('p = 0,03')
  })

  it('macht aus jeder stufe dieselbe aus-stellung', () => {
    for (const stufe of ['an', 'max'] as const) {
      const g = ohneDenken({ ...mitVordenken(MARIN, stufe), denkBis: 1 })
      expect(g).toMatchObject({ denkt: false, stufe: 'aus', denken: MARIN.denken.aus })
      expect('denkBis' in g).toBe(false)
    }
  })
})
