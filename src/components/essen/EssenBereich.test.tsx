/** @vitest-environment jsdom */

import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EssenBereich } from './EssenBereich'
import { MahlzeitenFehler } from '../../lib/mahlzeitenSpeicher'
import type { MahlzeitenSpeicher } from '../../lib/mahlzeitenSpeicher'
import type { Mahlzeit } from '../../lib/mahlzeiten'

afterEach(cleanup)

const HEUTE = '2026-12-11'

const doener: Mahlzeit = {
  id: 'doener',
  tag: HEUTE,
  name: 'Döner mit Pommes',
  kcal: 1050,
  protein: 45,
  quelle: 'eni',
  erstellt: '2026-12-11T12:05:00.000Z',
}
const frueh: Mahlzeit = { ...doener, id: 'frueh', name: 'Haferflocken', kcal: 420, protein: 15, erstellt: '2026-12-11T07:10:00.000Z' }
const gestern: Mahlzeit = { ...doener, id: 'gestern', tag: '2026-12-10', kcal: 2300, protein: null, erstellt: '2026-12-10T19:00:00.000Z' }

function speicherMit(start: Mahlzeit[]) {
  let alle = [...start]
  const speicher = {
    art: 'supabase' as const,
    lade: vi.fn(async () => [...alle]),
    legeAn: vi.fn(async (m: Mahlzeit) => {
      alle = [...alle, m]
    }),
    aendere: vi.fn(async (m: Mahlzeit) => {
      alle = alle.map((x) => (x.id === m.id ? m : x))
    }),
    loesche: vi.fn(async (id: string) => {
      alle = alle.filter((x) => x.id !== id)
    }),
  }
  return speicher satisfies MahlzeitenSpeicher
}

function zeige(speicher: MahlzeitenSpeicher | null, onEni?: () => void) {
  return render(
    <EssenBereich art="supabase" kontoId="konto-1" me="erijon" heute={HEUTE} onEni={onEni} speicher={speicher} />
  )
}

