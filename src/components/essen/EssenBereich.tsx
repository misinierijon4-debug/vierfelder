import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import {
  formatKcal,
  ladeFenster,
  liesZahl,
  mahlzeitenAm,
  NAME_MAX,
  pruefeEntwurf,
  schnittVorHeute,
  summeAm,
  uhrzeit,
} from '../../lib/mahlzeiten'
import type { EntwurfFeld, Mahlzeit } from '../../lib/mahlzeiten'
import { MahlzeitenFehler, mahlzeitenSpeicher, neueMahlzeit } from '../../lib/mahlzeitenSpeicher'
import type { MahlzeitenSpeicher } from '../../lib/mahlzeitenSpeicher'
import { useNeustartBlocker } from '../../lib/pwaBlocker'
import { neueEinheitId } from '../../lib/types'
import type { UserId } from '../../lib/types'

type Props = {
  art: 'lokal' | 'supabase'
  kontoId: string | null
  me: UserId
  /** heutiger lokaler tag, `toKey` */
  heute: string
  /** oeffnet ENI. fehlt, wo ENI keine fotos annimmt, also im prototyp */
  onEni?: () => void
  /** injiziert fuer tests; sonst der speicher, der zum datenmodus passt */
  speicher?: MahlzeitenSpeicher | null
}

type Stand =
  | { art: 'laden' }
  | { art: 'bereit'; mahlzeiten: Mahlzeit[] }
  | { art: 'fehler'; text: string }

type Entwurf = Record<EntwurfFeld, string>

/** `feld` fehlt, wenn nicht die eingabe, sondern das speichern scheiterte */
type FormFehler = { text: string; feld: EntwurfFeld | null }

const LEER: Entwurf = { name: '', kcal: '', protein: '' }

function fehlertext(ursache: unknown): string {
  return ursache instanceof MahlzeitenFehler ? ursache.message : 'hat nicht geklappt. versuch es gleich noch einmal.'
}

/** essen gehoert keinem duell und keiner person: das zeichen leuchtet in kreide */
const AKZENT = { '--akzent': 'var(--kreide)' } as CSSProperties

/** schale mit dampf, gezeichnet wie die feldsymbole */
function Schale() {
  return (
    <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M3.5 11.5h17c0 4.7-3.8 8-8.5 8s-8.5-3.3-8.5-8z" />
      <path d="M9 4.5c-1 1.2 1 2.3 0 3.5M15 4.5c-1 1.2 1 2.3 0 3.5" />
    </svg>
  )
}

/**
 * The calorie counter, the content of the essen tab: what was eaten today,
 * the sum and the average of the days before. Most entries come from ENI
 * (send a photo, read the estimate, tap the card); here they can be
 * corrected, deleted and added by hand.
 *
 * It is not part of the start bundle and loads its rows itself: whoever only
 * wants to tick a field does not wait for yesterday's meals.
 */
