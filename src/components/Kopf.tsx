import { memo } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Trophy } from '@phosphor-icons/react'
import { other, user as userDef } from '../lib/types'
import type { UserId, Zustand } from '../lib/types'
import { isoWeek, langesDatum } from '../lib/dates'
import { bilanz } from '../lib/tracker'
import { entscheideDuell } from '../lib/duell'
import type { DuellMatch } from '../lib/duell'
import { EASE_WEICH } from '../lib/motion'
import { Zahl } from './Zahl'
import { EniTuer } from './eni/EniTuer'

type Props = {
  heute: Date
  woche: string[]
  zustand: Zustand
  me: UserId
  /** der stand der laufenden woche, in App.tsx einmal gerechnet */
  match: DuellMatch
  bilanzzeit: boolean
  /** der weg zu ENI. sie liegt neben der anzeigetafel, nicht darin */
  onEni: () => void
}

export const Kopf = memo(function Kopf({ heute, woche, zustand, me, match, bilanzzeit, onEni }: Props) {
  const reduced = useReducedMotion()
  const kw = isoWeek(heute)
  const ich = userDef(me)
  const er = other(me)
  // die anzeigetafel leuchtet schwach in der farbe dessen, der die woche führt
  const fuehrungsFarbe =
    match.wocheDiff > 0 ? ich.farbe : match.wocheDiff < 0 ? er.farbe : null
  const dominanzProzent = Math.max(6, Math.min(94, match.dominanzVerhaeltnis * 100))

  return (
    <header className="pb-4">
      <AnimatePresence mode="wait" initial={false}>
        {bilanzzeit ? (
          <motion.div
            key="bilanz"
            initial={reduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: reduced ? 0 : 0.24, ease: EASE_WEICH }}
          >
            <Bilanz woche={woche} zustand={zustand} me={me} match={match} kw={kw} onEni={onEni} />
          </motion.div>
        ) : (
          <motion.div
            key="stand"
            initial={reduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: reduced ? 0 : 0.24, ease: EASE_WEICH }}
            className="space-y-3"
          >
            {/* oben: name der app, woche und datum, der weg zu ENI */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="flex items-center gap-0.5" aria-hidden="true">
                    <span className="h-3 w-1.5 rounded-full" style={{ background: ich.farbe }} />
                    <span className="h-3 w-1.5 rounded-full" style={{ background: er.farbe }} />
                  </span>
                  <h1 className="display text-[18px] font-bold lowercase leading-none tracking-[-0.01em] text-kreide">
                    zweikampf
                  </h1>
                </div>
                <p className="mt-1 text-[12px] text-kreide-52">
                  kw <span className="tnum font-medium text-kreide-60">{kw}</span> · {langesDatum(heute)}
                </p>
              </div>

              <EniTuer onOeffnen={onEni} />
            </div>

            {/* die anzeigetafel: beide wochenstände gegeneinander */}
            <div
              className="karte relative overflow-hidden p-4"
              style={{
                backgroundImage: fuehrungsFarbe
                  ? `radial-gradient(280px 150px at ${match.wocheDiff > 0 ? '12%' : '88%'} 0%, color-mix(in srgb, ${fuehrungsFarbe} 11%, transparent), transparent 72%)`
                  : `radial-gradient(260px 140px at 50% 0%, color-mix(in srgb, var(--kreide) 5%, transparent), transparent 72%)`,
              }}
            >
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-3 max-[239px]:gap-1">
                {/* links: ich */}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-[12px] leading-none text-kreide-60 max-[239px]:flex-col max-[239px]:items-start max-[239px]:gap-0.5">
                    <span className="size-2 shrink-0 rounded-full" style={{ background: ich.farbe }} aria-hidden="true" />
                    <span className="font-semibold text-kreide">{ich.name}</span>
                    <span className="text-[11px] text-kreide-52">
                      heute <span className="tnum font-medium text-kreide-60">{match.heuteIch}</span>/5
                    </span>
                  </div>
                  <div className="mt-2 flex h-[42px] items-end gap-2">
                    {match.wocheIch > 0 ? (
                      <Zahl
                        value={match.wocheIch}
                        className="text-[42px] font-bold leading-none tracking-[-0.02em]"
                        style={{ color: ich.farbe }}
                      />
                    ) : (
                      <span className="tnum text-[34px] font-bold leading-none text-kreide-52">
                        –
                      </span>
                    )}
                    <Tagespunkte anzahl={match.heuteIch} farbe={ich.farbe} />
                  </div>
                </div>

                {/* mitte: vorsprung der woche */}
                <div className="flex flex-col items-center pb-1">
                  <span className="text-[11px] font-medium text-kreide-52">
                    woche
                  </span>
                  <span
                    className="tnum mt-1 inline-flex min-w-[38px] items-center justify-center rounded-full px-2.5 py-0.5 text-[12px] font-bold"
                    style={{
                      background: fuehrungsFarbe
                        ? `color-mix(in srgb, ${fuehrungsFarbe} 16%, var(--grund))`
                        : 'var(--flaeche-hoch)',
                      color: fuehrungsFarbe ?? 'var(--kreide)',
                    }}
                  >
                    {match.wocheDiff > 0 ? `+${match.wocheDiff}` : match.wocheDiff < 0 ? `−${Math.abs(match.wocheDiff)}` : '='}
                  </span>
                </div>

                {/* rechts: der andere */}
                <div className="min-w-0 text-right">
                  <div className="flex flex-wrap items-center justify-end gap-1.5 text-[12px] leading-none text-kreide-60 max-[239px]:flex-col-reverse max-[239px]:items-end max-[239px]:gap-0.5">
                    <span className="text-[11px] text-kreide-52">
                      heute <span className="tnum font-medium text-kreide-60">{match.heuteEr}</span>/5
                    </span>
                    <span className="font-semibold text-kreide">{er.name}</span>
                    <span className="size-2 shrink-0 rounded-full" style={{ background: er.farbe }} aria-hidden="true" />
                  </div>
                  <div className="mt-2 flex h-[42px] items-end justify-end gap-2">
                    <Tagespunkte anzahl={match.heuteEr} farbe={er.farbe} rechts />
                    {match.wocheEr > 0 ? (
                      <Zahl
                        value={match.wocheEr}
                        className="text-[42px] font-bold leading-none tracking-[-0.02em]"
                        style={{ color: er.farbe }}
                      />
                    ) : (
                      <span className="tnum text-[34px] font-bold leading-none text-kreide-52">
                        –
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* tauziehen: der balken teilt sich nach dem dominanzverhältnis */}
              <div className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-grund/80 p-[1px]">
                <div className="flex h-full w-full gap-[3px]">
                  <div
                    className="h-full rounded-full transition-[width] duration-300 ease-out"
                    style={{
                      width: `${dominanzProzent}%`,
                      background: ich.farbe,
                    }}
                  />
                  <div
                    className="h-full flex-1 rounded-full transition-all duration-300 ease-out"
                    style={{ background: er.farbe }}
                  />
                </div>
              </div>

              {/* statuszeile des duells */}
              <div className="mt-3 flex items-center justify-between gap-2 rounded-[10px] bg-grund/65 px-3 py-1.5 text-[12px] font-medium text-kreide-60">
                <span className="truncate">{match.statusText}</span>
                {match.restprogramm.matchballIch && (
                  <span
                    className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold lowercase"
                    style={{
                      background: `color-mix(in srgb, ${ich.farbe} 18%, var(--grund))`,
                      color: ich.farbe,
                    }}
                  >
                    matchball
                  </span>
                )}
                {match.restprogramm.matchballEr && (
                  <span
                    className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold lowercase"
                    style={{
                      background: `color-mix(in srgb, ${er.farbe} 18%, var(--grund))`,
                      color: er.farbe,
                    }}
                  >
                    matchball {er.name}
                  </span>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
})

/** fünf punkte neben dem wochenstand: wie viele felder heute erledigt sind */
function Tagespunkte({ anzahl, farbe, rechts = false }: { anzahl: number; farbe: string; rechts?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`mb-1.5 hidden items-center gap-1 min-[340px]:flex ${rechts ? 'flex-row-reverse' : ''}`}
    >
      {Array.from({ length: 5 }, (_, i) => {
        const aktiv = i < anzahl
        return (
          <span
            key={i}
            className="size-1.5 rounded-full transition-colors duration-200"
            style={{
              background: aktiv ? farbe : 'var(--linie-hell)',
              opacity: aktiv ? 1 : 0.45,
            }}
          />
        )
      })}
    </span>
  )
}

function Bilanz({
  woche,
  zustand,
  me,
  match,
  kw,
  onEni,
}: {
  woche: string[]
  zustand: Zustand
  me: UserId
  match: DuellMatch
  kw: number
  onEni: () => void
}) {
  const ich = userDef(me)
  const er = other(me)
  const zeilen = bilanz(zustand, woche, me, er.id)
  const meins = match.wocheIch
  const seins = match.wocheEr
  const diff = meins - seins
  const belegIch = match.belegIch.belegt
  const belegEr = match.belegEr.belegt
  const entscheidung = entscheideDuell(meins, seins, belegIch, belegEr)
  const sieger = entscheidung.sieger === 'ich' ? ich : entscheidung.sieger === 'er' ? er : null

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="flex size-8 items-center justify-center rounded-[10px]"
            style={{
              background: sieger
                ? `color-mix(in srgb, ${sieger.farbe} 18%, var(--flaeche))`
                : 'var(--flaeche-hoch)',
            }}
          >
            <Trophy
              size={16}
              weight="fill"
              style={{ color: sieger ? sieger.farbe : 'var(--kreide)' }}
              aria-hidden="true"
            />
          </span>
          <div>
            <h1 className="display text-[17px] font-bold lowercase leading-none text-kreide">
              {sieger ? `sieger: ${sieger.name}` : 'woche unentschieden'}
            </h1>
            <span className="mt-1 block text-[11px] text-kreide-52">
              kw <span className="tnum">{kw}</span> finale
            </span>
          </div>
        </div>
        <EniTuer onOeffnen={onEni} />
      </div>

      <div
        className="karte overflow-hidden p-4"
        style={{
          backgroundImage: sieger
            ? `radial-gradient(300px 160px at 50% 0%, color-mix(in srgb, ${sieger.farbe} 14%, transparent), transparent 72%)`
            : undefined,
        }}
      >
        <div className="flex items-baseline justify-between">
          <div>
            <span className="text-[12px] text-kreide-60">{ich.name} (du)</span>
            <div className="mt-1">
              <Zahl value={meins} className="text-[40px] font-bold" style={{ color: ich.farbe }} />
            </div>
          </div>

          <div className="rounded-full bg-grund/75 px-3 py-1 text-center text-[12px] font-bold text-kreide">
            {diff > 0
              ? `+${diff}`
              : diff < 0
                ? `−${Math.abs(diff)}`
                : entscheidung.grund === 'beleg'
                  ? `beleg ${belegIch}:${belegEr}`
                  : 'remis'}
          </div>

          <div className="text-right">
            <span className="text-[12px] text-kreide-60">{er.name}</span>
            <div className="mt-1">
              <Zahl value={seins} className="text-[40px] font-bold" style={{ color: er.farbe }} />
            </div>
          </div>
        </div>

        {entscheidung.grund === 'beleg' && (
          <p className="mt-2 text-[12px] font-medium text-kreide-60">
            punktgleichstand · der beleg entscheidet.
          </p>
        )}

        <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 rounded-[10px] bg-grund/65 px-3 py-2 text-[12px] text-kreide-60">
          {zeilen.map((z) => {
            const d = z.ich - z.er
            return (
              <span key={z.area}>
                {z.area}{' '}
                <span
                  className="tnum font-semibold"
                  style={{ color: d > 0 ? ich.farbe : d < 0 ? er.farbe : 'var(--kreide-52)' }}
                >
                  {d > 0 ? `+${d}` : d < 0 ? `−${Math.abs(d)}` : '0'}
                </span>
              </span>
            )
          })}
        </p>
      </div>
    </div>
  )
}
