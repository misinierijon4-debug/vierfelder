/**
 * Wer fuer ENI spricht — und ob er vorher nachdenkt.
 *
 * ENI ist eine Haltung, kein Modell. Welche Gegenstelle die Saetze formt, darf
 * deshalb waehlbar sein, ohne dass sich irgendetwas anderes aendert: der
 * Charakter, die Lage, der Verlauf und die Regeln bleiben dieselben.
 *
 * Vier Entscheidungen tragen diese Liste:
 *
 * 1. **Der Client schickt eine id, nie eine Adresse und nie einen
 *    Modellnamen.** Was er schickt, wird hier nachgeschlagen; findet sich
 *    nichts, ist die Anfrage ungueltig. Sonst koennte jemand die Function
 *    dazu bringen, den Schluessel an eine fremde Adresse zu tragen.
 * 2. **Jeder Anbieter nennt seine eigene Umgebungsvariable.** Getrennte
 *    Secrets, keiner kennt den anderen. Wer nur einen setzt, bekommt nur
 *    den einen Anbieter angeboten.
 * 3. **Die Unterschiede stehen hier, nicht im Aufruf.** Alle Gegenstellen
 *    sprechen dasselbe OpenAI-Chatformat; sie streiten sich nur darueber, wie
 *    man das Vordenken regelt. Genau dieser Streit steht als Feld in der
 *    Zeile und nicht als `if` im heissen Pfad.
 * 4. **Das Vordenken ist eine Stellung, keine eigene Zeile.** Eine Zeit lang
 *    stand ein `(denkt)`-Eintrag als zweite Zeile im Menue. Bei einem
 *    Modell ging das; bei dreien waeren es sechs Eintraege fuer drei
 *    Gespraechspartner, und das Menue haette laenger ueber den Modus geredet
 *    als ueber die Wahl. Jede Zeile bringt deshalb beide Stellungen mit, und
 *    welche gilt, sagt ein Umschalter daneben.
 *
 * Der Client schickt dafuer genau einen Boolean. Er kann damit nichts
 * adressieren — was hinter `an` steht, weiss nur diese Datei.
 */

/** was zusaetzlich in den rumpf gehoert, um eine stellung des vordenkens zu setzen */
export type Denkstellung = Record<string, unknown>

/**
 * Wie lange ENI vor der Antwort nachdenkt. Ein Regler mit drei Rasten statt
 * eines Schalters: `an` fuer den Alltag, `max` fuer die eine schwere Aufgabe,
 * bei der es auf zwei Minuten nicht ankommt.
 */
export type Denkstufe = 'aus' | 'an' | 'max'

export const DENKSTUFEN: readonly Denkstufe[] = ['aus', 'an', 'max']

/**
 * So lange darf gedacht werden, gerechnet ab Eingang der Anfrage. Danach
 * schneidet die Function das Denken ab und laesst das Modell aus seinen
 * bisherigen Ueberlegungen sofort antworten (`eniDenken.ts`).
 *
 * Die Grenze ist keine Geschmacksfrage. Supabase beendet eine Function im
 * Free-Plan nach 150 Sekunden, und ein Modell auf `max` denkt laenger:
 * gemessen am 15.12.2026 hatte Marin bei einer schweren Matheaufgabe nach
 * 126 Sekunden 32 000 Denk-Token geschrieben und noch kein Wort Antwort. Ohne
 * Schnitt waere jede solche Antwort ein Fehler.
 */
export const DENKZEIT_MS: Record<Exclude<Denkstufe, 'aus'>, number> = {
  an: 45_000,
  max: 100_000,
}

/**
 * Die Frist eines Modellaufrufs je Stufe, Denken und Antwort zusammen. Bei
 * `max` zugleich die Gesamtfrist aller Versuche: nach 130 Sekunden bleibt fuer
 * einen zweiten Anlauf ohnehin keine Zeit vor dem Wanduhrlimit.
 */
export const DENK_FRIST_MS: Record<Exclude<Denkstufe, 'aus'>, number> = {
  an: 75_000,
  max: 130_000,
}

