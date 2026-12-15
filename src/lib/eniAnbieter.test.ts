import { describe, expect, it } from 'vitest'
import {
  ANBIETER,
  DENK_FRIST_MS,
  DENKZEIT_MS,
  findeAnbieter,
  liesDenkstufe,
  mitVordenken,
  verfuegbareAnbieter,
  type Anbieter,
} from '../../supabase/functions/_shared/eniAnbieter'

describe('anbieterliste', () => {
  it('kennt nur noch deepseek und die beiden marin-fassungen', () => {
    expect(ANBIETER.map((a) => a.id)).toEqual(['deepseek', 'deepseek-marin', 'deepseek-marin-unzensiert'])
  })

  it('nimmt entfernte modelle nicht mehr an, auch wenn ein alter client sie schickt', () => {
    for (const id of ['qwen-flash', 'qwen-infron', 'mimo-infron']) expect(findeAnbieter(id)).toBeNull()
  })

  it('braucht infron fuer nichts mehr', () => {
    expect(ANBIETER.map((a) => a.schluessel)).not.toContain('INFRON_API_KEY')
    expect(verfuegbareAnbieter((name) => (name === 'INFRON_API_KEY' ? 'schluessel' : undefined))).toEqual([])
  })

  it('schickt endpunkt und schluesselnamen nie an den browser', () => {
    const liste = JSON.stringify(verfuegbareAnbieter(() => 'schluessel'))
    expect(liste).not.toContain('https://')
    expect(liste).not.toContain('_API_KEY')
  })
})

describe('denkregler', () => {
  const marin = findeAnbieter('deepseek-marin')!
  const deepseek = findeAnbieter('deepseek')!

  it('liest die neue stufe und versteht alte clients mit nur einem boolean', () => {
    expect(liesDenkstufe('max', false)).toBe('max')
    expect(liesDenkstufe('an', undefined)).toBe('an')
    expect(liesDenkstufe('aus', true)).toBe('aus')
    expect(liesDenkstufe(undefined, true)).toBe('an')
    expect(liesDenkstufe(undefined, undefined)).toBe('aus')
    // was niemand kennt, denkt nicht
    expect(liesDenkstufe('ultra', true)).toBe('an')
    expect(liesDenkstufe(7, false)).toBe('aus')
  })

  it('stellt marin auf max mit hoechster stufe, mehr budget und eigener frist', () => {
    const g = mitVordenken(marin, 'max')
    expect(g).toMatchObject({
      denkt: true,
      stufe: 'max',
      denken: { chat_template_kwargs: { thinking: true }, reasoning_effort: 'max' },
      ohneDenken: { chat_template_kwargs: { thinking: false } },
      maxTokens: 40000,
      denkzeitMs: DENKZEIT_MS.max,
      fristMs: DENK_FRIST_MS.max,
    })
  })

  it('gibt dem normalen denken bei marin genug budget fuer eine schwere aufgabe', () => {
    const g = mitVordenken(marin, 'an')
    expect(g).toMatchObject({ stufe: 'an', maxTokens: 16000, denkzeitMs: DENKZEIT_MS.an })
    expect(g.denken).toEqual({ chat_template_kwargs: { thinking: true } })
  })

  it('setzt deepseek auf max mit der hoechsten stufe, die es dort gibt', () => {
    expect(mitVordenken(deepseek, 'max').denken).toEqual({ thinking: { type: 'enabled' }, reasoning_effort: 'max' })
    expect(mitVordenken(deepseek, 'an').denken).toEqual({ thinking: { type: 'enabled' }, reasoning_effort: 'low' })
  })

  it('behandelt true und false wie bisher als an und aus', () => {
    expect(mitVordenken(marin, true).stufe).toBe('an')
    const aus = mitVordenken(marin, false)
    expect(aus).toMatchObject({ stufe: 'aus', denkt: false })
    expect(aus.denkzeitMs).toBeUndefined()
    expect(aus.fristMs).toBeUndefined()
  })

  it('faellt eine raste zurueck, wo die gegenstelle nicht so weit kann', () => {
    const ohneMax: Anbieter = { ...marin, denken: { ...marin.denken, max: undefined } }
    expect(mitVordenken(ohneMax, 'max').stufe).toBe('an')
    const ohneDenken: Anbieter = { ...marin, denken: { aus: marin.denken.aus, an: null } }
    expect(mitVordenken(ohneDenken, 'max')).toMatchObject({ stufe: 'aus', denkt: false })
  })

  it('denkt bei max laenger, aber endet vor dem wanduhrlimit von 150 sekunden', () => {
    expect(DENKZEIT_MS.max).toBeGreaterThan(DENKZEIT_MS.an)
    expect(DENK_FRIST_MS.max).toBeLessThan(150_000)
    for (const stufe of ['an', 'max'] as const) expect(DENKZEIT_MS[stufe]).toBeLessThan(DENK_FRIST_MS[stufe])
  })

  it('sagt der oberflaeche je modell, ob es die raste max gibt', () => {
    const liste = verfuegbareAnbieter(() => 'schluessel')
    expect(liste.every((a) => a.maxbar)).toBe(true)
    expect(liste.find((a) => a.id === 'deepseek')!.maxHinweis).toContain('geld')
    expect(liste.find((a) => a.id === 'deepseek-marin')!.maxHinweis).not.toContain('geld')
  })
})
