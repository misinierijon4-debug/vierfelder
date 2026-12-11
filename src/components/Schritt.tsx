import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { EASE } from '../lib/motion'

/** der kleine kasten mit plus oder minus. bereichszeile und gewichtszeile teilen ihn */
export function Schritt({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  const reduced = useReducedMotion()
  return (
    <motion.button
      type="button"
      aria-label={label}
      disabled={disabled}
      whileTap={reduced || disabled ? undefined : { scale: 0.92 }}
      transition={{ duration: 0.09, ease: EASE }}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      className="group flex h-11 w-11 items-center justify-center rounded-[10px] text-kreide-60 transition-colors duration-150 hover:text-kreide disabled:opacity-35"
    >
      <span className="flex h-8 w-9 items-center justify-center rounded-[10px] border border-linie-hell/80 bg-flaeche-hoch transition-colors duration-150 group-hover:border-kontroll-rand group-hover:bg-flaeche-hell">
        {children}
      </span>
    </motion.button>
  )
}
