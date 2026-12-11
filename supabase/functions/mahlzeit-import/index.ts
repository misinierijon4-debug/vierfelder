import { createClient } from 'npm:@supabase/supabase-js@2.112.4'
import {
  behandleMahlzeitImport,
  type GespeicherteMahlzeit,
  type MahlzeitImportDatenbank,
} from '../_shared/mahlzeitImport.ts'

/**
 * Bridge Edge Function for importing externally estimated meals (e.g. from Muse or Claude).
 *
 *   POST /functions/v1/mahlzeit-import
 *   x-mahlzeit-secret: <MAHLZEIT_IMPORT_SECRET>
 *   content-type: application/json
 *   {"name": "Döner mit Pommes", "kcal": 1050, "protein": 45, "tag": "2026-12-11"}
 *
 * Deployed with verify_jwt = false because external callers authenticate via
 * MAHLZEIT_IMPORT_SECRET instead of a user JWT. The service-role key stays
 * strictly server-side and writes solely to Erijon's rows with quelle = 'extern'.
 */

function erstelleDatenbank(url: string, serviceKey: string): MahlzeitImportDatenbank {
  const client = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  return {
    async findePerson(person) {
      const { data, error, status } = await client
        .from('profile')
        .select('id')
        .eq('person', person)
        .maybeSingle()
      return { id: data?.id ?? null, error, status }
    },
    async speichereMahlzeit(zeile) {
      const { data, error, status } = await client
        .from('mahlzeiten')
        .insert(zeile)
        .select('id,tag,name,kcal,protein,quelle,erstellt')
        .single()
      return { data: (data as GespeicherteMahlzeit | null) ?? null, error, status }
    },
  }
}

Deno.serve((request) =>
  behandleMahlzeitImport(request, {
    umgebung: (name) => Deno.env.get(name),
    datenbank: erstelleDatenbank,
  })
)
