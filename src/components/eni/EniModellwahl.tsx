import { useRef } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { IconCaretDown, IconSanduhr } from './EniSymbole'
import { useMenueDaneben } from './useMenueDaneben'
import { EniMenue } from './EniMenue'
import { ankerVon, huelleBewegung, zeileBewegung } from './menueBewegung'
import type { AnbieterInfo, Denkstufe } from '../../lib/eniAntwort'

/**
 * Der Name, wie er auf dem Knopf in der Werkzeugleiste steht, wenn kein Platz
 * fuer den ganzen ist: das letzte Wort mit einem Buchstaben. „deepseek 4.1
 * flash“ wird „flash“, „deepseek 4.1 unzensiert“ wird „unzensiert“ — genau
 * das Wort, in dem sich die Modelle unterscheiden. Im Menue steht immer der
 * ganze Name.
 */
export function kurzName(name: string): string {
  const woerter = name.trim().split(/\s+/)
  return [...woerter].reverse().find((wort) => /\p{L}/u.test(wort)) ?? name.trim()
}

/** was auf den rasten steht. `an` heisst dort „normal“: an ist max ja auch. */
const RASTE: Record<Denkstufe, string> = { aus: 'aus', an: 'normal', max: 'max' }

type Props = {
  anbieter: AnbieterInfo[]
  gewaehlt: string | null
  /** wie lange die gewählte gegenstelle erst nachdenken soll */
  denkstufe: Denkstufe
  offen: boolean
  /** gesperrt, solange ENI gerade antwortet: mitten im satz wechselt niemand */
  gesperrt?: boolean
  onUmschalten: () => void
  onSchliessen: () => void
  onWaehlen: (id: string) => void
  onDenken: (stufe: Denkstufe) => void
}

/**
 * Wer gerade für ENI spricht — und ob er sich dafür Zeit nimmt.
 *
 * Das Modell ist nicht ENI, es ist die Stimme, mit der er antwortet. Damit
 * gehört es dorthin, wo man ihn zum Reden bringt, und nicht in den Kopf, wo
 * sein Name steht. Oben steht, mit wem du redest; unten, womit er antwortet.
 *
 * Der Knopf sitzt in der Werkzeugleiste unter dem Text, rechts vor Senden,
 * wie in den Apps, die man kennt. Vorher hatte er eine eigene Zeile ueber dem
 * Feld, und die kostete auf dem Telefon mehr Gespraech, als die Wahl wert ist.
 * Drauf steht das Wort, in dem sich die Modelle unterscheiden („flash“), und
 * die Stellung: „· max“ auf dem Telefon, „· denkt max“ ab 30rem Leiste
 * (Container-Query), unter 19rem nur noch „max“ oder „denkt“. Ohne Denken
 * bleibt dort der kurze Name, damit der Knopf nicht leer ist. Der ganze Name
 * steht im Menue und in der Beschriftung fuer den Screenreader. Das Menue
 * haengt an der Leiste, nicht am Knopf: so geht es an ihrer rechten Kante
 * auf und bleibt auch bei 320 Pixeln im Bild.
 *
 * **Das Vordenken ist ein Regler, keine zweite Zeile.** Eine Zeit lang
 * stand `ling 3.0 flash (denkt)` als eigener Eintrag daneben, und bei einem
 * Modell ging das auch. Bei dreien wären es sechs Einträge für drei
 * Gesprächspartner: ein Menü, das mehr über den Modus redet als über die Wahl,
 * und auf dem Telefon eine Liste, die über den oberen Rand läuft. Jetzt stehen
 * die Modelle oben und die Stellung darunter, durch eine Haarlinie getrennt —
 * zwei Fragen, zwei Orte. Der Regler hat drei Rasten — aus, normal, max —,
 * weil „denk nach" für eine Gleichung reicht und für eine schwere Klausur-
 * aufgabe nicht. Max heißt: so lange, wie die Function lebt, bis zu zwei
 * Minuten. Kann ein Modell das nicht, stehen nur zwei Rasten da.
 *
 * **Unter den Namen steht nichts.** Eine Zeile je Modell, sonst nichts: das
 * Menü beantwortet die Frage „wer spricht", und drei Erklärzeilen darunter
 * haben sie lauter beantwortet als nötig. Was ein Modell kann und was es
 * kostet, steht in ENI-SCHLUESSEL.md — hier steht, was man wählt. Der einzige
 * Satz, der bleibt, gehört zum Umschalter: der sagt, was man eintauscht, und
 * das ist bei jedem Modell etwas anderes.
 *
 * **Eine Warnung ist die Ausnahme davon.** Sie erklärt nicht, was ein Modell
 * kann, sondern was mit einem schiefgeht — deepseek 4.1 unzensiert gibt die Systemanweisung
 * wörtlich aus. Das erfährt man sonst erst aus der Antwort, und dann ist es zu
 * spät. Sie steht nur, wo der Server sie setzt — und auch dann, wenn es gar
 * keine Liste gibt, weil nur dieser eine Schlüssel gesetzt ist.
 *
 * Was hier steht, kommt vom Server: genau die Schlüssel, die gesetzt sind, und
 * für jeden die Auskunft, ob er überhaupt vordenken kann. Der Browser kennt
 * weder Adresse noch Schlüssel, nur den Namen, eine id und ein Ja oder Nein.
 */
