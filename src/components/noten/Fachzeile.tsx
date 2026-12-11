import { CaretRight } from '@phosphor-icons/react'
import type { Fach, Note } from '../../lib/types'
import { brauchtFuerSchnitt, fachSchnitt, trend } from '../../lib/noten'
import { Zahl } from '../Zahl'
import { Trendlinie } from './Trendlinie'
import { datumKurz, terminWort } from '../../lib/klausuren'
import type { KlausurZeile } from '../../lib/klausuren'

export function Fachzeile({ fach, noten, naechste = null, onOeffnen }: { fach: Fach; noten: Note[]; naechste?: KlausurZeile | null; onOeffnen: () => void }) {
  const ergebnis = fachSchnitt(noten, fach)
  const schnitt = ergebnis.gesamt
  const anzahl = ergebnis.anzahl
  const braucht = brauchtFuerSchnitt(noten, fach)
  const anzahlText = anzahl === 0 ? 'keine noten' : anzahl === 1 ? '1 note' : `${anzahl} noten`
  const trendWerte = trend(noten, fach.id)
  return (
    <li className="border-b border-linie last:border-b-0">
      <button type="button" onClick={onOeffnen} className="flex min-h-16 w-full items-center gap-2 rounded-[10px] px-1.5 py-2.5 text-left transition-colors duration-150 hover:bg-flaeche-hoch/70 active:translate-y-px">
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="display block truncate text-[17px] font-semibold lowercase leading-none text-kreide">{fach.name}</span>
            <span
              className="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold lowercase"
              style={{
                background: fach.kursart === 'lk' ? 'var(--flaeche-hoch)' : 'transparent',
                border: '1px solid var(--linie-hell)',
                color: fach.kursart === 'lk' ? 'var(--kreide)' : 'var(--kreide-52)',
              }}
            >
              {fach.kursart}
            </span>
          </span>
          <span className="mt-1.5 block text-[11px] text-kreide-52">{anzahlText}{naechste ? ` · ${terminWort(naechste.klausur)} ${datumKurz(naechste.klausur.datum)}` : ''}</span>
          {braucht !== null && (
            <span className="mt-0.5 block text-[10px] text-kreide-52">nächste klausur hält schnitt ab {braucht} {braucht === 1 ? 'punkt' : 'punkten'}</span>
          )}
        </span>
        {trendWerte.length >= 2 && <Trendlinie werte={trendWerte} />}
        <span className="w-11 shrink-0 text-right">
          {schnitt === null ? <span className="tnum text-[18px] text-kreide-38">–</span> : <Zahl value={schnitt.toFixed(1).replace('.', ',')} className="text-[18px] font-semibold text-kreide" />}
        </span>
        <CaretRight size={14} className="shrink-0 text-kreide-52" aria-hidden="true" />
      </button>
    </li>
  )
}
