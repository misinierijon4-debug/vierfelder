import { createClient } from 'npm:@supabase/supabase-js@2.112.4'
import type { GespeicherteMahlzeit } from '../_shared/mahlzeitImport.ts'
import { behandleMahlzeitMcp, type MahlzeitMcpDatenbank, type MahlzeitZeile } from '../_shared/mahlzeitMcp.ts'

/**
 * MCP-Connector fuer Claude: Mahlzeiten im Chat eintragen, anzeigen, eigene
 * Fehler loeschen. In claude.ai als eigener Connector mit der Adresse
 *
 *   <projekt>.supabase.co/functions/v1/mahlzeit-mcp/<MAHLZEIT_MCP_SECRET>
 *
 * verify_jwt = false: Claude meldet sich nicht mit einem Supabase-Konto an,
 * das Geheimnis im Pfad ersetzt das. Der service_role-Schluessel bleibt auf
 * dem Server; geschrieben wird nur fuer erijon mit quelle = 'extern'.
 */

const SPALTEN = 'id,tag,name,kcal,protein,quelle,erstellt'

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
  }
}

Deno.serve((request) =>
  behandleMahlzeitMcp(request, {
    umgebung: (name) => Deno.env.get(name),
    datenbank: erstelleDatenbank,
  })
)
