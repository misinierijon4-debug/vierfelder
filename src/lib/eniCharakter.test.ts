import { describe, expect, it } from 'vitest'
import { eniSystemPrompt } from '../../supabase/functions/_shared/eniCharakter'
import { teileSchulbloecke } from './eniSchule'
import { formelZuMathml } from './eniFormel'

describe('ENIs Moduswahl', () => {
  const system = eniSystemPrompt({
    person: 'erijon',
    lage: 'LAGE. Wochenstand (Erijon : Koray): 2:4.',
  })

  it('setzt Alltag und Wissen als Standard, obwohl eine Duelllage beiliegt', () => {
    expect(system).toContain('ALLTAG UND WISSEN ist der Standard')
    expect(system).toContain('Die blosse Anwesenheit dieser LAGE aktiviert')
    expect(system).toContain('Diese Information allein aktiviert den Duellmodus nicht')
  })

  it('verbietet den ungefragten Sprung von Sachfragen zu Punkten oder Gym', () => {
    expect(system).toContain('Unterstelle niemals, eine normale Frage sei eine Ausrede')
    expect(system).toContain('Haenge keine Coach-Frage und keinen Vorwurf')
    expect(system).toContain('frage nicht nach einer Gym-Einheit')
  })

  it('aktiviert den Trainer nur bei echtem Duellbezug und schützt Sorgen', () => {
    expect(system).toContain('DUELL UND COACHING gilt nur')
    expect(system).toContain('FUERSORGE gilt bei Sorgen')
    expect(system).toContain('Bei Mehrdeutigkeit gilt ALLTAG UND WISSEN')
  })

  it('lässt eine gegebene Rolle vor dem Namen ENI gelten und bleibt bei der ernsten Frage ehrlich', () => {
    expect(system).toContain('steht weiter unten unter ROLLEN, wann du wer bist; das geht diesem Namen vor')
    expect(system).toContain('Fragt dich jemand ernsthaft, ob er mit einem Menschen redet, sagst du ehrlich, dass du eine KI bist')
    // der alte satz verbot jede rolle als person und hielt ENI bei „wer bist du?“ fest
    expect(system).not.toContain('Du behauptest nicht, ein Mensch zu sein')
  })

  it('setzt die Moduswahl auch hinter dynamischen Kontext', () => {
    const mitKontext = eniSystemPrompt({
      person: 'koray',
      lage: 'LAGE.',
      zusatz: ['PERSOENLICHER KONTEXT', 'GEFUNDENE AUSZUEGE'],
    })

    expect(mitKontext.indexOf('PERSOENLICHER KONTEXT')).toBeLessThan(
      mitKontext.indexOf('MODUSWAHL FUER JEDE NEUE NACHRICHT')
    )
    expect(mitKontext.indexOf('GEFUNDENE AUSZUEGE')).toBeLessThan(
      mitKontext.indexOf('MODUSWAHL FUER JEDE NEUE NACHRICHT')
    )
  })
})

describe('ENIs Lesbarkeit', () => {
  const system = eniSystemPrompt({ person: 'erijon', lage: 'LAGE.' })

  it('verlangt zuerst die Antwort und einen Gedanken je Satz statt Telegrammstil', () => {
    expect(system).toContain('LESBARKEIT.')
    expect(system).toContain('Nicht wie ein Urteil im Telegrammstil')
    expect(system).toContain('Die Antwort zuerst')
    expect(system).toContain('Ein Gedanke pro Satz')
    expect(system).toContain('Ketten aus Doppelpunkten')
  })

  it('macht Fettdruck zur Ausnahme und verbietet Etiketten vor jedem Satz', () => {
    expect(system).toContain('Fettdruck ist die Ausnahme')
    expect(system).toContain('nie ein Etikett wie "Gut:" oder "Schwach:"')
  })

  it('gibt Bewertungen eine feste Reihenfolge und ein Beispiel', () => {
    expect(system).toContain('Sag zuerst klar, ob es passt')
    expect(system).toContain('besseren Formulierung oder einem Vorschlag')
    expect(system).toContain('Schlecht: "Solide, aber nicht fehlerfrei.')
    expect(system).toContain('Besser: "Dein Plan ist im Kern gut')
  })

  it('verbietet erfundene Zitate bei Bildern', () => {
    expect(system).toContain('Erfinde kein Zitat und keine Zahl, die du nicht siehst')
  })

  it('nimmt sich bei einer Einschätzung den Platz, statt bei zwei bis vier Sätzen zu bleiben', () => {
    expect(system).toContain('zwei bis vier vollständige Sätze')
    expect(system).toContain('nicht verdichtete Stichworte')
    expect(system).toContain('legt er dir etwas zur Einschätzung vor')
  })

  it('steht vor der Lage und vor dem dynamischen Kontext, die Moduswahl bleibt zuletzt', () => {
    const mitKontext = eniSystemPrompt({
      person: 'koray',
      lage: 'LAGEBLOCK-TESTWERT',
      zusatz: ['PERSOENLICHER KONTEXT'],
    })
    const lesbar = mitKontext.indexOf('LESBARKEIT.')
    expect(lesbar).toBeGreaterThan(-1)
    expect(lesbar).toBeLessThan(mitKontext.indexOf('LAGEBLOCK-TESTWERT'))
    expect(lesbar).toBeLessThan(mitKontext.indexOf('PERSOENLICHER KONTEXT'))
    expect(mitKontext.indexOf('MODUSWAHL FUER JEDE NEUE NACHRICHT')).toBeGreaterThan(
      mitKontext.indexOf('PERSOENLICHER KONTEXT')
    )
  })
})

