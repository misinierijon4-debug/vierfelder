import { motion } from 'motion/react'
import { memo } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import type { AppTab } from '../lib/types'
import { FEDER_SANFT } from '../lib/motion'

type Props = {
  aktiverTab: AppTab
  onTabWechsel: (tab: AppTab) => void
  /** ein punkt am tab, mit dem text für screenreader (etwa „klausur morgen“) */
  hinweise?: Partial<Record<AppTab, string>>
}

const TABS: Array<{ id: AppTab; label: string }> = [
  { id: 'tracker', label: 'tracker' },
  { id: 'duell', label: 'duell' },
  { id: 'schlaf', label: 'schlaf' },
  // Next to sleep: both are private body values, not duel fields. Inserted
  // before "abi" so the existing tabs keep their places.
  { id: 'essen', label: 'essen' },
  // klausuren, noten und abiprognose: der tab heißt nach dem, worum es geht
  { id: 'noten', label: 'abi' },
]

/** eigene kleine zeichen statt einer icon-bibliothek: sie liegen im startbündel
 * und haben dieselbe strichstärke wie die feldsymbole.
 *
 * Five tabs with icons need about 315px of bar (fonts are bundled, so this
 * holds on every device): icons from a 375px viewport, plain labels below,
 * and under 280px the labels move into a 3-column grid. Measure again with
 * a browser before adding a tab or making a label longer. */
const TAB_SYMBOLE: Record<AppTab, ReactNode> = {
  tracker: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="m8.5 12.2 2.4 2.4 4.8-5.2" />
    </>
  ),
  duell: (
    <>
      <path d="M7 5h10v5a5 5 0 0 1-10 0V5Z" />
      <path d="M7 7H4.5a1.5 1.5 0 0 0 0 3H7" />
      <path d="M17 7h2.5a1.5 1.5 0 0 1 0 3H17" />
      <path d="M12 15v4" />
      <path d="M8.5 19h7" />
    </>
  ),
  schlaf: <path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5Z" />,
  // Same steaming bowl as the badge on the essen card.
  essen: (
    <>
      <path d="M3.5 11.5h17c0 4.7-3.8 8-8.5 8s-8.5-3.3-8.5-8z" />
      <path d="M9 4.5c-1 1.2 1 2.3 0 3.5M15 4.5c-1 1.2 1 2.3 0 3.5" />
    </>
  ),
  noten: (
    <>
      <path d="M12 4.5 21 9l-9 4.5L3 9Z" />
      <path d="M7 11.2v4.6c0 1.4 2.2 2.7 5 2.7s5-1.3 5-2.7v-4.6" />
    </>
  ),
}

export const HAUPTBEREICH_PANEL_ID = 'hauptbereich-panel'

export function hauptbereichTabId(tab: AppTab) {
  return `hauptbereich-tab-${tab}`
}

/**
 * `memo`, weil der indikator per `layoutId` gleitet: motion misst ihn bei jedem
 * render neu aus, und das erzwingt ein layout der ganzen seite. die leiste
 * aendert sich aber nur beim tabwechsel, nicht bei jedem tap darunter.
 */
export const TabLeiste = memo(function TabLeiste({ aktiverTab, onTabWechsel, hinweise }: Props) {
  const wechslePerTastatur = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let ziel: number | null = null
    if (event.key === 'ArrowRight') ziel = (index + 1) % TABS.length
    if (event.key === 'ArrowLeft') ziel = (index - 1 + TABS.length) % TABS.length
    if (event.key === 'Home') ziel = 0
    if (event.key === 'End') ziel = TABS.length - 1
    if (ziel === null) return

    event.preventDefault()
    const tab = TABS[ziel]!
    onTabWechsel(tab.id)
    document.getElementById(hauptbereichTabId(tab.id))?.focus()
  }

  return (
    <nav
      aria-label="hauptbereiche"
      role="tablist"
      aria-orientation="horizontal"
      className="relative mb-3 flex w-full gap-1 rounded-[14px] border border-linie bg-flaeche p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] max-[279px]:grid max-[279px]:grid-cols-3"
    >
      {TABS.map(({ id, label }, index) => {
        const istAktiv = aktiverTab === id
        return (
          <button
            key={id}
            type="button"
            role="tab"
            id={hauptbereichTabId(id)}
            aria-controls={HAUPTBEREICH_PANEL_ID}
            aria-selected={istAktiv}
            tabIndex={istAktiv ? 0 : -1}
            onClick={() => onTabWechsel(id)}
            onKeyDown={(event) => wechslePerTastatur(event, index)}
            className="relative flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-[10px] px-1 py-2 text-center text-[13px] font-semibold transition-colors duration-150 hover:text-kreide"
            style={{
              color: istAktiv ? 'var(--kreide)' : 'var(--kreide-52)',
            }}
          >
            {istAktiv && (
              <motion.div
                layoutId="aktiverTabIndikator"
                transition={FEDER_SANFT}
                className="absolute inset-0 rounded-[10px] bg-flaeche-hoch shadow-[0_2px_10px_-3px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.07)]"
                style={{ border: '1px solid var(--linie-hell)' }}
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={istAktiv ? '2.1' : '1.8'}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="hidden shrink-0 min-[375px]:inline-block"
              >
                {TAB_SYMBOLE[id]}
              </svg>
              <span>{label}</span>
              {hinweise?.[id] && (
                <>
                  <span
                    aria-hidden="true"
                    className="size-1.5 shrink-0 rounded-full"
                    style={{ background: 'var(--erijon)' }}
                  />
                  <span className="sr-only">, {hinweise[id]}</span>
                </>
              )}
            </span>
          </button>
        )
      })}
    </nav>
  )
})
