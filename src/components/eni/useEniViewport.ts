import { useLayoutEffect, useRef } from 'react'
import { scrollSperre } from '../../lib/scrollsperre'

const TASTATUR_AB = 120

/**
 * So viel darf iOS an Hoehe verschlucken, bevor es kein Fehler mehr ist,
 * sondern ein kleineres Fenster.
 */
const VERSCHLUCKT_BIS = 100

/** So lange nach dem Verlassen der Eingabe, bis iOS die Tastatur abbaut. */
const HEILEN_NACH_MS = 150

/**
 * So viel Hoehe hat iOS der Homescreen-App verschluckt.
 *
 * Nach dem ersten Oeffnen der Tastatur meldet iOS dort die Hoehe um die
 * Statusleiste zu kurz, und zwar bis die App beendet wird: `innerHeight`,
 * `visualViewport` und `100dvh` sagen 894 statt 956 auf einem Pro Max. Und
 * darunter zeichnet iOS nichts mehr. Eine Huelle in Bildschirmhoehe wurde bei
 * 894 abgeschnitten, quer durch die Eingabe. Die Huelle bleibt deshalb bei der
 * gemeldeten Hoehe; dieser Wert sagt nur, wie viel fehlt.
 *
 * Nur als Homescreen-App: in Safari schrumpft und waechst das Fenster mit den
 * Leisten wirklich. Und nur, wenn die Breite stimmt: auf dem iPad kann ein
 * Fenster kleiner sein als der Bildschirm.
 */
export function verschluckteHoehe(): number {
  const nav = navigator as Navigator & { standalone?: boolean }
  const homescreen = nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true
  if (!homescreen || !window.screen) return 0
  const kurz = Math.min(screen.width, screen.height)
  const lang = Math.max(screen.width, screen.height)
  const breite = Math.round(window.innerWidth)
  // iOS dreht `screen` beim querformat nicht mit, deshalb kurz und lang
  const bildschirm = breite === kurz ? lang : breite === lang ? kurz : 0
  const fehlt = Math.round(bildschirm - window.innerHeight)
  return fehlt > 0 && fehlt <= VERSCHLUCKT_BIS ? fehlt : 0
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
    let heilTimer = 0
    let letzteHoehe = -1
    let warTastatur = false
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

    /*
      Die Safe-Area unten gilt nur, wenn die Huelle bis an den Rand reicht.
      Ueber der Tastatur liegt kein Home-Indicator, und wenn iOS die Hoehe
      verschluckt hat, endet die Huelle schon ueber ihm. Sonst steht unter der
      Eingabe ein leerer Streifen. Gesetzt wird die Variable der Huelle, damit
      jede Seite darin denselben Rand bekommt.
    */
    const safeUnten = (tastatur: boolean, verschluckt: number) => {
      if (tastatur) shell.style.setProperty('--app-safe-bottom', '0px')
      else if (verschluckt > 0) {
        shell.style.setProperty(
          '--app-safe-bottom',
          `max(0px, calc(env(safe-area-inset-bottom, 0px) - ${verschluckt}px))`
        )
      } else shell.style.removeProperty('--app-safe-bottom')
    }

    const update = () => {
      if (viewport && Math.abs(viewport.scale - 1) > 0.01) return
      const liste = shell.querySelector<HTMLElement>('.overflow-y-auto')
      const warUnten = !!liste && liste.scrollHeight - liste.scrollTop - liste.clientHeight < 120
      const fenster = window.innerHeight
      const sichtbar = viewport?.height ?? fenster
      const tastatur = fenster - sichtbar > TASTATUR_AB
      // Ohne Tastatur bis unter den Home-Indicator zeichnen.
      const hoehe = tastatur ? sichtbar : fenster
      shell.style.height = `${hoehe}px`
      safeUnten(tastatur, verschluckteHoehe())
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
      if (warTastatur && !tastatur) planeHeilung(0)
      warTastatur = tastatur
    }

    /*
      Die verschluckte Hoehe zurueckholen. iOS misst das Fenster neu, wenn ein
      Element in Fensterhoehe kurz aus dem Layout faellt: display none,
      Layout erzwingen, wieder an. Dazwischen wird nicht gemalt. Danach meldet
      `innerHeight` wieder den ganzen Bildschirm, und das folgende resize
      setzt die Huelle. Nie, solange in ENI etwas den Fokus hat: display none
      nimmt ihn weg, und eine offene Tastatur oder ein Menue ginge mit.
    */
    const heilen = () => {
      if (verschluckteHoehe() === 0 || shell.contains(document.activeElement)) return
      const liste = shell.querySelector<HTMLElement>('.overflow-y-auto')
      const stand = liste?.scrollTop ?? 0
      const vorher = shell.style.display
      shell.style.display = 'none'
      void shell.offsetHeight
      shell.style.display = vorher
      if (liste) liste.scrollTop = stand
      schedule()
    }

    const planeHeilung = (ms: number) => {
      window.clearTimeout(heilTimer)
      heilTimer = window.setTimeout(heilen, ms)
    }

    const fokusWeg = () => {
      schedule()
      planeHeilung(HEILEN_NACH_MS)
    }

    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(update)
    }

    update()
    // ENI kann schon mit verschluckter Hoehe aufgehen, wenn vorher getippt wurde.
    heilen()
    app?.addEventListener('scroll', schedule)
    shell.addEventListener('focusin', schedule)
    shell.addEventListener('focusout', fokusWeg)
    viewport?.addEventListener('resize', schedule)
    viewport?.addEventListener('scroll', schedule)
    window.addEventListener('resize', schedule)
    window.addEventListener('pageshow', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(heilTimer)
      app?.removeEventListener('scroll', schedule)
      shell.removeEventListener('focusin', schedule)
      shell.removeEventListener('focusout', fokusWeg)
      viewport?.removeEventListener('resize', schedule)
      viewport?.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('pageshow', schedule)
      shell.style.overflow = vorherOverflow
      shell.style.removeProperty('--app-safe-bottom')
      releaseScroll()
      if (app) {
        app.scrollTop = appScrollTop
        app.scrollLeft = appScrollLeft
      }
    }
  }, [])

  return ref
}
