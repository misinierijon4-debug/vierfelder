import { Suspense, lazy, memo, useMemo } from 'react'
import { Trophy } from '@phosphor-icons/react'
import { user as userDef, other } from '../../lib/types'
import type { Abrechnung, UserId, Zustand } from '../../lib/types'
import { historieWochen, saisonHistorie } from '../../lib/duell'
import type { DuellMatch } from '../../lib/duell'
import { fromKey, isoWeek, istBilanzzeit } from '../../lib/dates'
import type { AnsageAntwort, ReaktionsAntwort } from './AnsagenBereich'
import { wochenAnsagePunkte, zaehltAusZustand } from '../../lib/ansagen'
import type { Ansage, AnsageFeld, AnsageReaktion, AnsageStufe } from '../../lib/ansagen'

type Props = {
  zustand: Zustand
  me: UserId
  heute: Date
  /** der stand der laufenden woche, in App.tsx einmal gerechnet */
  match: DuellMatch
  /** die archivierte sonntagsabrechnung dieser woche, wenn vorhanden */
  abrechnung?: Abrechnung | null
  /** alle Archive; abgeschlossene Wochen dürfen nie aus Rohdaten neu entstehen */
  abrechnungen: Abrechnung[]
  abschlussStatus: 'idle' | 'speichern' | 'fehler' | 'gespeichert'
  /** schließt die woche ab. fehlt der callback, tut der knopf nichts */
  onAbschluss?: () => void
  /** die ansagen beider personen. fehlen sie, kennt das backend noch keine — dann kein bereich */
  ansagen?: Ansage[]
  /** sagt an. fehlt er, bleiben die ansagen nur zum ansehen */
  onSageAn?: (feld: AnsageFeld, stufe: AnsageStufe) => Promise<AnsageAntwort>
  /** reagiert auf eine ansage an dich */
  onReagiere?: (ansageId: string, art: AnsageReaktion) => Promise<ReaktionsAntwort>
}

const KEINE_ANSAGEN: Ansage[] = []

/**
 * der ansagen-bereich haengt nicht am startpfad: vorschlaege, eni-sprueche und
 * ihre pruefung braucht erst, wer den duell-tab oeffnet. das budget in
 * scripts/check-web-build.mjs misst genau diesen unterschied.
 */
const AnsagenBereich = lazy(() =>
  import('./AnsagenBereich').then((modul) => ({ default: modul.AnsagenBereich }))
)

