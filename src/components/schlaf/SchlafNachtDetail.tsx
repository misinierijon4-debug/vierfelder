import { useEffect } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { USERS, user as userDef } from '../../lib/types'
import type { Schlafnacht, UserId } from '../../lib/types'
import { addDays, fromKey, langesDatum } from '../../lib/dates'
import { FEDER_SANFT } from '../../lib/motion'
import { abendDatum, analysiereSchlafnacht, formatDauer } from '../../lib/schlafPhasen'
import { medianAbweichung, scoreKomponentenZeilen } from '../../lib/schlafPhasen'
import { phasenLadeKey, phasenLadezustand } from '../../lib/schlafLaden'
import type { PhasenLadezustand } from '../../lib/schlafLaden'
import { PhasenZeitstrahl } from './PhasenZeitstrahl'
import { Ring } from './Ring'

const MORGEN = new Intl.DateTimeFormat('de-DE', { weekday: 'long' })
/** punkte mit deutschem komma: „+8,1 pt“, nie „+8.1 pt“ */
const PUNKTE = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 })

type Props = {
  naechte: Schlafnacht[]
  registrierte: ReadonlySet<UserId>
  gewaehlterTag: string
  ansichtUser: UserId
  onAnsichtUserWaehlen: (user: UserId) => void
  phasenLadezustaende: Record<string, PhasenLadezustand>
  /** wird gerufen, sobald eine nacht ohne verlauf angezeigt werden soll */
  onVerlaufBrauchen: (user: UserId, nacht: string) => (() => void) | void
  onVerlaufErneut: (user: UserId, nacht: string) => void
}