export const EssenBereich = memo(function EssenBereich({
  art,
  kontoId,
  me,
  heute,
  onEni,
  speicher: injiziert,
}: Props) {
  const speicher = useMemo(
    () => (injiziert !== undefined ? injiziert : mahlzeitenSpeicher(art, kontoId, me)),
    [art, injiziert, kontoId, me]
  )
  const [stand, setStand] = useState<Stand>({ art: 'laden' })
  const [fehlt, setFehlt] = useState(false)
  /** welche mahlzeit gerade im formular steht; 'neu' ist eine neue */
  const [offen, setOffen] = useState<string | null>(null)
  const [entwurf, setEntwurf] = useState<Entwurf>(LEER)
  const [formFehler, setFormFehler] = useState<FormFehler | null>(null)
  const [speichert, setSpeichert] = useState(false)
  useNeustartBlocker(offen !== null)
  const ladeNr = useRef(0)

  const lade = useCallback(async () => {
    if (!speicher) return
    const nr = ++ladeNr.current
    try {
      const mahlzeiten = await speicher.lade(ladeFenster(heute))
      if (nr === ladeNr.current) setStand({ art: 'bereit', mahlzeiten })
    } catch (ursache) {
      if (nr !== ladeNr.current) return
      if (ursache instanceof MahlzeitenFehler && ursache.fehlt) setFehlt(true)
      // ein schon geladener stand bleibt stehen, wenn nur das nachladen scheitert
      else setStand((vorher) => (vorher.art === 'bereit' ? vorher : { art: 'fehler', text: fehlertext(ursache) }))
    }
  }, [heute, speicher])

  useEffect(() => {
    void lade()
  }, [lade])

  // ENI traegt auf einem anderen bildschirm oder geraet ein. wer zurueckkommt, sieht es
  useEffect(() => {
    const sichtbar = () => {
      if (document.visibilityState === 'visible') void lade()
    }
    document.addEventListener('visibilitychange', sichtbar)
    return () => document.removeEventListener('visibilitychange', sichtbar)
  }, [lade])

  const schliesse = useCallback(() => {
    setOffen(null)
    setEntwurf(LEER)
    setFormFehler(null)
  }, [])

  const oeffne = useCallback((m: Mahlzeit | null) => {
    setFormFehler(null)
    if (m === null) {
      setOffen('neu')
      setEntwurf(LEER)
      return
    }
    setOffen(m.id)
    setEntwurf({ name: m.name, kcal: String(m.kcal), protein: m.protein === null ? '' : String(m.protein) })
  }, [])

  if (!speicher) return null
  // Without the table there is nothing to save. In its own tab an empty panel
  // would look broken, so say why instead of offering a button that never saves.
  if (fehlt) {
    return (
      <section aria-label="essen" className="karte px-3.5 py-3">
        <p className="text-pretty text-[12px] leading-snug text-kreide-52">
          essen ist in dieser umgebung noch nicht angelegt.
        </p>
      </section>
    )
  }

  const mahlzeiten = stand.art === 'bereit' ? stand.mahlzeiten : []
  const liste = mahlzeitenAm(mahlzeiten, heute)
  const summe = summeAm(mahlzeiten, heute)
  const schnitt = schnittVorHeute(mahlzeiten, heute)

  const speichere = async () => {
    if (speichert || offen === null) return
    const kcal = liesZahl(entwurf.kcal)
    if (kcal === null) {
      setFormFehler({ text: 'die kalorien fehlen, als zahl.', feld: 'kcal' })
      return
    }
    const proteinText = entwurf.protein.trim()
    const protein = proteinText === '' ? null : liesZahl(proteinText)
    if (proteinText !== '' && protein === null) {
      setFormFehler({ text: 'protein in gramm, als zahl, oder leer lassen.', feld: 'protein' })
      return
    }
    const urteil = pruefeEntwurf({ name: entwurf.name, kcal, protein })
    if (!urteil.ok) {
      setFormFehler({ text: urteil.grund, feld: urteil.feld })
      return
    }
    setSpeichert(true)
    setFormFehler(null)
    try {
      if (offen === 'neu') {
        const neu = neueMahlzeit(neueEinheitId(), heute, urteil.entwurf, 'getippt')
        await speicher.legeAn(neu)
        setStand((vorher) => ({ art: 'bereit', mahlzeiten: [...(vorher.art === 'bereit' ? vorher.mahlzeiten : []), neu] }))
      } else {
        const alt = mahlzeiten.find((m) => m.id === offen)
        if (!alt) throw new MahlzeitenFehler('diesen eintrag gibt es nicht mehr.')
        const neu = { ...alt, ...urteil.entwurf }
        await speicher.aendere(neu)
        setStand((vorher) =>
          vorher.art === 'bereit'
            ? { art: 'bereit', mahlzeiten: vorher.mahlzeiten.map((m) => (m.id === neu.id ? neu : m)) }
            : vorher
        )
      }
      schliesse()
    } catch (ursache) {
      setFormFehler({ text: fehlertext(ursache), feld: null })
    } finally {
      setSpeichert(false)
    }
  }

  const loesche = async (id: string) => {
    if (speichert) return
    setSpeichert(true)
    setFormFehler(null)
    try {
      await speicher.loesche(id)
      setStand((vorher) =>
        vorher.art === 'bereit' ? { art: 'bereit', mahlzeiten: vorher.mahlzeiten.filter((m) => m.id !== id) } : vorher
      )
      schliesse()
    } catch (ursache) {
      setFormFehler({ text: fehlertext(ursache), feld: null })
    } finally {
      setSpeichert(false)
    }
  }

  const formular = (neu: boolean, id?: string) => (
    <Formular
      neu={neu}
      entwurf={entwurf}
      fehler={formFehler}
      speichert={speichert}
      onAendern={(feld, wert) => {
        setFormFehler(null)
        setEntwurf((vorher) => ({ ...vorher, [feld]: wert }))
      }}
      onSpeichern={() => void speichere()}
      onAbbrechen={schliesse}
      onLoeschen={id ? () => void loesche(id) : undefined}
    />
  )

  const protein =
    summe.mitProtein > 0
      ? `${summe.mitProtein < summe.anzahl ? 'mind. ' : ''}${summe.protein} g protein`
      : null
  const schnittText = schnitt
    ? `ø ${formatKcal(schnitt.kcal)} kcal an ${schnitt.tage} von 7 tagen davor`
    : null
  const kopfZeile = [protein, schnittText].filter(Boolean).join(' · ')

  return (
    <section aria-label="essen" className="karte overflow-hidden">
      {/* kopf wie bei gewicht und den feldern: zeichen, wort, darunter die
          nebenzahlen, rechts die summe des tages */}
      <div className="flex items-center gap-2.5 px-3.5 py-3 min-[360px]:gap-3">
        <span aria-hidden="true" className="feld-badge" data-aktiv={summe.anzahl > 0} style={AKZENT}>
          <Schale />
        </span>
        <div className="min-w-0 flex-1">
          <span
            className="display block truncate text-[20px] font-semibold lowercase leading-tight"
            style={{ color: summe.anzahl > 0 ? 'var(--kreide)' : 'var(--kreide-60)' }}
          >
            essen
          </span>
          {kopfZeile && (
            <span className="mt-0.5 block text-pretty text-[11px] leading-snug text-kreide-52">{kopfZeile}</span>
          )}
        </div>
        <p className="flex shrink-0 items-baseline gap-1.5">
          <span className="tnum text-[22px] font-bold leading-none text-kreide">
            {stand.art === 'bereit' && summe.anzahl > 0 ? formatKcal(summe.kcal) : '–'}
          </span>
          <span className="text-[12px] text-kreide-52">kcal heute</span>
        </p>
      </div>

      {stand.art === 'fehler' && (
        <p role="alert" className="px-3.5 pb-2 text-[11px] font-semibold leading-snug text-kreide">
          {stand.text}
        </p>
      )}

      {liste.length > 0 && (
        <ul className="border-t border-linie/70">
          {liste.map((m) => (
            <li key={m.id} className="border-b border-linie/70 last:border-b-0">
              {offen === m.id ? (
                formular(false, m.id)
              ) : (
                <button
                  type="button"
                  onClick={() => oeffne(m)}
                  aria-label={`${m.name}, ${formatKcal(m.kcal)} kilokalorien${m.quelle === 'extern' ? ', externe KI' : ''}, ändern`}
                  className="flex min-h-11 w-full items-center gap-3 px-3.5 text-left transition-colors duration-150 hover:bg-flaeche-hoch/60"
                >
                  <span className="tnum w-[2.6rem] shrink-0 text-[12px] text-kreide-52">{uhrzeit(m) ?? ''}</span>
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="min-w-0 truncate text-[14px] text-kreide">{m.name}</span>
                    {m.quelle === 'extern' && (
                      // Distinguish externally imported AI estimates from ENI and manual entries.
                      <span className="shrink-0 rounded-[6px] border border-linie-hell bg-flaeche-hoch px-1.5 py-0.5 text-[10px] font-medium leading-none text-kreide-60">
                        externe KI
                      </span>
                    )}
                  </span>
                  <span className="tnum shrink-0 text-[14px] font-semibold text-kreide">{formatKcal(m.kcal)}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {stand.art === 'bereit' && liste.length === 0 && offen !== 'neu' && (
        <p className="px-3.5 pb-3 text-pretty text-[12px] leading-snug text-kreide-52">
          {onEni
            ? 'noch nichts heute. schick ENI ein foto von deinem essen, ENI schätzt die kalorien und schlägt den eintrag vor.'
            : 'noch nichts heute.'}
        </p>
      )}

      {offen === 'neu' && formular(true)}

      {/* leiste wie unter den karten darüber: die wege zum eintragen */}
      {offen === null && (
        <div className="flex min-h-11 items-center justify-end gap-1 border-t border-linie/70 bg-grund/35 px-3 py-1">
          {onEni && (
            <button type="button" onClick={onEni} className="chip-aktion text-[12px]">
              <span>foto an ENI</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => oeffne(null)}
            disabled={stand.art === 'laden'}
            // „eintragen“ steht auf dieser seite mehrfach; vorgelesen wird
            // deshalb, was eingetragen wird
            aria-label={onEni ? 'essen von hand eintragen' : 'essen eintragen'}
            className="chip-aktion text-[12px] font-semibold text-kreide"
          >
            <span>{onEni ? 'von hand' : 'eintragen'}</span>
          </button>
        </div>
      )}
    </section>
  )
})

function Formular({
  neu,
  entwurf,
  fehler,
  speichert,
  onAendern,
  onSpeichern,
  onAbbrechen,
  onLoeschen,
}: {
  neu: boolean
  entwurf: Entwurf
  fehler: FormFehler | null
  speichert: boolean
  onAendern: (feld: EntwurfFeld, wert: string) => void
  onSpeichern: () => void
  onAbbrechen: () => void
  onLoeschen?: () => void
}) {
  const fehlerId = useId()
  // nur das feld, das falsch ist, gilt als ungueltig und verweist auf den satz
  const markiert = (feld: EntwurfFeld) =>
    fehler?.feld === feld ? { 'aria-invalid': true, 'aria-describedby': fehlerId } : {}
  const absenden = (e: FormEvent) => {
    e.preventDefault()
    onSpeichern()
  }
  // 16px: darunter zoomt safari beim fokus hinein und nicht zurueck
  const feld =
    'min-h-11 w-full rounded-[10px] border border-kontroll-rand bg-grund px-2.5 text-[16px] text-kreide outline-none focus:border-kreide-60'
  const beschriftung = 'text-[10px] font-bold uppercase tracking-[0.18em] text-kreide-52'
  return (
    <form
      onSubmit={absenden}
      aria-label={neu ? 'mahlzeit eintragen' : 'mahlzeit ändern'}
      className="flex flex-col gap-2 border-t border-linie/70 bg-grund/35 px-3.5 py-3"
    >
      <label className="flex flex-col gap-1">
        <span className={beschriftung}>was</span>
        <input
          type="text"
          value={entwurf.name}
          maxLength={NAME_MAX}
          autoFocus={neu}
          autoComplete="off"
          enterKeyHint="next"
          placeholder="z. b. haferflocken mit banane"
          onChange={(e) => onAendern('name', e.currentTarget.value)}
          {...markiert('name')}
          className={feld}
        />
      </label>
      <div className="flex gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-1">
          <span className={beschriftung}>kcal</span>
          <input
            type="text"
            inputMode="numeric"
            value={entwurf.kcal}
            autoComplete="off"
            enterKeyHint="next"
            onChange={(e) => onAendern('kcal', e.currentTarget.value)}
            {...markiert('kcal')}
            className={`tnum ${feld}`}
          />
        </label>
        <label className="flex min-w-0 flex-1 flex-col gap-1">
          <span className={beschriftung}>protein g</span>
          <input
            type="text"
            inputMode="numeric"
            value={entwurf.protein}
            autoComplete="off"
            enterKeyHint="done"
            placeholder="optional"
            onChange={(e) => onAendern('protein', e.currentTarget.value)}
            {...markiert('protein')}
            className={`tnum ${feld}`}
          />
        </label>
      </div>
      {fehler && (
        <p id={fehlerId} role="alert" className="text-pretty text-[11px] font-semibold leading-snug text-kreide">
          {fehler.text}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={speichert}
          className="min-h-11 rounded-[10px] bg-kreide px-4 text-[13px] font-semibold text-grund transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {speichert ? '…' : neu ? 'eintragen' : 'speichern'}
        </button>
        <button type="button" onClick={onAbbrechen} className="min-h-11 px-2 text-[13px] text-kreide-60">
          abbrechen
        </button>
        {onLoeschen && (
          <button
            type="button"
            onClick={onLoeschen}
            disabled={speichert}
            className="ml-auto min-h-11 px-2 text-[13px] text-kreide-60 underline decoration-linie-hell underline-offset-4 disabled:opacity-50"
          >
            löschen
          </button>
        )}
      </div>
    </form>
  )
}
