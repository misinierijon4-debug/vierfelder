import { useLayoutEffect, useRef } from 'react'
import { scrollSperre } from '../../lib/scrollsperre'

const TASTATUR_AB = 120

/**
 * So viel darf iOS an Hoehe verschlucken, bevor es kein Fehler mehr ist,
 * sondern ein kleineres Fenster.
 */
const VERSCHLUCKT_BIS = 100

/**
 * Die Hoehe, die ENI ohne Tastatur bekommt.
 *
 * In der Homescreen-App meldet iOS nach dem ersten Oeffnen der Tastatur die
 * Hoehe um die Statusleiste zu kurz, und zwar bis die App beendet wird:
 * `innerHeight`, `visualViewport` und `100dvh` sagen 894 statt 956 auf einem
 * Pro Max. Die Huelle endete dann 62 Pixel ueber dem Rand, und unter der
 * Eingabe stand ein leerer Streifen, doppelt so hoch wie der Home-Indicator.
 * Gezeichnet wird dort trotzdem; nur das Mass stimmt nicht. Fuellt das
 * Fenster den Bildschirm in der Breite, ist er auch seine Hoehe.
 *
 * Nur als Homescreen-App: in Safari schrumpft und waechst das Fenster mit den
 * Leisten wirklich. Und nur, wenn die Breite stimmt: auf dem iPad kann ein
 * Fenster kleiner sein als der Bildschirm.
 */
export function fensterHoehe(): number {
  const gemeldet = window.innerHeight
  const nav = navigator as Navigator & { standalone?: boolean }
  const homescreen = nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true
  if (!homescreen || !window.screen) return gemeldet
  const kurz = Math.min(screen.width, screen.height)
  const lang = Math.max(screen.width, screen.height)
  const breite = Math.round(window.innerWidth)
  // iOS dreht `screen` beim querformat nicht mit, deshalb kurz und lang
  const bildschirm = breite === kurz ? lang : breite === lang ? kurz : 0
  const fehlt = bildschirm - gemeldet
  return fehlt > 0 && fehlt <= VERSCHLUCKT_BIS ? bildschirm : gemeldet
}

/** Die Tastatur liefert bereits animierte Messwerte: keine zweite CSS-Animation. */
export function useEniViewport() {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const shell = ref.current
    if (!shell) return
    const viewport = window.visualViewport
    const app = document.getElementById('root')
    const releaseScroll = scrollSperre()
    const vorherOverflow = shell.style.overflow
    // hidden bleibt programmatisch scrollbar, auch durch Safaris Fokusautomatik.
    // clip sperrt nur die Huelle; Verlauf und Textarea scrollen weiterhin selbst.
    shell.style.overflow = 'clip'
    let frame = 0
    let letzteHoehe = -1
    const appScrollTop = app?.scrollTop ?? 0
    const appScrollLeft = app?.scrollLeft ?? 0

    const stabilisieren = () => {
      if (app) {
        app.scrollTop = 0
        app.scrollLeft = 0
      }
      shell.scrollTop = 0
      shell.scrollLeft = 0
    }

    const update = () => {
      if (viewport && Math.abs(viewport.scale - 1) > 0.01) return
      const liste = shell.querySelector<HTMLElement>('.overflow-y-auto')
      const warUnten = !!liste && liste.scrollHeight - liste.scrollTop - liste.clientHeight < 120
      const fenster = fensterHoehe()
      const sichtbar = viewport?.height ?? fenster
      const tastatur = fenster - sichtbar > TASTATUR_AB
      // Ohne Tastatur bis unter den Home-Indicator zeichnen.
      const hoehe = tastatur ? sichtbar : fenster
      shell.style.height = `${hoehe}px`
      // Auch waehrend des Schliessens kann Safari noch einen Versatz melden.
      shell.style.top = `${Math.max(0, viewport?.offsetTop ?? 0)}px`
      stabilisieren()
      /*
        Unten bleiben, wenn die Tastatur kommt oder geht — aber nur dann. Ein
        Fokuswechsel ohne neue Hoehe ist ein getippter Knopf, etwa ein Sprung
        zu Aufgabe 2, und der wurde sonst im naechsten Bild wieder ans Ende
        gezogen.
      */
      if (warUnten && liste && hoehe !== letzteHoehe) liste.scrollTop = liste.scrollHeight
      letzteHoehe = hoehe
    }

    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(update)
    }

    update()
    app?.addEventListener('scroll', schedule)
    shell.addEventListener('focusin', schedule)
    shell.addEventListener('focusout', schedule)
    viewport?.addEventListener('resize', schedule)
    viewport?.addEventListener('scroll', schedule)
    window.addEventListener('resize', schedule)
    window.addEventListener('pageshow', schedule)
    return () => {
      cancelAnimationFrame(frame)
      app?.removeEventListener('scroll', schedule)
      shell.removeEventListener('focusin', schedule)
      shell.removeEventListener('focusout', schedule)
      viewport?.removeEventListener('resize', schedule)
      viewport?.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('pageshow', schedule)
      shell.style.overflow = vorherOverflow
      releaseScroll()
      if (app) {
        app.scrollTop = appScrollTop
        app.scrollLeft = appScrollLeft
      }
    }
  }, [])

  return ref
}
