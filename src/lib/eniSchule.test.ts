import { describe, expect, it } from 'vitest'
import { leistenNamen, liesStart, ohneSchulzeichen, teileSchulbloecke, type SchulTeil } from './eniSchule'

/** nur die form des baums, ohne text: macht die tests lesbar */
function form(teile: SchulTeil[]): unknown[] {
  return teile.map((teil) => {
    if (teil.art === 'text') return teil.text.trim()
    const k = teil.kopf
    const name = k.art === 'aufgabe' ? `aufgabe ${k.nummer}` : k.art === 'ergebnis' ? `ergebnis ${k.urteil ?? '-'}` : k.sorte
    return { [name]: form(teil.kinder) }
  })
}

describe('der kopf einer aufgabe', () => {
  const kopf = (zeile: string) => {
    const start = liesStart(zeile)
    return start?.kopf.art === 'aufgabe' ? { nummer: start.kopf.nummer, titel: start.kopf.titel } : null
  }

  it('liest nummer und titel so, wie sie auf dem blatt stehen', () => {
    expect(kopf(':::aufgabe 1a Ableitungen erstellen')).toEqual({ nummer: '1a', titel: 'Ableitungen erstellen' })
    expect(kopf(':::aufgabe 1a) Ableitungen erstellen')).toEqual({ nummer: '1a', titel: 'Ableitungen erstellen' })
    expect(kopf(':::aufgabe 1 a) Ableitungen')).toEqual({ nummer: '1a', titel: 'Ableitungen' })
    expect(kopf(':::aufgabe 1.a Ableitungen')).toEqual({ nummer: '1a', titel: 'Ableitungen' })
    expect(kopf(':::aufgabe 1b · Ist aac in K?')).toEqual({ nummer: '1b', titel: 'Ist aac in K?' })
    expect(kopf(':::aufgabe 3.2: Wahrscheinlichkeit')).toEqual({ nummer: '3.2', titel: 'Wahrscheinlichkeit' })
    expect(kopf(':::aufgabe a) Gib fünf Wörter an')).toEqual({ nummer: 'a', titel: 'Gib fünf Wörter an' })
    expect(kopf('::: Aufgabe 2b: Grammatik')).toEqual({ nummer: '2b', titel: 'Grammatik' })
  })

  it('macht aus dem ersten buchstaben eines wortes keine teilaufgabe', () => {
    expect(kopf(':::aufgabe 2 Grammatik erzeugen')).toEqual({ nummer: '2', titel: 'Grammatik erzeugen' })
    expect(kopf(':::aufgabe Ableitungen erstellen')).toEqual({ nummer: '', titel: 'Ableitungen erstellen' })
    expect(kopf(':::aufgabe A und B vergleichen')).toEqual({ nummer: '', titel: 'A und B vergleichen' })
    expect(kopf(':::aufgabe 2023 war ein Jahr')).toEqual({ nummer: '', titel: '2023 war ein Jahr' })
  })

  it('kennt nur die eigenen namen, ein fremder container bleibt text', () => {
    expect(liesStart(':::note Hallo')).toBeNull()
    expect(liesStart('::: ')).toBeNull()
    expect(liesStart('Text mit ::: mittendrin')).toBeNull()
  })
})

describe('das ergebnis', () => {
  const urteil = (zeile: string) => {
    const start = liesStart(zeile)
    return start?.kopf.art === 'ergebnis' ? { urteil: start.kopf.urteil, inhalt: start.inhalt } : null
  }

  it('liest richtig und falsch auch in anderen worten', () => {
    expect(urteil(':::ergebnis richtig')).toEqual({ urteil: 'richtig', inhalt: '' })
    expect(urteil(':::ergebnis gültig')).toEqual({ urteil: 'richtig', inhalt: '' })
    expect(urteil(':::ergebnis falsch')).toEqual({ urteil: 'falsch', inhalt: '' })
    expect(urteil(':::ergebnis: ungültig')).toEqual({ urteil: 'falsch', inhalt: '' })
  })

  it('nimmt, was hinter dem urteil steht, als inhalt', () => {
    expect(urteil(':::ergebnis richtig: $aac \\in K$')).toEqual({ urteil: 'richtig', inhalt: '$aac \\in K$' })
    expect(urteil(':::ergebnis $x = 3$')).toEqual({ urteil: null, inhalt: '$x = 3$' })
    expect(urteil(':::ergebnis neutral x = 3')).toEqual({ urteil: null, inhalt: 'x = 3' })
  })
})