describe('der essensbereich', () => {
  it('zeigt heute in der reihenfolge des tages, die summe, protein und den schnitt davor', async () => {
    zeige(speicherMit([doener, frueh, gestern]), vi.fn())
    const bereich = await screen.findByRole('region', { name: 'essen' })
    await waitFor(() => expect(within(bereich).getByText('1.470')).toBeInTheDocument())
    const zeilen = within(bereich).getAllByRole('button', { name: /kilokalorien, ändern$/ })
    expect(zeilen.map((z) => z.getAttribute('aria-label'))).toEqual([
      'Haferflocken, 420 kilokalorien, ändern',
      'Döner mit Pommes, 1.050 kilokalorien, ändern',
    ])
    expect(within(zeilen[0]!).getByText('08:10')).toBeInTheDocument()
    expect(bereich).toHaveTextContent('60 g protein · ø 2.300 kcal an 1 von 7 tagen davor')
  })

  it('schickt zum foto an ENI und erklaert den weg, solange heute nichts steht', async () => {
    const onEni = vi.fn()
    zeige(speicherMit([gestern]), onEni)
    expect(await screen.findByText(/schick ENI ein foto von deinem essen/)).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'foto an ENI' }))
    expect(onEni).toHaveBeenCalledOnce()
  })

  it('traegt von hand ein und liest deutsche zahlen', async () => {
    const user = userEvent.setup()
    const speicher = speicherMit([])
    zeige(speicher, vi.fn())
    await user.click(await screen.findByRole('button', { name: 'essen von hand eintragen' }))
    const formular = screen.getByRole('form', { name: 'mahlzeit eintragen' })
    await user.type(within(formular).getByRole('textbox', { name: 'was' }), 'Lasagne')
    await user.type(within(formular).getByRole('textbox', { name: 'kcal' }), '1.100 kcal')
    await user.type(within(formular).getByRole('textbox', { name: 'protein g' }), '48')
    await user.click(within(formular).getByRole('button', { name: 'eintragen' }))

    await waitFor(() => expect(screen.queryByRole('form')).not.toBeInTheDocument())
    expect(speicher.legeAn).toHaveBeenCalledWith(
      expect.objectContaining({ tag: HEUTE, name: 'Lasagne', kcal: 1100, protein: 48, quelle: 'getippt' })
    )
    expect(screen.getByRole('button', { name: 'Lasagne, 1.100 kilokalorien, ändern' })).toBeInTheDocument()
  })

  it('erklaert eine fehlende zahl im formular und speichert nichts', async () => {
    const user = userEvent.setup()
    const speicher = speicherMit([])
    zeige(speicher, vi.fn())
    await user.click(await screen.findByRole('button', { name: 'essen von hand eintragen' }))
    await user.type(screen.getByRole('textbox', { name: 'was' }), 'Apfel')
    await user.type(screen.getByRole('textbox', { name: 'kcal' }), 'viel')
    await user.click(screen.getByRole('button', { name: 'eintragen' }))
    expect(screen.getByRole('alert')).toHaveTextContent('die kalorien fehlen, als zahl.')
    const kcal = screen.getByRole('textbox', { name: 'kcal' })
    expect(kcal).toHaveAttribute('aria-invalid', 'true')
    expect(kcal).toHaveAccessibleDescription('die kalorien fehlen, als zahl.')
    // nur das falsche feld ist markiert
    expect(screen.getByRole('textbox', { name: 'was' })).not.toHaveAttribute('aria-invalid')

    await user.clear(kcal)
    await user.type(kcal, '95')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: 'protein g' }), 'viel')
    await user.click(screen.getByRole('button', { name: 'eintragen' }))
    expect(screen.getByRole('alert')).toHaveTextContent('protein in gramm, als zahl, oder leer lassen.')
    expect(screen.getByRole('textbox', { name: 'protein g' })).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('textbox', { name: 'kcal' })).not.toHaveAttribute('aria-invalid')
    expect(speicher.legeAn).not.toHaveBeenCalled()
  })

  it('korrigiert ENIs schaetzung und loescht einen eintrag', async () => {
    const user = userEvent.setup()
    const speicher = speicherMit([doener, frueh])
    zeige(speicher, vi.fn())
    await user.click(await screen.findByRole('button', { name: 'Döner mit Pommes, 1.050 kilokalorien, ändern' }))
    const kcal = screen.getByRole('textbox', { name: 'kcal' })
    await user.clear(kcal)
    await user.type(kcal, '900')
    await user.click(screen.getByRole('button', { name: 'speichern' }))
    await waitFor(() => expect(speicher.aendere).toHaveBeenCalledWith({ ...doener, kcal: 900 }))
    expect(await screen.findByRole('button', { name: 'Döner mit Pommes, 900 kilokalorien, ändern' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Haferflocken, 420 kilokalorien, ändern' }))
    await user.click(screen.getByRole('button', { name: 'löschen' }))
    await waitFor(() => expect(speicher.loesche).toHaveBeenCalledWith('frueh'))
    expect(screen.queryByRole('button', { name: /Haferflocken/ })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'essen' })).toHaveTextContent('900kcal heute')
  })

  it('sagt ohne knopf, dass die tabelle fehlt, und zeigt sonst den fehler', async () => {
    const fehlt = speicherMit([])
    fehlt.lade.mockRejectedValue(new MahlzeitenFehler('essen ist in dieser umgebung noch nicht angelegt.', true))
    const { unmount } = zeige(fehlt, vi.fn())
    await waitFor(() => expect(fehlt.lade).toHaveBeenCalled())
    // In its own tab the card must not vanish into an empty panel, and it must
    // not offer a button that never saves.
    const bereich = await screen.findByRole('region', { name: 'essen' })
    await waitFor(() => expect(bereich).toHaveTextContent('essen ist in dieser umgebung noch nicht angelegt.'))
    expect(within(bereich).queryByRole('button')).not.toBeInTheDocument()
    unmount()

    const kaputt = speicherMit([])
    kaputt.lade.mockRejectedValue(new MahlzeitenFehler('kein zugriff auf dein essen. melde dich neu an.'))
    zeige(kaputt, vi.fn())
    expect(await screen.findByRole('alert')).toHaveTextContent('kein zugriff auf dein essen')
  })

  it('bietet im prototyp kein foto an, eintragen geht trotzdem', async () => {
    zeige(speicherMit([]))
    expect(await screen.findByText('noch nichts heute.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'foto an ENI' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'essen eintragen' })).toBeInTheDocument()
  })

  it('kennzeichnet extern importierte KI-schaetzungen sichtbar in der liste', async () => {
    const extern: Mahlzeit = {
      id: 'ext-1',
      tag: HEUTE,
      name: 'Hähnchen-Bowl',
      kcal: 780,
      protein: 52,
      quelle: 'extern',
      erstellt: '2026-12-11T13:15:00.000Z',
    }
    zeige(speicherMit([frueh, extern]), vi.fn())
    const externZeile = await screen.findByRole('button', {
      name: 'Hähnchen-Bowl, 780 kilokalorien, externe KI, ändern',
    })
    expect(within(externZeile).getByText('externe KI')).toBeInTheDocument()
    // ENI entries stay unmarked so external AI imports stand out clearly.
    const eniZeile = screen.getByRole('button', { name: 'Haferflocken, 420 kilokalorien, ändern' })
    expect(within(eniZeile).queryByText('externe KI')).not.toBeInTheDocument()
  })
})