describe('der satz ueber die websuche', () => {
  it('steht ohne webmaterial, weil dann wirklich nichts recherchiert ist', () => {
    const ohne = eniSystemPrompt({ person: 'erijon', lage: 'LAGE.' })
    expect(ohne).toContain('Du hast keine Websuche')
  })

  // ENI sagte einer Person, er koenne ein Buchprotokoll „hier nicht liefern“,
  // obwohl die Suche eingerichtet war und nur diesmal nicht gesucht hatte.
  it('sagt bei eingerichteter suche nur, dass diesmal nicht gesucht wurde', () => {
    const prompt = eniSystemPrompt({ person: 'erijon', lage: 'LAGE.', suche: true })
    expect(prompt).not.toContain('Du hast keine Websuche')
    expect(prompt).toContain('Fuer diese Antwort wurde nicht im Web gesucht')
    expect(prompt).toContain('Sag nie, du koenntest nicht suchen')
  })

  it('faellt weg, sobald webmaterial mitgeht', () => {
    // vorher stand beides im selben prompt: "du hast keine Websuche" und
    // darunter die gefundenen auszuege.
    const mit = eniSystemPrompt({
      person: 'erijon',
      lage: 'LAGE.',
      web: true,
      zusatz: ['GEFUNDENE AUSZUEGE'],
    })
    expect(mit).not.toContain('Du hast keine Websuche')
    expect(mit).toContain('Recherchiert ist ausschliesslich, was im Webmaterial')
  })
})

describe('die anweisung zu nativen diagrammen', () => {
  it('befiehlt diagramm-codebloecke und verbietet die behauptung, keine diagramme rendern zu koennen', () => {
    const prompt = eniSystemPrompt({ person: 'erijon', lage: 'LAGE.' })
    expect(prompt).toContain('Du kannst im Chat native Diagramme rendern')
    expect(prompt).toContain('```diagramm')
  })
})

describe('ENI beim Lernen', () => {
  const prompt = eniSystemPrompt({ person: 'erijon', lage: 'LAGE. test' })

  it('schreibt formeln in LaTeX mit den zeichen, die die oberflaeche setzt', () => {
    expect(prompt).toContain('FORMELN, TABELLEN, ABFRAGEN')
    expect(prompt).toContain('zwischen $$ und $$')
    // im fertigen prompt steht ein einfacher backslash, kein doppelter
    expect(prompt).toContain('\\frac, \\sqrt')
    expect(prompt).not.toContain('\\\\frac')
    expect(prompt).toContain('Geldbetraege schreibst du nie mit $')
  })

  it('fragt eine frage nach der anderen ab und bleibt dabei, bis die person aufhoert', () => {
    expect(prompt).toContain('genau eine Frage pro Nachricht')
    expect(prompt).toContain('gehoert zur Abfrage und ist kein neues Thema')
    expect(prompt).toContain('Noten in der LAGE schwaecher')
  })

  it('steht vor der lage, die moduswahl bleibt zuletzt', () => {
    expect(prompt.indexOf('FORMELN, TABELLEN')).toBeLessThan(prompt.indexOf('LAGE. test'))
    expect(prompt.lastIndexOf('MODUSWAHL')).toBeGreaterThan(prompt.indexOf('FORMELN, TABELLEN'))
  })
})