describe('aufgaben und kaesten in einer antwort', () => {
  it('baut aus karten, kaesten und ergebnis einen baum', () => {
    const text = [
      'Ich habe beide Aufgaben gelöst.',
      '',
      ':::aufgabe 1a Ist aac in K?',
      'Wir leiten ab:',
      '$$S \\Rightarrow aac$$',
      ':::merke',
      'Eine Ableitung zeigt jeden Schritt.',
      ':::',
      ':::ergebnis richtig',
      '$aac \\in K$',
      ':::',
      ':::',
      '',
      'Das war es.',
    ].join('\n')
    expect(form(teileSchulbloecke(text))).toEqual([
      'Ich habe beide Aufgaben gelöst.',
      {
        'aufgabe 1a': [
          'Wir leiten ab:\n$$S \\Rightarrow aac$$',
          { merke: ['Eine Ableitung zeigt jeden Schritt.'] },
          { 'ergebnis richtig': ['$aac \\in K$'] },
        ],
      },
      'Das war es.',
    ])
  })

  it('schliesst eine vergessene karte, sobald die naechste beginnt', () => {
    const text = ':::aufgabe 1a\nErste.\n:::aufgabe 1b\nZweite.\n:::'
    expect(form(teileSchulbloecke(text))).toEqual([{ 'aufgabe 1a': ['Erste.'] }, { 'aufgabe 1b': ['Zweite.'] }])
  })

  it('stellt keinen kasten in einen kasten', () => {
    const text = ':::aufgabe 1\n:::merke\nRegel.\n:::ergebnis falsch\nNein.\n:::\nNoch Text.\n:::'
    expect(form(teileSchulbloecke(text))).toEqual([
      { 'aufgabe 1': [{ merke: ['Regel.'] }, { 'ergebnis falsch': ['Nein.'] }, 'Noch Text.'] },
    ])
  })

  it('zeigt eine halbe karte im strom schon als karte', () => {
    expect(form(teileSchulbloecke(':::aufgabe 2a Grammatik\nS → aS'))).toEqual([{ 'aufgabe 2a': ['S → aS'] }])
    // der kopf der naechsten karte ist erst halb da
    expect(form(teileSchulbloecke(':::aufgabe 2a\nFertig.\n:::\n:::auf'))).toEqual([{ 'aufgabe 2a': ['Fertig.'] }])
  })

  it('nimmt einen kasten in einer zeile', () => {
    expect(form(teileSchulbloecke(':::merke Leere Wörter zählen nicht. :::\nWeiter.'))).toEqual([
      { merke: ['Leere Wörter zählen nicht.'] },
      'Weiter.',
    ])
  })

  it('laesst codebloecke code und ein einzelnes ::: ohne offenen container stehen', () => {
    const text = '```\n:::aufgabe 1\n```\n:::\nText.'
    expect(form(teileSchulbloecke(text))).toEqual(['```\n:::aufgabe 1\n```', 'Text.'])
  })

  it('aendert an einer antwort ohne container nichts', () => {
    const text = 'Erster Absatz.\n\n- Punkt\n- Punkt'
    expect(teileSchulbloecke(text)).toEqual([{ art: 'text', text }])
  })
})

describe('kopieren und vorlesen', () => {
  it('macht aus den zeichen lesbare woerter', () => {
    const text = [
      ':::aufgabe 1a Ableitungen',
      'Schritt.',
      ':::merke',
      'Regel.',
      ':::',
      ':::ergebnis richtig',
      'aac gehört dazu.',
      ':::',
      ':::',
      ':::melden Die Grammatik erzeugt nur gerade Anzahlen. :::',
    ].join('\n')
    expect(ohneSchulzeichen(text)).toBe(
      [
        'Aufgabe 1a: Ableitungen',
        'Schritt.',
        'Merke:',
        'Regel.',
        'Ergebnis (richtig):',
        'aac gehört dazu.',
        'Wenn du drankommst: Die Grammatik erzeugt nur gerade Anzahlen.',
      ].join('\n')
    )
  })

  it('laesst text ohne container gleich', () => {
    const text = '**Fett** und $x^2$.\n\n```\n:::\n```'
    expect(ohneSchulzeichen(text)).toBe(text)
  })
})

describe('die sprungleiste', () => {
  it('nimmt die nummer vom blatt und sonst die stelle', () => {
    expect(leistenNamen(['1a', '', '2'])).toEqual(['1a', '2', '2'])
  })
})
