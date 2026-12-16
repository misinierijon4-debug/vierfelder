// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useEniViewport } from './useEniViewport'

function Shell() {
  const ref = useEniViewport()
  return <div ref={ref} data-testid="shell" />
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers() })

it('folgt Tastaturhöhe und iOS-Versatz und stellt nach Schließen die Höhe wieder her', () => {
  vi.useFakeTimers()
  // Das Fenster ist die volle Geraetehoehe. Der VisualViewport weicht davon ab,
  // sobald eine Tastatur davorliegt — und in der iOS-PWA auch ohne sie, um die
  // Safe-Area. Nur der erste Fall darf die Huelle verkleinern.
  vi.stubGlobal('innerHeight', 844)
  const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0, scale: 1 })
  vi.stubGlobal('visualViewport', viewport)
  const { getByTestId, unmount } = render(<Shell />)
  const shell = getByTestId('shell')
  expect(shell.style.height).toBe('844px')
  expect(document.documentElement.style.overflow).toBe('hidden')
  act(() => {
    viewport.height = 420
    viewport.offsetTop = 54
    viewport.dispatchEvent(new Event('resize'))
    viewport.dispatchEvent(new Event('scroll'))
    vi.advanceTimersByTime(20)
  })
  expect(shell.style.height).toBe('420px')
  expect(shell.style.top).toBe('54px')
  act(() => {
    viewport.height = 844
    viewport.offsetTop = 0
    viewport.dispatchEvent(new Event('resize'))
    vi.advanceTimersByTime(20)
  })
  expect(shell.style.height).toBe('844px')
  expect(shell.style.top).toBe('0px')
  unmount()
  expect(document.body.style.overflow).toBe('')
  expect(document.documentElement.style.overflow).toBe('')
})

it('funktioniert ohne VisualViewport und respektiert vorherige Scrollregeln', () => {
  vi.stubGlobal('visualViewport', undefined)
  document.body.style.overflow = 'clip'
  const { getByTestId, unmount } = render(<Shell />)
  expect(getByTestId('shell').style.height).toBe(`${window.innerHeight}px`)
  unmount()
  expect(document.body.style.overflow).toBe('clip')
  document.body.style.overflow = ''
})

/*
 * Der Fall, der den leeren Streifen unter ENIs Eingabe gemacht hat: die
 * Homescreen-PWA zeichnet wegen `viewport-fit=cover` bis unter den
 * Home-Indicator, der VisualViewport laesst diesen Streifen aber weg. Die
 * Huelle muss trotzdem bis zum Fensterrand reichen — sonst legt das
 * Safe-Area-Polster der Eingabe denselben Abstand ein zweites Mal an.
 */
it('nimmt in der Homescreen-PWA das Fenster, wenn nur die Safe-Area fehlt', () => {
  vi.stubGlobal('innerHeight', 852)
  const viewport = Object.assign(new EventTarget(), { height: 818, offsetTop: 0, scale: 1 })
  vi.stubGlobal('visualViewport', viewport)
  const { getByTestId, unmount } = render(<Shell />)
  const shell = getByTestId('shell')

  expect(shell.style.height).toBe('852px')
  unmount()
})

it('verhindert aeusseres Fokusscrollen und raeumt die Sperre wieder auf', () => {
  vi.useFakeTimers()
  vi.stubGlobal('innerHeight', 844)
  const viewport = Object.assign(new EventTarget(), { height: 420, offsetTop: 54, scale: 1 })
  vi.stubGlobal('visualViewport', viewport)
  const app = document.createElement('div')
  app.id = 'root'
  app.scrollTop = 90
  document.body.append(app)
  const { getByTestId, unmount } = render(<Shell />, { container: app })
  const shell = getByTestId('shell')
  expect(shell.style.overflow).toBe('clip')
  expect(shell.style.transition).toBe('')
  expect(app.scrollTop).toBe(0)
  act(() => {
    app.scrollTop = 250
    app.dispatchEvent(new Event('scroll'))
    vi.advanceTimersByTime(20)
  })
  expect(app.scrollTop).toBe(0)
  act(() => {
    viewport.height = 844
    viewport.offsetTop = 20
    viewport.dispatchEvent(new Event('resize'))
    vi.advanceTimersByTime(20)
  })
  expect(shell.style.top).toBe('20px')
  unmount()
  expect(app.scrollTop).toBe(90)
  app.remove()
})

