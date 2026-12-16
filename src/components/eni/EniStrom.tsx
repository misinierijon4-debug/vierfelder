import React, { useEffect, useId, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { EASE } from '../../lib/motion'
import {
  IconCheck,
  IconCopy,
  IconFileText,
  IconPencil,
  IconPlus,
  IconSpeakerHigh,
  IconStop,
} from './EniSymbole'
import { user as userDef } from '../../lib/types'
import type { UserId } from '../../lib/types'
import { toKey } from '../../lib/dates'
import { eniBegruessung } from '../../lib/eni'
import { lesbareGroesse } from '../../lib/eniAnhang'
import type { EniAnhang } from '../../lib/eniAnhang'
import { abstandText, datumKurz } from '../../lib/klausuren'
import type { DuellKontext, EniZeile } from '../../lib/eniSpeicher'
import { EniDiagramm } from './EniDiagramm'
import { EniAktionKarte } from './EniAktionKarte'
import type { EniAktion } from '../../lib/eniAktion'
import { ABGESETZT_AUF, ABGESETZT_ZU, formelZuMathml, zerlegeInline, type MathKnoten } from '../../lib/eniFormel'
import { EniMarke } from './EniMarke'
import { AufgabenKarte, AufgabenLeiste, ErgebnisMarke, SchulKasten } from './EniSchule'
import {
  istSchulzeile,
  leistenNamen,
  ohneSchulzeichen,
  teileSchulbloecke,
  type KastenSorte,
  type SchulTeil,
  type Urteil,
} from '../../lib/eniSchule'

const TAGESDATUM = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long' })
const UHRZEIT = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' })

// eine Beschreibung des Duells, keine zweite: sie steht beim Speicher, der sie
// fuellt, und wird hier nur weitergereicht.
export type { DuellKontext }

/** abwaertskompatible standard-auftakte */
export const AUFTAKTE = [
  'wie stehe ich gegen koray',
  'ich habe diese woche nichts gemacht',
  'was soll ich heute essen',
]

/** versatz von wort zu wort, wenn eine antwort aufklappt */
const WORT_VERSATZ_MS = 14
const AUSKLAPP_MAX_MS = 500

type Props = {
  teilAntwort?: string
  onMerken?: (zeile: EniZeile, art: 'profil' | 'aufgabe') => void
  zeilen: EniZeile[]
  me: UserId
  prueft: boolean
  frisch?: string | null
  bildAdressen?: Map<string, string>
  spricht?: string | null
  onVorlesen?: (zeile: EniZeile) => void
  onBearbeiten?: (zeile: EniZeile, text: string) => void
  onAuftakt: (text: string) => void
  duellStand?: DuellKontext | null
  /** steht etwas im eingabefeld? dann treten die auftakte ab */
  feldBelegt?: boolean
  aktionenGesperrt?: boolean
  /** woran ENI gerade ist, solange kein textstueck da ist */
  wartetext?: string
  /**
   * fuehrt einen bestaetigten vorschlag aus einem ```aktion-block aus. ohne
   * ihn steht der vorschlag nur als text da, ohne knopf.
   */
  onAktion?: (aktion: EniAktion, id: string) => Promise<void>
}

export function EniStrom({
  teilAntwort,
  onMerken,
  zeilen,
  me,
  prueft,
  frisch,
  bildAdressen,
  spricht,
  onVorlesen,
  onBearbeiten,
  onAuftakt,
  duellStand,
  feldBelegt = false,
  aktionenGesperrt = false,
  wartetext,
  onAktion,
}: Props) {
  /**
   * Welche zeile gerade ihre notizknoepfe zeigt, und zwar genau eine.
   *
   * Vorher standen „Fuer spaeter merken" und „Als naechsten Schritt uebernehmen"
   * unter jeder einzelnen zeile, also auch unter jeder eigenen frage. Bei
   * zwanzig zeilen sind das vierzig angebote, die niemand angenommen hat: der
   * verlauf las sich wie ein formular. Der weg dorthin bleibt einen tipp weit
   * entfernt — der kleine knopf in der kopfzeile —, nur steht die frage nicht
   * mehr ungefragt da.
   */
  const [notizFuer, setNotizFuer] = useState<string | null>(null)
  const [kopiert, setKopiert] = useState<string | null>(null)
  const kopierTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (kopierTimer.current) clearTimeout(kopierTimer.current)
  }, [])

  const kopiere = async (zeile: EniZeile) => {
    if (!(await kopiereText(ohneSchulzeichen(zeile.text)))) return
    setKopiert(zeile.id)
    if (kopierTimer.current) clearTimeout(kopierTimer.current)
    kopierTimer.current = setTimeout(() => setKopiert(null), 1_600)
  }

  if (zeilen.length === 0 && !prueft) {
    return (
      <EniLeer me={me} duellStand={duellStand} onAuftakt={onAuftakt} feldBelegt={feldBelegt} />
    )
  }

  let letzterTag = ''

  return (
    <ol aria-label="dialog mit ENI" aria-live="polite" className="pb-2 pt-2">
      {zeilen.map((zeile) => {
        const tag = toKey(new Date(zeile.erstellt))
        const neuerTag = tag !== letzterTag
        letzterTag = tag
        return (
          <li key={zeile.id}>
            {neuerTag && <Tagestrenner iso={zeile.erstellt} />}
            {zeile.rolle === 'eni' ? (
              <EniWort
                text={zeile.text}
                nachrichtId={zeile.id}
                erstellt={zeile.erstellt}
                onAktion={onAktion}
                frisch={zeile.id === frisch}
                spricht={spricht === zeile.id}
                onVorlesen={onVorlesen && (() => onVorlesen(zeile))}
                notizOffen={notizFuer === zeile.id}
                onNotiz={onMerken && (() => setNotizFuer((offen) => (offen === zeile.id ? null : zeile.id)))}
                kopiert={kopiert === zeile.id}
                onKopieren={() => { void kopiere(zeile) }}
              />
            ) : (
              <MenschWort
                text={zeile.text}
                me={me}
                zeit={zeile.erstellt}
                anhaenge={zeile.anhaenge}
                bildAdressen={bildAdressen}
                notizOffen={notizFuer === zeile.id}
                onNotiz={onMerken && (() => setNotizFuer((offen) => (offen === zeile.id ? null : zeile.id)))}
                kopiert={kopiert === zeile.id}
                onKopieren={zeile.text !== '' ? () => { void kopiere(zeile) } : undefined}
                onBearbeiten={onBearbeiten ? (text) => onBearbeiten(zeile, text) : undefined}
                aktionenGesperrt={aktionenGesperrt}
              />
            )}
            {onMerken && notizFuer === zeile.id && (
              <Notizknoepfe
                nurProfil={zeile.rolle !== 'eni'}
                onWahl={(art) => {
                  setNotizFuer(null)
                  onMerken(zeile, art)
                }}
              />
            )}
          </li>
        )
      })}
      {prueft && teilAntwort && (
        <li aria-busy="true">
          <EniWort text={teilAntwort} frisch={false} spricht={false} linksAktiv={false} />
          <div className="mt-2 flex items-center gap-2">
            <span className="relative flex size-1.5">
              {/* der Puls bleibt aus, wo Bewegung abbestellt ist */}
              <span className="absolute inline-flex h-full w-full rounded-full bg-kreide opacity-75 motion-safe:animate-ping" />
              <span className="relative inline-flex size-1.5 rounded-full bg-kreide" />
            </span>
            <p className="text-[11px] font-medium text-kreide-60">Antwort entsteht …</p>
          </div>
        </li>
      )}
      {prueft && !teilAntwort && (
        <li>
          <EniTakt text={wartetext} />
        </li>
      )}
    </ol>
  )
}

