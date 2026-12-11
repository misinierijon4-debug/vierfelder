import { useState } from 'react'
import { CaretRight } from '@phosphor-icons/react'
import type { Notenstand, UserId } from '../../lib/types'
import { other, user } from '../../lib/types'
import { abiText, abstandText, datumKurz, kommendeKlausuren, ohneNote, zeitText } from '../../lib/klausuren'
import type { KlausurZeile } from '../../lib/klausuren'
import { Zahl } from '../Zahl'

type Props = {
  stand: Notenstand
  me: UserId
  heute: string
  /** öffnet das eigene fach, um die note einzutragen */
  onFachOeffnen: (fachId: string) => void
}

/** ab hier steht der countdown in der farbe der person */
const NAH_TAGE = 7
/** so viele weitere termine stehen offen da, der rest auf tipp */
const SICHTBAR = 4

/** nur kürzel, die einen parallelkurs unterscheiden (`m3`, `skek1`); „G“ sagt nichts */
const kursHinweis = (kurs: string | null) => (kurs && /\d/.test(kurs) ? ` · ${kurs}` : '')

const fachLabel = (zeile: KlausurZeile) =>
  `${zeile.fach.name}${zeile.fach.kursart === 'lk' ? ' lk' : ''}`

/**
 * die klausuren stehen ganz oben im abi-tab: was als nächstes kommt, mit
 * countdown, darunter der rest des plans. umschaltbar auf den plan der
 * anderen person — gelesen, nicht bearbeitet.
 */
export function Klausuren({ stand, me, heute, onFachOeffnen }: Props) {
  const [wer, setWer] = useState<UserId>(me)
  const [alle, setAlle] = useState(false)
  if (!stand.klausuren) return null
  const eigen = wer === me
  const kommend = kommendeKlausuren(stand, wer, heute)
  const offen = eigen ? ohneNote(stand, me, heute) : []
  const [naechste, ...rest] = kommend
  const sichtbar = alle ? rest : rest.slice(0, SICHTBAR)
  const verborgen = rest.length - sichtbar.length
  const farbe = user(wer).farbe
  const partner = other(wer).name

  return (
    <section aria-labelledby="klausuren-titel" className="karte p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 id="klausuren-titel" className="display text-[18px] font-bold text-kreide">klausuren</h2>
        <div role="group" aria-label="wessen klausuren" className="flex gap-0.5 rounded-[10px] border border-linie bg-grund/75 p-0.5 text-[11px]">
          {([me, other(me).id] as const).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={wer === id}
              onClick={() => setWer(id)}
              className="min-h-9 rounded-[8px] px-3 font-semibold transition-colors duration-150"
              style={wer === id ? { background: 'var(--flaeche-hoch)', color: user(id).farbe } : { color: 'var(--kreide-52)' }}
            >
              {id === me ? 'du' : user(id).name}
            </button>
          ))}
        </div>
      </div>

      {naechste ? (
        <div
          className="mt-3 flex items-end justify-between gap-4 rounded-[14px] border p-3.5"
          style={{
            background: naechste.tage <= NAH_TAGE
              ? `color-mix(in srgb, ${farbe} 9%, var(--grund))`
              : 'color-mix(in srgb, var(--grund) 60%, transparent)',
            borderColor: naechste.tage <= NAH_TAGE
              ? `color-mix(in srgb, ${farbe} 28%, var(--linie))`
              : 'var(--linie)',
          }}
          aria-live="polite"
        >
          <div className="min-w-0">
            <p className="text-[11px] text-kreide-52">nächste{abiText(naechste.klausur) ? ` · ${abiText(naechste.klausur)}` : ''}</p>
            <p className="display mt-1 break-words text-[24px] font-bold lowercase leading-none text-kreide">{fachLabel(naechste)}</p>
            <p className="mt-1.5 text-[12px] text-kreide-60">
              {datumKurz(naechste.klausur.datum)} · {zeitText(naechste.klausur) ?? 'uhrzeit offen'}
              {kursHinweis(naechste.klausur.kurs)}
            </p>
            {naechste.zusammen && <p className="mt-0.5 text-[11px] font-medium" style={{ color: user(other(wer).id).farbe }}>{partner} schreibt sie auch</p>}
          </div>
          <div className="shrink-0 text-right" style={naechste.tage <= NAH_TAGE ? { color: farbe } : undefined}>
            {naechste.tage >= 2 ? (
              <>
                <Zahl value={naechste.tage} className="text-[34px] font-bold" />
                <p className="text-[11px] text-kreide-52">tage</p>
              </>
            ) : (
              <p className="display text-[24px] font-bold">{abstandText(naechste.tage)}</p>
            )}
          </div>
        </div>
      ) : (
        <p className="mt-3 text-[12px] text-kreide-52">keine klausur mehr im plan</p>
      )}

      {rest.length > 0 && (
        <ul className="mt-3 divide-y divide-linie border-t border-linie">
          {sichtbar.map((zeile) => (
            <li key={zeile.klausur.id} className="grid min-h-11 grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-2 py-1.5 text-[12px]">
              <span className="tnum text-[11px] text-kreide-60">{datumKurz(zeile.klausur.datum)}</span>
              <span className="min-w-0">
                <span className="block truncate font-medium lowercase text-kreide">{fachLabel(zeile)}</span>
                <span className="mt-0.5 block text-pretty text-[11px] leading-snug text-kreide-52">
                  {abiText(zeile.klausur) ? `${abiText(zeile.klausur)} · ` : ''}
                  {zeitText(zeile.klausur) ?? 'uhrzeit offen'}
                  {zeile.zusammen ? ` · ${partner} auch` : ''}
                </span>
              </span>
              <span className="tnum text-right text-[11px] font-medium text-kreide-52" style={zeile.tage <= NAH_TAGE ? { color: farbe } : undefined}>
                {abstandText(zeile.tage)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {rest.length > SICHTBAR && (
        <button
          type="button"
          aria-expanded={alle}
          onClick={() => setAlle((offen) => !offen)}
          className="mt-1 min-h-11 w-full rounded-[10px] px-2 text-left text-[12px] font-medium text-kreide-60 transition-colors hover:bg-flaeche-hoch hover:text-kreide active:translate-y-px"
        >
          {alle ? 'weniger zeigen' : `${verborgen} weitere bis ${datumKurz(rest[rest.length - 1]!.klausur.datum)}`}
        </button>
      )}

      {offen.length > 0 && (
        <div className="mt-4">
          <h3 id="note-fehlt" className="text-[11px] font-medium text-kreide-52">geschrieben, note fehlt</h3>
          <ul aria-labelledby="note-fehlt" className="mt-1.5 divide-y divide-linie border-t border-linie">
            {offen.map((zeile) => (
              <li key={zeile.klausur.id}>
                <button
                  type="button"
                  onClick={() => onFachOeffnen(zeile.fach.id)}
                  aria-label={`${fachLabel(zeile)}, geschrieben ${datumKurz(zeile.klausur.datum)}: note eintragen`}
                  className="grid min-h-11 w-full grid-cols-[64px_minmax(0,1fr)_auto_14px] items-center gap-2 rounded-[10px] px-1 text-left text-[12px] transition-colors hover:bg-flaeche-hoch active:translate-y-px"
                >
                  <span className="tnum text-[11px] text-kreide-60">{datumKurz(zeile.klausur.datum)}</span>
                  <span className="truncate font-medium lowercase text-kreide">{fachLabel(zeile)}</span>
                  <span className="text-[11px] font-semibold" style={{ color: farbe }}>eintragen</span>
                  <CaretRight size={14} className="text-kreide-52" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