/*
 * Der Streifen kam wieder, diesmal von iOS selbst: in der Homescreen-App meldet
 * es nach der ersten Tastatur die Hoehe um die Statusleiste zu kurz (894 statt
 * 956 auf einem Pro Max) und zeichnet darunter nichts. Eine Huelle in
 * Bildschirmhoehe wurde dort abgeschnitten, quer durch die Eingabe.
 */
function alsHomescreenApp(standalone: boolean) {
  Object.defineProperty(navigator, 'standalone', { value: standalone, configurable: true })
}

function verschlucktesProMax(innerHeight = 894) {
  alsHomescreenApp(true)
  vi.stubGlobal('screen', { width: 440, height: 956 })
  vi.stubGlobal('innerWidth', 440)
  vi.stubGlobal('innerHeight', innerHeight)
  const viewport = Object.assign(new EventTarget(), { height: innerHeight, offsetTop: 0, scale: 1 })
  vi.stubGlobal('visualViewport', viewport)
  return viewport
}

/** Zaehlt, wie oft die Huelle ausgeblendet ein Layout erzwungen hat. */
function zaehleHeilungen() {
  const ausgeblendet: string[] = []
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    if (this.style.display === 'none') ausgeblendet.push(this.dataset.testid ?? '')
    return 0
  })
  return ausgeblendet
}

afterEach(() => { vi.restoreAllMocks(); alsHomescreenApp(false) })

it('bleibt in der Homescreen-App bei der gemeldeten Hoehe und nimmt die verschluckte Safe-Area weg', () => {
  const heilungen = zaehleHeilungen()
  verschlucktesProMax()
  const { getByTestId, unmount } = render(<Shell />)
  const shell = getByTestId('shell')
  expect(shell.style.height).toBe('894px')
  expect(shell.style.getPropertyValue('--app-safe-bottom')).toBe(
    'max(0px, calc(env(safe-area-inset-bottom, 0px) - 62px))'
  )
  // gleich beim oeffnen einmal neu messen lassen, sichtbar ist danach wieder alles
  expect(heilungen).toEqual(['shell'])
  expect(shell.style.display).toBe('')
  unmount()
  expect(shell.style.getPropertyValue('--app-safe-bottom')).toBe('')
})

it('glaubt Safari und einem kleineren iPad-Fenster die gemeldete Hoehe', () => {
  const heilungen = zaehleHeilungen()
  vi.stubGlobal('screen', { width: 440, height: 956 })
  vi.stubGlobal('innerWidth', 440)
  vi.stubGlobal('innerHeight', 894)
  vi.stubGlobal('visualViewport', Object.assign(new EventTarget(), { height: 894, offsetTop: 0, scale: 1 }))
  // in safari waechst und schrumpft das fenster mit den leisten wirklich
  alsHomescreenApp(false)
  const safari = render(<Shell />)
  expect(safari.getByTestId('shell').style.height).toBe('894px')
  expect(safari.getByTestId('shell').style.getPropertyValue('--app-safe-bottom')).toBe('')
  safari.unmount()

  // ein iPad-fenster, schmaler als der bildschirm
  alsHomescreenApp(true)
  vi.stubGlobal('screen', { width: 1024, height: 1366 })
  vi.stubGlobal('innerWidth', 700)
  vi.stubGlobal('innerHeight', 1300)
  vi.stubGlobal('visualViewport', Object.assign(new EventTarget(), { height: 1300, offsetTop: 0, scale: 1 }))
  const ipad = render(<Shell />)
  expect(ipad.getByTestId('shell').style.height).toBe('1300px')
  expect(ipad.getByTestId('shell').style.getPropertyValue('--app-safe-bottom')).toBe('')
  ipad.unmount()
  expect(heilungen).toEqual([])
})

function MitEingabe() {
  const ref = useEniViewport()
  return (
    <div ref={ref} data-testid="shell">
      <div className="overflow-y-auto" data-testid="liste" />
      <textarea aria-label="nachricht" />
      <button type="button">modell</button>
    </div>
  )
}