function Tagestrenner({ iso }: { iso: string }) {
  const wann = new Date(iso)
  const heute = toKey(new Date())
  const tag = toKey(wann)
  const gestern = toKey(new Date(Date.now() - 86_400_000))
  const label = tag === heute ? 'heute' : tag === gestern ? 'gestern' : TAGESDATUM.format(wann)

  return (
    <div className="flex items-center gap-3 pt-6 pb-2">
      <span aria-hidden="true" className="h-px flex-1 bg-linie" />
      <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-kreide-52">
        {label}
      </span>
      <span aria-hidden="true" className="h-px flex-1 bg-linie" />
    </div>
  )
}

/** ENIs worte: ruhige leseschrift fuer laengere texte, display fuer kurze urteile */
function EniWort({
  text,
  nachrichtId,
  erstellt,
  onAktion,
  frisch,
  spricht,
  linksAktiv = true,
  onVorlesen,
  notizOffen,
  onNotiz,
  kopiert,
  onKopieren,
}: {
  text: string
  /** nur gespeicherte antworten haben eine id; erst dann gibt es einen knopf fuer vorschlaege */
  nachrichtId?: string
  erstellt?: string
  onAktion?: (aktion: EniAktion, id: string) => Promise<void>
  frisch: boolean
  spricht: boolean
  /** nur gespeicherte Antworten: dort hat der Server die Links gegen die Quellen geprueft */
  linksAktiv?: boolean
  onVorlesen?: () => void
  notizOffen?: boolean
  onNotiz?: () => void
  kopiert?: boolean
  onKopieren?: () => void
}) {
  return (
    <div className="pt-5">
      <div className="flex items-center gap-2">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-kreide-52">ENI</p>
        {onVorlesen && (
          <button
            type="button"
            onClick={onVorlesen}
            aria-label={spricht ? 'vorlesen anhalten' : 'vorlesen'}
            className="-my-2 -ml-1 flex size-11 items-center justify-center transition-colors"
            style={{ color: spricht ? 'var(--kreide)' : 'var(--kreide-52)' }}
          >
            {spricht ? (
              <IconStop size={13} />
            ) : (
              <IconSpeakerHigh size={14} />
            )}
          </button>
        )}
        {onNotiz && <NotizKnopf offen={notizOffen === true} onKlick={onNotiz} />}
      </div>

      <div className="mt-2 text-kreide">
        <StrukturierterText
          text={text}
          frisch={frisch}
          linksAktiv={linksAktiv}
          aktion={nachrichtId && erstellt && onAktion ? { nachrichtId, erstellt, ausfuehren: onAktion } : undefined}
        />
      </div>
      {onKopieren && (
        <NachrichtenAktionen kopiert={kopiert === true} onKopieren={onKopieren} />
      )}
    </div>
  )
}

const UEBERSCHRIFT = /^(#{1,6})\s+(.+)$/
const TRENNER = /^(?:-{3,}|\*{3,}|_{3,})$/
const AUFZAEHLUNG = /^[\-•*]\s+/
const NUMMER = /^(\d{1,3})[.)]\s+/
const CODEBLOCK_START = /^ {0,3}```\s*([a-z0-9_-]*)\s*$/i
const CODEBLOCK_ENDE = /^ {0,3}```\s*$/
/** die trennzeile unter dem kopf einer markdown-tabelle: `| --- | :-: |` */
const TABELLEN_TRENNER = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)+\|?\s*$|^\s*\|\s*:?-+:?\s*\|\s*$/

type Ausrichtung = 'left' | 'center' | 'right'

type Block =
  | { art: 'ueberschrift'; stufe: number; text: string }
  | { art: 'trenner' }
  | { art: 'liste'; punkte: string[] }
  | { art: 'nummern'; beginn: number; punkte: string[] }
  | { art: 'absatz'; text: string }
  | { art: 'code'; sprache: string; text: string }
  | { art: 'diagramm'; text: string }
  | { art: 'formel'; text: string }
  | { art: 'aktion'; text: string }
  | { art: 'tabelle'; kopf: string[]; ausrichtung: Ausrichtung[]; zeilen: string[][] }
  // schulaufgaben, siehe src/lib/eniSchule.ts
  | { art: 'aufgabe'; nummer: string; titel: string; kinder: Block[] }
  | { art: 'kasten'; sorte: KastenSorte; kinder: Block[] }
  | { art: 'ergebnis'; urteil: Urteil; kinder: Block[] }

/**
 * Ein Kernsatz steht als Schlagzeile: gross, halbfett, in Displayschrift. Das
 * taugt nur fuer einen Satz oder zwei. Ein ganzer Absatz in Halbfett liest
 * sich nicht als Zusammenfassung, sondern als Textblock, in dem nichts mehr
 * hervorsticht, und ist ausgerechnet der inhaltsreichste Teil der Antwort.
 */
const KERNSATZ_MAX = 180

/**
 * Bis zu so vielen Zeichen Quelltext steht ein Ergebnis neben seinem Etikett:
 * „$x = 4$“ und „etwa $0{,}85\ \%$“ passen, ein Satz mit Begründung nicht.
 */
const ERGEBNIS_KURZ = 48

function istKernsatz(text: string): boolean {
  return text.trim().length < KERNSATZ_MAX
}

