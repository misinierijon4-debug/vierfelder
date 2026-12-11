/**
 * Shared meal draft validation for both the web app and external Edge Functions.
 * Keeping validation in a single module prevents drift between UI checks and
 * server-side import checks.
 */

export type MahlzeitEntwurf = {
  name: string
  kcal: number
  /** Grams of protein; null means unestimated rather than 0 g. */
  protein: number | null
}

export const NAME_MAX = 80
/** Upper bound for a single large meal to catch typos without blocking feasts. */
export const KCAL_MAX = 5000
export const PROTEIN_MAX = 500

export type EntwurfFeld = 'name' | 'kcal' | 'protein'

export type EntwurfUrteil =
  | { ok: true; entwurf: MahlzeitEntwurf }
  /** Identifies which field failed validation so callers can report it cleanly. */
  | { ok: false; grund: string; feld: EntwurfFeld }

const GANZ = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 })

/** Formats integer kilocalories with German thousands separators (1050 -> "1.050"). */
export function formatKcal(kcal: number): string {
  return GANZ.format(kcal)
}

/**
 * Validates and normalizes meal name, kilocalories, and optional protein.
 * Uses identical rules across ENI cards, manual entry, and external imports.
 */
export function pruefeEntwurf(roh: { name: unknown; kcal: unknown; protein?: unknown }): EntwurfUrteil {
  const name = typeof roh.name === 'string' ? roh.name.trim().replace(/\s+/g, ' ') : ''
  if (!name) return { ok: false, grund: 'was war es? der name fehlt.', feld: 'name' }
  if (name.length > NAME_MAX) return { ok: false, grund: `der name hat höchstens ${NAME_MAX} zeichen.`, feld: 'name' }
  if (typeof roh.kcal !== 'number' || !Number.isFinite(roh.kcal)) {
    return { ok: false, grund: 'die kalorien sind keine zahl.', feld: 'kcal' }
  }
  const kcal = Math.round(roh.kcal)
  if (kcal < 0 || kcal > KCAL_MAX) {
    return { ok: false, grund: `kalorien gehen von 0 bis ${formatKcal(KCAL_MAX)}.`, feld: 'kcal' }
  }
  let protein: number | null = null
  if (roh.protein !== undefined && roh.protein !== null) {
    if (typeof roh.protein !== 'number' || !Number.isFinite(roh.protein)) {
      return { ok: false, grund: 'das protein ist keine zahl.', feld: 'protein' }
    }
    protein = Math.round(roh.protein)
    if (protein < 0 || protein > PROTEIN_MAX) {
      return { ok: false, grund: `protein geht von 0 bis ${PROTEIN_MAX} g.`, feld: 'protein' }
    }
  }
  return { ok: true, entwurf: { name, kcal, protein } }
}