it('holt die Hoehe zurueck, wenn die Eingabe den Fokus abgibt, nie waehrend etwas in ENI fokussiert ist', () => {
  vi.useFakeTimers()
  const heilungen = zaehleHeilungen()
  verschlucktesProMax()
  const { getByTestId, getByRole, unmount } = render(<MitEingabe />)
  const liste = getByTestId('liste')
  const eingabe = getByRole('textbox')
  expect(heilungen).toHaveLength(1)

  // vom text auf einen knopf in ENI: der fokus bleibt drin, also nichts anfassen
  act(() => {
    eingabe.focus()
    getByRole('button').focus()
    vi.advanceTimersByTime(200)
  })
  expect(heilungen).toHaveLength(1)

  // die eingabe gibt den fokus ganz ab, kurz danach misst iOS neu
  liste.scrollTop = 300
  act(() => {
    getByRole('button').blur()
    vi.advanceTimersByTime(100)
  })
  expect(heilungen).toHaveLength(1)
  act(() => { vi.advanceTimersByTime(100) })
  expect(heilungen).toHaveLength(2)
  expect(liste.scrollTop).toBe(300)
  expect(getByTestId('shell').style.display).toBe('')
  unmount()
})

it('fasst eine Homescreen-App mit voller Hoehe nicht an', () => {
  vi.useFakeTimers()
  const heilungen = zaehleHeilungen()
  verschlucktesProMax(956)
  const { getByTestId, getByRole, unmount } = render(<MitEingabe />)
  act(() => {
    getByRole('textbox').focus()
    getByRole('textbox').blur()
    vi.advanceTimersByTime(500)
  })
  expect(getByTestId('shell').style.height).toBe('956px')
  expect(getByTestId('shell').style.getPropertyValue('--app-safe-bottom')).toBe('')
  expect(heilungen).toEqual([])
  unmount()
})

it('setzt ueber der Tastatur keine Safe-Area und misst nach dem Schliessen neu', () => {
  vi.useFakeTimers()
  const heilungen = zaehleHeilungen()
  const viewport = verschlucktesProMax()
  const { getByTestId, unmount } = render(<MitEingabe />)
  const shell = getByTestId('shell')
  act(() => {
    viewport.height = 520
    viewport.dispatchEvent(new Event('resize'))
    vi.advanceTimersByTime(20)
  })
  expect(shell.style.height).toBe('520px')
  expect(shell.style.getPropertyValue('--app-safe-bottom')).toBe('0px')
  act(() => {
    viewport.height = 894
    viewport.dispatchEvent(new Event('resize'))
    vi.advanceTimersByTime(20)
  })
  expect(shell.style.height).toBe('894px')
  expect(shell.style.getPropertyValue('--app-safe-bottom')).toContain('- 62px')
  // einmal beim oeffnen, einmal, als die tastatur ging
  expect(heilungen).toHaveLength(2)
  unmount()
})

function MitListe() {
  const ref = useEniViewport()
  return (
    <div ref={ref} data-testid="shell">
      <div className="overflow-y-auto" data-testid="liste">
        <button type="button">2</button>
      </div>
    </div>
  )
}

it('zieht die Liste beim Tippen auf einen Knopf nicht ans Ende, nur wenn die Tastatur kommt', () => {
  vi.useFakeTimers()
  vi.stubGlobal('innerHeight', 844)
  const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0, scale: 1 })
  vi.stubGlobal('visualViewport', viewport)
  const { getByTestId, getByRole, unmount } = render(<MitListe />)
  const liste = getByTestId('liste')
  // jsdom rechnet nicht: die liste ist 2000 hoch, 600 sichtbar, und man liest unten
  Object.defineProperty(liste, 'scrollHeight', { value: 2000, configurable: true })
  Object.defineProperty(liste, 'clientHeight', { value: 600, configurable: true })
  liste.scrollTop = 1400

  // ein sprung nach oben, dann bekommt der knopf den fokus
  act(() => {
    liste.scrollTop = 1350
    getByRole('button').focus()
    vi.advanceTimersByTime(20)
  })
  expect(liste.scrollTop).toBe(1350)

  // die tastatur kommt: wer unten las, bleibt unten
  act(() => {
    viewport.height = 420
    viewport.dispatchEvent(new Event('resize'))
    vi.advanceTimersByTime(20)
  })
  expect(liste.scrollTop).toBe(2000)
  unmount()
})