/** hat der text ueberhaupt struktur, oder ist er ein satz? */
function hatStruktur(text: string): boolean {
  return text.split('\n').some((roh) => {
    const zeile = roh.trim()
    return CODEBLOCK_START.test(roh) || UEBERSCHRIFT.test(zeile) || TRENNER.test(zeile) || AUFZAEHLUNG.test(zeile) || NUMMER.test(zeile) ||
      TABELLEN_TRENNER.test(zeile) || ABGESETZT_AUF.test(zeile) || istSchulzeile(zeile)
  })
}

/**
 * Antworttext in bloecke zerlegen.
 *
 * Absaetze trennen leerzeilen, innerhalb eines absatzes trennt die zeilenart:
 * eine ueberschrift beendet eine liste, eine liste beendet einen absatz. Die
 * modelle setzen selten leerzeilen zwischen ueberschrift und liste, und ohne
 * diese trennung stuende die ueberschrift als erster listenpunkt da.
 */
function teileTextInBloecke(text: string): Block[] {
  const bloecke: Block[] = []
  for (const absatz of text.split(/\n\s*\n/)) {
    let art: 'liste' | 'nummern' | 'absatz' | null = null
    let sammler: string[] = []
    let beginn = 1

    const schliesse = () => {
      if (art === 'liste') bloecke.push({ art: 'liste', punkte: sammler })
      else if (art === 'nummern') bloecke.push({ art: 'nummern', beginn, punkte: sammler })
      else if (art === 'absatz') bloecke.push({ art: 'absatz', text: sammler.join('\n') })
      art = null
      sammler = []
    }

    for (const roh of absatz.split('\n')) {
      const zeile = roh.trim()
      if (!zeile) continue

      const ueberschrift = UEBERSCHRIFT.exec(zeile)
      if (ueberschrift) {
        schliesse()
        bloecke.push({ art: 'ueberschrift', stufe: ueberschrift[1]!.length, text: ueberschrift[2]!.trim() })
        continue
      }
      if (TRENNER.test(zeile)) {
        schliesse()
        bloecke.push({ art: 'trenner' })
        continue
      }
      const nummer = NUMMER.exec(zeile)
      if (nummer) {
        if (art !== 'nummern') {
          schliesse()
          art = 'nummern'
          beginn = Number(nummer[1])
        }
        sammler.push(zeile.slice(nummer[0]!.length))
        continue
      }
      if (AUFZAEHLUNG.test(zeile)) {
        if (art !== 'liste') {
          schliesse()
          art = 'liste'
        }
        sammler.push(zeile.replace(AUFZAEHLUNG, ''))
        continue
      }
      if (art !== 'absatz') {
        schliesse()
        art = 'absatz'
      }
      sammler.push(roh)
    }
    schliesse()
  }
  return bloecke
}

/** die zellen einer tabellenzeile; `\|` bleibt ein zeichen in der zelle */
function tabellenZellen(zeile: string): string[] {
  let z = zeile.trim()
  if (z.startsWith('|')) z = z.slice(1)
  if (z.endsWith('|') && !z.endsWith('\\|')) z = z.slice(0, -1)
  return z.split(/(?<!\\)\|/).map((zelle) => zelle.trim().replace(/\\\|/g, '|'))
}

function istTabellenZeile(zeile: string): boolean {
  return zeile.includes('|') && zeile.trim().length > 1
}

/**
 * Fences zuerst abtrennen, damit JSON-Zeilen nicht als Markdown interpretiert
 * werden. Ein offener Diagramm-Block ist beim Streamen normal: Er geht schon
 * an den fehlertoleranten Renderer, der bis zu gueltigem JSON nichts zeigt.
 *
 * Auf derselben Ebene stehen abgesetzte Formeln (`$$…$$`, `\[…\]`) und
 * Tabellen. Eine noch offene Formel bleibt beim Streamen Text, bis ihr Ende
 * da ist; eine Tabelle braucht ihre Trennzeile, sonst ist sie keine.
 */
function teileFlach(text: string): Block[] {
  const bloecke: Block[] = []
  let textzeilen: string[] = []
  let fence: { sprache: string; zeilen: string[] } | null = null

  const schliesseText = () => {
    const textteil = textzeilen.join('\n')
    if (textteil.trim()) bloecke.push(...teileTextInBloecke(textteil))
    textzeilen = []
  }

  const schliesseFence = () => {
    if (!fence) return
    const inhalt = fence.zeilen.join('\n')
    bloecke.push(
      fence.sprache === 'diagramm'
        ? { art: 'diagramm', text: inhalt }
        : fence.sprache === 'aktion'
          ? { art: 'aktion', text: inhalt }
          : { art: 'code', sprache: fence.sprache, text: inhalt }
    )
    fence = null
  }

  const zeilen = text.split('\n')
  for (let i = 0; i < zeilen.length; i += 1) {
    const zeile = zeilen[i]!
    if (fence) {
      if (CODEBLOCK_ENDE.test(zeile)) schliesseFence()
      else fence.zeilen.push(zeile)
      continue
    }

    const start = CODEBLOCK_START.exec(zeile)
    if (start) {
      schliesseText()
      fence = { sprache: (start[1] || '').toLowerCase(), zeilen: [] }
      continue
    }

    const auf = ABGESETZT_AUF.exec(zeile)
    if (auf) {
      // das ende kann in derselben zeile stehen: $$x^2$$
      const nachAuf = zeile.slice(auf[0].length)
      let ende = -1
      let inhalt: string[] = []
      if (ABGESETZT_ZU.test(nachAuf) && nachAuf.trim().length > 2) {
        ende = i
        inhalt = [nachAuf.replace(ABGESETZT_ZU, '')]
      } else {
        for (let j = i + 1; j < zeilen.length; j += 1) {
          if (ABGESETZT_ZU.test(zeilen[j]!)) {
            ende = j
            inhalt = [nachAuf, ...zeilen.slice(i + 1, j), zeilen[j]!.replace(ABGESETZT_ZU, '')]
            break
          }
        }
      }
      if (ende >= 0) {
        schliesseText()
        bloecke.push({ art: 'formel', text: inhalt.join('\n').trim() })
        i = ende
        continue
      }
    }

    if (istTabellenZeile(zeile) && i + 1 < zeilen.length && TABELLEN_TRENNER.test(zeilen[i + 1]!)) {
      const kopf = tabellenZellen(zeile)
      const ausrichtung = tabellenZellen(zeilen[i + 1]!).map((zelle): Ausrichtung =>
        zelle.startsWith(':') && zelle.endsWith(':') ? 'center' : zelle.endsWith(':') ? 'right' : 'left'
      )
      const reihen: string[][] = []
      let j = i + 2
      while (j < zeilen.length && istTabellenZeile(zeilen[j]!)) {
        reihen.push(tabellenZellen(zeilen[j]!))
        j += 1
      }
      schliesseText()
      bloecke.push({ art: 'tabelle', kopf, ausrichtung, zeilen: reihen })
      i = j - 1
      continue
    }

    textzeilen.push(zeile)
  }

  schliesseFence()
  schliesseText()
  return bloecke
}

