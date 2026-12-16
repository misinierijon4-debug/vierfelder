import { describe, expect, it } from 'vitest'
import { MAX_RECHERCHE_QUELLEN } from '../../supabase/functions/_shared/eniWebRecherche.ts'

const migrationen = import.meta.glob('../../supabase/migrations/*_eni_quellen_mehr.sql', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>

const sql = Object.values(migrationen)[0] ?? ''

describe('mehr quellen je antwort', () => {
  it('liegt genau einmal als forward-fix-migration vor', () => {
    expect(Object.keys(migrationen)).toHaveLength(1)
  })

  it('hebt nur die obergrenze von nr und laesst daten und rechte in ruhe', () => {
    expect(sql).toMatch(/drop constraint eni_quellen_nr_check,\s*add constraint eni_quellen_nr_check check \(nr between 1 and 20\);/)
    const ohneKommentare = sql.replace(/--.*$/gm, '')
    expect(ohneKommentare).not.toMatch(/\b(?:update|delete|insert|policy|grant|revoke)\b/i)
  })

  it('reicht fuer die groesste recherche', () => {
    const grenze = Number(sql.match(/nr between 1 and (\d+)/)?.[1])
    expect(MAX_RECHERCHE_QUELLEN).toBeLessThanOrEqual(grenze)
  })
})