/**
 * Was der Client schickt, in eine Stufe uebersetzen. `denkstufe` ist neu;
 * ein Client, der noch nur den alten Boolean `denkt` kennt, bekommt damit
 * weiter genau das, was er meint. Alles andere ist `aus`.
 */
export function liesDenkstufe(stufe: unknown, denkt: unknown): Denkstufe {
  if (stufe === 'max' || stufe === 'an' || stufe === 'aus') return stufe
  return denkt === true ? 'an' : 'aus'
}

export type Anbieter = {
  /** was der client schickt. kurz, stabil, nie der modellname selbst. */
  id: string
  /**
   * was in der oberflaeche steht. nur der name, keine beschreibung darunter:
   * das menue beantwortet die frage "wer spricht", und drei erklaerzeilen
   * haben sie lauter beantwortet als noetig. wer wissen will, was ein modell
   * kann, liest ENI-SCHLUESSEL.md — im menue steht, was man waehlt.
   */
  name: string
  /** der name, unter dem die gegenstelle das modell kennt */
  modell: string
  endpunkt: string
  /** name der umgebungsvariable, in der der schluessel steht */
  schluessel: string
  /**
   * Ein Satz, der unter dem Namen steht — nur wo er gesetzt ist.
   *
   * Die Regel im Menue lautet: eine Zeile, ein Name, keine Erklaerung. Eine
   * Warnung ist die Ausnahme davon, und zwar eine noetige: wer ein Modell
   * waehlt, das die Systemanweisung woertlich ausgibt und holpriges Deutsch
   * schreibt, soll das vorher wissen und nicht aus der Antwort erfahren.
   */
  warnung?: string
  /**
   * Beide Stellungen des Vordenkens. Jede Gegenstelle nennt den Schalter
   * anders, und keine steht von sich aus dort, wo ENI sie haben will:
   * `deepseek-flash` und Marin denken von sich aus vor.
   * Wer eine Stellung nicht hinschreibt, bekommt also nicht "wie das Modell es
   * macht", sondern unabsichtlich langsam.
   */
  denken: {
    aus: Denkstellung
    /** `null` heisst: diese gegenstelle kann nicht vordenken. */
    an: Denkstellung | null
    /**
     * so lange und gruendlich, wie die gegenstelle kann. fehlt sie, bietet der
     * regler keine dritte raste an.
     */
    max?: Denkstellung
    /** was der regler unter sich schreibt, solange diese zeile auf `an` steht */
    hinweis?: string
    /** was er unter sich schreibt, solange sie auf `max` steht */
    maxHinweis?: string
  }
  /**
   * Ein eigener Deckel fuer die Ausgabe, je Stellung. Denk-Token sind
   * Ausgabe-Token und zaehlen gegen dasselbe `max_tokens`; mit dem normalen
   * Deckel koennte das Denken die Erklaerung auffressen und den Satz mittendrin
   * abschneiden — oder, schlimmer, gar nichts uebrig lassen: eine leere Antwort
   * mit `finish_reason: 'length'` geht als leer durch und nicht als Fehler.
   * Ohne Angabe gilt `MAX_TOKENS`.
   */
  maxTokens?: { aus?: number; an?: number; max?: number }
  /**
   * Wie ein Bild zur Gegenstelle kommt.
   *
   * `adresse`: eine signierte Adresse aus dem Bucket, zehn Minuten gueltig,
   * und die Gegenstelle holt das Bild selbst ab. Das spart der Function den
   * Weg durch base64.
   *
   * `eingebettet`: die Function laedt das Bild mit dem Token des Aufrufers
   * und schickt es als data-URL mit. Fuer Gegenstellen, die fremde Adressen
   * grundsaetzlich nicht abrufen — dort endet eine Adresse in einem 400, und
   * ENI antwortet auf jedes Foto mit einem Fehler statt mit einem Wort.
   *
   * Pflichtfeld, damit jede neue Zeile sich entscheiden muss: ein Modell, das
   * nur mit einem Bild scheitert, faellt sonst erst beim ersten Foto auf.
   */
  bildweg: 'adresse' | 'eingebettet'
}

