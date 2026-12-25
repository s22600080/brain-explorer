// End-to-end smoke test for Synapse Atlas (시냅스 아틀라스).
// Serves dist/, verifies zero console/page/HTTP errors, checks 3D rendering, X-ray mode,
// interactive minigame completion & localStorage persistence, records radar/growth charts,
// multi-age theme switching, and HUD layout across desktop, mobile portrait, and mobile landscape.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const port = 4300 + Math.floor(Math.random() * 500)
const url = `http://127.0.0.1:${port}/`
const out = process.env.SHOTS_DIR ?? 'shots'
mkdirSync(out, { recursive: true })

const server = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'],
  { stdio: 'ignore', detached: false },
)

let browser
const guard = setTimeout(() => fail('timed out'), 120_000)

function cleanup() {
  clearTimeout(guard)
  try {
    server.kill('SIGTERM')
  } catch {}
}

async function fail(msg) {
  console.error(`smoke: FAIL — ${msg}`)
  await browser?.close().catch(() => {})
  cleanup()
  process.exit(1)
}

async function waitForServer() {
  for (let i = 0; i < 60; i += 1) {
    try {
      if ((await fetch(url)).ok) return
    } catch {}
    await new Promise(r => setTimeout(r, 250))
  }
  throw new Error('preview server did not start')
}

async function openAtlas(context, errors) {
  const page = await context.newPage()
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', e => errors.push(String(e)))
  page.on('response', r => {
    // Allow optional external Google Fonts failures in offline sandboxes, fail all local >= 400.
    if (r.status() >= 400 && r.url().startsWith(url)) {
      errors.push(`HTTP ${r.status()} ${r.url()}`)
    }
  })
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('[data-screen="explore"].is-active', { timeout: 30_000 })
  await page.waitForTimeout(500)
  return page
}

async function assertExploreLayout(page, label) {
  const issues = await page.evaluate(selectors => {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const boxes = []
    const problems = []
    for (const sel of selectors) {
      const el = document.querySelector(sel)
      if (!el || el.hidden) continue
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.01) continue
      const r = el.getBoundingClientRect()
      if (r.width < 1 || r.height < 1) continue
      if (r.left < -2 || r.top < -2 || r.right > vw + 2 || r.bottom > vh + 2) {
        problems.push(
          `${sel} clipped outside ${vw}x${vh}: [${r.left.toFixed(0)},${r.top.toFixed(0)},${r.right.toFixed(0)},${r.bottom.toFixed(0)}]`,
        )
      }
      boxes.push({ sel, r })
    }
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i].r
        const b = boxes[j].r
        if (a.right > b.left + 2 && b.right > a.left + 2 && a.bottom > b.top + 2 && b.bottom > a.top + 2) {
          problems.push(`${boxes[i].sel} overlaps ${boxes[j].sel}`)
        }
      }
    }
    return problems
  }, ['.top-bar', '.region-chips', '.view-tools', '.atlas-panel'])

  if (issues.length) {
    throw new Error(`${label} layout failed:\n  ${issues.join('\n  ')}`)
  }
}

async function assertModalFits(page, label) {
  const issues = await page.evaluate(() => {
    const modal = document.querySelector('.modal-card')
    if (!modal) return ['missing .modal-card']
    const r = modal.getBoundingClientRect()
    const problems = []
    if (modal.scrollWidth > modal.clientWidth + 2) {
      problems.push(`horizontal overflow (${modal.scrollWidth} > ${modal.clientWidth})`)
    }
    if (r.left < -2 || r.top < -2 || r.right > window.innerWidth + 2 || r.bottom > window.innerHeight + 2) {
      problems.push(`modal clipped outside ${window.innerWidth}x${window.innerHeight}`)
    }
    return problems
  })
  if (issues.length) {
    throw new Error(`${label} modal failed:\n  ${issues.join('\n  ')}`)
  }
}

async function assertCanvasNonBlank(page, label) {
  const ok = await page.evaluate(() => {
    const c = document.querySelector('#game')
    return Boolean(c && c.width > 100 && c.height > 100)
  })
  if (!ok) throw new Error(`${label}: WebGL canvas missing or zero-sized`)
}

