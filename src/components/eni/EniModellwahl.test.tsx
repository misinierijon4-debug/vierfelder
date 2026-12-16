// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it } from 'vitest'
import { EniModellwahl, kurzName } from './EniModellwahl'
import type { AnbieterInfo } from '../../lib/eniAntwort'

afterEach(cleanup)

const info = (name: string): AnbieterInfo => ({
  id: name,
  name,
  modell: 'm',
  denkbar: true,
  denkHinweis: '',
  maxbar: true,
  maxHinweis: '',
  warnung: '',
})

describe('kurzName', () => {
  it('nimmt das letzte wort, in dem sich die modelle unterscheiden', () => {
    expect(kurzName('deepseek 4.1 flash')).toBe('flash')
    expect(kurzName('deepseek 4.1 unzensiert')).toBe('unzensiert')
    expect(kurzName('deepseek')).toBe('deepseek')
  })

  it('ueberspringt eine nackte versionsnummer am ende', () => {
    expect(kurzName('ling 3.0')).toBe('ling')
    expect(kurzName('  opus 5 ')).toBe('opus')
    expect(kurzName('4.1')).toBe('4.1')
  })
})

describe('EniModellwahl in der werkzeugleiste', () => {
  const zeichne = (denkstufe: 'aus' | 'an' | 'max') =>
    render(
      <EniModellwahl
        anbieter={[info('deepseek 4.1 flash'), info('deepseek 4.1 unzensiert')]}
        gewaehlt="deepseek 4.1 flash"
        denkstufe={denkstufe}
        offen={false}
        onUmschalten={() => {}}
        onSchliessen={() => {}}
        onWaehlen={() => {}}
        onDenken={() => {}}
      />
    )

  it('zeigt den kurzen namen, der ganze steht in der beschriftung', () => {
    zeichne('max')
    const knopf = screen.getByRole('button', { name: /modell wählen, gerade deepseek 4.1 flash, denkt maximal vor/ })
    expect(knopf).toHaveTextContent('flash')
    expect(knopf).not.toHaveTextContent('deepseek')
    // „denkt “ blendet erst die container-query ein; im baum steht es immer
    expect(knopf).toHaveTextContent('· denkt max')
  })

  it('sagt ohne denken nichts davon und auf normal nur denkt', () => {
    zeichne('aus')
    expect(screen.getByRole('button', { name: /modell wählen/ })).not.toHaveTextContent('denkt')
    cleanup()
    zeichne('an')
    const knopf = screen.getByRole('button', { name: /modell wählen/ })
    expect(knopf).toHaveTextContent('· denkt')
    expect(knopf).not.toHaveTextContent('max')
  })
})
