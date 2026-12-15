import React, { useEffect, useState } from 'react'
import { IconCheck, IconX } from './EniSymbole'
import { KASTEN_NAME, type KastenSorte, type Urteil } from '../../lib/eniSchule'

/**
 * ENI bei Schulaufgaben: eine Karte je Aufgabe, Kästen für Merksätze, Tipps,
 * typische Fehler und den Satz zum Melden, eine Marke für das Ergebnis, und
 * über den Karten eine Leiste zum Springen. Die Zerlegung steht in
 * `src/lib/eniSchule.ts`, die Gestaltung in DESIGN.md Abschnitt 54.
 *
 * Farbe trägt hier nur, was ein Urteil ist: grün für „stimmt“, rot für „stimmt
 * nicht“ und für den typischen Fehler. Merke und Tipp unterscheidet ihr Name,
 * nicht ihre Farbe; Gold und Petrol bleiben den beiden Personen.
 */

export function AufgabenKarte({
  id,
  nummer,
  titel,
  children,
}: {
  id: string
  nummer: string
  /** null, wenn ENI nur die nummer geschrieben hat */
  titel: React.ReactNode | null
  children: React.ReactNode
}) {
  const ohneTitel = titel === null
  return (
    <section
      id={id}
      aria-labelledby={`${id}-kopf`}
      // die sprungleiste klebt oben; ohne diesen abstand laege der kopf darunter
      className="scroll-mt-12 border border-linie bg-flaeche px-3.5 pb-4 pt-3"
    >
      <h3 id={`${id}-kopf`} className="display flex items-baseline gap-2.5 text-pretty text-[16px] font-bold leading-snug text-kreide sm:text-[17px]">
        {nummer ? (
          <span className="tnum shrink-0 text-kreide-60">{nummer}</span>
        ) : ohneTitel ? (
          <span className="text-kreide-60">Aufgabe</span>
        ) : null}
        {!ohneTitel && <span className="min-w-0">{titel}</span>}
      </h3>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  )
}

export function SchulKasten({ sorte, children }: { sorte: KastenSorte; children: React.ReactNode }) {
  return (
    <aside className="eni-kasten" data-sorte={sorte}>
      <p className="eni-kasten-name">{KASTEN_NAME[sorte]}</p>
      <div className="mt-1 space-y-2">{children}</div>
    </aside>
  )
}

export function ErgebnisMarke({ urteil, children }: { urteil: Urteil; children: React.ReactNode }) {
  return (
    <div className="eni-kasten" data-sorte="ergebnis" data-urteil={urteil ?? 'offen'}>
      <p className="eni-kasten-name flex items-center gap-1.5">
        {urteil === 'richtig' ? <IconCheck size={13} /> : urteil === 'falsch' ? <IconX size={13} /> : null}
        {urteil ?? 'ergebnis'}
      </p>
      <div className="mt-1 space-y-2">{children}</div>
    </div>
  )
}

/**
 * Die Leiste über den Karten: ein Knopf je Aufgabe. Im Unterricht ist die
 * Klasse bei 2b, und man will nicht durch 1a bis 2a scrollen. Sie klebt oben,
 * solange die Antwort zu sehen ist, und hebt die Aufgabe hervor, die gerade
 * oben im Bild steht.
 */
export function AufgabenLeiste({ eintraege }: { eintraege: Array<{ id: string; name: string }> }) {
  const [aktiv, setAktiv] = useState<string | null>(null)
  const schluessel = eintraege.map((e) => e.id).join(' ')

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const sichtbar = new Set<string>()
    const ids = schluessel.split(' ')
    // nur das obere drittel zaehlt: dort liest man gerade
    const beobachter = new IntersectionObserver(
      (meldungen) => {
        for (const m of meldungen) {
          if (m.isIntersecting) sichtbar.add(m.target.id)
          else sichtbar.delete(m.target.id)
        }
        const letzte = [...ids].reverse().find((id) => sichtbar.has(id))
        if (letzte) setAktiv(letzte)
      },
      { rootMargin: '0px 0px -66% 0px' }
    )
    for (const id of ids) {
      const ziel = document.getElementById(id)
      if (ziel) beobachter.observe(ziel)
    }
    return () => beobachter.disconnect()
  }, [schluessel])

  return (
    <nav aria-label="aufgaben dieser antwort" className="sticky top-0 z-10 -mx-1 bg-grund px-1">
      <div className="ohne-balken flex gap-1.5 overflow-x-auto border-b border-linie">
        {eintraege.map((eintrag) => {
          const an = eintrag.id === aktiv
          return (
            <button
              key={eintrag.id}
              type="button"
              aria-current={an ? 'true' : undefined}
              onClick={() => {
                setAktiv(eintrag.id)
                document.getElementById(eintrag.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }}
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center"
            >
              <span
                className="tnum border px-2.5 py-1 text-[13px] font-semibold leading-none transition-colors"
                style={{
                  borderColor: an ? 'var(--kreide)' : 'var(--kontroll-rand)',
                  color: an ? 'var(--grund)' : 'var(--kreide-60)',
                  background: an ? 'var(--kreide)' : 'transparent',
                }}
              >
                {eintrag.name}
              </span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}