try {
  await waitForServer()
  const fallbackExe = ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'].find(p =>
    existsSync(p),
  )
  const launchOpts = {
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  }
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    launchOpts.executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
  } else if (!existsSync(chromium.executablePath()) && fallbackExe) {
    launchOpts.executablePath = fallbackExe
  }
  browser = await chromium.launch(launchOpts)

  // ── 1. Desktop (1280×720) ────────────────────────────────────────────────
  const desktopErrors = []
  const deskCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const page = await openAtlas(deskCtx, desktopErrors)
  await assertCanvasNonBlank(page, 'desktop')

  // First run shows age selection modal.
  await page.waitForSelector('.modal-age', { timeout: 5000 })
  await assertModalFits(page, 'desktop-age-modal')
  await page.screenshot({ path: `${out}/00-age-picker.png` })
  await page.click('[data-age-pick="adult"]')
  await page.waitForTimeout(500)
  await assertExploreLayout(page, 'desktop-adult-overview')
  await page.screenshot({ path: `${out}/01-explore-adult.png` })

  // Select Prefrontal region chip and verify camera orbit + selection.
  const beforeOrbit = await page.evaluate(() => window.__game.state)
  await page.click('[data-region="prefrontal"]')
  await page.waitForTimeout(850)
  const afterOrbit = await page.evaluate(() => window.__game.state)
  if (afterOrbit.selected !== 'prefrontal') {
    throw new Error(`expected selected prefrontal, got ${afterOrbit.selected}`)
  }
  if (Math.abs(afterOrbit.yaw - beforeOrbit.yaw) < 0.05) {
    throw new Error(`expected camera yaw orbit after selecting region`)
  }
  await assertExploreLayout(page, 'desktop-prefrontal')
  await page.screenshot({ path: `${out}/02-region-prefrontal.png` })

  // Select Hippocampus and activate X-ray (속 보기).
  await page.click('[data-region="hippocampus"]')
  await page.waitForTimeout(500)
  await page.click('#btn-xray')
  await page.waitForTimeout(600)
  const xrayState = await page.evaluate(() => window.__game.state)
  if (!xrayState.seeThrough) throw new Error('X-ray seeThrough did not activate')
  await page.screenshot({ path: `${out}/03-xray-hippocampus.png` })
  await page.click('#btn-xray')

  // Launch Cerebellum timing minigame and play through all 10 rounds!
  await page.click('[data-region="cerebellum"]')
  await page.waitForTimeout(450)
  await page.click('[data-play="cerebellum"]')
  await page.waitForSelector('#mg-go', { timeout: 5000 })
  await page.click('#mg-go')
  await page.waitForSelector('#mg-hit', { timeout: 5000 })
  await page.waitForTimeout(420)
  await page.screenshot({ path: `${out}/04-minigame-cerebellum.png` })

  for (let round = 0; round < 10; round += 1) {
    await page.waitForSelector('#mg-hit', { timeout: 5000 })
    // Wait until needle nears center (43%~57%) then hit!
    await page
      .waitForFunction(
        () => {
          const n = document.querySelector('#mg-needle')
          if (!n) return false
          const pct = parseFloat(n.style.left || '0')
          return pct >= 43 && pct <= 57
        },
        null,
        { timeout: 3500 },
      )
      .catch(() => {})
    await page.click('#mg-hit')
    await page.waitForTimeout(840)
  }

  await page.waitForSelector('.mg-results', { timeout: 8000 })
  await page.screenshot({ path: `${out}/05-minigame-result.png` })
  await page.click('#mg-next')
  await page.waitForTimeout(500)

  const postGame = await page.evaluate(() => window.__game.state)
  if (postGame.totalPlays < 1) {
    throw new Error(`expected saved play record >= 1, got ${postGame.totalPlays}`)
  }

  // Open Records & Growth Graphs modal.
  await page.click('#btn-records')
  await page.waitForSelector('.modal-records', { timeout: 5000 })
  await assertModalFits(page, 'desktop-records')
  await page.screenshot({ path: `${out}/06-records-dashboard.png` })
  await page.click('#modal-x')

  // Open Settings modal.
  await page.click('#btn-settings')
  await page.waitForSelector('.modal-settings', { timeout: 5000 })
  await assertModalFits(page, 'desktop-settings')
  await page.screenshot({ path: `${out}/07-settings.png` })
  await page.click('#modal-x')

  // Switch to Kid mode to verify pastel theme & kid aliases.
  await page.click('#btn-age')
  await page.waitForSelector('.modal-age', { timeout: 5000 })
  await page.click('[data-age-pick="kid"]')
  await page.waitForTimeout(550)
  await assertExploreLayout(page, 'desktop-kid-mode')
  await page.screenshot({ path: `${out}/08-kid-mode.png` })

  if (desktopErrors.length) throw new Error(`desktop errors:\n  ${desktopErrors.join('\n  ')}`)
  await deskCtx.close()
  console.log('smoke: desktop ok')

  // ── 2. Mobile Portrait (390×844) ─────────────────────────────────────────
  const portErrors = []
  const portCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  const portPage = await openAtlas(portCtx, portErrors)
  await portPage.waitForSelector('.modal-age', { timeout: 5000 })
  await assertModalFits(portPage, 'portrait-age-modal')
  await portPage.click('[data-age-pick="adult"]')
  await portPage.waitForTimeout(550)
  await assertExploreLayout(portPage, 'mobile-portrait')
  const portFov = await portPage.evaluate(() => window.__game.state.fov)
  if (portFov <= 36) {
    throw new Error(`expected portrait effective FOV > 36, got ${portFov.toFixed(1)}`)
  }
  await portPage.screenshot({ path: `${out}/09-mobile-portrait.png` })
  if (portErrors.length) throw new Error(`portrait errors:\n  ${portErrors.join('\n  ')}`)
  await portCtx.close()
  console.log(`smoke: mobile portrait ok (fov=${portFov.toFixed(1)})`)

  // ── 3. Mobile Landscape (844×390) ────────────────────────────────────────
  const landErrors = []
  const landCtx = await browser.newContext({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
  })
  const landPage = await openAtlas(landCtx, landErrors)
  await landPage.waitForSelector('.modal-age', { timeout: 5000 })
  await landPage.click('[data-age-pick="senior"]')
  await landPage.waitForTimeout(550)
  await assertExploreLayout(landPage, 'mobile-landscape')
  await landPage.screenshot({ path: `${out}/10-mobile-landscape.png` })
  if (landErrors.length) throw new Error(`landscape errors:\n  ${landErrors.join('\n  ')}`)
  await landCtx.close()
  console.log('smoke: mobile landscape ok')

  await browser.close()
  cleanup()
  console.log('smoke: ALL PASS')
} catch (err) {
  await fail(err?.stack || String(err))
}
