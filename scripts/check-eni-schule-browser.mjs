// ENIs Schulkarten mit synthetischer Antwort, ohne Konto und ohne Modell.
// Braucht `npm run dev -- --port 5201`. Bilder landen in test-screenshots/.
// `ENI_BROWSER=webkit` prueft wie Safari auf dem iPhone; dort zerfiel die
// linke Spalte einer `aligned`-Rechnung, waehrend Chrome sie richtig setzte.
import { createRequire } from 'node:module'
import { writeFile, unlink, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

const require = createRequire(import.meta.url)
const playwright = require(process.env.ENI_PLAYWRIGHT || 'playwright')
const browserName = process.env.ENI_BROWSER || 'chromium'
const basis = process.env.ENI_TEST_URL || 'http://localhost:5201'
const harness = new URL('../src/eni-schule-smoke.tmp.tsx', import.meta.url)
const bilder = new URL('../test-screenshots/', import.meta.url)

// eine antwort, wie ENI sie nach dem block SCHULE schreiben soll
const ANTWORT = String.raw`Ich habe Aufgabe 1 des Arbeitsblatts gelöst.

:::aufgabe 1a Gehört aac zur Sprache K?
Gegeben ist $K = \{aa(ab)^n c \mid n \in \mathbb{N}_0\}$ mit $S \to aaPc$ und $P \to abP \mid \varepsilon$.
$$\begin{aligned} S &\Rightarrow aaPc \\ &\Rightarrow aa\varepsilon c \\ &\Rightarrow aac \end{aligned}$$
Im zweiten Schritt wird P durch das leere Wort ersetzt, deshalb fällt es weg.
:::merke
Eine Ableitung zeigt Schritt für Schritt, wie ein Wort aus der Grammatik entsteht.
:::
:::ergebnis richtig
$aac \in K$
:::
:::

:::aufgabe 1b Gehört aaababc zur Sprache K?
$$\begin{aligned} S &\Rightarrow aaPc \\ &\Rightarrow aaabPc \\ &\Rightarrow aaababPc \\ &\Rightarrow aaababc \end{aligned}$$
:::ergebnis richtig
$aaababc \in K$
:::
:::

:::aufgabe 1c Gehört aaabc zur Sprache K?
Nach $aa$ kommt entweder $ab$ oder direkt $c$. In $aaabc$ steht nach $aaab$ aber kein zweites $ab$, bevor das $c$ kommt.
:::achtung
Nicht nur auf den Anfang schauen: Jedes $ab$ muss vollständig sein.
:::
:::ergebnis falsch
$aaabc \notin K$
:::
:::melden
„aaabc geht nicht, weil nach dem ab-Block noch ein einzelnes a übrig bleibt.“
:::
:::

:::aufgabe 1d Gehört aaababab zur Sprache K?
Am Ende fehlt das $c$, das die Grammatik immer anhängt.
$$\begin{aligned} P(X = 1) &= \binom{5}{1} \cdot 0{,}03 \cdot 0{,}97^4 \\ &\approx 0{,}1328 \\ P(X \geq 2) &= 1 - 0{,}8587 - 0{,}1328 \end{aligned}$$
:::ergebnis falsch
$aaababab \notin K$
:::
:::

Kurz gesagt: K enthält genau die Wörter aus aa, beliebig vielen ab und einem c am Ende.`

const browser = await playwright[browserName].launch({
  headless: true,
  ...(process.env.ENI_CHROMIUM && browserName === 'chromium' ? { executablePath: process.env.ENI_CHROMIUM } : {}),
})
try {
  await writeFile(harness, `import React from 'react';
import {createRoot} from 'react-dom/client';
import {EniStrom} from './components/eni/EniStrom';
import './index.css';
const zeilen = [
 {id:'m1',rolle:'mensch',text:'Löse die Aufgaben bitte ordentlich übersichtlich',erstellt:'2026-12-15T21:10:00.000Z'},
 {id:'e1',rolle:'eni',text:${JSON.stringify(ANTWORT)},erstellt:'2026-12-15T21:10:30.000Z'},
];
function App(){
 return <div className="fixed inset-x-0 top-0 flex h-[100dvh] flex-col overflow-hidden bg-grund">
  <header style={{height:56,borderBottom:'1px solid var(--linie)'}} />
  <div data-liste className="ohne-balken min-h-0 flex-1 overflow-y-auto overscroll-contain px-4">
   <div className="mx-auto flex min-h-full w-full max-w-[560px] flex-col">
    <EniStrom zeilen={zeilen} me="erijon" prueft={false} onAuftakt={()=>{}} />
   </div>
  </div>
 </div>
}
createRoot(document.getElementById('root')!).render(<App/>);`)
  await mkdir(bilder, { recursive: true })
  for (const breite of [320, 390, 1280]) {
    const page = await browser.newPage({ viewport: { width: breite, height: 844 } })
    const fehler = []
    page.on('pageerror', (error) => fehler.push(error.message))
    await page.route('**/eni-schule-smoke', (route) => route.fulfill({
      contentType: 'text/html',
      body: `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><script type="module">import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>(type)=>type;window.__vite_plugin_react_preamble_installed__=true;</script></head><body><div id="root"></div><script type="module" src="/src/eni-schule-smoke.tmp.tsx"></script></body></html>`,
    }))
    await page.route('https://**/*', (route) => route.abort())
    await page.goto(`${basis}/eni-schule-smoke`)
    const leiste = page.getByRole('navigation', { name: 'aufgaben dieser antwort' })
    await leiste.waitFor()

    const karten = page.locator('section[aria-labelledby]')
    assert.equal(await karten.count(), 4, 'vier karten')
    assert.equal(await page.locator('li').last().evaluate((el) => el.textContent.includes(':::')), false, 'keine doppelpunkte im bild')
    assert.equal(await page.locator('math[display="block"]').count(), 3, 'beide ableitungen und die rechnung sind formeln')
    // jede zelle einer ausrichtung haelt ihre zeichen bei sich: in Safari lagen
    // „(“ und „X“ aus „P(X = 1)“ mitten in der rechten spalte
    const ausreisser = await page.locator('mtable[columnalign] mtd').evaluateAll((zellen) =>
      zellen.flatMap((zelle) => {
        const rahmen = zelle.getBoundingClientRect()
        return [...zelle.querySelectorAll('mi, mn, mo')].flatMap((zeichen) => {
          const r = zeichen.getBoundingClientRect()
          return r.width && (r.left < rahmen.left - 1 || r.right > rahmen.right + 1) ? [zeichen.textContent] : []
        })
      })
    )
    assert.deepEqual(ausreisser, [], 'kein zeichen steht ausserhalb seiner zelle')
    // 0{,}03 ist eine zahl, kein komma mit luft dahinter
    assert.ok(
      (await page.locator('mn').allTextContents()).includes('0,03'),
      'dezimalkomma bleibt in der zahl'
    )
    assert.equal(
      await page.locator('[data-liste]').evaluate((el) => el.scrollWidth <= el.clientWidth),
      true,
      'nichts laeuft waagerecht ueber'
    )
    const knoepfe = leiste.getByRole('button')
    assert.deepEqual(await knoepfe.allTextContents(), ['1a', '1b', '1c', '1d'])
    for (const box of await knoepfe.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()))) {
      assert.ok(box.width >= 44 && box.height >= 44, 'jeder sprungknopf hat 44px trefferflaeche')
    }
    await page.screenshot({ path: new URL(`eni-schule-${browserName}-${breite}-oben.png`, bilder).pathname })

    // springen: die karte steht danach unter der leiste, nicht dahinter
    await knoepfe.nth(2).click()
    await page.waitForTimeout(700)
    const leistenBox = await leiste.boundingBox()
    const karteBox = await karten.nth(2).boundingBox()
    assert.ok(leistenBox && karteBox, 'leiste und karte sind da')
    // sie schwebt 4 px unter dem kopf (56) und rechts, nicht ueber die ganze breite
    assert.ok(leistenBox.y >= 59 && leistenBox.y <= 62, `leiste klebt oben im gespraech (y=${leistenBox.y})`)
    assert.ok(leistenBox.width < breite / 2 || breite < 400, `leiste ist eine pille, kein streifen (${leistenBox.width}px)`)
    assert.ok(karteBox.y >= leistenBox.y + leistenBox.height - 1, 'die karte steht unter der leiste')
    // und gleich darunter: sonst blitzt zwischen leiste und karte die kante der
    // vorigen auf. Nur pruefbar, wenn die liste nicht schon ganz unten steht.
    const amEnde = await page.locator('[data-liste]').evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight < 2)
    const streifen = karteBox.y - (leistenBox.y + leistenBox.height)
    assert.ok(amEnde || streifen < 8, `kein streifen zwischen leiste und karte (${streifen}px)`)
    assert.equal(await knoepfe.nth(2).getAttribute('aria-current'), 'true', 'der knopf zeigt, wo man ist')
    await page.screenshot({ path: new URL(`eni-schule-${browserName}-${breite}-1c.png`, bilder).pathname })

    assert.deepEqual(fehler, [])
    await page.close()
  }
  console.log(`PASS (${browserName}): 320/390/1280px; vier Karten, Formeln in ihren Zellen, Kästen, Ergebnis, Sprungleiste schwebt und springt; keine Überläufe oder JS-Fehler.`)
} finally {
  await browser.close()
  await unlink(harness).catch(() => {})
}
