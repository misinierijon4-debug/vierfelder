import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Mahlzeit, MahlzeitQuelle } from './mahlzeiten'
import type { UserId } from './types'

/**
 * Wo die Mahlzeiten liegen. Zwei Modi wie ueberall in der App: die Tabelle
 * `mahlzeiten` mit Anmeldung, localStorage im Prototyp.
 *
 * Bewusst nicht im grossen `Backend` und nicht im Store: Essen ist kein
 * Duellfeld, braucht weder Realtime noch Offline-Stand noch Wochenabschluss,
 * und wer die Anzeigetafel oeffnet, soll dafuer keine Zeile mehr laden. Der
 * Essensbereich und ENIs Karte holen sich den Speicher selbst, wenn sie ihn
 * brauchen.
 */
export type MahlzeitenSpeicher = {
  readonly art: 'lokal' | 'supabase'
  /** die eigenen mahlzeiten ab diesem tag (yyyy-mm-dd), aelteste zuerst */
  lade(seit: string): Promise<Mahlzeit[]>
  /** legt an. dieselbe id ein zweites mal legt nichts an und ist kein fehler */
  legeAn(m: Mahlzeit): Promise<void>
  /** aendert name, kalorien und protein einer eigenen mahlzeit */
  aendere(m: Mahlzeit): Promise<void>
  loesche(id: string): Promise<void>
}

/**
 * Ein Fehler mit einem Satz, den man zeigen kann. `fehlt` heisst: die Tabelle
 * ist in dieser Umgebung noch nicht angelegt. Dann blendet sich der Bereich
 * aus, statt einen Knopf anzubieten, der nie etwas speichert.
 */
export class MahlzeitenFehler extends Error {
  readonly fehlt: boolean

  constructor(message: string, fehlt = false) {
    super(message)
    this.name = 'MahlzeitenFehler'
    this.fehlt = fehlt
  }
}

const SPALTEN = 'id,tag,name,kcal,protein,quelle,erstellt'

type Zeile = {
  id: string
  tag: string
  name: string
  kcal: number
  protein: number | null
  quelle: string
  erstellt: string
}

function ausZeile(z: Zeile): Mahlzeit {
  // Preserve known sources from the database; fall back to manual for unexpected values.
  const quelle: MahlzeitQuelle = z.quelle === 'eni' || z.quelle === 'extern' ? z.quelle : 'getippt'
  return {
    id: z.id,
    tag: z.tag,
    name: z.name,
    kcal: Number(z.kcal),
    protein: z.protein === null || z.protein === undefined ? null : Number(z.protein),
    quelle,
    erstellt: z.erstellt,
  }
}

function fehlerAus(error: { code?: string; message?: string }): MahlzeitenFehler {
  // PGRST205: PostgREST kennt die Tabelle nicht. 42P01: PostgreSQL auch nicht.
  if (error.code === 'PGRST205' || error.code === '42P01') {
    return new MahlzeitenFehler('essen ist in dieser umgebung noch nicht angelegt.', true)
  }
  if (error.code === '42501' || error.code === 'PGRST301') {
    return new MahlzeitenFehler('kein zugriff auf dein essen. melde dich neu an.')
  }
  return new MahlzeitenFehler('hat nicht geklappt. versuch es gleich noch einmal.')
}

/** mit anmeldung: die tabelle `mahlzeiten`, nur die eigenen zeilen (rls) */
export function supabaseMahlzeiten(
  kontoId: string,
  klient: SupabaseClient | null = supabase
): MahlzeitenSpeicher {
  const db = () => {
    if (!klient) throw new MahlzeitenFehler('essen eintragen geht nur mit anmeldung.')
    return klient
  }
  return {
    art: 'supabase',

    async lade(seit) {
      const { data, error } = await db()
        .from('mahlzeiten')
        .select(SPALTEN)
        .eq('user_id', kontoId)
        .gte('tag', seit)
        .order('erstellt', { ascending: true })
        .limit(500)
      if (error) throw fehlerAus(error)
      return ((data ?? []) as Zeile[]).map(ausZeile)
    },

    async legeAn(m) {
      const { error } = await db().from('mahlzeiten').insert({
        id: m.id,
        user_id: kontoId,
        tag: m.tag,
        name: m.name,
        kcal: m.kcal,
        protein: m.protein,
        quelle: m.quelle,
      })
      // 23505: die id gibt es schon, die mahlzeit steht also da
      if (error && error.code !== '23505') throw fehlerAus(error)
    },

    async aendere(m) {
      const { data, error } = await db()
        .from('mahlzeiten')
        .update({ name: m.name, kcal: m.kcal, protein: m.protein })
        .eq('id', m.id)
        .eq('user_id', kontoId)
        .select('id')
      if (error) throw fehlerAus(error)
      if (!data?.length) throw new MahlzeitenFehler('diesen eintrag gibt es nicht mehr.')
    },

    async loesche(id) {
      const { error } = await db().from('mahlzeiten').delete().eq('id', id).eq('user_id', kontoId)
      if (error) throw fehlerAus(error)
    },
  }
}

