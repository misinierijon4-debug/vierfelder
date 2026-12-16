import { useCallback, useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { IconArrowUp, IconMicrophone, IconPaperclip, IconStop } from './EniSymbole'
import { STEMPEL, TAKT } from '../../lib/motion'
import { useNeustartBlocker } from '../../lib/pwaBlocker'
import { fuegeAn, useDiktat } from '../../lib/eniDiktat'
import { MAX_ANHAENGE, erkenneArt } from '../../lib/eniAnhang'
import type { VorbereiteterAnhang } from '../../lib/eniAnhang'
import { EniAnhangStreifen } from './EniAnhangStreifen'

/** über fünf zeilen wächst das feld nicht weiter, sonst frisst es den dialog */
const MAX_ZEILEN = 5

const ANNEHMBAR =
  'application/pdf,.pdf,image/*,text/*,.md,.markdown,.csv,.tsv,.json,.yml,.yaml,.xml,.log,.ts,.tsx,.js,.jsx,.css,.html,.sql,.py,.sh,.toml,.ini'

type Props = {
  gesperrt: boolean
  onVorlegen: (text: string) => void
  vorgabe?: { text: string; nr: number } | null
  anhaengenMoeglich: boolean
  anhaenge: VorbereiteterAnhang[]
  onAnhaengen: (dateien: File[]) => void
  onAnhangEntfernen: (id: string) => void
  onTextChange?: (text: string) => void
  onAbbrechen?: () => void
  /**
   * Rollen und Modell stehen in der Werkzeugleiste unter dem Text, links die
   * Rollen, rechts vor dem Senden das Modell. Eine eigene Zeile ueber dem Feld
   * kostete auf dem Telefon 46 Pixel Gespraech fuer eine Wahl, die man selten
   * trifft. Als Slots uebergeben, damit die Eingabe nichts ueber Anbieter
   * wissen muss; ihre Menues haengen an der Leiste (`relative`).
   */
  modellwahl?: React.ReactNode
  rollenwahl?: React.ReactNode
}

export function EniEingabe({
  gesperrt,
  onVorlegen,
  vorgabe,
  anhaengenMoeglich,
  anhaenge,
  onAnhaengen,
  onAnhangEntfernen,
  onTextChange,
  onAbbrechen,
  modellwahl,
  rollenwahl,
}: Props) {
  const [text, setText] = useState('')
  const [absendeNr, setAbsendeNr] = useState(0)
  const feldRef = useRef<HTMLTextAreaElement>(null)
  const dateiRef = useRef<HTMLInputElement>(null)

  const handleTextChange = useCallback(
    (neuerText: string) => {
      setText(neuerText)
      onTextChange?.(neuerText)
    },
    [onTextChange]
  )

  const nimmDiktat = useCallback(
    (stueck: string) => {
      setText((vorher) => {
        const aktualisiert = fuegeAn(vorher, stueck)
        onTextChange?.(aktualisiert)
        return aktualisiert
      })
    },
    [onTextChange]
  )
  const diktat = useDiktat(nimmDiktat)

  const etwasDabei = text.trim().length > 0 || anhaenge.length > 0

  useNeustartBlocker(etwasDabei)

  useEffect(() => {
    if (!vorgabe) return
    setText(vorgabe.text)
    onTextChange?.(vorgabe.text)
    feldRef.current?.focus({ preventScroll: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vorgabe?.nr])

  useEffect(() => {
    const feld = feldRef.current
    if (!feld) return
    feld.style.height = 'auto'
    const zeile = Number.parseFloat(getComputedStyle(feld).lineHeight) || 24
    feld.style.height = `${Math.min(feld.scrollHeight, zeile * MAX_ZEILEN + 20)}px`
  }, [text])

  const legeVor = () => {
    const sauber = text.trim()
    if (!etwasDabei || gesperrt) return
    if (diktat.laeuft) diktat.stoppe()
    onVorlegen(sauber)
    setText('')
    onTextChange?.('')
    setAbsendeNr((n) => n + 1)
    try {
      navigator.vibrate?.(12)
    } catch {
      /* vibrate ist optional */
    }
  }

  const frei = MAX_ANHAENGE - anhaenge.length

  return (
    <form
      className="eni-eingabe border-t border-linie pt-2.5"
      onSubmit={(event) => {
        event.preventDefault()
        legeVor()
      }}
    >
      <div className="eni-eingabe-feld rounded-[2px] border border-linie bg-flaeche transition-colors focus-within:border-kreide has-[textarea:focus-visible]:[outline:2px_solid_var(--fokus)] has-[textarea:focus-visible]:[outline-offset:3px]">
        <EniAnhangStreifen
          anhaenge={anhaenge}
          gesperrt={gesperrt}
          onEntfernen={onAnhangEntfernen}
        />

        <label htmlFor="eni-eingabe" className="sr-only">
          was du ENI vorlegst
        </label>
        <textarea
          id="eni-eingabe"
          ref={feldRef}
          rows={1}
          value={text}
          onChange={(event) => handleTextChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              legeVor()
            }
          }}
          onPaste={(event) => {
            if (!anhaengenMoeglich || frei <= 0) return
            const bilder = [...event.clipboardData.files].filter((datei) =>
              erkenneArt(datei.type, datei.name) !== null
            )
            if (bilder.length === 0) return
            event.preventDefault()
            onAnhaengen(bilder.slice(0, frei))
          }}
          placeholder="sag es gerade heraus"
          enterKeyHint="send"
          data-ring="rahmen"
          autoComplete="off"
          className="eni-eingabe-text block min-h-11 w-full resize-none border-0 bg-transparent px-3 pt-3 text-[16px] leading-6 text-kreide placeholder:text-kreide-52 focus:outline-none transition-[height] duration-150 ease-out"
        />

        <div className="eni-eingabe-werkzeuge @container relative flex items-center gap-1 px-1.5 pb-1">
          {anhaengenMoeglich && (
            <>
              <input
                ref={dateiRef}
                type="file"
                multiple
                accept={ANNEHMBAR}
                className="sr-only"
                onChange={(event) => {
                  const dateien = [...(event.target.files ?? [])].slice(0, frei)
                  event.target.value = ''
                  if (dateien.length > 0) onAnhaengen(dateien)
                }}
              />
              <button
                type="button"
                onClick={() => dateiRef.current?.click()}
                disabled={gesperrt || frei <= 0}
                aria-label={
                  frei <= 0
                    ? `mehr als ${MAX_ANHAENGE} anhänge gehen nicht`
                    : 'bild, PDF oder datei anhängen'
                }
                className="eni-eingabe-symbol flex size-11 shrink-0 items-center justify-center rounded-[2px] text-kreide-60 transition-colors hover:text-kreide disabled:opacity-40"
              >
                <IconPaperclip size={18} />
              </button>
            </>
          )}

          {diktat.moeglich && (
            <button
              type="button"
              onClick={() => (diktat.laeuft ? diktat.stoppe() : diktat.starte())}
              disabled={gesperrt}
              aria-pressed={diktat.laeuft}
              aria-label={diktat.laeuft ? 'diktat beenden' : 'diktieren'}
              className="eni-eingabe-symbol relative flex size-11 shrink-0 items-center justify-center rounded-[2px] transition-colors disabled:opacity-40"
              style={{ color: diktat.laeuft ? 'var(--erijon)' : 'var(--kreide-60)' }}
            >
              {diktat.laeuft && (
                <motion.span
                  aria-hidden="true"
                  className="absolute inset-1.5 rounded-full border border-[var(--erijon)]"
                  initial={{ scale: 0.8, opacity: 0.8 }}
                  animate={{ scale: [0.8, 1.25, 0.8], opacity: [0.8, 0.1, 0.8] }}
                  transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
                />
              )}
              <IconMicrophone size={18} />
            </button>
          )}

          {/*
            beide schrumpfen nach ihrer breite, aber nie unter einen daumen;
            dazwischen bleibt frei, was frei ist
          */}
          <div className="min-w-11">{rollenwahl}</div>
          <div className="min-w-0 flex-1" />
          {modellwahl && <div className="min-w-11">{modellwahl}</div>}

          {/* dieselbe feste flaeche fuer senden und stoppen: auch auf dem
              schmalsten iphone braucht der laufende zustand keinen extra platz. */}
          {gesperrt && onAbbrechen ? (
            <motion.button
              key="stoppen"
              type="button"
              whileTap={{ scale: 0.96 }}
              transition={STEMPEL}
              onClick={onAbbrechen}
              aria-label="antwort abbrechen"
              title="antwort abbrechen"
              className="eni-eingabe-senden flex size-11 shrink-0 items-center justify-center rounded-[2px] border border-transparent bg-kreide text-grund transition-colors hover:bg-white active:bg-kreide-60"
            >
              <IconStop size={16} />
            </motion.button>
          ) : (
            <motion.button
              key="senden"
              type="submit"
              whileTap={{ scale: 0.96 }}
              transition={STEMPEL}
              disabled={!etwasDabei || gesperrt}
              aria-label="vorlegen"
              className="eni-eingabe-senden flex min-h-11 w-11 shrink-0 items-center justify-center rounded-[2px] border transition-all duration-200 disabled:border-linie disabled:bg-transparent disabled:text-kreide-52 disabled:opacity-40 disabled:shadow-none bg-kreide text-grund hover:bg-white active:bg-kreide-60 border-transparent shadow-[0_0_10px_rgba(255,255,255,0.12)]"
            >
              <IconArrowUp size={18} />
            </motion.button>
          )}
        </div>
        {diktat.laeuft && (
          <p role="status" className="truncate px-4 pb-2 text-[11px] italic text-kreide-52">
            {diktat.vorlaeufig || 'hört zu …'}
          </p>
        )}
      </div>

      {diktat.laeuft && (
        <p className="mt-1.5 text-[10px] leading-4 text-kreide-52">
          das mikrofon läuft über die spracherkennung deines browsers. dein ton geht dafür an google oder apple, nicht an ENI.
        </p>
      )}
      {diktat.fehler && (
        <p role="alert" className="mt-1.5 text-[11px]" style={{ color: 'var(--erijon)' }}>
          {diktat.fehler}
        </p>
      )}

      <Stempel nr={absendeNr} />
    </form>
  )
}

function Stempel({ nr }: { nr: number }) {
  const reduced = useReducedMotion()
  if (nr === 0 || reduced) return <div className="mt-1 h-px" aria-hidden="true" />

  return (
    <div className="mt-1 h-px overflow-hidden" aria-hidden="true">
      <motion.div
        key={nr}
        className="h-px bg-kreide"
        initial={{ scaleX: 0, opacity: 1 }}
        animate={{ scaleX: 1, opacity: 0 }}
        transition={{ duration: TAKT.sweep, ease: 'easeOut' }}
        style={{ originX: 0 }}
      />
    </div>
  )
}