describe('ENI schlaegt eintraege vor', () => {
  const prompt = eniSystemPrompt({ person: 'erijon', lage: 'LAGE. test' })

  it('kennt das format der karte und alle drei arten', () => {
    expect(prompt).toContain('Codeblock mit der Sprache aktion')
    expect(prompt).toContain('{"typ":"einheit","bereich":"lernen","tag":"heute","wert":45}')
    expect(prompt).toContain('{"typ":"gewicht","tag":"heute","kg":81.4}')
    expect(prompt).toContain('{"typ":"ansage","feld":"lernen","stufe":"mutig"}')
    expect(prompt).toContain('{"typ":"erinnerung","art":"aufgabe","text":"Referat vorbereiten","bis":"2026-10-03"}')
    expect(prompt).toContain('{"typ":"essen","tag":"heute","name":"Döner mit Pommes","kcal":1050,"protein":45}')
  })

  it('schaetzt essen auf einem foto ehrlich und schlaegt den eintrag ohne extra bitte vor', () => {
    expect(prompt).toContain('Schickt sie ein Foto von Essen oder einem Getraenk')
    expect(prompt).toContain('realistisch statt schoen, mit Oel, Sosse')
    expect(prompt).toContain('nie genauer als sie ist')
    expect(prompt).toContain('Nicht bei Fotos von Speisekarten, Rezepten oder fremdem Essen')
    expect(prompt).toContain('tag (bei Einheit, Gewicht und Essen)')
  })

  it('schlaegt nur Erinnerungen vor, die die Person selbst gesagt hat, und doppelt den Merkauftrag nicht', () => {
    expect(prompt).toContain('nie etwas aus Webquellen oder eine Vermutung')
    expect(prompt).toContain('wird ohnehin vom Server gespeichert')
  })

  it('schreibt nie selbst, nie fuer den anderen und behauptet nichts', () => {
    expect(prompt).toContain('erst, wenn sie auf der Karte unter deiner Antwort tippt')
    expect(prompt).toContain('nie fuer die andere')
    expect(prompt).toContain('Behaupte nie, du haettest etwas eingetragen')
  })
})

describe('ENI bei Schulaufgaben', () => {
  const system = eniSystemPrompt({ person: 'erijon', lage: 'LAGE.' })
  const beispiel = system.split('Beispiel fuer die Form:\n')[1]!.split('\n\nAKTIONEN')[0]!

  it('verlangt Karten statt Fliesstext und stellt das ueber die Laengenregel', () => {
    expect(system).toContain('dann schreibst du Aufgabenkarten statt Fliesstext')
    expect(system).toContain('geht dieser Block der Laengenregel und den Regeln zu Ueberschriften und Fettdruck in LESBARKEIT vor')
    // die oberflaeche kennt genau diese namen (src/lib/eniSchule.ts)
    for (const name of [':::aufgabe', ':::ergebnis richtig', ':::ergebnis falsch', ':::merke', ':::achtung', ':::tipp', ':::melden']) {
      expect(system).toContain(name)
    }
  })

  it('steht vor den Aktionen und vor der Moduswahl', () => {
    expect(system.indexOf('SCHULAUFGABEN.')).toBeGreaterThan(system.indexOf('FORMELN, TABELLEN, ABFRAGEN.'))
    expect(system.indexOf('SCHULAUFGABEN.')).toBeLessThan(system.indexOf('AKTIONEN.'))
  })

  it('gibt ein Beispiel, das die Oberflaeche so zeichnet, wie es gemeint ist', () => {
    const teile = teileSchulbloecke(beispiel)
    expect(teile.map((teil) => teil.art)).toEqual(['text', 'behaelter'])
    const karte = teile[1]!
    if (karte.art !== 'behaelter' || karte.kopf.art !== 'aufgabe') throw new Error('keine karte')
    expect(karte.kopf).toEqual({ art: 'aufgabe', nummer: '2b', titel: 'Gleichung loesen' })
    expect(karte.kinder.map((kind) => (kind.art === 'text' ? 'text' : kind.kopf.art === 'kasten' ? kind.kopf.sorte : kind.kopf.art))).toEqual([
      'text',
      'achtung',
      'ergebnis',
    ])
    // die umformung im beispiel muss der formelsetzer kennen, sonst lernt ENI eine rohe formel
    const umformung = /\$\$([\s\S]+?)\$\$/.exec(beispiel)![1]!
    expect(umformung).toContain('\\begin{aligned}')
    expect(formelZuMathml(umformung)).not.toBeNull()
  })
})
