import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { BILDSCHIRM, EASE } from '../../lib/motion'
import { IconArrowUp, IconCaretLeft, IconPlus } from './EniSymbole'
import { useEniWochenbeginn } from '../../lib/eniRoute'
import { oeffneEniWochenchat } from '../../lib/wochenEinladung'
import { chatTitel } from '../../lib/eniSpeicher'
import type { DuellKontext, EniChat, EniSpeicher, EniZeile } from '../../lib/eniSpeicher'
import {
  anbieterGemerkt,
  denkenGemerkt,
  EniModellFehler,
  merkeAnbieter,
  merkeDenken,
  modellAntwort,
  modellBereit,
  NACHHOLBAR,
  naechsterWartestand,
  stimmenprobeAntwort,
} from '../../lib/eniAntwort'
import type { AnbieterInfo, Antwortgeber, Denkstufe, Lage, Modellstand, Wartestand } from '../../lib/eniAntwort'
import {
  bereiteVor,
  bildAdressen as holeBildAdressen,
  EniAnhangFehler,
  gibVorschauFrei,
  ladeHoch,
  MAX_ANHAENGE,
} from '../../lib/eniAnhang'
import type { VorbereiteterAnhang } from '../../lib/eniAnhang'
import { useStimme, weckeStimme } from '../../lib/eniStimme'
import { user as userDef } from '../../lib/types'
import type { UserId } from '../../lib/types'
import { fuehreAktionAus, fuehreErinnerungAus, fuehreEssenAus } from '../../lib/eniAktion'
import type { EniAktion } from '../../lib/eniAktion'
import { mahlzeitenSpeicher } from '../../lib/mahlzeitenSpeicher'
import type { Backend } from '../../lib/backend'
import { EniEingabe } from './EniEingabe'
import type { EniBearbeitung } from './EniEingabe'
import { EniWissenDialog } from './EniWissenDialog'
import { EniEinstellungen } from './EniEinstellungen'
import { legeErinnerungAn } from '../../lib/eniWissen'
import type { Erinnerung } from '../../lib/eniWissen'
import { EniMarke } from './EniMarke'
import { EniKopfmenue } from './EniKopfmenue'
import { EniModellwahl } from './EniModellwahl'
import { EniRollenwahl } from './EniRollenwahl'
import { EniStrom } from './EniStrom'
import { EniVerlauf } from './EniVerlauf'
import { useEniViewport } from './useEniViewport'
import { useEniScroll } from './useEniScroll'

type Modus = 'pruefen' | 'modell' | 'stimmenprobe'

type Props = {
  speicher: EniSpeicher
  onZurueck: () => void
  /** prueft, ob eine modellverbindung steht, und welche modelle es gibt */
  pruefeModell?: () => Promise<Modellstand>
  /** baut den antwortgeber. injiziert fuer tests */
  baueGeber?: (
    bereit: boolean,
    speicher: EniSpeicher,
    anbieter: string | null,
    denkstufe: Denkstufe
  ) => Antwortgeber
  initialDuellStand?: DuellKontext | null
  /**
   * womit ein bestaetigter vorschlag von ENI geschrieben wird: dasselbe
   * backend wie im tracker. ohne backend stehen vorschlaege ohne knopf da.
   */
  backend?: Pick<Backend, 'laden' | 'schreibeEinheit' | 'schreibeGewicht' | 'sageAn'>
}

const STANDARD_GEBER = (
  bereit: boolean,
  speicher: EniSpeicher,
  anbieter: string | null,
  denkstufe: Denkstufe
): Antwortgeber => (bereit ? modellAntwort(anbieter, denkstufe) : stimmenprobeAntwort(speicher))

/**
 * Was dasteht, solange noch kein satz da ist.
 *
 * Ohne quellen heisst denken nur denken. Mit quellen liest er auch — und
 * genau diese unterscheidung ist das, was die stille erklärt: fünf auszüge
 * mehr im systemtext sind fünf auszüge, die erst gelesen werden wollen.
 */
const lageText = (schritt: Lage['schritt'], anzahl: number, denkstufe: Denkstufe) => {
  // stehen schon quellen da, ist das die nächste runde einer recherche
  if (schritt === 'sucht') return anzahl > 0 ? 'ENI sucht weiter …' : 'ENI sucht im Internet …'
  if (schritt === 'gefunden') return `${anzahl} ${anzahl === 1 ? 'Quelle' : 'Quellen'} gefunden`
  /*
    Auf max sind zwei Minuten Stille kein Hänger, sondern bestellt. Das soll
    dastehen, sonst tippt man nach dreißig Sekunden auf Stopp.
  */
  if (denkstufe === 'max') return anzahl > 0 ? 'ENI liest und denkt gründlich nach …' : 'ENI denkt gründlich nach …'
  return anzahl > 0 ? 'ENI liest und denkt nach …' : 'ENI denkt nach …'
}

/** so viele gefundene quellen stehen beim warten über der eingabe */
const ANGEZEIGTE_QUELLEN = 6

/**
 * Welche Raste bei diesem Anbieter wirklich gilt. Die Function rechnet
 * genauso herunter; hier steht es, damit Zeile und Wartetext nicht mehr
 * versprechen, als ankommt.
 */
const wirksameStufe = (stufe: Denkstufe, aktiv: AnbieterInfo | undefined): Denkstufe => {
  if (!aktiv?.denkbar) return 'aus'
  return stufe === 'max' && !aktiv.maxbar ? 'an' : stufe
}

