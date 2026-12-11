/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { App, AppStartzustand, Fusszeile } from './App'

// der prototyp traegt die tabs; eine lokale .env mit supabase-schluesseln darf
// daran nichts aendern
vi.mock('./lib/supabase', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./lib/supabase')>()),
  hatSupabase: false,
}))

// ENI itself is not under test here, only the way there and back
vi.mock('./components/eni/EniTor', () => ({
  EniTor: ({ onZurueck }: { onZurueck: () => void }) => (
    <button type="button" onClick={onZurueck}>
      zurück aus ENI
    </button>
  ),
}))

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('AppStartzustand', () => {
  it('zeigt beim Start einen benannten und nicht bedienbaren Ladezustand', () => {
    render(<AppStartzustand status="laden" />)

    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('heading', { name: 'gemeinsamer stand wird geladen' })).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('bietet im Vollfehler Retry und sichere Abmeldung inline an', async () => {
    const user = userEvent.setup()
    const erneut = vi.fn()
    const abmelden = vi.fn()
    render(
      <AppStartzustand
        status="fehler"
        fehler="daten konnten nicht geladen werden."
        onErneut={erneut}
        onAbmelden={abmelden}
      />
    )

    expect(screen.getByRole('alert')).toHaveTextContent('daten konnten nicht geladen werden.')
    await user.click(screen.getByRole('button', { name: 'erneut versuchen' }))
    await user.click(screen.getByRole('button', { name: 'sicher abmelden' }))
    expect(erneut).toHaveBeenCalledOnce()
    expect(abmelden).toHaveBeenCalledOnce()
  })

  it('bietet den zuletzt gelesenen Stand nur an, wenn es ihn gibt', async () => {
    const user = userEvent.setup()
    const offline = vi.fn()
    const { rerender } = render(
      <AppStartzustand status="fehler" fehler="daten konnten nicht geladen werden." onOffline={offline} />
    )

    expect(screen.queryByRole('button', { name: 'offline weiter' })).toBeNull()

    rerender(
      <AppStartzustand
        status="fehler"
        fehler="daten konnten nicht geladen werden."
        gemerkterStand={new Date().toISOString()}
        onOffline={offline}
      />
    )

    expect(screen.getByText(/offline weiter zeigt den stand von heute/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'offline weiter' }))
    expect(offline).toHaveBeenCalledOnce()
  })

  it('behauptet bei fehlgeschlagener Abmeldung keinen Erfolg', async () => {
    const user = userEvent.setup()
    render(
      <AppStartzustand
        status="fehler"
        onAbmelden={vi.fn().mockRejectedValue(new Error('netz'))}
      />
    )

    await user.click(screen.getByRole('button', { name: 'sicher abmelden' }))
    expect(await screen.findByText(/abmeldung konnte nicht bestätigt werden/i)).toBeInTheDocument()
  })
})

describe('Fusszeile', () => {
  it('zeigt die an die Backend-Instanz gebundene Identitaet statt eines spaeter geaenderten Tab-Schluessels', () => {
    localStorage.setItem('vierfelder.me.v2', 'koray')

    render(<Fusszeile art="lokal" me="erijon" onWechsel={vi.fn()} />)

    expect(screen.getByText(/prototyp · angemeldet als erijon/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /zu koray wechseln/i })).toBeInTheDocument()
  })
})

describe('Tabs', () => {
  beforeAll(() => {
    // jsdom kennt weder Web Locks noch modale dialoge oder scrollIntoView
    let kette = Promise.resolve<unknown>(undefined)
    Object.defineProperty(window.navigator, 'locks', {
      configurable: true,
      value: {
        request<T>(_name: string, _optionen: LockOptions, aktion: () => T | Promise<T>) {
          const ergebnis = kette.then(aktion)
          kette = ergebnis.then(() => undefined, () => undefined)
          return ergebnis
        },
      },
    })
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = true
      },
    })
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = false
      },
    })
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() })
  })

  /**
   * verborgen heisst hier: ein vorfahr steht auf `display: none`, so wie
   * `<Activity>` einen tab versteckt. `toBeVisible` sieht auch auf die
   * deckkraft, und die gehoert den eingangsbewegungen, die jsdom nie
   * zu ende spielt.
   */
  function ausgeblendet(element: HTMLElement): boolean {
    for (let e: HTMLElement | null = element; e; e = e.parentElement) {
      if (getComputedStyle(e).display === 'none') return true
    }
    return false
  }

  it('wechselt ohne neu aufzubauen und behaelt den stand eines verborgenen tabs', async () => {
    const user = userEvent.setup()
    render(<App />)

    const lernen = await screen.findByRole('button', { name: /^lernen, heute/ })
    await user.click(screen.getByRole('tab', { name: 'duell' }))

    expect(screen.getByRole('tab', { name: 'duell' })).toHaveAttribute('aria-selected', 'true')
    expect(ausgeblendet(screen.getByRole('heading', { name: 'belegquote' }))).toBe(false)
    // der tracker ist nur verborgen, nicht abgebaut
    expect(lernen).toBeInTheDocument()
    expect(ausgeblendet(lernen)).toBe(true)

    // die gewaehlte nacht im schlaf-tab ist lokaler zustand
    await user.click(screen.getByRole('tab', { name: 'schlaf' }))
    const naechte = screen.getAllByRole('button', { name: /Schlafdaten anzeigen$/ })
    const nacht = naechte[0]!
    await user.click(nacht)
    expect(nacht).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('tab', { name: 'duell' }))
    expect(ausgeblendet(nacht)).toBe(true)

    // zurueck im schlaf-tab ist dieselbe nacht noch gewaehlt
    await user.click(screen.getByRole('tab', { name: 'schlaf' }))
    expect(ausgeblendet(nacht)).toBe(false)
    expect(nacht).toHaveAttribute('aria-pressed', 'true')
  })

  it('zeigt essen im eigenen tab und nicht mehr im tracker', async () => {
    const user = userEvent.setup()
    render(<App />)

    const lernen = await screen.findByRole('button', { name: /^lernen, heute/ })
    // the tracker no longer carries the essen card
    expect(screen.queryByRole('region', { name: 'essen' })).toBeNull()

    await user.click(screen.getByRole('tab', { name: 'essen' }))
    expect(screen.getByRole('tab', { name: 'essen' })).toHaveAttribute('aria-selected', 'true')
    const essen = await screen.findByRole('region', { name: 'essen' })
    expect(ausgeblendet(essen)).toBe(false)
    expect(ausgeblendet(lernen)).toBe(true)
    // prototype: entering by hand works, there is no photo for ENI
    expect(await screen.findByRole('button', { name: 'essen eintragen' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'foto an ENI' })).toBeNull()
  })

  it('kommt von ENI in denselben tab zurueck', async () => {
    const user = userEvent.setup()
    render(<App />)

    await screen.findByRole('button', { name: /^lernen, heute/ })
    await user.click(screen.getByRole('tab', { name: 'essen' }))
    await user.click(screen.getAllByRole('button', { name: 'ENI öffnen' })[0]!)
    await user.click(await screen.findByRole('button', { name: 'zurück aus ENI' }))

    // the tracker is rebuilt after ENI, the chosen tab is not lost
    await screen.findByRole('button', { name: /^lernen, heute/, hidden: true })
    expect(screen.getByRole('tab', { name: 'essen' })).toHaveAttribute('aria-selected', 'true')
    expect(ausgeblendet(await screen.findByRole('region', { name: 'essen' }))).toBe(false)
  })
})
