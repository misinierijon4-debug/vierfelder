import { describe, expect, it } from 'vitest'
import { ANBIETER, findeAnbieter, verfuegbareAnbieter } from '../../supabase/functions/_shared/eniAnbieter'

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