export function EniApp({
  speicher,
  onZurueck,
  pruefeModell = modellBereit,
  baueGeber = STANDARD_GEBER,
  initialDuellStand = null,
  backend,
}: Props) {
  const viewportRef = useEniViewport()
  const reduziert = useReducedMotion() ?? false
  const [me, setMe] = useState<UserId>('erijon')
  const [duellStand, setDuellStand] = useState<DuellKontext | null>(initialDuellStand)

  /**
   * Vorschlaege ausfuehren. Ist ENI direkt geoeffnet worden (eigenes Symbol,
   * Lesezeichen), hat der Tracker das Backend nie geladen — und erst `laden`
   * sagt ihm, welche Tabellen es gibt und wer wer ist. Also einmal laden,
   * bevor zum ersten Mal geschrieben wird; die Person kommt dabei aus dem
   * Backend, nicht aus dem Chat.
   */
  const geladen = useRef<ReturnType<Backend['laden']> | null>(null)
  const fuehreAus = useCallback(
    async (aktion: EniAktion, id: string) => {
      // eine Erinnerung gehoert ins Gedaechtnis, nicht in den Tracker
      if (aktion.typ === 'erinnerung') {
        const konto = speicher.kontoId
        return fuehreErinnerungAus(aktion, id, konto ? (neueId, a) => legeErinnerungAn(konto, neueId, a) : undefined)
      }
      // eine mahlzeit gehoert in den speicher fuer essen, auch nicht in den tracker
      if (aktion.typ === 'essen') {
        return fuehreEssenAus(aktion, id, mahlzeitenSpeicher(speicher.art, speicher.kontoId, me))
      }
      if (!backend) throw new Error('eintragen geht hier nicht.')
      const laeuft = (geladen.current ??= backend.laden())
      let anfang: Awaited<typeof laeuft>
      try {
        anfang = await laeuft
      } catch {
        geladen.current = null
        throw new Error('die app ist gerade nicht erreichbar. versuch es gleich noch einmal.')
      }
      await fuehreAktionAus(aktion, id, backend, anfang.me)
    },
    [backend, me, speicher.art, speicher.kontoId]
  )
  const [chats, setChats] = useState<EniChat[]>([])
  const [chatsZustand, setChatsZustand] = useState<'laden' | 'bereit' | 'fehler'>('laden')
  const [aktiverChat, setAktiverChat] = useState<string | null>(null)
  const [zeilen, setZeilen] = useState<EniZeile[]>([])
  const [modus, setModus] = useState<Modus>('pruefen')
  const [geber, setGeber] = useState<Antwortgeber | null>(null)
  const [prueft, setPrueft] = useState(false)
  const [verlaufOffen, setVerlaufOffen] = useState(false)
  const [wissenOffen, setWissenOffen] = useState(false)
  const [anpassenOffen, setAnpassenOffen] = useState(false)
  const [rolleSpeichert, setRolleSpeichert] = useState(false)
  const [wissensStart, setWissensStart] = useState<{ text: string; art: Erinnerung['art'] } | undefined>()
  const [anbieter, setAnbieter] = useState<AnbieterInfo[]>([])
  const [gewaehlt, setGewaehlt] = useState<string | null>(null)
  /**
   * Wie lange die Gegenstelle erst nachdenken soll: aus, an oder max. Gilt
   * für alle Modelle, die es können, und bleibt beim Wechsel stehen: die Frage
   * „wer spricht" und die Frage „nimmt er sich Zeit" sind zwei verschiedene,
   * und wer einmal gesagt hat, dass er lieber wartet, meint das nicht nur für
   * eine Stimme.
   */
  const [denkstufe, setDenkstufe] = useState<Denkstufe>('aus')
  /**
   * Woran ENI gerade ist, solange kein textstück da ist.
   *
   * Die gefundenen quellen bleiben stehen, wenn der schritt weiterspringt:
   * sie sind das eigentliche lebenszeichen. Zwischen „gefunden" und dem ersten
   * satz liegt die denkzeit, und die ist mit vordenken die längste stille im
   * ganzen ablauf.
   */
  const [lage, setLage] = useState<Wartestand | null>(null)
  const [wahlOffen, setWahlOffen] = useState(false)
  const [menueOffen, setMenueOffen] = useState(false)
  const [vorgabe, setVorgabe] = useState<{ text: string; nr: number } | null>(null)
  /**
   * Steht etwas im feld? Die auftakte im leeren chat treten dann ab.
   *
   * Sie sind ein angebot für den fall, dass einem nichts einfällt. Sobald
   * etwas im feld steht — angetippt oder selbst geschrieben —, ist das angebot
   * angenommen und die übrigen drei sind nur noch drei zeilen, die im weg
   * stehen. Wird das feld wieder leer, stehen sie wieder da.
   */
  const [feldBelegt, setFeldBelegt] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  const [teilAntwort, setTeilAntwort] = useState('')
  const [frisch, setFrisch] = useState<string | null>(null)
  const [hinweis, setHinweis] = useState<string | null>(null)
  const [anhangStatus, setAnhangStatus] = useState<string | null>(null)
  const anhangLaeuft = useRef(false)
  const anhangGeneration = useRef(0)
  useEffect(() => () => { anhangGeneration.current += 1 }, [])
  const [anhaenge, setAnhaenge] = useState<VorbereiteterAnhang[]>([])
  // Standardmaessig ist Audio aus. ENI spricht nur, wenn man es einschaltet.
  const [vorlesen, setVorlesen] = useState(false)
  const [adressen, setAdressen] = useState<Map<string, string>>(() => new Map())

  // Referenzen fuer nebenlaeufige Aktionen & Chatwechsel
  const aktiverChatRef = useRef<string | null>(null)
  aktiverChatRef.current = aktiverChat
  const { scrollContainerRef, weiterUnten, beimScrollen, zumEnde } = useEniScroll(
    aktiverChat, zeilen.at(-1), teilAntwort, prueft
  )
  const endeRef = useRef<HTMLDivElement>(null)
  const vorgabeNr = useRef(0)
  const abortControllerRef = useRef<AbortController | null>(null)
  useEffect(() => () => { abortControllerRef.current?.abort() }, [])
  /**
   * Was zuletzt schiefging, und wie es aufzuholen ist.
   *
   * Zwei Faelle, und der Unterschied ist wichtig: bei `neu` steht noch nichts
   * im Verlauf, die Vorlage muss also noch einmal geschickt werden. Bei
   * `nochmal` steht sie schon da und nur ENIs Antwort fehlt — dann darf sie
   * kein zweites Mal geschickt werden, sonst stuende derselbe Satz zweimal im
   * Chat.
   */
  const letzterFehlversuchRef = useRef<
    | { art: 'neu'; text: string; anhaenge: VorbereiteterAnhang[] }
    | { art: 'nochmal'; chatId: string }
    | { art: 'woche'; chatId: string; wochenbeginn: string }
    | null
  >(null)
  const wochenbeginn = useEniWochenbeginn()
  const wocheInitialisiertRef = useRef<string | null>(null)

  // Entwurfsverwaltung je Chat: Entwuerfe bleiben beim Chatwechsel und bei Fehlern erhalten
  const aktuellerTextRef = useRef('')
  const anhaengeRef = useRef(anhaenge)
  anhaengeRef.current = anhaenge
  const entwuerfeRef = useRef<Map<string | null, { text: string; anhaenge: VorbereiteterAnhang[] }>>(
    new Map()
  )
  /**
   * Die eigene Nachricht, die gerade im Eingabefeld steht, und was vorher
   * darin stand. Der Entwurf geht nur zur Seite: nach dem Haken oder dem
   * Abbrechen steht er wieder da, samt Anhaengen.
   */
  const [bearbeitet, setBearbeitet] = useState<EniZeile | null>(null)
  const beiseiteRef = useRef<{ text: string; anhaenge: VorbereiteterAnhang[] } | null>(null)

  const stimme = useStimme()

  const ladeChats = useCallback(async () => {
    setChatsZustand('laden')
    try {
      const [person, liste] = await Promise.all([speicher.person(), speicher.chats()])
      setMe(person)
      setChats(liste)
      setChatsZustand('bereit')
      /**
       * Nur nachladen, wenn nichts mitkam. Der Tracker rechnet den Stand aus
       * dem Zustand, den er ohnehin offen hat, samt Statuszeile; der Speicher
       * fragt die Datenbank neu und weiss vom Druckstatus nichts. Wer hier
       * blind ueberschrieb, ersetzte den genauen Wert durch den knapperen.
       */
      if (!initialDuellStand && speicher.duellStand) {
        const stand = await speicher.duellStand()
        if (stand) setDuellStand(stand)
      }
    } catch {
      setChatsZustand('fehler')
    }
  }, [speicher, initialDuellStand])

  useEffect(() => {
    void ladeChats()
  }, [ladeChats])

  useEffect(() => {
    let abgemeldet = false
    void (async () => {
      const stand = await pruefeModell()
      if (abgemeldet) return
      setModus(stand.bereit ? 'modell' : 'stimmenprobe')
      setAnbieter(stand.anbieter)
      /**
       * Die gemerkte Wahl gilt nur, solange der Server sie noch anbietet.
       * Wird ein Schlüssel entfernt, fällt sie stillschweigend auf den ersten
       * zurück, statt in ein 400 zu laufen, das niemand erklären kann.
       */
      const gemerkt = anbieterGemerkt()
      const gueltig = stand.anbieter.some((eintrag) => eintrag.id === gemerkt)
      const wahl = gueltig ? gemerkt : (stand.anbieter[0]?.id ?? null)
      const denkWahl = denkenGemerkt()
      setGewaehlt(wahl)
      setDenkstufe(denkWahl)
      setGeber(baueGeber(stand.bereit, speicher, wahl, denkWahl))
    })()
    return () => {
      abgemeldet = true
    }
  }, [baueGeber, pruefeModell, speicher])

  /** das modell wechseln. der laufende verlauf bleibt, nur die stimme wechselt. */
  const waehleAnbieter = useCallback(
    (id: string) => {
      setWahlOffen(false)
      if (id === gewaehlt) return
      merkeAnbieter(id)
      setGewaehlt(id)
      setGeber(baueGeber(true, speicher, id, denkstufe))
    },
    [baueGeber, denkstufe, gewaehlt, speicher]
  )

  /**
   * Den Denkregler stellen. Das Menü bleibt dabei offen — man soll die Raste
   * einrasten sehen. Geschrieben wird nichts: es gilt ab der nächsten Vorlage,
   * und was schon im Verlauf steht, bleibt so, wie es gesagt wurde.
   */
  const stelleDenken = useCallback(
    (stufe: Denkstufe) => {
      if (stufe === denkstufe) return
      merkeDenken(stufe)
      setDenkstufe(stufe)
      setGeber(baueGeber(true, speicher, gewaehlt, stufe))
    },
    [baueGeber, denkstufe, gewaehlt, speicher]
  )

  const lieseVor = useCallback(
    (zeile: EniZeile) => {
      if (stimme.spricht === zeile.id) stimme.halt()
      else stimme.sprich(zeile.id, zeile.text)
    },
    [stimme]
  )

  const schalteVorlesen = useCallback(() => {
    setVorlesen((vorher) => {
      const jetzt = !vorher
      if (!jetzt) stimme.halt()
      else weckeStimme()
      return jetzt
    })
  }, [stimme])

  const anhaengenMoeglich =
    speicher.art === 'supabase' && speicher.kontoId !== null && modus === 'modell'

  // Bilder signieren
  useEffect(() => {
    const fehlend = [
      ...new Set(
        zeilen
          .flatMap((zeile) => zeile.anhaenge ?? [])
          .map((anhang) => anhang.pfad)
          .filter((pfad): pfad is string => Boolean(pfad) && !pfad!.startsWith('vorschau:'))
      ),
    ].filter((pfad) => !adressen.has(pfad))
    if (fehlend.length === 0) return

    let abgemeldet = false
    void (async () => {
      const neue = await holeBildAdressen(fehlend)
      if (abgemeldet || neue.size === 0) return
      setAdressen((vorher) => new Map([...vorher, ...neue]))
    })()
    return () => {
      abgemeldet = true
    }
  }, [zeilen, adressen])

  const nimmAnhaenge = useCallback((dateien: File[]) => {
    if (anhangLaeuft.current || prueft) return
    anhangLaeuft.current = true
    const generation = anhangGeneration.current
    setFehler(null)
    setAnhangStatus('Datei wird gelesen …')
    void (async () => {
      const fertig: VorbereiteterAnhang[] = []
      let abgelehnt: string | null = null
      try {
        for (const datei of dateien.slice(0, MAX_ANHAENGE - anhaenge.length)) {
          if (generation !== anhangGeneration.current) break
          try {
            fertig.push(await bereiteVor(datei, (status) => {
              if (generation === anhangGeneration.current) setAnhangStatus(status)
            }))
          } catch (ursache) {
            abgelehnt = ursache instanceof EniAnhangFehler
              ? ursache.message : 'die datei ließ sich nicht anhängen.'
          }
        }
        if (generation !== anhangGeneration.current) {
          fertig.forEach(gibVorschauFrei)
          return
        }
        if (fertig.length > 0) setAnhaenge((vorher) => [...vorher, ...fertig])
        if (abgelehnt) setFehler(abgelehnt)
      } finally {
        anhangLaeuft.current = false
        if (generation === anhangGeneration.current) setAnhangStatus(null)
      }
    })()
  }, [anhaenge.length, prueft])

  const entferneAnhang = useCallback((id: string) => {
    setAnhaenge((vorher) => {
      const raus = vorher.find((anhang) => anhang.id === id)
      if (raus) gibVorschauFrei(raus)
      return vorher.filter((anhang) => anhang.id !== id)
    })
  }, [])

  // Anfrage lokal abbrechen
  const brecheAb = useCallback(() => {
    if (!prueft) return
    abortControllerRef.current?.abort()
    setPrueft(false)
    setFehler('anfrage abgebrochen.')
  }, [prueft])

  // Vorlage abschicken
  const legeVor = useCallback(
    (text: string, wiederholungsAnhaenge?: VorbereiteterAnhang[]) => {
      if (!geber || prueft || anhangLaeuft.current) return
      setFehler(null)
      setHinweis(null)
      setFrisch(null)
      setTeilAntwort(''); setLage(null)
      setPrueft(true)
      stimme.halt()
      if (vorlesen) weckeStimme()

      // Bereits gestreamte Worte stehen nach dem Speichern ohne zweite Animation da.
      let schonGezeigt = false
      const controller = new AbortController()
      abortControllerRef.current = controller

      const mitgeben = wiederholungsAnhaenge ?? anhaenge
      if (!wiederholungsAnhaenge) setAnhaenge([])
      letzterFehlversuchRef.current = null

      const vorschau = new Map<string, string>()
      for (const anhang of mitgeben) {
        if (anhang.art === 'bild' && anhang.vorschau) {
          vorschau.set(`vorschau:${anhang.id}`, anhang.vorschau)
        }
      }
      if (vorschau.size > 0) setAdressen((vorher) => new Map([...vorher, ...vorschau]))

      const vorlaeufig: EniZeile = {
        id: `vorlaeufig-${Date.now()}`,
        rolle: 'mensch',
        text,
        erstellt: new Date().toISOString(),
        ...(mitgeben.length > 0
          ? {
              anhaenge: mitgeben.map((anhang) => ({
                id: anhang.id,
                art: anhang.art,
                name: anhang.name,
                groesse: anhang.groesse,
                ...(anhang.art === 'bild'
                  ? { pfad: `vorschau:${anhang.id}` }
                  : { inhalt: anhang.inhalt }),
              })),
            }
          : {}),
      }

      const bisher = zeilen
      setZeilen((vorher) => [...vorher, vorlaeufig])

      void (async () => {
        const zielChatId = aktiverChatRef.current
        let chatId = zielChatId
        try {
          if (!chatId) {
            const chat = await speicher.neuerChat(chatTitel(text))
            chatId = chat.id
            aktiverChatRef.current = chat.id
            setAktiverChat(chat.id)
            setChats((vorher) => [chat, ...vorher])
          }

          if (geber.art === 'stimmenprobe') await new Promise((weiter) => setTimeout(weiter, 50))
          const vorlagen = await ladeHoch(mitgeben, speicher.kontoId ?? '', chatId)
          const ergebnis = await geber.antworte(
            chatId,
            text,
            bisher,
            vorlagen,
            controller.signal,
            (teil) => {
              if (!controller.signal.aborted && aktiverChatRef.current === chatId) {
                schonGezeigt ||= teil.length > 0
                setTeilAntwort((vorher) => vorher + teil)
              }
            },
            undefined,
            (l) => { if (!controller.signal.aborted && aktiverChatRef.current === chatId) setLage((vorher) => naechsterWartestand(vorher, l)) }
          )

          // Wichtig: Spaete Antworten duerfen niemals im falschen Gespraech landen!
          const gehoertZuAktivemChat = zielChatId === null ? (aktiverChatRef.current === null || aktiverChatRef.current === chatId) : (aktiverChatRef.current === zielChatId);
          if (gehoertZuAktivemChat) {
            setZeilen((vorher) => [
              ...vorher.filter((zeile) => zeile.id !== vorlaeufig.id),
              ergebnis.mensch,
              ...(ergebnis.eni ? [ergebnis.eni] : []),
            ])
            setFrisch(schonGezeigt ? null : (ergebnis.eni?.id ?? null))
            if (vorlesen && ergebnis.eni) stimme.sprich(ergebnis.eni.id, ergebnis.eni.text)
            if (ergebnis.hinweis) setHinweis(ergebnis.hinweis)
          }

          // Entwurf fuer diesen Chat bereinigen
          entwuerfeRef.current.delete(chatId)
          for (const anhang of mitgeben) gibVorschauFrei(anhang)
        } catch (ursache) {
          const istAbbruch =
            controller.signal.aborted ||
            (ursache instanceof Error && ursache.message.includes('abgebrochen'))
          const gespeichert = ursache instanceof EniModellFehler ? ursache.mensch : null
          if (chatId !== null && aktiverChatRef.current !== chatId) {
            if (!gespeichert) entwuerfeRef.current.set(chatId, { text, anhaenge: mitgeben })
            else for (const anhang of mitgeben) gibVorschauFrei(anhang)
            return
          }

          setZeilen((vorher) => [
            ...vorher.filter((zeile) => zeile.id !== vorlaeufig.id),
            ...(gespeichert ? [gespeichert] : []),
          ])

          if (!gespeichert) {
            // Fehlversuch fuer Wiederholung vormerken und Text/Anhaenge wiederherstellen
            letzterFehlversuchRef.current = { art: 'neu', text, anhaenge: mitgeben }
            vorgabeNr.current += 1
            setVorgabe({ text, nr: vorgabeNr.current })
            setAnhaenge((vorher) => [...mitgeben, ...vorher].slice(0, MAX_ANHAENGE))
          } else {
            for (const anhang of mitgeben) gibVorschauFrei(anhang)
            // Die Vorlage steht. Was fehlt, ist nur ENIs Antwort, und die
            // laesst sich nachholen, ohne den Satz noch einmal zu schicken.
            const nachholbar =
              !istAbbruch &&
              chatId !== null &&
              ursache instanceof EniModellFehler &&
              NACHHOLBAR.has(ursache.code ?? '')
            letzterFehlversuchRef.current = nachholbar
              ? { art: 'nochmal', chatId: chatId! }
              : null
          }

          if (istAbbruch) {
            setFehler('anfrage abgebrochen.')
          } else {
            setFehler(
              ursache instanceof EniAnhangFehler
                ? ursache.message
                : ursache instanceof EniModellFehler
                  ? ursache.message
                  : 'deine vorlage wurde nicht gespeichert. versuch es erneut.'
            )
          }
        } finally {
          setTeilAntwort(''); setLage(null)
          setPrueft(false)
        }
      })()
    },
    [anhaenge, geber, prueft, speicher, stimme, vorlesen, zeilen]
  )

  /**
   * ENI noch einmal um eine Antwort bitten, auf eine Vorlage, die schon steht.
   * Schreibt nichts: der Server greift die letzte offene Vorlage auf.
   */
  const holeNach = useCallback(
    (chatId: string) => {
      if (!geber || prueft) return
      setFehler(null)
      setHinweis(null)
      setFrisch(null)
      setTeilAntwort(''); setLage(null)
      setPrueft(true)
      stimme.halt()
      if (vorlesen) weckeStimme()

      // Bereits gestreamte Worte stehen nach dem Speichern ohne zweite Animation da.
      let schonGezeigt = false
      const controller = new AbortController()
      abortControllerRef.current = controller

      void (async () => {
        try {
          const ergebnis = await geber.nochmal(
            chatId,
            controller.signal,
            (teil) => {
              if (!controller.signal.aborted && aktiverChatRef.current === chatId) {
                schonGezeigt ||= teil.length > 0
                setTeilAntwort((vorher) => vorher + teil)
              }
            },
            undefined,
            (l) => {
              if (!controller.signal.aborted && aktiverChatRef.current === chatId) {
                setLage((vorher) => naechsterWartestand(vorher, l))
              }
            }
          )
          letzterFehlversuchRef.current = null
          if (aktiverChatRef.current === chatId) {
            setZeilen((vorher) => [
              ...vorher.filter((zeile) => zeile.id !== ergebnis.mensch.id),
              ergebnis.mensch,
              ...(ergebnis.eni ? [ergebnis.eni] : []),
            ])
            setFrisch(schonGezeigt ? null : (ergebnis.eni?.id ?? null))
            if (vorlesen && ergebnis.eni) stimme.sprich(ergebnis.eni.id, ergebnis.eni.text)
            if (ergebnis.hinweis) setHinweis(ergebnis.hinweis)
          }
        } catch (ursache) {
          const istAbbruch =
            controller.signal.aborted ||
            (ursache instanceof Error && ursache.message.includes('abgebrochen'))
          // Der Eintrag bleibt stehen: was beim zweiten Mal nicht ging, darf
          // beim dritten noch einmal versucht werden.
          setFehler(
            istAbbruch
              ? 'anfrage abgebrochen.'
              : ursache instanceof EniModellFehler
                ? ursache.message
                : 'ENI hat nicht geantwortet. versuch es gleich noch einmal.'
          )
        } finally {
          setTeilAntwort(''); setLage(null)
          setPrueft(false)
        }
      })()
    },
    [geber, prueft, stimme, vorlesen]
  )

  // der stift kommt nur an eigene zeilen und ist aus, solange ENI antwortet
  const oeffneBearbeitung = useCallback((zeile: EniZeile, text = zeile.text) => {
    // wer von einer nachricht zur naechsten wechselt, behaelt den ersten entwurf
    beiseiteRef.current ??= { text: aktuellerTextRef.current, anhaenge: anhaengeRef.current }
    setAnhaenge([])
    setBearbeitet(zeile)
    vorgabeNr.current += 1
    setVorgabe({ text, nr: vorgabeNr.current })
  }, [])

  const holeEntwurfZurueck = useCallback(() => {
    const entwurf = beiseiteRef.current ?? { text: '', anhaenge: [] }
    beiseiteRef.current = null
    setBearbeitet(null)
    vorgabeNr.current += 1
    setVorgabe({ text: entwurf.text, nr: vorgabeNr.current })
    setAnhaenge(entwurf.anhaenge)
  }, [])

  /**
   * Eine eigene Vorlage wird nicht nur im Browser umgeschrieben. Der Speicher
   * ersetzt genau diese Zeile und schneidet alles danach in einer Transaktion
   * ab; erst dann beantwortet ENI die nun letzte, offene Vorlage neu.
   */
  const bearbeiteVorlage = useCallback(
    (zeile: EniZeile, text: string) => {
      const chatId = aktiverChatRef.current
      const stelle = zeilen.findIndex((eintrag) => eintrag.id === zeile.id)
      if (!geber || prueft || !chatId || stelle < 0 || zeile.rolle !== 'mensch') return

      const davor = zeilen.slice(0, stelle)
      setFehler(null)
      setHinweis(null)
      setFrisch(null)
      setTeilAntwort(''); setLage(null)
      setPrueft(true)
      stimme.halt()
      if (vorlesen) weckeStimme()

      // Bereits gestreamte Worte stehen nach dem Speichern ohne zweite Animation da.
      let schonGezeigt = false
      const controller = new AbortController()
      abortControllerRef.current = controller

      void (async () => {
        let geschnitten: EniZeile | null = null
        try {
          geschnitten = await speicher.bearbeite(chatId, zeile.id, text)
          if (aktiverChatRef.current === chatId) setZeilen([...davor, geschnitten])
          if (controller.signal.aborted) throw new EniModellFehler('anfrage abgebrochen')

          const ergebnis = await geber.nochmal(
            chatId,
            controller.signal,
            (teil) => {
              if (!controller.signal.aborted && aktiverChatRef.current === chatId) {
                schonGezeigt ||= teil.length > 0
                setTeilAntwort((vorher) => vorher + teil)
              }
            },
            undefined,
            (l) => {
              if (!controller.signal.aborted && aktiverChatRef.current === chatId) {
                setLage((vorher) => naechsterWartestand(vorher, l))
              }
            }
          )

          letzterFehlversuchRef.current = null
          if (aktiverChatRef.current === chatId) {
            setZeilen([
              ...davor,
              ergebnis.mensch,
              ...(ergebnis.eni ? [ergebnis.eni] : []),
            ])
            setFrisch(schonGezeigt ? null : (ergebnis.eni?.id ?? null))
            if (vorlesen && ergebnis.eni) stimme.sprich(ergebnis.eni.id, ergebnis.eni.text)
            if (ergebnis.hinweis) setHinweis(ergebnis.hinweis)
          }
        } catch (ursache) {
          const istAbbruch =
            controller.signal.aborted ||
            (ursache instanceof Error && ursache.message.includes('abgebrochen'))

          // Wenn der Schnitt schon gespeichert wurde, bleibt die bearbeitete
          // Vorlage offen und kann wie jede unbeantwortete Vorlage nachgeholt
          // werden. Scheitert bereits der Schnitt, bleibt der alte Verlauf da.
          if (geschnitten) {
            letzterFehlversuchRef.current = istAbbruch ? null : { art: 'nochmal', chatId }
            if (aktiverChatRef.current === chatId) setZeilen([...davor, geschnitten])
          } else if (!istAbbruch && aktiverChatRef.current === chatId) {
            // der neue text ist nicht gespeichert: er geht zurueck ins feld, ein
            // entwurf von inzwischen wieder zur seite
            oeffneBearbeitung(zeile, text)
          }
          setFehler(
            istAbbruch
              ? 'anfrage abgebrochen.'
              : ursache instanceof EniModellFehler
                ? ursache.message
                : 'die nachricht konnte nicht bearbeitet werden.'
          )
        } finally {
          setTeilAntwort(''); setLage(null)
          setPrueft(false)
        }
      })()
    },
    [geber, oeffneBearbeitung, prueft, speicher, stimme, vorlesen, zeilen]
  )

  // Der Haken im Feld: bearbeitete Nachricht neu absenden, sonst wie immer vorlegen.
  const vorlegenOderBearbeiten = useCallback(
    (text: string) => {
      if (!bearbeitet) {
        legeVor(text)
        return
      }
      const zeile = bearbeitet
      holeEntwurfZurueck()
      if (text !== zeile.text.trim()) bearbeiteVorlage(zeile, text)
    },
    [bearbeiteVorlage, bearbeitet, holeEntwurfZurueck, legeVor]
  )

  const bearbeitung = useMemo<EniBearbeitung | null>(
    () =>
      bearbeitet && {
        original: bearbeitet.text,
        folgen: Math.max(0, zeilen.length - 1 - zeilen.findIndex((zeile) => zeile.id === bearbeitet.id)),
        farbe: userDef(me).farbe,
        onAbbrechen: holeEntwurfZurueck,
      },
    [bearbeitet, holeEntwurfZurueck, me, zeilen]
  )

  const holeWochenbericht = useCallback(
    (chatId: string, zielWoche: string) => {
      if (!geber || prueft) return
      setFehler(null)
      setHinweis(null)
      setFrisch(null)
      setTeilAntwort(''); setLage(null)
      setPrueft(true)
      stimme.halt()
      if (vorlesen) weckeStimme()

      // Bereits gestreamte Worte stehen nach dem Speichern ohne zweite Animation da.
      let schonGezeigt = false
      const controller = new AbortController()
      abortControllerRef.current = controller

      const vorlaeufig: EniZeile = {
        id: `vorlaeufig-${Date.now()}`,
        rolle: 'mensch',
        text: 'Willst du, dass Eni deine Woche zusammenfasst?',
        erstellt: new Date().toISOString(),
      }

      setZeilen((vorher) => {
        const schonDa = vorher.some(
          (z) => z.rolle === 'mensch' && z.text === vorlaeufig.text
        )
        return schonDa ? vorher : [...vorher, vorlaeufig]
      })

      void (async () => {
        try {
          const ergebnis = geber.wochenbericht
            ? await geber.wochenbericht(
                chatId,
                zielWoche,
                controller.signal,
                (teil) => {
                  if (!controller.signal.aborted && aktiverChatRef.current === chatId) {
                    schonGezeigt ||= teil.length > 0
                    setTeilAntwort((vorher) => vorher + teil)
                  }
                }
              )
            : await geber.antworte(
                chatId,
                'Willst du, dass Eni deine Woche zusammenfasst?',
                zeilen,
                undefined,
                controller.signal
              )

          letzterFehlversuchRef.current = null
          if (aktiverChatRef.current === chatId) {
            setZeilen((vorher) => [
              ...vorher.filter((z) => z.id !== vorlaeufig.id && z.id !== ergebnis.mensch.id),
              ergebnis.mensch,
              ...(ergebnis.eni ? [ergebnis.eni] : []),
            ])
            setFrisch(schonGezeigt ? null : (ergebnis.eni?.id ?? null))
            if (vorlesen && ergebnis.eni) stimme.sprich(ergebnis.eni.id, ergebnis.eni.text)
            if (ergebnis.hinweis) setHinweis(ergebnis.hinweis)
          }
        } catch (ursache) {
          const istAbbruch =
            controller.signal.aborted ||
            (ursache instanceof Error && ursache.message.includes('abgebrochen'))
          letzterFehlversuchRef.current = !istAbbruch
            ? { art: 'woche', chatId, wochenbeginn: zielWoche }
            : null
          setFehler(
            istAbbruch
              ? 'anfrage abgebrochen.'
              : ursache instanceof EniModellFehler
                ? ursache.message
                : 'der Wochenrückblick konnte nicht geladen werden.'
          )
        } finally {
          setTeilAntwort(''); setLage(null)
          setPrueft(false)
        }
      })()
    },
    [geber, prueft, stimme, vorlesen, zeilen]
  )

  useEffect(() => {
    if (!wochenbeginn || !geber || chatsZustand !== 'bereit' || wocheInitialisiertRef.current === wochenbeginn) return
    wocheInitialisiertRef.current = wochenbeginn

    let aktiv = true
    void (async () => {
      try {
        let zielChat: EniChat | null = null
        if (speicher.art === 'supabase') {
          const wChat = await oeffneEniWochenchat(wochenbeginn)
          if (wChat) {
            zielChat = { id: wChat.id, titel: wChat.titel, zuletzt: wChat.zuletzt }
          }
        }
        if (!zielChat) {
          const vorhandene = await speicher.chats()
          const passend = vorhandene.find((c) => c.titel.includes(wochenbeginn))
          if (passend) {
            zielChat = passend
          } else {
            const neu = await speicher.neuerChat(`ENI-Wochenrückblick ${wochenbeginn}`)
            zielChat = neu
          }
        }
        if (!aktiv || !zielChat) return

        const chatId = zielChat.id
        aktiverChatRef.current = chatId
        setAktiverChat(chatId)
        setChats((vorher) => (vorher.some((c) => c.id === chatId) ? vorher : [zielChat!, ...vorher]))

        const nachrichten = await speicher.nachrichten(chatId)
        if (!aktiv || aktiverChatRef.current !== chatId) return
        setZeilen(nachrichten)

        const hatAntwort = nachrichten.some((z) => z.rolle === 'eni')
        if (hatAntwort) return

        holeWochenbericht(chatId, wochenbeginn)
      } catch (ursache) {
        if (!aktiv) return
        setFehler(
          ursache instanceof Error
            ? ursache.message
            : 'der Wochenrückblick konnte nicht geöffnet werden.'
        )
      }
    })()

    return () => {
      aktiv = false
    }
  }, [chatsZustand, geber, holeWochenbericht, speicher, wochenbeginn])

  const wiederhole = useCallback(() => {
    const fehl = letzterFehlversuchRef.current
    if (!fehl || prueft) return
    if (fehl.art === 'woche') holeWochenbericht(fehl.chatId, fehl.wochenbeginn)
    else if (fehl.art === 'nochmal') holeNach(fehl.chatId)
    else legeVor(fehl.text, fehl.anhaenge)
  }, [holeNach, holeWochenbericht, legeVor, prueft])

  // Startvorschlag uebernehmen: setzt den gewaehlten Vorschlag direkt ins Feld, ohne zu stacken
  const uebernimmAuftakt = useCallback((text: string) => {
    vorgabeNr.current += 1
    setVorgabe({ text, nr: vorgabeNr.current })
  }, [])

  // Entwurf speichern vor Chatwechsel
  const speichereAktuellenEntwurf = useCallback(() => {
    // beim bearbeiten steht die alte nachricht im feld; gemerkt wird der entwurf dahinter
    entwuerfeRef.current.set(
      aktiverChatRef.current,
      beiseiteRef.current ?? { text: aktuellerTextRef.current, anhaenge }
    )
    beiseiteRef.current = null
    setBearbeitet(null)
  }, [anhaenge])

  const oeffneChat = useCallback(
    (chatId: string) => {
      anhangGeneration.current += 1
      setAnhangStatus(null)
      speichereAktuellenEntwurf()
      setVerlaufOffen(false)
      setFehler(null)
      setHinweis(null)
      stimme.halt()
      setFrisch(null)
      setTeilAntwort(''); setLage(null)
      aktiverChatRef.current = chatId
      setAktiverChat(chatId)

      // Gespeicherten Entwurf fuer diesen Chat wiederherstellen
      const entwurf = entwuerfeRef.current.get(chatId) ?? { text: '', anhaenge: [] }
      vorgabeNr.current += 1
      setVorgabe({ text: entwurf.text, nr: vorgabeNr.current })
      setAnhaenge(entwurf.anhaenge)

      void (async () => {
        try {
          const nachrichten = await speicher.nachrichten(chatId)
          if (aktiverChatRef.current === chatId) {
            setZeilen(nachrichten)
          }
        } catch {
          if (aktiverChatRef.current === chatId) {
            setZeilen([])
            setFehler('der chat konnte nicht geladen werden.')
          }
        }
      })()
    },
    [speicher, speichereAktuellenEntwurf, stimme]
  )

  const neuerChat = useCallback(() => {
    anhangGeneration.current += 1
    setAnhangStatus(null)
    speichereAktuellenEntwurf()
    setVerlaufOffen(false)
    setFehler(null)
    setHinweis(null)
    setFrisch(null)
    setTeilAntwort(''); setLage(null)
    aktiverChatRef.current = null
    setAktiverChat(null)
    setZeilen([])
    stimme.halt()

    // Entwurf fuer neuen Chat laden
    const entwurf = entwuerfeRef.current.get(null) ?? { text: '', anhaenge: [] }
    vorgabeNr.current += 1
    setVorgabe({ text: entwurf.text, nr: vorgabeNr.current })
    setAnhaenge(entwurf.anhaenge)
  }, [speichereAktuellenEntwurf, stimme])

  const loescheChat = useCallback(
    (chatId: string) => {
      stimme.halt()
      entwuerfeRef.current.delete(chatId)
      void (async () => {
        try {
          await speicher.loesche(chatId)
          setChats((vorher) => vorher.filter((chat) => chat.id !== chatId))
          if (chatId === aktiverChat) {
            setAktiverChat(null)
            setZeilen([])
            // mit dem chat geht die nachricht, die gerade im feld stand
            holeEntwurfZurueck()
          }
        } catch {
          setFehler('der chat wurde nicht gelöscht.')
        }
      })()
    },
    [aktiverChat, holeEntwurfZurueck, speicher, stimme]
  )

  return (
    /*
      ENI kommt herein, statt umgeschaltet zu werden. Der Wechsel von der
      Anzeigetafel hierher war ein harter Schnitt: eben noch das Raster, dann
      ohne Zwischenschritt der Chat. Ein kurzer Weg von unten sagt, dass hier
      etwas hochgeholt wird und nicht die Seite ausgetauscht wurde.

      Nur der Eingang. Der Rückweg räumt den Bildschirm sofort ab, weil die
      Route wechselt und der ganze Baum mit ihr geht — dafür bräuchte es ein
      AnimatePresence um beide Bildschirme herum, und das liegt in App.tsx
      hinter mehreren frühen Rückgaben.
    */
    <motion.div
      ref={viewportRef}
      initial={reduziert ? { opacity: 0 } : { opacity: 0, y: BILDSCHIRM.weg }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduziert ? 0.12 : BILDSCHIRM.dauer, ease: EASE }}
      className="fixed inset-x-0 top-0 flex h-[100dvh] flex-col overflow-hidden bg-grund"
    >
      {/*
        Der Kopf ist so hoch wie seine Knöpfe und kein Pixel mehr: 44 plus je
        vier Luft. Mit zwölf oben und zehn unten nahm er auf dem Telefon fast
        so viel Platz wie zwei Zeilen Antwort.
      */}
      <header className="vollbild-safe-x shrink-0 border-b border-linie pt-[calc(var(--app-safe-top)+0.25rem)]">
        {/*
          Drei Zonen als Raster, nicht als justify-between: die beiden
          Aussenspalten sind gleich breit (1fr), also steht die Mittelspalte
          wirklich in der Mitte des Kopfes und nicht dort, wohin zwei ungleich
          breite Nachbarn sie gerade schieben. Vorher hing ENIs Name sichtbar
          links der Mitte, weil rechts vier Werkzeuge standen und links nur ein
          Rückweg.
        */}
        <div className="mx-auto grid w-full max-w-[560px] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 pb-1">
          {/* Ruecknavigation */}
          <motion.button
            type="button"
            onClick={onZurueck}
            aria-label="zurück zum zweikampf"
            whileTap={reduziert ? undefined : { scale: 0.96 }}
            className="group -ml-2 flex min-h-11 min-w-0 items-center gap-1.5 justify-self-start px-2 text-[12px] text-kreide transition-colors hover:bg-flaeche"
          >
            <span
              aria-hidden="true"
              className="flex shrink-0 items-center transition-transform duration-150 ease-out group-hover:-translate-x-0.5"
            >
              <IconCaretLeft size={16} />
            </span>
            {/*
              Unter 416 Pixeln geht das Wort, der Pfeil bleibt. Ein Pfeil ohne
              Wort ist verständlich, ein abgeschnittenes Wort nicht. Das Wort
              bleibt im aria-label stehen, damit der Screenreader es weiter
              vorliest.
            */}
            <span className="truncate max-[415px]:hidden">zweikampf</span>
          </motion.button>

          {/*
            Eni-Identitaet: nur noch der name. Kein Klappzeichen, kein Menue
            dahinter — wer hier steht, wird nicht gewaehlt.
          */}
          <div className="flex items-center gap-2">
            <EniMarke groesse={20} grund="var(--grund)" />
            <span className="display text-[17px] font-bold leading-none tracking-[0.06em] text-kreide">
              ENI
            </span>
          </div>

          {/*
            Zwei Griffe: alles Uebrige hinter einem Menue, und der neue Chat
            offen daneben — er ist der einzige, den man mitten im Reden braucht.
          */}
          <div className="-mr-2 flex items-center justify-end gap-0.5 justify-self-end">
            <EniKopfmenue
              offen={menueOffen}
              stimmeMoeglich={stimme.moeglich}
              vorlesen={vorlesen}
              onVorlesen={schalteVorlesen}
              onVerlauf={() => {
                setVerlaufOffen(true)
                setMenueOffen(false)
              }}
              onAnpassen={() => {
                setAnpassenOffen(true)
                setMenueOffen(false)
              }}
              onGedaechtnis={() => {
                setWissensStart(undefined)
                setWissenOffen(true)
                setMenueOffen(false)
              }}
              onUmschalten={() => setMenueOffen((vorher) => !vorher)}
              onSchliessen={() => setMenueOffen(false)}
            />
            <button
              type="button"
              onClick={neuerChat}
              aria-label="neuer chat"
              className="flex size-11 items-center justify-center text-kreide transition-colors hover:bg-flaeche"
            >
              <IconPlus size={18} />
            </button>
          </div>
        </div>

        <p className="sr-only">
          {modus === 'pruefen'
            ? 'verbindung wird geprüft …'
            : modus === 'modell'
              ? `${anbieter.find((eintrag) => eintrag.id === gewaehlt)?.name ?? 'das modell'} über supabase. was du hier schreibst, verlässt dein gerät.`
              : 'lokale stimmenprobe. noch keine modellverbindung.'}
        </p>
      </header>

      {/* Gespraechsbereich */}
      <div
        ref={scrollContainerRef}
        onScroll={beimScrollen}
        className="ohne-balken vollbild-safe-x min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        <div className="mx-auto flex min-h-full w-full max-w-[560px] flex-col">
          <EniStrom
            teilAntwort={teilAntwort}
            onMerken={(zeile, art) => { setWissensStart({ text: zeile.text.slice(0, 1000), art }); setWissenOffen(true) }}
            zeilen={zeilen}
            me={me}
            prueft={prueft}
            frisch={frisch}
            bildAdressen={adressen}
            spricht={stimme.spricht}
            onVorlesen={stimme.moeglich ? lieseVor : undefined}
            onBearbeiten={oeffneBearbeitung}
            bearbeitetId={bearbeitet?.id ?? null}
            onAuftakt={uebernimmAuftakt}
            feldBelegt={feldBelegt}
            aktionenGesperrt={prueft}
            duellStand={duellStand}
            wartetext={
              lage
                ? lageText(
                    lage.schritt,
                    lage.quellen.length,
                    wirksameStufe(denkstufe, anbieter.find((eintrag) => eintrag.id === gewaehlt) ?? anbieter[0])
                  )
                : undefined
            }
            onAktion={backend ? fuehreAus : undefined}
          />
          {hinweis && (
            <p role="status" className="pt-4 text-[12px] leading-relaxed text-kreide-52">
              {hinweis}
            </p>
          )}
          <div ref={endeRef} aria-hidden="true" className="h-3" />
        </div>
      </div>

      {/* Eingabebereich */}
      {/*
        Die Safe-Area unten IST der Abstand zum Rand — auf einem iPhone sind das
        die 34 Punkte, die Apple fuer den Home-Indicator vorsieht. Ein fester
        Wert obendrauf addiert sich dort zu 46 und schob die Eingabe sichtbar
        vom unteren Rand weg. Ganz ausgeschoepft wird sie auch nicht: der
        Strich selbst sitzt in ihren unteren zwanzig Pixeln, das Feld darf
        acht davon nehmen. Ohne Safe-Area bleiben acht Pixel.
      */}
      <div className="vollbild-safe-x relative shrink-0 pb-[max(0.5rem,calc(var(--app-safe-bottom)-0.5rem))]">
        <div className="relative mx-auto w-full max-w-[560px]">
          {/*
            Ein runder Knopf am rechten Rand statt einer Pille mit Satz in der
            Mitte: die lag genau auf der Zeile, die man gerade las. Der Name
            bleibt für den Screenreader.
          */}
          {weiterUnten && (
            <button type="button" onClick={zumEnde}
              aria-label="Zur neuesten Antwort"
              title="zur neuesten antwort"
              className="absolute bottom-full right-0 z-10 mb-2 flex size-11 items-center justify-center rounded-full border border-linie-hell bg-flaeche-hoch text-kreide shadow-[0_8px_20px_-8px_rgba(0,0,0,0.7)] transition-colors hover:bg-flaeche-hell"
            >
              <IconArrowUp size={18} className="rotate-180" />
            </button>
          )}
          {stimme.hinweis && <p role="status" className="pb-2 text-xs text-kreide-60">{stimme.hinweis}</p>}
          {fehler && (
            <div role="alert" aria-atomic="true" className="mb-3 max-h-[30dvh] overflow-y-auto rounded-[2px] border border-linie bg-flaeche p-3 text-kreide">
              <p className="text-sm font-bold">Das hat nicht geklappt</p>
              <p className="mt-1 break-words text-sm leading-relaxed">{fehler}</p>
              {letzterFehlversuchRef.current && !prueft && (
                <button
                  type="button"
                  onClick={wiederhole}
                  className="mt-2 min-h-11 px-2 text-sm font-bold underline underline-offset-2 text-kreide"
                >
                  wiederholen
                </button>
              )}
            </div>
          )}
          {/*
            Der satz dazu steht am takt im verlauf, nicht noch einmal hier.
            Was diese stelle allein hat, sind die gefundenen quellen.
          */}
          {/*
            Dazu die Suchen dieser Antwort: recherchiert ENI beim Nachdenken in
            mehreren Runden, sieht man hier, wonach er gerade sucht. Höchstens
            sechs Titel, damit die Liste die Eingabe nicht hochschiebt.
          */}
          {prueft && !teilAntwort && lage && (lage.quellen.length > 0 || lage.fragen.length > 0) && (
            <div aria-hidden="true" className="pb-2 text-xs text-kreide-60">
              {lage.fragen.length > 0 && (
                <p className="line-clamp-2 pb-1 text-kreide-52">
                  gesucht: {lage.fragen.map((frage) => `„${frage}“`).join(' · ')}
                </p>
              )}
              {lage.quellen.length > 0 && (
                <ul className="space-y-0.5">
                  {lage.quellen.slice(0, ANGEZEIGTE_QUELLEN).map((quelle) => (
                    <li key={quelle.url} className="truncate">· {quelle.titel}</li>
                  ))}
                  {lage.quellen.length > ANGEZEIGTE_QUELLEN && (
                    <li>+ {lage.quellen.length - ANGEZEIGTE_QUELLEN} weitere</li>
                  )}
                </ul>
              )}
            </div>
          )}
          {anhangStatus && <p role="status" aria-live="polite" className="pb-2 text-xs text-kreide-60">{anhangStatus}</p>}
          <EniEingabe
            gesperrt={prueft || rolleSpeichert || geber === null || anhangStatus !== null}
            onVorlegen={vorlegenOderBearbeiten}
            bearbeitung={bearbeitung}
            vorgabe={vorgabe}
            anhaengenMoeglich={anhaengenMoeglich}
            anhaenge={anhaenge}
            onAnhaengen={nimmAnhaenge}
            onAnhangEntfernen={entferneAnhang}
            onTextChange={(t) => {
              aktuellerTextRef.current = t
              // nur am übergang leer/belegt neu zeichnen, nicht bei jedem zeichen
              const belegt = t.trim().length > 0
              setFeldBelegt((vorher) => (vorher === belegt ? vorher : belegt))
            }}
            onAbbrechen={prueft ? brecheAb : undefined}
            rollenwahl={
              <EniRollenwahl
                key={`rollen-${speicher.kontoId}`}
                kontoId={speicher.kontoId}
                gesperrt={prueft || anpassenOffen}
                onSpeichert={setRolleSpeichert}
              />
            }
            modellwahl={
              <EniModellwahl
                anbieter={modus === 'modell' ? anbieter : []}
                gewaehlt={gewaehlt}
                denkstufe={denkstufe}
                offen={wahlOffen}
                gesperrt={prueft}
                onUmschalten={() => setWahlOffen((vorher) => !vorher)}
                onSchliessen={() => setWahlOffen(false)}
                onWaehlen={waehleAnbieter}
                onDenken={stelleDenken}
              />
            }
          />
        </div>
      </div>

      {/* Verlauf Dialog */}
      <EniVerlauf
        offen={verlaufOffen}
        chats={chats}
        aktiverChat={aktiverChat}
        ladezustand={chatsZustand}
        onWaehlen={oeffneChat}
        onNeu={neuerChat}
        onLoeschen={loescheChat}
        onSchliessen={() => setVerlaufOffen(false)}
        onErneutLaden={ladeChats}
      />

      <EniEinstellungen
        key={`anpassen-${speicher.kontoId}`}
        offen={anpassenOffen}
        kontoId={speicher.kontoId}
        me={me}
        onSchliessen={() => setAnpassenOffen(false)}
        onGedaechtnis={() => {
          setAnpassenOffen(false)
          setWissensStart(undefined)
          setWissenOffen(true)
        }}
      />
      <EniWissenDialog key={speicher.kontoId} offen={wissenOffen} kontoId={speicher.kontoId} me={me} start={wissensStart} onSchliessen={() => setWissenOffen(false)} />
    </motion.div>
  )
}