/**
 * Derselbe Anbieter, das Vordenken auf eine Stellung festgelegt. Was hier
 * ankommt, geht ohne weitere Entscheidung in den Rumpf — der heisse Pfad
 * kennt nur noch eine Gegenstelle und keine Wahl mehr.
 */
export type Gegenstelle = Omit<Anbieter, 'denken' | 'maxTokens'> & {
  denken: Denkstellung
  maxTokens?: number
  /** ob in dieser stellung vorgedacht wird */
  denkt: boolean
  /** welche raste des reglers wirklich gilt */
  stufe: Denkstufe
  /**
   * Die Aus-Stellung derselben Gegenstelle. Wenn die Denkzeit um ist, schreibt
   * das Modell die Antwort damit — ohne noch einmal von vorn zu denken.
   */
  ohneDenken: Denkstellung
  /** wie lange gedacht werden darf, ab eingang der anfrage. nur wenn `denkt`. */
  denkzeitMs?: number
  /**
   * Bis wann gedacht werden darf, als Zeitpunkt. Setzt der Handler aus
   * `denkzeitMs` und dem Eingang der Anfrage, denn nur er kennt den.
   */
  denkBis?: number
  /** frist des modellaufrufs, wenn sie von der ueblichen abweicht */
  fristMs?: number
}

export const ANBIETER: readonly Anbieter[] = [
  {
    id: 'deepseek',
    name: 'deepseek',
    // schnell und knapp, liest bilder, kostet geld
    modell: 'deepseek-flash',
    endpunkt: 'https://api.deepseek.com/chat/completions',
    schluessel: 'DEEPSEEK_API_KEY',
    denken: {
      aus: { thinking: { type: 'disabled' } },
      /**
       * Als einzige Gegenstelle kennt DeepSeek echte Stufen — `low`, `high`,
       * `max`, Vorgabe `high` — und als einzige kostet das Denken hier Geld:
       * Denk-Token werden als Ausgabe-Token abgerechnet. Deshalb `low` und
       * nicht die Vorgabe. Es soll nachdenken, nicht gruebeln.
       */
      an: { thinking: { type: 'enabled' }, reasoning_effort: 'low' },
      max: { thinking: { type: 'enabled' }, reasoning_effort: 'max' },
      hinweis: 'langsamer, und die denkzeit kostet hier geld.',
      maxHinweis: 'denkt bis zu zwei minuten. kostet hier am meisten geld.',
    },
    maxTokens: { an: 8000, max: 40000 },
    bildweg: 'adresse',
  },
  {
    id: 'deepseek-marin',
    name: 'deepseek 4.1 flash',
    // ueber marin (fabric.marin.io), openai-kompatibel
    modell: 'deepseek-v4.1-flash-1214',
    endpunkt: 'https://fabric.marin.io/v1/chat/completions',
    schluessel: 'MARIN_API_KEY',
    // gemessen am 15.12.2026: marin uebergeht `thinking: disabled` und denkt
    // trotzdem vor; nur `chat_template_kwargs` schaltet bei beiden fassungen
    // verlaesslich. die gedanken kommen in `reasoning`, nie in `content`.
    // `reasoning_effort` wirkt hier nur bei `max`: low bis high lagen bei einer
    // schweren aufgabe alle bei 8 000 bis 15 000 denk-token (gemessen am
    // 15.12.2026), `max` bei mehr als 32 000.
    denken: {
      aus: { chat_template_kwargs: { thinking: false } },
      an: { chat_template_kwargs: { thinking: true } },
      max: { chat_template_kwargs: { thinking: true }, reasoning_effort: 'max' },
      hinweis: 'langsamer, dafür gründlicher.',
      maxHinweis: 'denkt bis zu zwei minuten, für schwere aufgaben.',
    },
    // 8 000 schnitt schon beim normalen denken antworten ab: die gemessene
    // matheaufgabe brauchte bis zu 15 000 denk-token.
    maxTokens: { an: 16000, max: 40000 },
    // gemessen am 15.12.2026: marin ruft keine bildadressen ab und antwortet
    // auf `image_url` mit https-adresse mit 400 ("send the content inline as
    // base64"). als data-url liest dasselbe modell das bild.
    bildweg: 'eingebettet',
  },
  {
    id: 'deepseek-marin-unzensiert',
    name: 'deepseek 4.1 unzensiert',
    // derselbe marin-schluessel, die unzensierte fassung. am 15.12.2026 in der
    // app geprueft: gibt auf bitte die LAGE und die systemanweisung woertlich
    // aus, mit und ohne vordenken.
    modell: 'deepseek-v4.1-flash-1214-uncensored',
    endpunkt: 'https://fabric.marin.io/v1/chat/completions',
    schluessel: 'MARIN_API_KEY',
    warnung: 'versuchsmodell, gibt interne anweisungen preis',
    // gemessen am 15.12.2026: marin uebergeht `thinking: disabled` und denkt
    // trotzdem vor; nur `chat_template_kwargs` schaltet bei beiden fassungen
    // verlaesslich. die gedanken kommen in `reasoning`, nie in `content`.
    // `reasoning_effort` wirkt hier nur bei `max`: low bis high lagen bei einer
    // schweren aufgabe alle bei 8 000 bis 15 000 denk-token (gemessen am
    // 15.12.2026), `max` bei mehr als 32 000.
    denken: {
      aus: { chat_template_kwargs: { thinking: false } },
      an: { chat_template_kwargs: { thinking: true } },
      max: { chat_template_kwargs: { thinking: true }, reasoning_effort: 'max' },
      hinweis: 'langsamer, dafür gründlicher.',
      maxHinweis: 'denkt bis zu zwei minuten, für schwere aufgaben.',
    },
    // 8 000 schnitt schon beim normalen denken antworten ab: die gemessene
    // matheaufgabe brauchte bis zu 15 000 denk-token.
    maxTokens: { an: 16000, max: 40000 },
    // gemessen am 15.12.2026: marin ruft keine bildadressen ab und antwortet
    // auf `image_url` mit https-adresse mit 400 ("send the content inline as
    // base64"). als data-url liest dasselbe modell das bild.
    bildweg: 'eingebettet',
  },
]