export function EniModellwahl({
  anbieter,
  gewaehlt,
  denkstufe,
  offen,
  gesperrt = false,
  onUmschalten,
  onSchliessen,
  onWaehlen,
  onDenken,
}: Props) {
  const huelleRef = useRef<HTMLDivElement>(null)
  useMenueDaneben(offen, huelleRef, onSchliessen)

  const reduziert = useReducedMotion() ?? false
  const huelle = huelleBewegung('unten-rechts', reduziert)
  const zeile = zeileBewegung(reduziert)

  if (anbieter.length === 0) return null

  const aktiv = anbieter.find((eintrag) => eintrag.id === gewaehlt) ?? anbieter[0]!

  /*
    Eine Wahl mit einer Möglichkeit ist keine Wahl: steht nur ein Anbieter da,
    bleibt die Liste weg. Der Umschalter kann trotzdem dastehen — bei einem
    einzigen Schlüssel ist die Stellung die einzige Frage, die noch offen ist.
  */
  const zeigeModelle = anbieter.length > 1
  const zeigeDenken = aktiv.denkbar
  /*
    Die Warnung haengt bisher an der Liste — und die Liste faellt bei einem
    einzigen Schluessel weg. Steht nur das Versuchsmodell da, ist der Hinweis aber am
    noetigsten: dann gibt es kein anderes Modell, auf das man ausweichen
    koennte. Sie steht deshalb auch allein.
  */
  const zeigeWarnung = aktiv.warnung !== ''
  if (!zeigeModelle && !zeigeDenken && !zeigeWarnung) return null

  /* die raste, die bei diesem modell wirklich gilt: die function rechnet genauso herunter */
  const stufe: Denkstufe = !aktiv.denkbar
    ? 'aus'
    : denkstufe === 'max' && !aktiv.maxbar
      ? 'an'
      : denkstufe
  const rasten: Denkstufe[] = aktiv.maxbar ? ['aus', 'an', 'max'] : ['aus', 'an']
  const denkHinweis =
    stufe === 'max' ? aktiv.maxHinweis : stufe === 'an' ? aktiv.denkHinweis : ''

  return (
    <div ref={huelleRef} className="min-w-0">
      <button
        type="button"
        onClick={onUmschalten}
        disabled={gesperrt}
        aria-haspopup="menu"
        aria-expanded={offen}
        aria-label={`modell wählen, gerade ${aktiv.name}${aktiv.warnung ? `, ${aktiv.warnung}` : ''}${stufe === 'max' ? ', denkt maximal vor' : stufe === 'an' ? ', denkt vor' : ''}`}
        className="eni-modellwahl flex min-w-11 max-w-full items-center justify-center gap-1 transition-opacity disabled:opacity-40"
      >
        <span className={`truncate ${stufe !== 'aus' ? '@max-[19rem]:hidden' : ''}`}>{kurzName(aktiv.name)}</span>
        {/*
          Dass gerade vorgedacht wird, gehört an dieselbe Zeile: sie ist die
          einzige Stelle, an der ohne Tippen steht, was mit deinem Satz
          passiert. Ein stiller Modus, der nur die Antwort verlangsamt, wäre
          genau die Sorte Geheimnis, die diese App sonst nicht hat.
        */}
        {stufe !== 'aus' && (
          <span className="shrink-0 whitespace-nowrap">
            <span className="@max-[19rem]:hidden">· </span>
            {stufe === 'max' && <span className="hidden @min-[30rem]:inline">denkt </span>}
            {stufe === 'max' ? 'max' : 'denkt'}
          </span>
        )}
        <IconCaretDown
          size={10}
          className="shrink-0 transition-transform"
          style={{ transform: offen ? 'rotate(180deg)' : 'none' }}
        />
      </button>

      <AnimatePresence>
        {offen && (
          /*
            Nach oben, nicht nach unten: unter der Eingabe ist der Rand des
            Bildschirms, und auf dem Telefon steht dort die Tastatur.
          */
          <EniMenue
            key="modell"
            role="menu"
            aria-label="modell"
            variants={huelle}
            initial="zu"
            animate="auf"
            exit="weg"
            style={{ transformOrigin: ankerVon('unten-rechts') }}
            className="eni-menue eni-modellmenue absolute bottom-full right-0 z-20 mb-2 w-[256px] max-w-[calc(100vw-2rem)] border border-linie-hell bg-flaeche py-1"
          >
            {zeigeModelle &&
              anbieter.map((eintrag) => {
                const dran = eintrag.id === aktiv.id
                return (
                  <motion.button
                    key={eintrag.id}
                    variants={zeile}
                    type="button"
                    role="menuitemradio"
                    aria-checked={dran}
                    onClick={() => onWaehlen(eintrag.id)}
                    /*
                      Eine Zeile, ein Name. `min-h-11` statt eines zweiten
                      Satzes: was die Zeile an Höhe verliert, bekommt sie als
                      Griff zurück — 44 Pixel sind die Daumenbreite, unter der
                      auf dem Telefon niemand trifft.
                    */
                    className="eni-menue-zeile flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-grund"
                  >
                    <span
                      aria-hidden="true"
                      className="flex w-3 shrink-0 justify-center text-[11px] leading-none"
                      style={{ color: dran ? 'var(--kreide)' : 'transparent', opacity: dran ? 1 : 0 }}
                    >
                      •
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className="block truncate text-[14px] font-medium leading-tight"
                        style={{ color: 'var(--kreide)' }}
                      >
                        {eintrag.name}
                      </span>
                      {eintrag.warnung !== '' && (
                        <span className="block pt-0.5 text-[10px] leading-tight text-kreide-52">
                          {eintrag.warnung}
                        </span>
                      )}
                    </span>
                  </motion.button>
                )
              })}

            {!zeigeModelle && zeigeWarnung && (
              /*
                Ohne Liste gehoert die Warnung trotzdem ins Menue. Kein
                `menuitem`: hier ist nichts zu waehlen. Und `aria-hidden`, weil
                die Beschriftung des Knopfes sie schon vorliest — zweimal
                dasselbe waere kein Gewinn.
              */
              <motion.p
                variants={zeile}
                aria-hidden="true"
                className="px-3 py-2 text-[10px] leading-tight text-kreide-52"
              >
                {aktiv.warnung}
              </motion.p>
            )}

            {(zeigeModelle || zeigeWarnung) && zeigeDenken && (
              /*
                Eine Haarlinie, kein Abstand: die Stellung ist keine vierte
                Stimme in derselben Liste, sondern die zweite Frage.
              */
              <motion.div
                variants={zeile}
                aria-hidden="true"
                className="my-1 border-t border-linie"
              />
            )}

            {zeigeDenken && (
              /*
                Eine Gruppe mit eigener Überschrift: die Rasten sind Radios wie
                die Modelle darüber, aber eine andere Frage. Ohne Gruppe läse
                ein Screenreader „normal" als fünftes Modell.
              */
              <motion.div
                variants={zeile}
                role="group"
                aria-label="erst nachdenken"
                className="px-3 pb-2 pt-2"
              >
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="flex w-3 shrink-0 justify-center"
                    style={{ color: stufe !== 'aus' ? 'var(--kreide)' : 'var(--kreide-52)' }}
                  >
                    <IconSanduhr size={12} />
                  </span>
                  <span
                    aria-hidden="true"
                    className="text-[14px] font-medium leading-tight"
                    style={{ color: 'var(--kreide)' }}
                  >
                    erst nachdenken
                  </span>
                </span>
                {/*
                  Dieselbe Form wie die Zeitfenster am Gewicht: eine Schiene,
                  die gewählte Raste hebt sich ab und ist unterstrichen, damit
                  es nicht nur an der Farbe hängt. Das Menü bleibt beim Tippen
                  offen — man soll sie einrasten sehen.
                */}
                <span
                  className="mt-2 grid gap-0.5 rounded-[10px] border border-linie bg-grund/75 p-0.5"
                  style={{ gridTemplateColumns: `repeat(${rasten.length}, minmax(0, 1fr))` }}
                >
                  {rasten.map((raste) => {
                    const dran = raste === stufe
                    return (
                      <button
                        key={raste}
                        type="button"
                        role="menuitemradio"
                        aria-checked={dran}
                        aria-label={`nachdenken: ${RASTE[raste]}`}
                        onClick={() => onDenken(raste)}
                        className={`flex min-h-11 items-center justify-center rounded-[10px] px-2 text-[13px] transition-colors duration-150 ${
                          dran
                            ? 'bg-flaeche-hoch font-bold underline decoration-2 underline-offset-4'
                            : 'hover:text-kreide'
                        }`}
                        style={{ color: dran ? 'var(--kreide)' : 'var(--kreide-52)' }}
                      >
                        {RASTE[raste]}
                      </button>
                    )
                  })}
                </span>
                {/*
                  Was es kostet, sagt der Anbieter selbst — bei DeepSeek ist
                  das Geld, sonst nur Zeit. Ein Satz für alle wäre bei einem
                  von dreien gelogen.
                */}
                {denkHinweis !== '' && (
                  <span className="block pt-1.5 text-[10px] leading-tight text-kreide-52">
                    {denkHinweis}
                  </span>
                )}
              </motion.div>
            )}
          </EniMenue>
        )}
      </AnimatePresence>
    </div>
  )
}
