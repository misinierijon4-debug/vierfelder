import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ABHAKEN, EASE } from '../lib/motion'

type Props = {
  gesetzt: boolean
  /** gesetzt, aber nur behauptet: blasse fläche mit farbigem rand statt voller marke */
  halb: boolean
  farbe: string
}

/**
 * die zentrale interaktion. kein natives input.
 * gemessen ist voll in der eigenen farbe mit dunklem haken, getippt ist eine
 * blasse fläche mit farbigem rand und farbigem haken — wie im raster.
 * die zeile darum ist das eigentliche ziel, deshalb ist das hier nur die anzeige.
 */
export function Marke({ gesetzt, halb, farbe }: Props) {
  const reduced = useReducedMotion()

  return (
    <span className="relative flex size-10 shrink-0 items-center justify-center">
      <span
        className="relative flex size-9 items-center justify-center rounded-[10px] border-[1.5px] transition-[border-color,background-color,box-shadow] duration-200"
        style={{
          borderColor: gesetzt ? farbe : 'var(--marke-rand)',
          background: gesetzt ? 'transparent' : 'color-mix(in srgb, var(--grund) 65%, transparent)',
          boxShadow:
            gesetzt && !halb
              ? `0 6px 16px -6px color-mix(in srgb, ${farbe} 65%, transparent)`
              : 'none',
        }}
      >
        <AnimatePresence initial={false}>
          {gesetzt && (
            <motion.span
              key="fuellung"
              initial={reduced ? { opacity: 1 } : { scale: 0.65, opacity: 0 }}
              animate={reduced ? { opacity: 1 } : { scale: 1, opacity: 1 }}
              exit={reduced ? { opacity: 0 } : { scale: 0.65, opacity: 0 }}
              transition={reduced ? { duration: 0 } : ABHAKEN}
              style={{
                background: halb
                  ? `color-mix(in srgb, ${farbe} 22%, var(--grund))`
                  : farbe,
              }}
              className="absolute inset-0 flex items-center justify-center rounded-[9.5px]"
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke={halb ? farbe : 'var(--grund)'}
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <motion.path
                  d="M5.5 12.5 10 17l8.5-9.5"
                  initial={reduced ? { pathLength: 1 } : { pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: reduced ? 0 : 0.22, ease: EASE, delay: reduced ? 0 : 0.04 }}
                />
              </svg>
            </motion.span>
          )}
        </AnimatePresence>
      </span>
    </span>
  )
}
