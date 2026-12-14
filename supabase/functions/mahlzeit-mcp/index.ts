import { createClient } from 'npm:@supabase/supabase-js@2.112.4'
import type { GespeicherteMahlzeit } from '../_shared/mahlzeitImport.ts'
import { behandleMahlzeitMcp, type MahlzeitMcpDatenbank, type MahlzeitZeile } from '../_shared/mahlzeitMcp.ts'

/**
 * MCP-Connector fuer Claude: Mahlzeiten im Chat eintragen, anzeigen, eigene
 * Fehler loeschen; dazu der Duell-Tracker (Wochenstand lesen, fuer erijon
 * heute eine getippte Einheit eintragen oder zuruecknehmen). In claude.ai als
 * eigener Connector mit der Adresse
 *
 *   <projekt>.supabase.co/functions/v1/mahlzeit-mcp/<MAHLZEIT_MCP_SECRET>
 *
 * verify_jwt = false: Claude meldet sich nicht mit einem Supabase-Konto an,
 * das Geheimnis im Pfad ersetzt das. Der service_role-Schluessel bleibt auf
 * dem Server; geschrieben wird nur fuer erijon: Mahlzeiten mit
 * quelle = 'extern', Einheiten ohne Wert.
 */

const SPALTEN = 'id,tag,name,kcal,protein,quelle,erstellt'
const EINHEIT_SPALTEN = 'id,user_id,bereich,tag,wert,von,erfasst,erstellt'
const ANSAGE_SPALTEN = 'von,an,feld,ziel,bis,ergebnis,version,stufe,einsatz,reaktion,bezug'

function erstelleDatenbank(url: string, serviceKey: string): MahlzeitMcpDatenbank {
  const client = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  return {
    async findePerson(person) {
      const { data, error, status } = await client.from('profile').select('id').eq('person', person).maybeSingle()
      return { id: data?.id ?? null, error, status }
    },
    async speichereMahlzeit(zeile) {
      const { data, error, status } = await client.from('mahlzeiten').insert(zeile).select(SPALTEN).single()
      return { data: (data as GespeicherteMahlzeit | null) ?? null, error, status }
    },
    async ladeTag(userId, tag) {
      const { data, error } = await client
        .from('mahlzeiten')
        .select(SPALTEN)
        .eq('user_id', userId)
        .eq('tag', tag)
        .order('erstellt', { ascending: true })
      return { data: (data as MahlzeitZeile[] | null) ?? null, error }
    },
    async loescheExtern(userId, id) {
      const { data, error } = await client
        .from('mahlzeiten')
        .delete()
        .eq('id', id)
        .eq('user_id', userId)
        .eq('quelle', 'extern')
        .select('id')
      return { geloescht: Array.isArray(data) && data.length > 0, error }
    },

    // ------------------------------------------------------ duell-tracker
    async ladeProfile() {
      const { data, error, status } = await client.from('profile').select('id,person')
      return { data: (data as { id: string; person: string }[] | null) ?? null, error, status }
    },
    async ladeEinheiten(von, bis) {
      const { data, error } = await client.from('einheiten').select(EINHEIT_SPALTEN).gte('tag', von).lte('tag', bis)
      return { data: (data as Record<string, unknown>[] | null) ?? null, error }
    },
    async ladeAufenthalte(abIso, vorIso) {
      const { data, error } = await client
        .from('aufenthalte')
        .select('id,user_id,bereich,ankunft,abgang')
        .gte('ankunft', abIso)
        .lt('ankunft', vorIso)
      return { data: (data as Record<string, unknown>[] | null) ?? null, error }
    },
    async ladeGewicht(von, bis, mitQuelle) {
      const { data, error } = await client
        .from('gewicht')
        .select(mitQuelle ? 'user_id,tag,quelle' : 'user_id,tag')
        .gte('tag', von)
        .lte('tag', bis)
      return { data: (data as Record<string, unknown>[] | null) ?? null, error }
    },
    async ladeAnsagen(von, bis) {
      const { data, error } = await client.from('duell_ansagen').select(ANSAGE_SPALTEN).gte('bis', von).lte('bis', bis)
      return { data: (data as Record<string, unknown>[] | null) ?? null, error }
    },
    async legeEinheitAn(zeile) {
      // wie die app (`schreibeUndBestaetigeEinheit`): dieselbe id zweimal legt
      // nichts an, danach wird gelesen, was unter der id wirklich steht
      const schreiben = await client.from('einheiten').upsert(zeile, { onConflict: 'id', ignoreDuplicates: true })
      if (schreiben.error || schreiben.status === 0) return { data: null, error: schreiben.error, status: schreiben.status }
      const { data, error, status } = await client
        .from('einheiten')
        .select('id,user_id,bereich,tag,wert')
        .eq('id', zeile.id)
        .maybeSingle()
      return { data: (data as Record<string, unknown> | null) ?? null, error, status }
    },
    async loescheGetippteEinheit(userId, id) {
      const { data, error } = await client
        .from('einheiten')
        .delete()
        .eq('id', id)
        .eq('user_id', userId)
        .is('wert', null)
        .select('id')
      return { geloescht: Array.isArray(data) && data.length > 0, error }
    },
  }
}

Deno.serve((request) =>
  behandleMahlzeitMcp(request, {
    umgebung: (name) => Deno.env.get(name),
    datenbank: erstelleDatenbank,
  })
)
