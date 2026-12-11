import { memo, useMemo } from 'react'
import { user as userDef } from '../../lib/types'
import type { UserId, Zustand } from '../../lib/types'
import {
  ansageStand,
  ansageZielText,
  reaktionsLage,
  wirksamerEinsatz,
  zaehltAusZustand,
} from '../../lib/ansagen'
import type { Ansage } from '../../lib/ansagen'

type Props = {
  zustand: Zustand
  me: UserId
  heute: Date
  ansagen: Ansage[]
  onZumDuell: () => void
}

/**
 * eine laufende ansage an dich steht im tracker, genau dort, wo man sie
 * einlöst. darf man noch reagieren, steht das dabei. nichts, wenn keine
 * läuft — der platz gehört sonst dem eintragen.
 */
export const AnsageHinweis = memo(function AnsageHinweis({ zustand, me, heute, ansagen, onZumDuell }: Props) {
  const offen = useMemo(() => {
    const zaehlt = zaehltAusZustand(zustand)
    return ansagen
      .filter((a) => a.an === me)
      .map((a) => ({ ansage: a, stand: ansageStand(zaehlt, a, heute), reagieren: reaktionsLage(zaehlt, ansagen, a, me, heute) }))
      .filter(({ stand }) => stand.status === 'laeuft')
  }, [zustand, me, heute, ansagen])

  if (offen.length === 0) return null
  return (
    <div className="mb-2.5 space-y-2">
      {offen.map(({ ansage, stand, reagieren }) => {
        const von = userDef(ansage.von)
        const ich = userDef(me)
        const e = wirksamerEinsatz(ansage)
        return (
          <button
            key={ansage.id}
            type="button"
            onClick={onZumDuell}
            className="karte-aktiv flex min-h-11 w-full flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5 rounded-[14px] border px-3.5 py-2.5 text-left text-[12px] text-kreide-60 transition-[background-color,border-color] duration-150"
            style={{ '--akzent': von.farbe } as Record<string, string>}
            aria-label={`${von.name} ${ansage.bezug ? 'muss auch' : 'fordert dich heraus'}: ${ansageZielText(ansage.feld, ansage.ziel)}, ${stand.erreicht} von ${stand.ziel} geschafft, ${e} ${e === 1 ? 'Punkt' : 'Punkte'}.${reagieren ? ' du kannst optional reagieren.' : ''} zum duell`}
          >
            <span className="flex min-w-0 flex-wrap items-center gap-1.5">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" style={{ color: von.farbe }} aria-hidden="true">
                <path d="M18 5.5 7 10H4.5A1.5 1.5 0 0 0 3 11.5v1A1.5 1.5 0 0 0 4.5 14H7l11 4.5V5.5Z" />
                <path d="M7.5 14.2 9 19" />
              </svg>
              <span className="font-semibold" style={{ color: von.farbe }}>{von.name}</span>
              <span>{ansage.bezug ? 'muss auch:' : 'fordert dich heraus:'}</span>
              <span className="font-bold text-kreide">{ansageZielText(ansage.feld, ansage.ziel)}</span>
              <span className="tnum text-[11px] text-kreide-52">· {e} {e === 1 ? 'Punkt' : 'Punkte'}</span>
            </span>
            <span className="tnum shrink-0 text-[11px] text-kreide">
              {reagieren ? (
                <span className="pill-akzent px-2.5 py-0.5 font-bold" style={{ '--akzent': ich.farbe } as Record<string, string>}>
                  ansehen
                </span>
              ) : (
                <span className="font-semibold">
                  {stand.erreicht} von {stand.ziel} geschafft
                </span>
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
})