export function SchlafNachtDetail({
  naechte,
  registrierte,
  gewaehlterTag,
  ansichtUser,
  onAnsichtUserWaehlen,
  phasenLadezustaende,
  onVerlaufBrauchen,
  onVerlaufErneut,
}: Props) {
  const aktuelleNacht = naechte.find(
    (nacht) => abendDatum(nacht.einschlafzeit) === gewaehlterTag && nacht.user === ansichtUser
  )
  const analyse = aktuelleNacht ? analysiereSchlafnacht(aktuelleNacht) : null
  const scoreZeilen = aktuelleNacht ? scoreKomponentenZeilen(aktuelleNacht) : []
  // wie weit diese nacht von der eigenen gewohnheit entfernt ist; ohne eine
  // einzige vornacht gibt es keine gewohnheit und damit keinen abstand
  const medianInfo = aktuelleNacht ? medianAbweichung(aktuelleNacht, naechte) : null

  // aeltere naechte kommen ohne verlauf. sichtbar wird er erst, wenn jemand
  // die nacht aufschlaegt — also wird er auch erst dann geholt.
  const fehlenderVerlauf =
    aktuelleNacht && aktuelleNacht.phasen === null
      ? { user: aktuelleNacht.user, nacht: aktuelleNacht.nacht }
      : null
  const verlaufStatus = aktuelleNacht
    ? phasenLadezustaende[phasenLadeKey(aktuelleNacht.user, aktuelleNacht.nacht)] ??
      phasenLadezustand(aktuelleNacht)
    : { status: 'idle' as const }
  useEffect(() => {
    if (fehlenderVerlauf) {
      return onVerlaufBrauchen(fehlenderVerlauf.user, fehlenderVerlauf.nacht)
    }
  }, [
    fehlenderVerlauf?.user,
    fehlenderVerlauf?.nacht,
    verlaufStatus.status,
    onVerlaufBrauchen,
  ])
  const person = userDef(ansichtUser)
  const istRegistriert = registrierte.has(ansichtUser)

  // die nacht traegt den abend, an dem sie begonnen hat — wie in sleep cycle
  let datumLabel = gewaehlterTag
  let bisLabel = ''
  try {
    const abend = fromKey(gewaehlterTag)
    datumLabel = langesDatum(abend)
    bisLabel = MORGEN.format(addDays(abend, 1)).toLowerCase()
  } catch {
    datumLabel = gewaehlterTag
  }

  return (
    <section aria-labelledby="nacht-detail-titel" className="mt-5">
      <div className="pb-1">
        <p className="text-[11px] text-kreide-52">
          {bisLabel ? `nacht auf ${bisLabel}` : 'nacht-detail'}
        </p>
        <h2 id="nacht-detail-titel" className="mt-0.5 text-balance text-[15px] font-semibold text-kreide">
          {datumLabel}
        </h2>

        <div className="mt-3 grid grid-cols-2 gap-1 rounded-[10px] border border-linie bg-flaeche p-1" role="group" aria-label="person auswählen">
          {USERS.map((user) => {
            const istAktiv = ansichtUser === user.id
            return (
              <button
                key={user.id}
                type="button"
                aria-pressed={istAktiv}
                onClick={() => onAnsichtUserWaehlen(user.id)}
                className={`relative flex min-h-11 items-center justify-center gap-1.5 rounded-[10px] text-[12px] font-semibold transition-colors duration-150 focus-visible:outline-none ${
                  istAktiv ? 'text-kreide' : 'text-kreide-52 hover:text-kreide'
                }`}
              >
                {/* derselbe wandernde indikator wie in der tab-leiste: die
                    umschaltung ist dieselbe handlung, also sieht sie gleich aus */}
                {istAktiv && (
                  <motion.span
                    layoutId="aktivePersonIndikator"
                    transition={FEDER_SANFT}
                    aria-hidden
                    className="absolute inset-0 rounded-[10px] bg-flaeche-hoch shadow-[0_2px_8px_-3px_rgba(0,0,0,0.5)]"
                    style={{ border: '1px solid var(--linie-hell)' }}
                  />
                )}
                <span className="relative z-10 size-2 rounded-full" style={{ backgroundColor: user.farbe }} />
                <span className="relative z-10">{user.name}</span>
              </button>
            )
          })}
        </div>
      </div>

      <AnimatePresence mode="wait">
        {!istRegistriert ? (
          <motion.div
            key={`${ansichtUser}-nicht-verbunden`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="mt-3 rounded-[14px] border border-dashed border-linie bg-flaeche/50 px-4 py-6 text-center"
          >
            <p className="text-pretty text-[13px] font-medium text-kreide">
              {person.name} ist noch nicht mit Schlaf verbunden
            </p>
            <p className="mt-1 text-pretty text-[11px] text-kreide-52">
              nach dem ersten Health-Import erscheinen die Nächte automatisch
            </p>
          </motion.div>
        ) : analyse ? (
          <motion.div
            key={`${ansichtUser}-${gewaehlterTag}`}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="mt-3"
          >
            <div className="karte overflow-hidden">
              <div className="flex items-center gap-4 px-4 py-4 max-[239px]:flex-col max-[239px]:items-stretch max-[239px]:px-3">
                <div className="shrink-0 max-[239px]:self-center">
                  <Ring
                    anteil={analyse.qualitaet / 100}
                    farbe={person.farbe}
                    label={analyse.nachtwert === null ? 'geschätzt' : 'nachtwert'}
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <span className="text-[11px] text-kreide-52">schlafzeit</span>
                  <div
                    className="tnum mt-1 truncate text-[30px] font-bold leading-none"
                    style={{ color: person.farbe }}
                  >
                    {formatDauer(analyse.schlafMinuten)}
                  </div>

                  <span className="mt-3 block text-[11px] text-kreide-52">
                    {analyse.inBedBasis === 'bett' ? 'zeit im bett' : 'schlaffenster'}
                  </span>
                  <div className="tnum mt-1 truncate text-[16px] font-semibold leading-none text-kreide">
                    {analyse.hatZeitfensterDaten ? formatDauer(analyse.inBedMinuten) : '—'}
                  </div>
                </div>
              </div>

              {/* zwei zeiten nebeneinander, je eine kurze nebenzeile. die
                  effizienz steht nicht hier, sondern unten bei ihrem teilwert,
                  und die abweichung vom median bei der regelmaessigkeit —
                  dort, wo sie zaehlt. */}
              <dl className="grid grid-cols-2 divide-x divide-linie border-t border-linie">
                <div className="min-w-0 px-4 py-3">
                  <dt className="text-[11px] text-kreide-52">eingeschlafen</dt>
                  <dd className="mt-1">
                    <span className="tnum block text-[16px] font-semibold leading-none text-kreide">
                      {analyse.einschlafUhrzeit}
                    </span>
                    {analyse.einschlafdauerMinuten !== null && (
                      <span className="tnum mt-1 block text-pretty text-[11px] leading-snug text-kreide-52">
                        {analyse.einschlafdauerMinuten < 1
                          ? 'sofort'
                          : `nach ${formatDauer(analyse.einschlafdauerMinuten)} im bett`}
                      </span>
                    )}
                  </dd>
                </div>
                <div className="min-w-0 px-4 py-3">
                  <dt className="text-[11px] text-kreide-52">aufgewacht</dt>
                  <dd className="mt-1">
                    <span className="tnum block text-[16px] font-semibold leading-none text-kreide">
                      {analyse.hatZeitfensterDaten ? analyse.aufwachUhrzeit : '—'}
                    </span>
                    {analyse.imBettBisUhrzeit !== null && (
                      <span className="tnum mt-1 block text-pretty text-[11px] leading-snug text-kreide-52">
                        bis {analyse.imBettBisUhrzeit} im bett
                      </span>
                    )}
                  </dd>
                </div>
              </dl>

              {/* die teilwerte des nachtwerts als liste statt als kaesten:
                  fuenf gleich gebaute zeilen, kein loch in der zweiten reihe,
                  der balken zeigt den wert (unter 360px nur die zahl), rechts
                  stehen die punkte. */}
              {scoreZeilen.length > 0 ? (
                <ul aria-label="teilwerte des nachtwerts" className="border-t border-linie px-4 py-2">
                  {scoreZeilen.map((zeile) => {
                    const nebenzeile =
                      zeile.id === 'effizienz' && analyse.effizienz !== null
                        ? `${analyse.effizienz}% im bett geschlafen`
                        : zeile.id === 'regelmaessigkeit' && medianInfo !== null
                          ? `${Math.round(medianInfo.abweichung)} min neben dem üblichen einschlafen`
                          : null
                    const wert = zeile.wert === null ? null : Math.max(0, Math.min(100, Math.round(zeile.wert)))
                    return (
                      <li
                        key={zeile.id}
                        className="grid grid-cols-[minmax(0,1fr)_28px_48px] items-center gap-x-2.5 py-2 min-[360px]:grid-cols-[minmax(0,1fr)_72px_28px_52px]"
                      >
                        <span className="min-w-0">
                          <span className="block text-[12px] text-kreide-60">{zeile.label}</span>
                          {nebenzeile && (
                            <span className="tnum mt-0.5 block text-pretty text-[10px] leading-snug text-kreide-52">
                              {nebenzeile}
                            </span>
                          )}
                        </span>
                        <span aria-hidden="true" className="relative hidden h-1.5 overflow-hidden rounded-full bg-flaeche-hell min-[360px]:block">
                          {wert !== null && (
                            <span
                              className="absolute inset-y-0 left-0 block rounded-full"
                              style={{ width: `${wert}%`, background: person.farbe }}
                            />
                          )}
                        </span>
                        <span className="tnum text-right text-[13px] font-semibold text-kreide">
                          {wert === null ? '—' : wert}
                        </span>
                        <span className="tnum text-right text-[11px] text-kreide-52">
                          {zeile.punkte === null ? (
                            <>
                              <span aria-hidden="true">–</span>
                              <span className="sr-only">ohne punkte</span>
                            </>
                          ) : (
                            `+${PUNKTE.format(zeile.punkte)} pt`
                          )}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              ) : analyse.effizienz !== null ? (
                <p className="tnum border-t border-linie px-4 py-3 text-[11px] text-kreide-52">
                  effizienz {analyse.effizienz}%
                  {medianInfo !== null &&
                    ` · ${Math.round(medianInfo.abweichung)} min neben dem üblichen einschlafen`}
                </p>
              ) : null}
            </div>

            <PhasenZeitstrahl
              analyse={analyse}
              ladezustand={verlaufStatus}
              onErneut={() => {
                if (aktuelleNacht) onVerlaufErneut(aktuelleNacht.user, aktuelleNacht.nacht)
              }}
            />
          </motion.div>
        ) : (
          <motion.div
            key="keine-daten"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="mt-3 rounded-[14px] border border-dashed border-linie bg-flaeche/50 px-4 py-6 text-center"
          >
            <p className="text-pretty text-[13px] font-medium text-kreide">keine Health-Daten für {person.name}</p>
            <p className="mt-1 text-pretty text-[11px] text-kreide-52">für diese Nacht wurde noch kein Schlaf importiert</p>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}