const LOKAL_KEY = 'vierfelder.mahlzeiten.v1'

type LokaleZeile = Mahlzeit & { user: UserId }

function istLokaleZeile(wert: unknown): wert is LokaleZeile {
  if (!wert || typeof wert !== 'object') return false
  const z = wert as Record<string, unknown>
  return (
    typeof z.id === 'string' &&
    (z.user === 'erijon' || z.user === 'koray') &&
    typeof z.tag === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(z.tag) &&
    typeof z.name === 'string' &&
    typeof z.kcal === 'number' && Number.isFinite(z.kcal) &&
    (z.protein === null || (typeof z.protein === 'number' && Number.isFinite(z.protein))) &&
    (z.quelle === 'eni' || z.quelle === 'getippt' || z.quelle === 'extern') &&
    typeof z.erstellt === 'string'
  )
}

function liesLokal(): LokaleZeile[] {
  let roh: string | null
  try {
    roh = localStorage.getItem(LOKAL_KEY)
  } catch {
    throw new MahlzeitenFehler('der speicher dieses browsers ist nicht lesbar.')
  }
  if (roh === null) return []
  let wert: unknown
  try {
    wert = JSON.parse(roh)
  } catch {
    // nicht still ueberschreiben: der naechste eintrag wuerde sonst alles loeschen
    throw new MahlzeitenFehler('der lokale speicher für essen ist beschädigt.')
  }
  if (!Array.isArray(wert)) throw new MahlzeitenFehler('der lokale speicher für essen ist beschädigt.')
  return wert.filter(istLokaleZeile)
}

function schreibeLokal(zeilen: LokaleZeile[]) {
  try {
    localStorage.setItem(LOKAL_KEY, JSON.stringify(zeilen))
  } catch {
    throw new MahlzeitenFehler('der speicher dieses browsers ist voll oder gesperrt.')
  }
}

function ohnePerson({ user: _user, ...mahlzeit }: LokaleZeile): Mahlzeit {
  return mahlzeit
}

/** der prototyp: localStorage, getrennt nach der person, die gerade dran ist */
export function lokaleMahlzeiten(me: UserId): MahlzeitenSpeicher {
  return {
    art: 'lokal',

    async lade(seit) {
      return liesLokal()
        .filter((z) => z.user === me && z.tag >= seit)
        .sort((a, b) => a.erstellt.localeCompare(b.erstellt))
        .map(ohnePerson)
    },

    async legeAn(m) {
      const alle = liesLokal()
      if (alle.some((z) => z.id === m.id)) return
      schreibeLokal([...alle, { ...m, user: me }])
    },

    async aendere(m) {
      const alle = liesLokal()
      const i = alle.findIndex((z) => z.id === m.id && z.user === me)
      if (i === -1) throw new MahlzeitenFehler('diesen eintrag gibt es nicht mehr.')
      alle[i] = { ...alle[i]!, name: m.name, kcal: m.kcal, protein: m.protein }
      schreibeLokal(alle)
    },

    async loesche(id) {
      schreibeLokal(liesLokal().filter((z) => !(z.id === id && z.user === me)))
    },
  }
}

/** der speicher, der zum datenmodus passt. ohne konto gibt es im supabase-modus keinen */
export function mahlzeitenSpeicher(
  art: 'lokal' | 'supabase',
  kontoId: string | null,
  me: UserId
): MahlzeitenSpeicher | null {
  if (art === 'supabase') return kontoId ? supabaseMahlzeiten(kontoId) : null
  return lokaleMahlzeiten(me)
}

/** eine neue mahlzeit, wie sie aus ENIs karte oder dem formular kommt */
export function neueMahlzeit(
  id: string,
  tag: string,
  entwurf: Pick<Mahlzeit, 'name' | 'kcal' | 'protein'>,
  quelle: MahlzeitQuelle,
  jetzt: Date = new Date()
): Mahlzeit {
  return { id, tag, ...entwurf, quelle, erstellt: jetzt.toISOString() }
}