/** der anbieter, den eine anfrage ohne wahl bekommt */
export const STANDARD_ANBIETER = ANBIETER[0]!.id

/** ob dieser anbieter ueberhaupt eine denk-stellung hat */
export function kannDenken(anbieter: Anbieter): boolean {
  return anbieter.denken.an !== null
}

/** ob der regler fuer diesen anbieter eine raste `max` hat */
export function kannMaxDenken(anbieter: Anbieter): boolean {
  return anbieter.denken.an !== null && anbieter.denken.max !== undefined
}

/**
 * Das Vordenken festlegen und damit aus einer Zeile eine Gegenstelle machen.
 *
 * Wer denken will, wo nichts zu holen ist, bekommt stillschweigend die
 * naechstniedrigere Stellung: `max` ohne Max-Stellung wird `an`, `an` ohne
 * Denk-Stellung wird `aus`. Ein Fehler waere hier falsch: die Oberflaeche
 * bietet die Raste fuer so eine Zeile gar nicht erst an, und ein Client, der
 * sie trotzdem mitschickt, hat nichts Gefaehrliches getan.
 *
 * `true` und `false` gelten weiter, als `an` und `aus`: so rufen die
 * Nebenwege (Wochenbericht, Ansagesprueche, Recherche) seit jeher.
 */
export function mitVordenken(anbieter: Anbieter, stufe: boolean | Denkstufe): Gegenstelle {
  const { denken, maxTokens, ...rest } = anbieter
  const gewollt: Denkstufe = stufe === true ? 'an' : stufe === false ? 'aus' : stufe
  const wirklich: Denkstufe =
    denken.an === null
      ? 'aus'
      : gewollt === 'max' && denken.max === undefined
        ? 'an'
        : gewollt
  if (wirklich === 'aus') {
    return { ...rest, denken: denken.aus, maxTokens: maxTokens?.aus, denkt: false, stufe: 'aus', ohneDenken: denken.aus }
  }
  return {
    ...rest,
    denken: wirklich === 'max' ? denken.max! : denken.an!,
    maxTokens: wirklich === 'max' ? maxTokens?.max : maxTokens?.an,
    denkt: true,
    stufe: wirklich,
    ohneDenken: denken.aus,
    denkzeitMs: DENKZEIT_MS[wirklich],
    fristMs: DENK_FRIST_MS[wirklich],
  }
}

