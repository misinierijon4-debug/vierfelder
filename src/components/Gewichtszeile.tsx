import { memo, useId, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Minus, Plus } from '@phosphor-icons/react'
import { EASE } from '../lib/motion'
import { formatKg, parseKg } from '../lib/gewicht'
import type { Rohwert } from '../lib/gewicht'
import type { TickQuelle } from '../lib/types'
import { useNeustartBlocker } from '../lib/pwaBlocker'
import { Feldsymbol } from './Feldsymbole'
import { Marke } from './Marke'
import { Schritt } from './Schritt'

const STUFE = 0.1

type Props = {
  /** heutiges gewicht, oder null */
  kg: number | null
  /** letzter bekannter eintrag, für die vorbelegung */
  letzte: Rohwert | null
  kgEr: number | null
  nameEr: string
  farbe: string
  farbeEr: string
  streak: number
  /** woher die heutige zahl kommt: die waage über health, oder der daumen */
  quelle: TickQuelle | null
  onSetze: (kg: number) => void
}

/**
 * eintragen statt abhaken. die marke ist hier absichtlich nicht antippbar: sie
 * folgt der zahl. ob die zahl aus der waage kam oder aus dem daumen, zeigt die
 * marke — voll oder blass, wie in den vier bereichen.
 */
export const Gewichtszeile = memo(function Gewichtszeile({
  kg,
  letzte,
  kgEr,
  nameEr,
  farbe,
  farbeEr,
  streak,
  quelle,
  onSetze,
}: Props) {
  const [entwurf, setEntwurf] = useState<string | null>(null)
  const [eingabefehler, setEingabefehler] = useState<string | null>(null)
  useNeustartBlocker(entwurf !== null)
  const feld = useRef<HTMLInputElement>(null)
  const fehlerId = useId()
  /**
   * fokus und blur ohne tippen dürfen keinen eintrag erfinden — die vorbelegung
   * ist eine tipphilfe, keine messung.
   */
  const beruehrt = useRef(false)

  const oeffne = () => {
    const start = kg ?? letzte?.kg ?? null
    beruehrt.current = false
    setEingabefehler(null)
    setEntwurf(start === null ? '' : formatKg(start))
  }

  const uebernimm = () => {
    const text = entwurf
    if (text === null) return
    if (!beruehrt.current) {
      setEntwurf(null)
      setEingabefehler(null)
      return
    }
    const neu = parseKg(text)
    if (neu === null) {
      setEingabefehler('gewicht muss zwischen 30,0 und 300,0 kg liegen')
      return
    }
    setEntwurf(null)
    setEingabefehler(null)
    if (neu !== kg) onSetze(neu)
  }

  const aufTaste = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      feld.current?.blur()
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      beruehrt.current = false
      setEingabefehler(null)
      setEntwurf(null)
    }
  }

  const gesetzt = kg !== null

  return (
    <section
      aria-label="gewicht eintragen"
      className={`karte-interaktiv mt-3 overflow-hidden ${gesetzt ? 'karte-aktiv' : ''}`}
      style={{ '--akzent': farbe } as CSSProperties}
    >
      <div className="flex flex-col justify-center">
        <div className="flex flex-wrap items-center gap-2.5 px-3.5 py-3 min-[260px]:flex-nowrap min-[360px]:gap-3">
          <span aria-hidden="true" className="feld-badge" data-aktiv={gesetzt}>
            <Feldsymbol feld="gewicht" size={20} />
          </span>

          <div className="min-w-0 flex-1">
            <span
              className="display block truncate text-[20px] font-semibold lowercase leading-tight"
              style={{ color: gesetzt ? 'var(--kreide)' : 'var(--kreide-60)' }}
            >
              gewicht
            </span>
            <span className="mt-0.5 block text-[11px] text-kreide-52">
              {streak > 1 ? (
                <>
                  <span className="tnum font-medium text-kreide-60">{streak}</span> tage am stück
                </>
              ) : (
                <>
                  {nameEr}{' '}
                  {kgEr === null ? (
                    '–'
                  ) : (
                    <span className="tnum font-medium" style={{ color: farbeEr }}>
                      {formatKg(kgEr)} kg
                    </span>
                  )}
                </>
              )}
            </span>
          </div>

          {entwurf === null ? (
            <button
              type="button"
              onClick={oeffne}
              aria-label={kg === null ? 'gewicht eintragen' : `gewicht ${formatKg(kg)} kilogramm ändern`}
              className="ml-auto flex min-h-11 min-w-11 items-center justify-end gap-1.5 rounded-[10px] border border-linie-hell/60 bg-flaeche-hoch/70 px-2.5 transition-colors duration-150 hover:border-kontroll-rand hover:bg-flaeche-hell min-[260px]:ml-0"
            >
              {kg === null ? (
                <span className="tnum text-[18px] font-bold leading-none text-kreide-52">–</span>
              ) : (
                <span className="tnum text-[20px] font-bold leading-none text-kreide">
                  {formatKg(kg)}
                </span>
              )}
              <span className="text-[12px] text-kreide-52">kg</span>
            </button>
          ) : (
            <div className="ml-auto flex items-center gap-1.5 min-[260px]:ml-0">
              {/* text statt number: number frisst das komma und liefert bei
                  zwischenständen einen leeren wert zurück. 20px schrift, weil
                  safari unter 16px beim fokus hineinzoomt und nicht zurück. */}
              <input
                ref={feld}
                type="text"
                inputMode="decimal"
                enterKeyHint="done"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
                value={entwurf}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => {
                  beruehrt.current = true
                  setEingabefehler(null)
                  setEntwurf(e.currentTarget.value)
                }}
                onBlur={uebernimm}
                onKeyDown={aufTaste}
                aria-label="gewicht in kilogramm"
                aria-invalid={eingabefehler ? 'true' : undefined}
                aria-describedby={eingabefehler ? fehlerId : undefined}
                aria-errormessage={eingabefehler ? fehlerId : undefined}
                className="tnum min-h-11 w-[3.6em] rounded-[10px] border border-kontroll-rand bg-grund px-2 text-right text-[20px] font-bold leading-none text-kreide outline-none focus:border-kreide-60 min-[260px]:w-[4.1em]"
              />
              <span className="text-[12px] text-kreide-52">kg</span>
            </div>
          )}

          {/* voll heißt: die waage hat geschrieben. blass heißt: eingetippt */}
          <Marke gesetzt={gesetzt} halb={quelle === 'getippt'} farbe={farbe} />
        </div>

        {eingabefehler && (
          <p id={fehlerId} role="alert" className="px-3.5 pb-2 text-pretty text-[11px] font-semibold leading-snug text-erijon">
            {eingabefehler}
          </p>
        )}

        {/* zweite zeile, feste touchhöhe wie in der bereichszeile */}
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-linie/70 bg-grund/35 px-3 py-1 min-[260px]:flex-nowrap">
          <Wechsel schluessel={entwurf === null ? 'schritte' : 'fertig'}>
            {entwurf === null ? (
              <div className="flex items-center gap-1">
                <Schritt
                  label="gewicht um 100 gramm verringern"
                  disabled={kg === null}
                  onClick={() => kg !== null && onSetze(kg - STUFE)}
                >
                  <Minus size={12} weight="bold" aria-hidden="true" />
                </Schritt>
                <span className="px-1 text-[11px] text-kreide-52">± 0,1 kg</span>
                <Schritt
                  label="gewicht um 100 gramm erhöhen"
                  disabled={kg === null}
                  onClick={() => kg !== null && onSetze(kg + STUFE)}
                >
                  <Plus size={12} weight="bold" aria-hidden="true" />
                </Schritt>
              </div>
            ) : (
              /* ios zeigt bei inputMode="decimal" keine return-taste */
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => feld.current?.blur()}
                className="inline-flex min-h-11 items-center px-1 text-[12px] font-semibold text-kreide"
              >
                <span className="rounded-[10px] border border-linie-hell bg-flaeche-hoch px-3 py-1.5">
                  fertig
                </span>
              </button>
            )}
          </Wechsel>

          <Wechsel schluessel={streak > 1 ? 'er' : 'leer'}>
            {streak > 1 ? (
              <span className="text-[12px] text-kreide-52">
                {nameEr}{' '}
                {kgEr === null ? (
                  '–'
                ) : (
                  <span className="tnum font-medium" style={{ color: farbeEr }}>
                    {formatKg(kgEr)} kg
                  </span>
                )}
              </span>
            ) : null}
          </Wechsel>
        </div>
      </div>
    </section>
  )
})

/** wechselt den inhalt eines slots fester höhe, ohne das layout anzufassen */
function Wechsel({ schluessel, children }: { schluessel: string; children: ReactNode }) {
  const reduced = useReducedMotion()
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={schluessel}
        initial={reduced ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: reduced ? 0 : 0.14, ease: EASE }}
        className="flex items-center"
      >
        {children}
      </motion.div>
    </AnimatePresence>
  )
}