export const DuellTab = memo(function DuellTab({
  zustand,
  me,
  heute,
  match,
  abrechnung,
  abrechnungen,
  abschlussStatus,
  onAbschluss,
  ansagen,
  onSageAn,
  onReagiere,
}: Props) {
  const ich = userDef(me)
  const er = other(me)
  const abrechnungKw = abrechnung ? isoWeek(fromKey(abrechnung.woche)) : null
  const abrechnungName =
    abrechnung?.sieger === me ? ich.name : abrechnung?.sieger === er.id ? er.name : 'unentschieden'
  const abrechnungFarbe =
    abrechnung?.sieger === me ? ich.farbe : abrechnung?.sieger === er.id ? er.farbe : 'var(--kreide-52)'
  const archivHinweis = abrechnung?.archivQuelle === 'legacy_client'
    ? 'legacy-archiv'
    : abrechnung?.archivQuelle === 'server_nachgeholt'
      ? 'nachgeholt'
      : null
  const historie = useMemo(
    () => {
      const zaehlt = zaehltAusZustand(zustand)
      return saisonHistorie(
        zustand,
        heute,
        historieWochen(zustand, heute, abrechnungen),
        me,
        abrechnungen,
        (montag) => wochenAnsagePunkte(zaehlt, ansagen ?? KEINE_ANSAGEN, montag, heute)
      )
    },
    [zustand, heute, me, abrechnungen, ansagen]
  )
  const abschlussMoeglich = istBilanzzeit(heute)

  const quote = (wert: number | null) => (wert === null ? '—' : `${wert}%`)

  return (
    <div className="pb-7">
      {ansagen && (
        <Suspense fallback={null}>
          <AnsagenBereich
            zustand={zustand}
            me={me}
            heute={heute}
            ansagen={ansagen}
            onSageAn={onSageAn}
            onReagiere={onReagiere}
          />
        </Suspense>
      )}

      <section aria-labelledby="beleg-titel" className="karte mt-5 p-4 first:mt-0">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h2 id="beleg-titel" className="flex items-center gap-1.5 text-[14px] font-bold text-kreide">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" className="text-kreide-60" aria-hidden="true">
              <path d="M12 3.5 5 6.5v5.3c0 4.2 3 7.7 7 8.7 4-1 7-4.5 7-8.7V6.5l-7-3Z" />
              <path d="m9 12.2 2 2 4-4.2" />
            </svg>{' '}
            belegquote
          </h2>
          <span className="min-w-0 text-right text-[11px] leading-4 text-kreide-52">entscheidet bei punktgleichstand</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          {[
            { person: ich, info: match.belegIch, du: true },
            { person: er, info: match.belegEr, du: false },
          ].map(({ person, info, du }) => (
            <div key={person.id} className="rounded-[10px] border border-linie bg-grund/55 px-3.5 py-3">
              <div className="flex items-center gap-1.5 text-[12px] text-kreide-60">
                <span className="size-2 rounded-full" style={{ background: person.farbe }} aria-hidden="true" />
                <span>{person.name}{du ? ' · du' : ''}</span>
              </div>
              <div className="tnum mt-1 text-[26px] font-bold leading-none" style={{ color: person.farbe }}>
                {quote(info.quote)}
              </div>
              <div className="mt-1.5 text-[11px] text-kreide-52">
                {info.gesamt === 0
                  ? 'noch keine wertung'
                  : `${info.belegt} von ${info.gesamt} belegt${info.gemischt > 0 ? ` · ${info.gemischt} gemischt` : ''}`}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="bilanz-titel" className="karte mt-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h2 id="bilanz-titel" className="flex items-center gap-1.5 text-[14px] font-bold text-kreide">
            <Trophy size={16} weight="fill" className="text-erijon" aria-hidden="true" /> ewige bilanz
          </h2>
          {historie.aktuelleSerie.halter !== 'keiner' && (
            <span
              className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
              style={{
                background: `color-mix(in srgb, ${historie.aktuelleSerie.halter === 'ich' ? ich.farbe : er.farbe} 15%, var(--grund))`,
                color: historie.aktuelleSerie.halter === 'ich' ? ich.farbe : er.farbe,
              }}
            >
              {historie.aktuelleSerie.anzahl}er-serie
            </span>
          )}
        </div>
        {abrechnung ? (
          <div className="mt-3 flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-[10px] border border-linie bg-grund/60 px-3.5 py-2 text-[12px]">
            <span className="text-kreide-60">
              kw <span className="tnum">{abrechnungKw}</span> abgerechnet
              {archivHinweis && (
                <span className="ml-1.5 text-[10px] text-kreide-52">
                  {archivHinweis}
                </span>
              )}
            </span>
            <span className="text-kreide-52" aria-hidden="true">·</span>
            <span className="font-bold" style={{ color: abrechnungFarbe }}>
              sieger: {abrechnungName}
            </span>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[10px] bg-grund/45 px-3 py-2">
            <span
              role="status"
              aria-live="polite"
              className="text-[12px] text-kreide-52"
            >
              {abschlussStatus === 'speichern'
                ? 'abschluss wird gespeichert'
                : abschlussStatus === 'fehler'
                  ? 'abschluss nicht gespeichert'
                  : 'sonntag 18 uhr finale'}
            </span>
            <button
              type="button"
              disabled={!abschlussMoeglich || !onAbschluss || abschlussStatus === 'speichern'}
              onClick={onAbschluss}
              className="min-h-11 rounded-[10px] border border-linie-hell bg-flaeche-hoch px-4 text-[13px] font-semibold text-kreide transition-colors hover:bg-flaeche-hell disabled:cursor-default disabled:opacity-40"
            >
              {abschlussStatus === 'speichern'
                ? 'wird gespeichert …'
                : abschlussStatus === 'fehler'
                  ? 'erneut versuchen'
                  : 'woche abschließen'}
            </button>
          </div>
        )}
        <div className="mt-3 grid grid-cols-3 gap-2 rounded-[10px] border border-linie bg-grund/55 p-2.5 text-center">
          <BilanzZahl label={ich.name} wert={historie.siegeIch} farbe={ich.farbe} />
          <BilanzZahl label="remis" wert={historie.unentschieden} farbe="var(--kreide)" />
          <BilanzZahl label={er.name} wert={historie.siegeEr} farbe={er.farbe} />
        </div>
        {historie.letzteWochen.length === 0 ? (
          <p className="pt-3 text-[12px] text-kreide-52">noch keine abgeschlossene woche mit punkten.</p>
        ) : (
          <div className="mt-2 divide-y divide-linie">
            {historie.letzteWochen.slice(0, 4).map((w) => (
              <div key={w.wocheKey} className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-[12px]">
                <span className="text-kreide-52">
                  <span className="tnum block font-medium text-kreide-60">kw {w.kw}</span>
                  <span className="block text-[10px]">
                    {w.archivQuelle === 'legacy_client'
                      ? 'legacy-archiv'
                      : w.archivQuelle === 'server_nachgeholt'
                        ? 'nachgeholt'
                        : w.herkunft}
                  </span>
                </span>
                <span
                  className="tnum font-bold"
                  aria-label={w.herkunft === 'archiviert'
                    ? w.grund === 'beleg'
                      ? `archivierter beleg: ${w.belegIch} zu ${w.belegEr}`
                      : `archivierter abstand aus deiner sicht: ${w.differenz}`
                    : `${w.punkteIch} zu ${w.punkteEr}`}
                >
                  {w.punkteIch === null || w.punkteEr === null ? (
                    w.grund === 'beleg' ? (
                      <span className="text-[11px] text-kreide-60">
                        beleg <b style={{ color: ich.farbe }}>{w.belegIch}</b>
                        <span className="px-1 text-kreide-52">:</span>
                        <b style={{ color: er.farbe }}>{w.belegEr}</b>
                      </span>
                    ) : (
                      <span style={{ color: w.differenz > 0 ? ich.farbe : w.differenz < 0 ? er.farbe : 'var(--kreide-52)' }}>
                        {w.differenz > 0 ? '+' : w.differenz === 0 ? '±' : ''}{w.differenz}
                      </span>
                    )
                  ) : (
                    <>
                      <span style={{ color: ich.farbe }}>{w.punkteIch}</span>
                      <span className="px-1.5 text-kreide-52">:</span>
                      <span style={{ color: er.farbe }}>{w.punkteEr}</span>
                    </>
                  )}
                </span>
                <span className="min-w-[82px] text-right text-[11px] font-bold" style={{ color: w.sieger === 'ich' ? ich.farbe : w.sieger === 'er' ? er.farbe : 'var(--kreide-52)' }}>
                  {w.sieger === 'ich' ? `sieg ${ich.name}` : w.sieger === 'er' ? `sieg ${er.name}` : 'remis'}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

    </div>
  )
})

function BilanzZahl({ label, wert, farbe }: { label: string; wert: number; farbe: string }) {
  return (
    <div>
      <div className="text-[11px] text-kreide-52">{label}</div>
      <div className="tnum mt-0.5 text-[22px] font-bold leading-none" style={{ color: farbe }}>{wert}</div>
    </div>
  )
}
