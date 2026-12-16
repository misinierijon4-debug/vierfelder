// Synthetischer Eingabebereich ohne Konto. Braucht `npm run dev -- --port 5201`.
import { createRequire } from 'node:module'
import { writeFile, unlink, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.ENI_PLAYWRIGHT || 'playwright')
const basis = process.env.ENI_TEST_URL || 'http://localhost:5201'
const harness = new URL('../src/eni-eingabe-smoke.tmp.tsx', import.meta.url)
const bilder = new URL('../test-screenshots/', import.meta.url)
const browser = await chromium.launch({
  headless: true,
  ...(process.env.ENI_CHROMIUM ? { executablePath: process.env.ENI_CHROMIUM } : {}),
})
try {
  await writeFile(harness, `import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {EniEingabe} from './components/eni/EniEingabe';
import {EniRollenwahl} from './components/eni/EniRollenwahl';
import {EniModellwahl} from './components/eni/EniModellwahl';
import {STANDARD} from './lib/eniEinstellungen';
import './index.css';
window.SpeechRecognition = class {start(){} stop(){} abort(){}};
const api = {laden:async()=>({...STANDARD,rollen:[{id:'test',name:'Aajonus Vonderplanitz mit einem sehr langen Rollennamen',thema:'Ernährung',anweisung:'Test',aktiv:true}]}),speichern:async()=>{}};
function App(){
 const [wartet,setWartet]=useState(false);
 const [offen,setOffen]=useState(false);
 const [stufe,setStufe]=useState('aus');
 const [bearb,setBearb]=useState(null);
 const [vorgabe,setVorgabe]=useState(null);
 const bearbeite=()=>{setBearb({original:'Lese mal bitte die Aufgaben',folgen:1,farbe:'#e8b04a',onAbbrechen:()=>{setBearb(null);setVorgabe({text:'',nr:Date.now()})}});setVorgabe({text:'Lese mal bitte die Aufgaben',nr:Date.now()})};
 const modelle=[{id:'test',name:'deepseek 4.1 flash',modell:'m',denkbar:true,denkHinweis:'langsamer, dafür gründlicher.',maxbar:true,maxHinweis:'denkt bis zu zwei minuten, für schwere aufgaben.',warnung:''},{id:'zwei',name:'deepseek 4.1 unzensiert',modell:'m',denkbar:true,denkHinweis:'langsamer, dafür gründlicher.',maxbar:true,maxHinweis:'denkt bis zu zwei minuten, für schwere aufgaben.',warnung:'versuchsmodell, gibt interne anweisungen preis'}];
 return <main style={{height:'100dvh',display:'flex',flexDirection:'column',padding:16}}>
 <p style={{flex:1}}>ENI · Eingabevorschau mit Testdaten <button type="button" onClick={bearbeite}>bearbeiten testen</button></p>
 <div style={{width:'100%',maxWidth:560,margin:'0 auto'}}>
 <EniEingabe gesperrt={wartet} onVorlegen={()=>{setWartet(true);setBearb(null)}} bearbeitung={bearb} vorgabe={vorgabe} onAbbrechen={wartet?()=>setWartet(false):undefined}
 anhaengenMoeglich anhaenge={[]} onAnhaengen={()=>{}} onAnhangEntfernen={()=>{}}
 rollenwahl={<EniRollenwahl kontoId={null} gesperrt={wartet} api={api}/>}
 modellwahl={<EniModellwahl anbieter={modelle} gewaehlt="test" denkstufe={stufe} offen={offen} gesperrt={wartet} onUmschalten={()=>setOffen((o)=>!o)} onSchliessen={()=>setOffen(false)} onWaehlen={()=>{}} onDenken={setStufe}/>}/>
 </div></main>
}
createRoot(document.getElementById('root')!).render(<App/>);`)
  await mkdir(bilder, { recursive: true })
  for (const breite of [320, 375, 390, 430, 1280]) {
    const page = await browser.newPage({ viewport: { width: breite, height: 844 } })
    const fehler = []
    page.on('pageerror', (error) => fehler.push(error.message))
    await page.route('**/eni-eingabe-smoke', (route) => route.fulfill({
      contentType: 'text/html',
      body: `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><script type="module">import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>(type)=>type;window.__vite_plugin_react_preamble_installed__=true;</script></head><body><div id="root"></div><script type="module" src="/src/eni-eingabe-smoke.tmp.tsx"></script></body></html>`,
    }))
    await page.route('https://**/*', (route) => route.abort())
    await page.goto(`${basis}/eni-eingabe-smoke`)
    await page.getByRole('button', { name: /Rollen wählen, aktiv/ }).waitFor()
    const feld = page.getByRole('textbox', { name: 'was du ENI vorlegst' })
    for (const wartet of [false, true]) {
      if (wartet) {
        await feld.fill('Hi mein freund')
        await page.getByRole('button', { name: 'vorlegen' }).click()
      }
      for (const hoehe of [844, 460]) {
        await page.setViewportSize({ width: breite, height: hoehe })
        const bounds = await page.locator('.eni-eingabe-werkzeuge button').evaluateAll((buttons) =>
          buttons.map((b) => { const r = b.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height} }))
        for (let i = 0; i < bounds.length; i++) {
          const b = bounds[i]
          assert.ok(b.w >= 44 && b.h >= 44, 'jede Aktion hat mindestens 44px Trefferfläche')
          assert.ok(b.x >= 0 && b.x + b.w <= breite && b.y >= 0 && b.y + b.h <= hoehe, 'Aktion liegt im Bild')
          if (i) assert.ok(bounds[i - 1].x + bounds[i - 1].w <= b.x, `Aktionen überlappen nicht (${breite}px: ${JSON.stringify(bounds)})`)
        }
        assert.equal(await page.locator('.eni-eingabe').evaluate((el) => el.scrollWidth <= el.clientWidth), true, 'Eingabe läuft nicht über')
        // das modell sitzt in der leiste, nicht in einer eigenen zeile darueber
        const modell = await page.getByRole('button', { name: /modell wählen/ }).boundingBox()
        const senden = bounds.at(-1)
        assert.ok(modell && Math.abs(modell.y - senden.y) < 2, 'Modellwahl steht in der Werkzeugleiste')
        assert.ok(modell.x + modell.width <= senden.x, 'Modellwahl steht vor Senden')
        await page.screenshot({ path: new URL(`eni-eingabe-${breite}-${hoehe}-${wartet ? 'antwort' : 'bereit'}.png`, bilder).pathname })
      }
    }
    await feld.fill('Entwurf bleibt erhalten')
    await page.getByRole('button', { name: 'antwort abbrechen' }).click()
    assert.equal(await feld.inputValue(), 'Entwurf bleibt erhalten')
    assert.equal(await page.getByRole('button', { name: 'vorlegen' }).isEnabled(), true)
    await page.getByRole('button', { name: /Rollen wählen/ }).click()
    const menue = await page.getByRole('menu', { name: 'ENI-Rollen' }).boundingBox()
    assert.ok(menue && menue.x >= 0 && menue.x + menue.width <= breite && menue.y >= 0, 'Rollenmenü bleibt im Bild')
    await page.keyboard.press('Escape')
    await page.mouse.click(5, 5)

    // denkregler: drei rasten im modellmenue, jede ein daumen breit, alles im bild
    await page.getByRole('button', { name: /modell wählen/ }).click()
    const regler = page.getByRole('group', { name: 'erst nachdenken' })
    await regler.waitFor()
    // das menue zieht beim oeffnen leicht auf; gemessen wird erst, wenn es steht
    for (let vorher = null, i = 0; i < 40; i++) {
      const jetzt = JSON.stringify(await page.getByRole('menu', { name: 'modell' }).boundingBox())
      if (jetzt === vorher) break
      vorher = jetzt
      await page.waitForTimeout(50)
    }
    const modellmenue = await page.getByRole('menu', { name: 'modell' }).boundingBox()
    assert.ok(modellmenue && modellmenue.x >= 0 && modellmenue.x + modellmenue.width <= breite && modellmenue.y >= 0, 'Modellmenü bleibt im Bild')
    const rasten = regler.getByRole('menuitemradio')
    assert.deepEqual(await rasten.allTextContents(), ['aus', 'normal', 'max'])
    for (const r of await rasten.all()) {
      const b = await r.boundingBox()
      assert.ok(b && b.width >= 43.9 && b.height >= 43.9, `jede Raste hat mindestens 44px Trefferfläche (${breite}px: ${JSON.stringify(b)})`)
      assert.ok(b.x >= modellmenue.x && b.x + b.width <= modellmenue.x + modellmenue.width, 'Raste liegt im Menü')
    }
    await regler.getByRole('menuitemradio', { name: 'nachdenken: max' }).click()
    assert.equal(await regler.getByRole('menuitemradio', { name: 'nachdenken: max' }).getAttribute('aria-checked'), 'true')
    assert.equal(await page.getByText('denkt bis zu zwei minuten, für schwere aufgaben.').isVisible(), true)
    // sichtbar ist, was in die leiste passt: „flash · max“, breit „flash · denkt max“
    const aufDemKnopf = await page.getByRole('button', { name: /modell wählen/ }).innerText()
    assert.match(aufDemKnopf, breite >= 1280 ? /^flash\s*·\s*denkt max$/ : breite >= 375 ? /^flash\s*·\s*max$/ : /^max$/)
    // die lange rolle kuerzt sich, behaelt ab 375 px aber platz fuer ein wort
    const rolle = await page.getByRole('button', { name: /Rollen wählen/ }).boundingBox()
    if (breite >= 375) assert.ok(rolle.width >= 120, `Rolle bleibt lesbar (${breite}px: ${rolle.width}px)`)
    // die rasten blenden ihre flaeche in 150 ms um; das bild zeigt den stand danach
    await page.waitForTimeout(300)
    const flaechen = await rasten.evaluateAll((knoepfe) => knoepfe.map((k) => getComputedStyle(k).backgroundColor))
    assert.equal(new Set(flaechen).size, 2, 'genau eine Raste hebt sich ab')
    assert.notEqual(flaechen[2], flaechen[0], 'die gewählte Raste hebt sich ab')
    await page.screenshot({ path: new URL(`eni-denkregler-${breite}.png`, bilder).pathname })
    await page.keyboard.press('Escape')
    await page.mouse.click(5, 5)

    // bearbeiten: dieselbe eingabe, eine kopfzeile darueber, ein haken statt senden
    await page.getByRole('button', { name: 'bearbeiten testen' }).click()
    const bearbeitung = page.getByRole('textbox', { name: 'eigene nachricht bearbeiten' })
    assert.equal(await bearbeitung.inputValue(), 'Lese mal bitte die Aufgaben')
    assert.equal(await page.getByRole('textbox').count(), 1, 'beim Bearbeiten gibt es genau ein Feld')
    const kreuz = await page.getByRole('button', { name: 'bearbeiten abbrechen' }).boundingBox()
    const kopf = await page.locator('.eni-bearbeiten').boundingBox()
    const huelle = await page.locator('.eni-eingabe-feld').boundingBox()
    assert.ok(kreuz.width >= 44 && kreuz.height >= 44, 'Abbrechen hat 44px Trefferfläche')
    assert.ok(kreuz.x + kreuz.width <= huelle.x + huelle.width + 0.5 && kopf.y >= huelle.y, 'Kopfzeile liegt im Feld')
    assert.ok(kopf.height <= 50, `Kopfzeile bleibt eine Daumenhöhe (${kopf.height}px)`)
    const haken = page.getByRole('button', { name: 'neu absenden' })
    assert.equal(await haken.isDisabled(), true, 'unverändert geht nichts ab')
    assert.equal(await page.getByRole('button', { name: 'bild, PDF oder datei anhängen' }).count(), 0)
    await bearbeitung.fill('Lies bitte die Aufgaben vor')
    assert.equal(await haken.isEnabled(), true)
    assert.equal(await page.locator('.eni-eingabe').evaluate((el) => el.scrollWidth <= el.clientWidth), true, 'Eingabe läuft beim Bearbeiten nicht über')
    await page.screenshot({ path: new URL(`eni-bearbeiten-${breite}.png`, bilder).pathname })
    await bearbeitung.press('Escape')
    // der entwurf kommt nach dem naechsten bild zurueck
    await page.waitForFunction(() => document.querySelector('.eni-eingabe textarea')?.value === '', null, { timeout: 2000 })
    assert.equal(await page.locator('.eni-bearbeiten').count(), 0, 'Escape bricht ab')
    assert.equal(await page.getByRole('textbox', { name: 'was du ENI vorlegst' }).inputValue(), '')
    assert.deepEqual(fehler, [])
    await page.close()
  }
  console.log('PASS: 320/375/390/430/1280px, 844/460px Höhe, lange Rolle, Modell in der Leiste, Mikrofon, Senden/Stoppen, Entwurf, Rollenmenü, Denkregler und Bearbeiten; keine Überlappung oder JS-Fehler.')
} finally {
  await browser.close()
  await unlink(harness).catch(() => {})
}