/**
 * Erst die Container der Schulaufgaben (Karte, Kasten, Ergebnis), darin und
 * dazwischen die flache Zerlegung. Ohne Container ist das Ergebnis dasselbe
 * wie vorher.
 */
function teileInBloecke(text: string): Block[] {
  const ausTeil = (teil: SchulTeil): Block[] => {
    if (teil.art === 'text') return teileFlach(teil.text)
    const kinder = teil.kinder.flatMap(ausTeil)
    const kopf = teil.kopf
    if (kopf.art === 'aufgabe') return [{ art: 'aufgabe', nummer: kopf.nummer, titel: kopf.titel, kinder }]
    if (kopf.art === 'ergebnis') return [{ art: 'ergebnis', urteil: kopf.urteil, kinder }]
    return [{ art: 'kasten', sorte: kopf.sorte, kinder }]
  }
  return teileSchulbloecke(text).flatMap(ausTeil)
}

/**
 * Ein MathML-Baum als React-Elemente. React legt alles unter `<math>` im
 * MathML-Namensraum an; der Browser setzt es mit seiner eigenen Mathematik.
 * Die `data-`-Merker des Uebersetzers bleiben draussen.
 */
function MathElement({ knoten }: { knoten: MathKnoten }): React.ReactElement {
  const attribute = Object.fromEntries(
    Object.entries(knoten.attribute ?? {}).filter(([name]) => !name.startsWith('data-'))
  )
  return React.createElement(
    knoten.tag,
    attribute,
    ...knoten.kinder.map((kind, i) => (typeof kind === 'string' ? kind : <MathElement key={i} knoten={kind} />))
  )
}

/** eine formel; was der uebersetzer nicht versteht, steht als quelltext da */
function Formel({ quelle, roh, abgesetzt = false }: { quelle: string; roh: string; abgesetzt?: boolean }) {
  const baum = formelZuMathml(quelle, abgesetzt)
  if (!baum) {
    return abgesetzt ? (
      <pre className="overflow-x-auto border border-linie bg-flaeche px-3 py-2 text-[12px] leading-relaxed text-kreide">
        <code>{roh}</code>
      </pre>
    ) : (
      <code className="text-[0.92em] text-kreide">{roh}</code>
    )
  }
  return <MathElement knoten={baum} />
}

/**
 * strukturiert antworten sinnvoll in ueberschriften, absaetze, aufzaehlungen
 * und fettdruck. frische antworten durchlaufen dieselbe struktur und
 * typografie wie gespeicherte chats, wobei woerter fuer das aufklappen
 * staffelbar sind.
 *
 * Nummerierte listen bekommen ihre zahlen: vorher fiel `1.` weg und jedes
 * element bekam denselben punkt. Bei einem trainingsplan oder einer anleitung
 * ist die reihenfolge aber die halbe aussage.
 */