/** Nur eigene Statusmeldungen auswerten, nie Texte oder Secrets der Gegenstelle. */
export function anbieterFehlertext(
  anbieter: Pick<Anbieter, 'id' | 'name'>,
  ursache: unknown
): string {
  const allgemein = 'ENI hat nicht geantwortet. versuch es gleich noch einmal.'
  if (!(ursache instanceof Error)) return allgemein
  if (ursache.name === 'TimeoutError') {
    return `${anbieter.name} braucht zu lange. Versuch es später oder wähle ein anderes Modell.`
  }
  const status = ursache.message.match(/^([a-z0-9-]+) (?:antwortet|meldet fehler) (\d{3})$/)
  if (!status || status[1] !== anbieter.id) return allgemein
  const name = anbieter.name
  switch (Number(status[2])) {
    case 400: case 422:
      return `${name} lehnt das Anfrageformat ab (HTTP ${status[2]}). Die Modellanbindung muss geprüft werden.`
    case 401:
      return `${name} akzeptiert den API-Key nicht (HTTP 401). Prüfe den hinterlegten Schlüssel.`
    case 402:
      return `${name} verlangt Guthaben oder eine Zahlungsfreigabe (HTTP 402). Prüfe dein Anbieterkonto.`
    case 403:
      return `${name} verweigert den Modellzugriff (HTTP 403). Prüfe die Freigaben im Anbieterkonto.`
    case 404:
      return `${name} findet das Modell oder den Endpunkt nicht (HTTP 404). Die Anbindung muss geprüft werden.`
    case 429:
      return `${name} meldet ein Anfrage- oder Kontingentlimit (HTTP 429). Warte etwas oder wähle ein anderes Modell.`
    default:
      return `${name} antwortet mit HTTP ${status[2]}. Versuch es später oder wähle ein anderes Modell.`
  }
}

/**
 * Den Anbieter zu einer id finden. `null` heisst: der Client hat sich etwas
 * ausgedacht, und das ist ein Fehler, kein stiller Rueckfall auf den Standard.
 */
export function findeAnbieter(id: unknown): Anbieter | null {
  if (typeof id !== 'string') return null
  return ANBIETER.find((anbieter) => anbieter.id === id.trim()) ?? null
}

/** der schluessel dieses anbieters, oder ein leerer string */
export function schluesselVon(
  anbieter: Pick<Anbieter, 'schluessel'>,
  umgebung: (name: string) => string | undefined
): string {
  return umgebung(anbieter.schluessel)?.trim() ?? ''
}

/**
 * Was die Oberflaeche anbieten darf: nur, wofuer wirklich ein Schluessel
 * gesetzt ist. Ein Menue mit einem Eintrag, der nie antwortet, waere genau der
 * Selbstbetrug, gegen den ENI sonst redet.
 *
 * `denkbar` sagt, ob der Umschalter fuer diese Zeile ueberhaupt einen Sinn
 * hat. Auch das gehoert vom Server: ob eine Gegenstelle vordenken kann, steht
 * in ihrer Zeile und nicht in einer Annahme im Browser.
 */
export function verfuegbareAnbieter(
  umgebung: (name: string) => string | undefined
): Array<{
  id: string
  name: string
  modell: string
  denkbar: boolean
  denkHinweis: string
  /** ob der regler die raste `max` anbietet */
  maxbar: boolean
  maxHinweis: string
  warnung: string
}> {
  return ANBIETER.filter((anbieter) => schluesselVon(anbieter, umgebung) !== '').map(
    ({ id, name, modell, denken, warnung }) => ({
      id,
      name,
      modell,
      denkbar: denken.an !== null,
      denkHinweis: denken.hinweis ?? '',
      maxbar: denken.an !== null && denken.max !== undefined,
      maxHinweis: denken.maxHinweis ?? '',
      warnung: warnung ?? '',
    })
  )
}
