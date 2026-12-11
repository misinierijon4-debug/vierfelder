import { motion, useReducedMotion } from 'motion/react'
import { STEMPEL } from '../../lib/motion'
import { EniMarke } from './EniMarke'

type Props = {
  onOeffnen: () => void
}

/**
 * Der Weg zu ENI aus der Anzeigetafel heraus.
 *
 * Hochwertig, ruhig und ausgewogen gestaltet:
 * - 14px Beschriftung fuer klare Lesbarkeit
 * - Mehr Innenraum mit komfortabler 44px-Trefferflaeche
 * - Dezenterer, ruhiger Rand statt harter Kastenkante
 * - Harmonisch proportioniertes Logo
 */
export function EniTuer({ onOeffnen }: Props) {
  const reduziert = useReducedMotion() ?? false

  return (
    <motion.button
      type="button"
      onClick={onOeffnen}
      aria-label="ENI öffnen"
      whileTap={reduziert ? undefined : { scale: 0.96 }}
      transition={STEMPEL}
      className="group relative flex min-h-11 items-center gap-2 rounded-[12px] border border-linie-hell/70 bg-flaeche-hoch/85 px-3.5 py-1.5 text-kreide shadow-[0_6px_16px_-10px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.06)] transition-[background-color,border-color,box-shadow] duration-150 hover:border-linie-hell hover:bg-flaeche-hell active:bg-flaeche focus-visible:outline-2 focus-visible:outline-fokus"
    >
      <EniMarke groesse={17} grund="var(--flaeche-hoch)" />
      <span className="display text-[14px] font-bold leading-none tracking-[0.04em] text-kreide">
        ENI
      </span>
      <span
        aria-hidden="true"
        className="relative ml-0.5 flex size-3.5 items-center justify-center text-kreide-52 transition-transform duration-150 ease-out group-hover:translate-x-0.5 group-hover:text-kreide"
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m9 18 6-6-6-6" />
        </svg>
      </span>
    </motion.button>
  )
}