function StrukturierterText({
  text,
  frisch = false,
  linksAktiv = true,
  aktion,
}: {
  text: string
  frisch?: boolean
  linksAktiv?: boolean
  /** wie vorschlaege aus ```aktion-bloecken ausgefuehrt werden; fehlt im laufenden strom */
  aktion?: { nachrichtId: string; erstellt: string; ausfuehren: (aktion: EniAktion, id: string) => Promise<void> }
}) {
  // vor dem fruehen ausstieg unten: hooks stehen immer in derselben reihenfolge
  const kennung = useId()
  const absaetze = text.split(/\n\s*\n/).map((a) => a.trim()).filter(Boolean)
  const istKurz = absaetze.length <= 1 && istKernsatz(text) && !hatStruktur(text)

  const woerterZahl = (text.match(/[^\s]+/g) || []).length
  const schritt = Math.min(WORT_VERSATZ_MS, AUSKLAPP_MAX_MS / Math.max(woerterZahl, 1))
  const counter = { current: 0 }
  const teile = (roh: string) => formatiereTextTeile(roh, counter, schritt, frisch, linksAktiv)

  if (istKurz) {
    return (
      <p className="display whitespace-pre-wrap text-pretty text-[16px] sm:text-[17px] font-semibold leading-[1.35] text-kreide">
        {teile(text)}
      </p>
    )
  }

  const bloecke = teileInBloecke(text)
  // die stelle jedes vorschlags in der nachricht, fuer seine feste id
  let aktionNr = 0

  // ab zwei aufgaben steht ueber der ersten eine leiste zum springen
  const nummern = bloecke.flatMap((block) => (block.art === 'aufgabe' ? [block.nummer] : []))
  const zielId = (pos: number) => `${kennung}-aufgabe-${pos}`
  const leiste =
    nummern.length >= 2 ? leistenNamen(nummern).map((name, pos) => ({ id: zielId(pos), name })) : null
  let aufgabeNr = 0

  // `oben`: der block steht direkt in der antwort, nicht in einer karte
  const zeichne = (block: Block, idx: number, oben: boolean): React.ReactNode => {
    if (block.art === 'aufgabe') {
      const pos = aufgabeNr++
      return (
        <React.Fragment key={idx}>
          {leiste && pos === 0 && <AufgabenLeiste eintraege={leiste} />}
          <AufgabenKarte id={zielId(pos)} nummer={block.nummer} titel={block.titel ? teile(block.titel) : null}>
            {block.kinder.map((kind, k) => zeichne(kind, k, false))}
          </AufgabenKarte>
        </React.Fragment>
      )
    }

    if (block.art === 'kasten') {
      return (
        <SchulKasten key={idx} sorte={block.sorte}>
          {block.kinder.map((kind, k) => zeichne(kind, k, false))}
        </SchulKasten>
      )
    }

    if (block.art === 'ergebnis') {
      const [einzig] = block.kinder
      const kurz = block.kinder.length === 1 && einzig?.art === 'absatz' && einzig.text.length <= ERGEBNIS_KURZ
      return (
        <ErgebnisMarke key={idx} urteil={block.urteil} kurz={kurz}>
          {block.kinder.map((kind, k) => zeichne(kind, k, false))}
        </ErgebnisMarke>
      )
    }

    if (block.art === 'aktion') {
      const nr = aktionNr++
      return aktion ? (
        <EniAktionKarte
          key={idx}
          quelle={block.text}
          nachrichtId={aktion.nachrichtId}
          nr={nr}
          erstellt={aktion.erstellt}
          ausfuehren={aktion.ausfuehren}
        />
      ) : (
        <p key={idx} className="text-[13px] leading-snug text-kreide-60">
          ENI bereitet einen vorschlag vor …
        </p>
      )
    }

    if (block.art === 'diagramm') {
      return <EniDiagramm key={idx} quelltext={block.text} />
    }

    if (block.art === 'code') {
      return (
        <pre key={idx} className="overflow-x-auto border border-linie bg-flaeche px-3 py-2 text-[12px] leading-relaxed text-kreide">
          <code data-sprache={block.sprache || undefined}>{block.text}</code>
        </pre>
      )
    }

    if (block.art === 'formel') {
      return (
        <div key={idx} className="eni-formel overflow-x-auto py-1 text-kreide">
          <Formel quelle={block.text} roh={`$$${block.text}$$`} abgesetzt />
        </div>
      )
    }

    if (block.art === 'tabelle') {
      return (
        <div key={idx} className="overflow-x-auto">
          <table className="w-full border-collapse text-[14px] leading-snug text-kreide">
            <thead>
              <tr>
                {block.kopf.map((zelle, sIdx) => (
                  <th
                    key={sIdx}
                    scope="col"
                    className="border-b border-linie-hell px-2 py-1.5 align-bottom font-semibold first:pl-0"
                    style={{ textAlign: block.ausrichtung[sIdx] ?? 'left' }}
                  >
                    {teile(zelle)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.zeilen.map((reihe, rIdx) => (
                <tr key={rIdx}>
                  {block.kopf.map((_, sIdx) => (
                    <td
                      key={sIdx}
                      className="tnum border-b border-linie px-2 py-1.5 align-top first:pl-0"
                      style={{ textAlign: block.ausrichtung[sIdx] ?? 'left' }}
                    >
                      {teile(reihe[sIdx] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    }

    if (block.art === 'trenner') {
      return <hr key={idx} className="my-4 border-0 border-t border-linie" />
    }

    if (block.art === 'ueberschrift') {
      const gross = block.stufe <= 2
      const inhalt = teile(block.text)
      return gross ? (
        <h3 key={idx} className="display mt-5 text-pretty text-[16px] sm:text-[17px] font-bold leading-[1.3] text-kreide first:mt-0">
          {inhalt}
        </h3>
      ) : (
        <h4 key={idx} className="display mt-4 text-pretty text-[15px] sm:text-[16px] font-bold leading-[1.3] text-kreide first:mt-0">
          {inhalt}
        </h4>
      )
    }

    if (block.art === 'nummern') {
      return (
        <ol key={idx} className="my-1 space-y-2 pl-1">
          {block.punkte.map((punkt, lIdx) => (
            <li key={lIdx} className="flex items-start gap-2 text-[15px] sm:text-[16px] leading-[1.65] text-kreide">
              <span className="tnum shrink-0 text-kreide-52" aria-hidden="true">
                {block.beginn + lIdx}.
              </span>
              <span>{teile(punkt)}</span>
            </li>
          ))}
        </ol>
      )
    }

    if (block.art === 'liste') {
      return (
        <ul key={idx} className="my-1 space-y-2 pl-1">
          {block.punkte.map((punkt, lIdx) => (
            <li key={lIdx} className="flex items-start gap-2 text-[15px] sm:text-[16px] leading-[1.65] text-kreide">
              <span className="mt-[0.65em] block size-1 shrink-0 rounded-full bg-kreide-52" aria-hidden="true" />
              <span>{teile(punkt)}</span>
            </li>
          ))}
        </ul>
      )
    }

    // nur ein kurzer erster satz steht als kernaussage, ein langer erster
    // absatz ist normaler text (siehe KERNSATZ_MAX); in einer karte nie
    if (oben && idx === 0 && istKernsatz(block.text)) {
      return (
        <p key={idx} className="display whitespace-pre-wrap text-pretty text-[16px] sm:text-[17px] font-semibold leading-[1.4] text-kreide">
          {teile(block.text)}
        </p>
      )
    }

    return (
      <p key={idx} className="font-body whitespace-pre-wrap text-pretty text-[15px] sm:text-[16px] leading-[1.65] text-kreide">
        {teile(block.text)}
      </p>
    )
  }

  return <div className="space-y-4">{bloecke.map((block, idx) => zeichne(block, idx, true))}</div>
}

/** eine formel im fliesstext, solange fettdruck und links gesucht werden: `\uE000<nr>\uE001` */
const FORMEL_PLATZHALTER = /\uE000(\d+)\uE001/

function formatiereTextTeile(
  text: string,
  counter: { current: number },
  schritt: number,
  frisch: boolean,
  linksAktiv: boolean
): React.ReactNode {
  // formeln zuerst: in `$a*b*c$` ist kein fettdruck gemeint. sie weichen
  // platzhaltern, damit `**beispiel mit $(a+b)^3$**` trotzdem ein fetter
  // abschnitt bleibt; die platzhalter werden danach wieder zu formeln
  const formeln: Array<{ quelle: string; roh: string }> = []
  const ohneFormeln = zerlegeInline(text)
    .map((stueck) => (stueck.art === 'text' ? stueck.text : `\uE000${formeln.push(stueck) - 1}\uE001`))
    .join('')
  // linkbeschriftungen klappen nicht wortweise auf, der rest schon
  const mitFormeln = (stueck: string, aufklappen = true) =>
    stueck.split(FORMEL_PLATZHALTER).map((teil, i) => {
      if (i % 2 === 0) return <React.Fragment key={i}>{aufklappen ? rendereWoerter(teil, counter, schritt, frisch) : teil}</React.Fragment>
      const formel = formeln[Number(teil)]!
      return <Formel key={i} quelle={formel.quelle} roh={formel.roh} />
    })
  const teile = ohneFormeln.split(/(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\*\*[^*]+\*\*)/g)
  return teile.map((teil, i) => {
    const link = teil.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/)
    if (link) {
      // Waehrend des Streams steht die Antwort noch nicht in der Datenbank, also
      // hat auch niemand die Adresse gegen die gefundenen Quellen gehalten. Bis
      // dahin bleibt nur die Beschriftung stehen, nie ein anklickbares Ziel.
      if (!linksAktiv) return <React.Fragment key={i}>{mitFormeln(link[1]!, false)}</React.Fragment>
      try {
        const url = new URL(link[2]!)
        if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) {
          return <a key={i} href={url.href} target="_blank" rel="noopener noreferrer"
            className="break-words underline underline-offset-2">{mitFormeln(link[1]!, false)}</a>
        }
      } catch { /* fehlerhafte Links als Text zeigen */ }
    }
    if (teil.startsWith('**') && teil.endsWith('**')) {
      const kern = teil.slice(2, -2)
      return (
        <strong key={i} className="font-bold text-kreide">
          {mitFormeln(kern)}
        </strong>
      )
    }
    return (
      <React.Fragment key={i}>
        {mitFormeln(teil)}
      </React.Fragment>
    )
  })
}

function rendereWoerter(
  text: string,
  counter: { current: number },
  schritt: number,
  frisch: boolean
): React.ReactNode {
  if (!frisch) return text

  const teile = text.split(/(\s+)/).filter((t) => t !== '')
  return teile.map((teil, i) => {
    if (/^\s+$/.test(teil)) {
      return teil
    }
    const nr = counter.current++
    return (
      <span
        key={i}
        className="eni-wort"
            style={{ animationDelay: `${Math.round(nr * schritt)}ms` }}
      >
        {teil}
      </span>
    )
  })
}

/**
 * Der kleine knopf, hinter dem die notizknoepfe stecken.
 *
 * Ein zeichen statt zweier saetze: er sitzt in der kopfzeile, die es ohnehin
 * gibt, und kostet deshalb keine zeile im verlauf. Was er oeffnet, steht dann
 * ausgeschrieben da — aber erst, wenn jemand danach gefragt hat.
 */
function NotizKnopf({ offen, onKlick }: { offen: boolean; onKlick: () => void }) {
  return (
    <button
      type="button"
      onClick={onKlick}
      aria-expanded={offen}
      aria-label={offen ? 'notieren schliessen' : 'diese zeile notieren'}
      className="-my-3 flex size-11 shrink-0 items-center justify-center self-center transition-colors"
      style={{ color: offen ? 'var(--kreide)' : 'var(--kreide-52)' }}
    >
      <IconPlus size={13} />
    </button>
  )
}

/** die beiden wege, eine zeile zu behalten. nur sichtbar, wenn danach gefragt wird. */
function Notizknoepfe({
  nurProfil,
  onWahl,
}: {
  nurProfil: boolean
  onWahl: (art: 'profil' | 'aufgabe') => void
}) {
  return (
    <div className="flex flex-wrap gap-3 pt-1">
      <button
        type="button"
        className="min-h-11 text-xs text-kreide-60 underline underline-offset-4"
        onClick={() => onWahl('profil')}
      >
        Für später merken
      </button>
      {!nurProfil && (
        <button
          type="button"
          className="min-h-11 text-xs text-kreide-60 underline underline-offset-4"
          onClick={() => onWahl('aufgabe')}
        >
          Als nächsten Schritt übernehmen
        </button>
      )}
    </div>
  )
}

/**
 * Kopiert auch in installierten iOS-PWAs, in denen die moderne Clipboard-API
 * gelegentlich nicht angeboten wird. Der unsichtbare Fallback bleibt nur für
 * den Augenblick des Kopierens im Dokument.
 */
async function kopiereText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
    const feld = document.createElement('textarea')
    feld.value = text
    feld.setAttribute('readonly', '')
    feld.style.position = 'fixed'
    feld.style.opacity = '0'
    document.body.appendChild(feld)
    feld.select()
    const gelungen = document.execCommand('copy')
    feld.remove()
    return gelungen
  } catch {
    return false
  }
}

function NachrichtenAktionen({
  kopiert,
  onKopieren,
  onBearbeiten,
  gesperrt = false,
}: {
  kopiert: boolean
  onKopieren?: () => void
  onBearbeiten?: () => void
  gesperrt?: boolean
}) {
  return (
    <div className="mt-0.5 flex min-h-11 items-center gap-0.5 text-kreide-52">
      {onKopieren && (
        <button
          type="button"
          onClick={onKopieren}
          aria-label={kopiert ? 'kopiert' : 'nachricht kopieren'}
          title={kopiert ? 'Kopiert' : 'Kopieren'}
          className="flex size-11 items-center justify-center transition-colors hover:text-kreide"
        >
          {kopiert ? <IconCheck size={15} /> : <IconCopy size={15} />}
        </button>
      )}
      {onBearbeiten && (
        <button
          type="button"
          onClick={onBearbeiten}
          disabled={gesperrt}
          aria-label="eigene nachricht bearbeiten"
          title="Bearbeiten"
          className="flex size-11 items-center justify-center transition-colors hover:text-kreide disabled:opacity-35"
        >
          <IconPencil size={15} />
        </button>
      )}
    </div>
  )
}

/** was du vorlegst, steht praesent und klar lesbar */
function MenschWort({
  text,
  me,
  zeit,
  anhaenge,
  bildAdressen,
  notizOffen,
  onNotiz,
  kopiert,
  onKopieren,
  onBearbeiten,
  aktionenGesperrt = false,
}: {
  text: string
  me: UserId
  zeit: string
  anhaenge?: EniAnhang[]
  bildAdressen?: Map<string, string>
  notizOffen?: boolean
  onNotiz?: () => void
  kopiert?: boolean
  onKopieren?: () => void
  onBearbeiten?: (text: string) => void
  aktionenGesperrt?: boolean
}) {
  const farbe = userDef(me).farbe
  const [bearbeitung, setBearbeitung] = useState<string | null>(null)

  const sendeBearbeitung = () => {
    const sauber = bearbeitung?.trim() ?? ''
    if (!onBearbeiten || sauber === '' || sauber === text || aktionenGesperrt) return
    setBearbeitung(null)
    onBearbeiten(sauber)
  }

  return (
    <div className="pt-5">
      <div
        className="rounded-[2px] border-l-2 bg-flaeche/30 pl-3.5 pr-3 py-2 transition-colors"
        style={{ borderColor: farbe }}
      >
        <p className="flex items-baseline gap-2">
          <span
            className="text-[11px] font-bold uppercase tracking-wider"
            style={{ color: farbe }}
          >
            du
          </span>
          <span className="tnum text-[11px] text-kreide-52">
            {UHRZEIT.format(new Date(zeit))}
          </span>
          {onNotiz && <NotizKnopf offen={notizOffen === true} onKlick={onNotiz} />}
        </p>
        {bearbeitung !== null ? (
          <form
            className="mt-2"
            onSubmit={(event) => {
              event.preventDefault()
              sendeBearbeitung()
            }}
          >
            <label htmlFor={`eni-bearbeiten-${zeit}`} className="sr-only">
              eigene nachricht bearbeiten
            </label>
            <textarea
              id={`eni-bearbeiten-${zeit}`}
              autoFocus
              rows={Math.min(6, Math.max(2, bearbeitung.split('\n').length))}
              value={bearbeitung}
              onChange={(event) => setBearbeitung(event.target.value)}
              className="block min-h-20 w-full resize-y rounded-[2px] border border-linie bg-grund/60 px-3 py-2.5 text-[16px] leading-relaxed text-kreide focus:border-kreide focus:outline-none"
            />
            <div className="mt-1.5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBearbeitung(null)}
                className="min-h-11 px-3 text-xs font-semibold text-kreide-60 hover:text-kreide"
              >
                Abbrechen
              </button>
              <button
                type="submit"
                disabled={bearbeitung.trim() === '' || bearbeitung.trim() === text || aktionenGesperrt}
                className="min-h-11 rounded-[2px] bg-kreide px-3 text-xs font-bold text-grund disabled:opacity-40"
              >
                Neu absenden
              </button>
            </div>
          </form>
        ) : text !== '' && (
          <p className="mt-1.5 whitespace-pre-wrap text-pretty text-[15px] leading-relaxed text-kreide">
            {text}
          </p>
        )}
        {anhaenge && anhaenge.length > 0 && (
          <Anhaenge anhaenge={anhaenge} adressen={bildAdressen} />
        )}
      </div>
      {bearbeitung === null && (onKopieren || onBearbeiten) && (
        <NachrichtenAktionen
          kopiert={kopiert === true}
          onKopieren={onKopieren}
          onBearbeiten={onBearbeiten ? () => setBearbeitung(text) : undefined}
          gesperrt={aktionenGesperrt}
        />
      )}
    </div>
  )
}

function Anhaenge({
  anhaenge,
  adressen,
}: {
  anhaenge: EniAnhang[]
  adressen?: Map<string, string>
}) {
  return (
    <ul className="mt-2 flex flex-wrap gap-2">
      {anhaenge.map((anhang) => {
        const adresse = anhang.pfad ? adressen?.get(anhang.pfad) : undefined
        return (
          <li key={anhang.id}>
            {anhang.art === 'bild' ? (
              adresse ? (
                <a href={adresse} target="_blank" rel="noreferrer">
                  {/*
                    Feste kachel statt `max-h`/`max-w`: `loading="lazy"` ohne
                    reservierte masse liess das bild als 2x2 pixel im verlauf
                    stehen, bis man hinscrollte — der lader sah nie eine
                    flaeche, die sichtbar werden konnte.
                  */}
                  <img
                    src={adresse}
                    alt={anhang.name}
                    loading="lazy"
                    width={220}
                    height={160}
                    className="h-40 w-[220px] max-w-full rounded-[2px] border border-linie object-cover"
                  />
                </a>
              ) : (
                <span className="flex h-16 items-center rounded-[2px] border border-linie px-2.5 text-[11px] text-kreide-52">
                  bild nicht geladen
                </span>
              )
            ) : (
              <span className="flex h-16 max-w-[220px] items-center gap-2 rounded-[2px] border border-linie px-2.5">
                <IconFileText size={16} className="shrink-0 text-kreide-52" />
                <span className="min-w-0">
                  <span className="block truncate text-[12px] text-kreide">{anhang.name}</span>
                  <span className="tnum block text-[10px] text-kreide-52">
                    {lesbareGroesse(anhang.groesse)}
                  </span>
                </span>
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Der takt der wartezeit, und der einzige satz dazu.
 *
 * Vorher standen drei: "ENI prüft" als sr-only im takt, "denkt nach …"
 * sichtbar darunter und "Eni sucht im Web …" ueber dem eingabefeld — alle
 * gleichzeitig und in drei schreibweisen des namens. Jetzt reicht der
 * genauere text durch; ohne ihn bleibt der allgemeine stehen.
 */
export function EniTakt({ text = 'ENI denkt nach …' }: { text?: string }) {
  const reduced = useReducedMotion()
  const striche = [12, 20, 8, 26, 14, 22, 10, 28, 16, 20, 8, 24]

  return (
    <div role="status" className="pt-5 pb-1">
      <div className="flex items-end gap-[3px]" style={{ height: 38 }}>
        {striche.map((hoehe, index) => (
          <motion.span
            key={index}
            aria-hidden="true"
            className="block w-[2px] bg-kreide"
            style={{ height: hoehe, originY: 1 }}
            initial={{ scaleY: 0.3 }}
            animate={reduced ? { scaleY: 0.65 } : { scaleY: [0.3, 1, 0.3] }}
            transition={
              reduced
                ? { duration: 0 }
                : { duration: 0.8, repeat: Infinity, delay: index * 0.05, ease: 'easeInOut' }
            }
          />
        ))}
      </div>
      <motion.p
        initial={reduced ? undefined : { opacity: 0.5 }}
        animate={reduced ? undefined : { opacity: [0.5, 0.9, 0.5] }}
        transition={reduced ? undefined : { duration: 2, repeat: Infinity, ease: 'easeInOut' }}
        className="mt-2 text-[11px] tracking-wide text-kreide-52"
      >
        {text}
      </motion.p>
    </div>
  )
}

/**
 * Der Gesprächseinstieg liest sich wie die Anzeigetafel, nicht wie ein
 * Chatbot-Startbildschirm: Haarlinien statt Karten, Kleinschreibung in der
 * Bedienung, die Zahlen tabellarisch und in den Personenfarben.
 *
 * Die vier Vorschläge waren Kacheln mit Icons — genau das Muster, das jede
 * KI-App benutzt, und das einzige Element der App mit einem Icon je Eintrag.
 * Als Zeilenliste sind sie dieselbe Form wie `Bereichszeile` im Tracker: man
 * tippt eine Zeile an, und etwas passiert.
 */
function EniLeer({
  me,
  duellStand,
  onAuftakt,
  feldBelegt,
}: {
  me: UserId
  duellStand?: DuellKontext | null
  onAuftakt: (text: string) => void
  feldBelegt: boolean
}) {
  const reduziert = useReducedMotion() ?? false
  /*
    Welchen auftakt man genommen hat. Er geht als letzter — die drei anderen
    raeumen zuerst das feld, dann folgt der gewaehlte. Das liest sich als
    „dieser hier ist es geworden" statt als „alle vier sind weg".
  */
  const [genommen, setGenommen] = useState<string | null>(null)
  useEffect(() => {
    if (!feldBelegt) setGenommen(null)
  }, [feldBelegt])
  const { gruss, gegner } = eniBegruessung(me)
  const ichFarbe = userDef(me).farbe
  const gegnerDef = userDef(me === 'koray' ? 'erijon' : 'koray')
  const gegnerKlein = gegner.toLowerCase()

  const aufholen = duellStand
    ? duellStand.diff > 0
      ? { titel: 'vorsprung ausbauen', prompt: `wie baue ich meinen vorsprung gegen ${gegnerKlein} weiter aus` }
      : duellStand.diff === 0
        ? { titel: 'führung übernehmen', prompt: `wie übernehme ich heute die führung gegen ${gegnerKlein}` }
        : { titel: 'heute aufholen', prompt: `wie hole ich heute gegen ${gegnerKlein} am besten auf` }
    : { titel: 'führung übernehmen', prompt: `wie übernehme ich heute die führung gegen ${gegnerKlein}` }

  // steht eine klausur an, ist der lernplan der erste einstieg: ENI kennt den
  // termin aus der LAGE und plant von dort rückwärts
  const klausur = duellStand?.klausur ?? null
  const lernplan = klausur
    ? [{
        id: 'lernplan',
        titel: `lernplan für ${klausur.fach} · ${abstandText(klausur.tage)}`,
        prompt: `mach mir einen lernplan für meine ${klausur.abitur ? 'abiprüfung' : 'klausur'} in ${klausur.fach} am ${datumKurz(klausur.datum)}`,
      }]
    : []

  const vorschlaege = [
    ...lernplan,
    { id: 'duell', titel: `wie stehe ich gegen ${gegnerKlein}`, prompt: `wie stehe ich gegen ${gegnerKlein}` },
    { id: 'aufholen', titel: aufholen.titel, prompt: aufholen.prompt },
    { id: 'abend', titel: 'abend planen', prompt: 'hilf mir den abend planen: schlaf, essen und regeneration' },
    { id: 'ernaehrung', titel: 'was soll ich heute essen', prompt: 'was soll ich heute essen' },
    // startet ENIs abfragemodus; ohne fach schlaegt ENI eins mit schwaecheren noten vor
    { id: 'abfrage', titel: 'frag mich ab', prompt: 'frag mich ab' },
  ]

  return (
    <div className="flex flex-1 flex-col justify-start pt-8 pb-6">
      <div className="flex items-start gap-4">
        <EniMarke groesse={44} grund="var(--grund)" />
        <div className="min-w-0 flex-1">
          {/* ENI spricht in ganzen Sätzen, deshalb bleibt sein Gruß groß. */}
          <h2 className="display text-[20px] font-bold leading-tight tracking-tight text-kreide">
            {gruss}
          </h2>
          <p className="mt-1 text-[13px] leading-snug text-kreide-60">
            Schiedsrichter und Begleiter im Zweikampf gegen {gegner}.
          </p>
        </div>
      </div>

      {/*
        Der Stand stand in einem Kasten mit eigener Flaeche und eigener
        Ueberschrift. Er ist aber dieselbe Zahl wie im Kopf der Anzeigetafel
        und traegt hier dieselbe Form: eine Zeile zwischen zwei Haarlinien.
      */}
      <div className="mt-6 divide-y divide-linie border-y border-linie">
        {duellStand && (
          <div className="py-2.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[11px] text-kreide-52">diese woche</span>
              <span className="flex items-baseline gap-1.5">
                <span className="tnum text-[17px] font-bold leading-none" style={{ color: ichFarbe }}>
                  {duellStand.wocheIch}
                </span>
                <span className="text-[12px] leading-none text-kreide-52">:</span>
                <span className="tnum text-[17px] font-bold leading-none" style={{ color: gegnerDef.farbe }}>
                  {duellStand.wocheEr}
                </span>
                <span className="tnum pl-1.5 text-[12px] font-bold leading-none text-kreide">
                  {duellStand.diff > 0
                    ? `+${duellStand.diff}`
                    : duellStand.diff < 0
                      ? `−${Math.abs(duellStand.diff)}`
                      : '='}
                </span>
              </span>
            </div>
            {duellStand.statusText && (
              <p className="mt-1.5 truncate text-[11px] text-kreide-52">{duellStand.statusText}</p>
            )}
          </div>
        )}

        {/*
          Die auftakte treten ab, sobald etwas im feld steht. Sie sind ein
          angebot für den fall, dass einem nichts einfällt — ist die wahl
          getroffen, sind die übrigen nur noch zeilen, die im weg stehen.
          Wird das feld wieder leer, kommen sie zurück.
        */}
        <AnimatePresence initial={false}>
          {!feldBelegt &&
            vorschlaege.map((item) => (
              <motion.div
                key={item.id}
                initial={reduziert ? { opacity: 0 } : { opacity: 0, height: 0 }}
                animate={
                  reduziert
                    ? { opacity: 1, transition: { duration: 0.12 } }
                    : { opacity: 1, height: 'auto', transition: { duration: 0.22, ease: EASE } }
                }
                exit={
                  reduziert
                    ? { opacity: 0, transition: { duration: 0.1 } }
                    : {
                        opacity: 0,
                        height: 0,
                        transition: {
                          duration: 0.22,
                          ease: EASE,
                          // der genommene geht als letzter
                          delay: item.id === genommen ? 0.12 : 0,
                        },
                      }
                }
                style={{ overflow: 'hidden' }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setGenommen(item.id)
                    onAuftakt(item.prompt)
                  }}
                  className="group flex min-h-12 w-full items-center justify-between gap-3 py-2.5 text-left transition-colors"
                >
                  <span className="min-w-0 flex-1 truncate text-[15px] text-kreide transition-colors group-hover:text-kreide">
                    {item.titel}
                  </span>
                  <span
                    aria-hidden="true"
                    className="shrink-0 text-[13px] leading-none text-kreide-52 transition-colors group-hover:text-kreide"
                  >
                    ›
                  </span>
                </button>
              </motion.div>
            ))}
        </AnimatePresence>
      </div>
    </div>
  )
}
