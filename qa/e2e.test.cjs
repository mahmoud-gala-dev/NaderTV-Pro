// End-to-end tests: the real widget (NaderTV/) in Chromium against a fake Xtream provider.
// Run: npm run test:e2e      (needs: npm i -D playwright && npx playwright install chromium, FFmpeg)
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const { mockServer, widgetServer } = require('./mock-provider.cjs')
const { ensureMedia, hasFfmpeg } = require('./media.cjs')

let chromium = null
try { ({ chromium } = require('playwright')) } catch { /* reported by the first test */ }

const WIDGET = path.join(__dirname, '..', 'NaderTV')
const skip = !chromium ? 'playwright is not installed (npm i -D playwright && npx playwright install chromium)'
  : !hasFfmpeg() ? 'FFmpeg is required for the media fixtures' : false

let mock, widget, browser, media, mockBase

before(async () => {
  if (skip) return
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nadertv-qa-'))
  media = ensureMedia(dir)
  mock = mockServer(dir).listen(0, '127.0.0.1')
  widget = widgetServer(WIDGET).listen(0, '127.0.0.1')
  await new Promise(r => setTimeout(r, 150))
  mockBase = 'http://127.0.0.1:' + mock.address().port
  browser = await chromium.launch()
})

after(async () => {
  if (browser) await browser.close()
  if (mock) mock.close()
  if (widget) widget.close()
})

const wait = ms => new Promise(r => setTimeout(r, ms))

async function open() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('http://127.0.0.1:' + widget.address().port + '/')
  await page.waitForTimeout(250)
  return { ctx, page, errors }
}
const labels = page => page.$$eval('article button', bs => bs.map(b => b.textContent.trim()))
const heading = page => page.textContent('h1').then(t => t.trim())
const toast = page => page.textContent('#toast').then(t => t.trim())
async function click(page, re) {
  const loc = page.locator('article button', { hasText: re })
  assert.ok(await loc.count(), 'no button matching ' + re + ' in ' + (await labels(page)).join(' | '))
  await loc.first().click()
  await page.waitForTimeout(350)
}
async function press(page, key, times = 1) {
  for (let i = 0; i < times; i++) { await page.keyboard.press(key); await page.waitForTimeout(130) }
}
async function answerPin(page, pin = '1234') {
  if (!/رمز حفظ كلمات المرور/.test(await heading(page))) return
  await page.locator('article input').first().fill(pin)
  await click(page, /^OK$/)
  await page.waitForTimeout(700)
}
async function loginXtream(page, { save = true, user = 'tester', pass = 'secret', pin = '1234' } = {}) {
  await click(page, /Xtream Codes/)
  const inputs = page.locator('article input')
  await inputs.nth(0).fill(mockBase)
  await inputs.nth(2).fill(user)
  await inputs.nth(3).fill(pass)
  if (save) await click(page, /الحفظ/)
  await click(page, /تسجيل الدخول/)
  await page.waitForTimeout(800)
  await answerPin(page, pin)
}
const storedState = page => page.evaluate(() => localStorage.getItem('v3') || '')
async function ensureHome(page) {
  for (let i = 0; i < 6; i++) {
    if ((await labels(page)).some(x => /الملفات والإعدادات/.test(x))) return
    await press(page, 'Escape')
  }
}

test('sources screen offers both source types and settings', { skip }, async () => {
  const { ctx, page } = await open()
  assert.equal(await heading(page), 'مصادر المشاهدة')
  const l = await labels(page)
  assert.ok(l.some(x => /Xtream Codes/.test(x)))
  assert.ok(l.some(x => /M3U/.test(x)))
  assert.ok(l.some(x => /الإعدادات/.test(x)))
  await ctx.close()
})

test('Xtream login opens the source menu with subscription info', { skip }, async () => {
  const { ctx, page, errors } = await open()
  await loginXtream(page)
  assert.equal(await heading(page), 'Xtream 1')
  const l = await labels(page)
  for (const item of [/القنوات المباشرة/, /الأفلام/, /المسلسلات/, /بحث في المصدر/, /المفضلة/, /الإعدادات/]) {
    assert.ok(l.some(x => item.test(x)), 'missing ' + item)
  }
  assert.match(await page.textContent('#detail'), /انتهاء الاشتراك/)
  assert.deepEqual(errors, [])
  await ctx.close()
})

test('wrong credentials stay on the form with an Arabic error', { skip }, async () => {
  const { ctx, page } = await open()
  await loginXtream(page, { user: 'nobody' })
  assert.equal(await heading(page), 'Xtream Codes')
  assert.match(await toast(page), /تعذّر تسجيل الدخول/)
  await ctx.close()
})

test('live list pages six at a time and keeps the focused row', { skip }, async () => {
  const { ctx, page } = await open()
  await loginXtream(page)
  await click(page, /القنوات المباشرة/)
  await page.waitForTimeout(500)
  assert.match(await heading(page), /1 – 6 \/ 17/)
  assert.equal((await labels(page)).length, 7) // filter button + 6 rows
  await press(page, 'ArrowLeft')
  assert.match(await heading(page), /7 – 12 \/ 17/)
  await press(page, 'ArrowRight')
  assert.match(await heading(page), /1 – 6 \/ 17/)
  await ctx.close()
})

test('favorite from details shows up in the favorites list', { skip }, async () => {
  const { ctx, page } = await open()
  await loginXtream(page)
  await click(page, /القنوات المباشرة/)
  await page.waitForTimeout(400)
  await press(page, 'ArrowDown')
  await press(page, 'Enter')
  await click(page, /المفضلة/)
  assert.ok((await labels(page)).some(x => /− المفضلة/.test(x)))
  await press(page, 'Escape')
  await press(page, 'Escape')
  await click(page, /★/)
  const l = await labels(page)
  assert.equal(l.length, 2)
  assert.match(l[1], /الجزيرة/)
  await ctx.close()
})

test('Arabic search ignores diacritics and Arabic-Indic digits', { skip }, async () => {
  const { ctx, page } = await open()
  await loginXtream(page)
  await click(page, /بحث في المصدر/)
  await page.locator('article input').first().fill('اخبار ٢٤')
  await page.waitForTimeout(400)
  await click(page, /عرض النتائج/)
  assert.match(await heading(page), /1 – 1 \/ 1/)
  assert.match((await labels(page))[1], /أخبار ٢٤/)
  await ctx.close()
})

test('language and theme switches re-render the whole UI', { skip }, async () => {
  const { ctx, page } = await open()
  await loginXtream(page)
  await click(page, /الملفات والإعدادات/)
  await click(page, /English/)
  assert.equal(await heading(page), 'Settings')
  assert.equal(await page.getAttribute('html', 'dir'), 'ltr')
  await click(page, /Light/)
  assert.ok(await page.$eval('main', el => el.classList.contains('light')))
  await ctx.close()
})

test('kids mode: PIN is created, wrong PIN rejected, right PIN unlocks', { skip }, async () => {
  const { ctx, page } = await open()
  await loginXtream(page)
  await click(page, /الملفات والإعدادات/)
  await click(page, /Kids/)
  await page.locator('article input').first().fill('4321')
  await click(page, /^OK$/)
  await page.waitForTimeout(900)
  assert.equal(await heading(page), 'Kids')
  await click(page, /^PIN$/)
  await page.locator('article input').first().fill('0000')
  await click(page, /^OK$/)
  await page.waitForTimeout(900)
  assert.equal(await heading(page), 'PIN')
  await page.locator('article input').first().fill('4321')
  await click(page, /^OK$/)
  await page.waitForTimeout(900)
  assert.equal(await heading(page), 'Xtream 1')
  await ctx.close()
})

test('hiding a category removes its channels from the list', { skip }, async () => {
  const { ctx, page } = await open()
  await loginXtream(page)
  await click(page, /القنوات المباشرة/)
  await page.waitForTimeout(400)
  await press(page, 'Escape')
  await click(page, /ترتيب وإخفاء التصنيفات/)
  await page.waitForTimeout(600)
  await click(page, /أطفال/)
  await click(page, /إخفاء/)
  await press(page, 'Escape')
  await click(page, /القنوات المباشرة/)
  await page.waitForTimeout(500)
  assert.match(await heading(page), /\/ 14/)
  await ctx.close()
})

test('EPG and catch-up come from the provider', { skip }, async () => {
  const { ctx, page } = await open()
  await loginXtream(page)
  await click(page, /القنوات المباشرة/)
  await page.waitForTimeout(400)
  await press(page, 'ArrowDown'); await press(page, 'Enter')
  await click(page, /دليل البرامج/)
  await page.waitForTimeout(500)
  assert.equal(await heading(page), 'EPG')
  assert.match((await labels(page))[1], /برنامج 1/)
  await press(page, 'Escape')
  await click(page, /Catch-up/)
  await page.waitForTimeout(500)
  assert.equal(await heading(page), 'Catch-up')
  assert.ok((await labels(page)).length >= 2)
  await ctx.close()
})

test('M3U source plays a real stream and switches channels with the arrow keys', { skip }, async () => {
  const { ctx, page, errors } = await open()
  await click(page, /M3U/)
  await page.locator('article input').first().fill(mockBase + '/playlist.m3u')
  await click(page, /تحميل القائمة/)
  await page.waitForTimeout(600)
  assert.equal(await heading(page), 'M3U 1')
  await click(page, /القنوات المباشرة/)
  await page.waitForTimeout(400)
  await press(page, 'ArrowDown'); await press(page, 'Enter')
  await click(page, /^تشغيل$/)
  await page.waitForTimeout(1500)
  const first = await page.evaluate(() => { const v = document.querySelector('video'); return { src: v.src, paused: v.paused, t: v.currentTime, hidden: v.hidden } })
  assert.equal(first.hidden, false)
  assert.equal(first.paused, false)
  assert.match(first.src, /ch=2$/)
  assert.ok(first.t > 0.5, 'video should advance, got ' + first.t)
  await press(page, 'ArrowRight')
  await page.waitForTimeout(1500)
  const second = await page.evaluate(() => { const v = document.querySelector('video'); return { src: v.src, t: v.currentTime } })
  assert.match(second.src, /ch=3$/)
  assert.ok(second.t > 0.3)
  await page.keyboard.press('Enter'); await page.waitForTimeout(400)
  assert.equal(await page.evaluate(() => document.querySelector('video').paused), true)
  await page.keyboard.press('Escape'); await page.waitForTimeout(500)
  assert.deepEqual(errors, [])
  await ctx.close()
})

test('a 5000-channel provider loads and pages quickly', { skip }, async () => {
  const { ctx, page } = await open()
  const started = Date.now()
  await loginXtream(page, { user: 'big' })
  await click(page, /القنوات المباشرة/)
  await page.waitForFunction(() => /5000/.test(document.querySelector('h1').textContent), null, { timeout: 30000 })
  const loadMs = Date.now() - started
  assert.ok(loadMs < 10000, 'browse took ' + loadMs + 'ms')
  const t = Date.now()
  await press(page, 'ArrowLeft')
  assert.ok(Date.now() - t < 1500, 'page turn too slow')
  await ctx.close()
})

test('phone import asks for review before saving the source', { skip }, async () => {
  const { ctx, page } = await open()
  await click(page, /Xtream Codes/)
  const inputs = page.locator('article input')
  await inputs.nth(0).fill(mockBase); await inputs.nth(2).fill('tester'); await inputs.nth(3).fill('secret')
  await click(page, /الحفظ/)
  await click(page, /تسجيل الدخول/)
  await page.waitForTimeout(700)
  await press(page, 'Escape') // back to sources
  const { service } = require('../companion.cjs')
  const https = require('node:https')
  const { execFileSync } = require('node:child_process')
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'nadertv-comp-'))
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', path.join(work, 'k.pem'), '-out', path.join(work, 'c.pem'), '-days', '1', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' })
  const code = '1234567890'
  const server = https.createServer({ key: fs.readFileSync(path.join(work, 'k.pem')), cert: fs.readFileSync(path.join(work, 'c.pem')) })
  server.on('request', service({ code, origins: [mockBase], root: path.join(work, 'rec'), base: 'https://127.0.0.1:8766' }))
  await new Promise(r => server.listen(8766, '127.0.0.1', r))
  try {
    await new Promise((resolve, reject) => {
      const req = https.request('https://127.0.0.1:8766/send', { method: 'POST', rejectUnauthorized: false }, res => { res.resume(); res.on('end', resolve) })
      req.on('error', reject)
      req.end(JSON.stringify({ code, name: 'اشتراك الهاتف', host: mockBase, port: '', user: 'tester', pass: 'secret' }))
    })
    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 720 }, ignoreHTTPSErrors: true })
    const p2 = await ctx2.newPage()
    await p2.goto('http://127.0.0.1:' + widget.address().port + '/')
    await p2.waitForTimeout(250)
    await click(p2, /إضافة من الهاتف/)
    await p2.locator('article input').nth(0).fill('127.0.0.1')
    await p2.locator('article input').nth(1).fill(code)
    await click(p2, /^OK$/)
    await p2.waitForTimeout(900)
    assert.equal(await heading(p2), 'اشتراك الهاتف')
    assert.ok((await labels(p2)).some(x => /دخول وحفظ/.test(x)))
    await click(p2, /دخول وحفظ/)
    await p2.waitForTimeout(1200)
    await answerPin(p2)
    assert.equal(await heading(p2), 'اشتراك الهاتف')
    assert.ok((await labels(p2)).some(x => /القنوات المباشرة/.test(x)))
    await ctx2.close()
  } finally { server.close(); fs.rmSync(work, { recursive: true, force: true }) }
  await ctx.close()
})

test('a saved source never keeps the provider password in plain text', { skip }, async () => {
  const { ctx, page } = await open()
  await loginXtream(page, { pass: 'Zx9-passphrase-77' })
  const raw = await storedState(page)
  assert.ok(raw.length > 0, 'storage should hold the source')
  assert.ok(!raw.includes('Zx9-passphrase-77'), 'password must not be stored in clear text')
  const state = JSON.parse(raw)
  assert.equal(state.sources.length, 1)
  assert.equal(state.sources[0].fields[3], '')
  assert.ok(state.sources[0].secret && state.sources[0].secret.data, 'encrypted blob expected')
  assert.ok(state.lock && state.lock.digest, 'vault PIN record expected')
  await ctx.close()
})

test('reopening a saved source asks for the vault PIN, then signs in', { skip }, async () => {
  const { ctx, page } = await open()
  await loginXtream(page)
  await page.reload(); await page.waitForTimeout(600)
  await click(page, /Xtream 1/)
  await page.waitForTimeout(400)
  assert.match(await heading(page), /رمز حفظ كلمات المرور/)
  await page.locator('article input').first().fill('0000')
  await click(page, /^OK$/)
  await page.waitForTimeout(700)
  assert.match(await toast(page), /رمز غير صحيح/)
  await page.locator('article input').first().fill('1234')
  await click(page, /^OK$/)
  await page.waitForTimeout(900)
  assert.equal(await heading(page), 'Xtream 1')
  await ctx.close()
})

test('saving the same provider twice keeps one entry', { skip }, async () => {
  const { ctx, page } = await open()
  await loginXtream(page)
  await press(page, 'Escape')
  await loginXtream(page)
  const state = JSON.parse(await storedState(page))
  assert.equal(state.sources.length, 1)
  await ctx.close()
})

test('one stream URL under two names keeps both channels', { skip }, async () => {
  const { ctx, page } = await open()
  await click(page, /M3U/)
  await page.locator('article input').first().fill(mockBase + '/dupes.m3u')
  await click(page, /تحميل القائمة/)
  await page.waitForTimeout(600)
  await click(page, /القنوات المباشرة/)
  await page.waitForTimeout(400)
  const l = await labels(page)
  assert.equal(l.length, 3)
  assert.match(l[1], /قناة مكررة أ/)
  assert.match(l[2], /قناة مكررة ب/)
  await ctx.close()
})

test('channel rows show the current programme from the guide', { skip }, async () => {
  const { ctx, page } = await open()
  await loginXtream(page)
  await click(page, /القنوات المباشرة/)
  await page.waitForTimeout(1200)
  const rows = await page.$$eval('article button small', els => els.map(e => e.textContent))
  assert.ok(rows.length > 0, 'expected now/next lines under the channel rows')
  assert.match(rows[0], /برنامج 1/)
  await ctx.close()
})

test('the removed economy mode is gone from playback preferences', { skip }, async () => {
  const { ctx, page } = await open()
  await loginXtream(page)
  await click(page, /الملفات والإعدادات/)
  await click(page, /تفضيلات التشغيل/)
  const l = await labels(page)
  assert.ok(!l.some(x => /توفير/.test(x)), 'economy mode should not be offered')
  assert.equal(l.filter(x => /تختار|تلقائي|رياضة|ثبات|جودة/.test(x)).length, 4)
  await ctx.close()
})

test('a recording can be deleted from the DVR screen', { skip }, async () => {
  const https = require('node:https')
  const { execFileSync } = require('node:child_process')
  const { service } = require('../companion.cjs')
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'nadertv-del-'))
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', path.join(work, 'k.pem'), '-out', path.join(work, 'c.pem'), '-days', '1', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' })
  const root = path.join(work, 'rec'), id = 'c'.repeat(32)
  fs.mkdirSync(path.join(root, id), { recursive: true })
  fs.writeFileSync(path.join(root, id, 'index.m3u8'), '#EXTM3U\n#EXTINF:5.000,\nseg0.ts\n#EXT-X-ENDLIST\n')
  fs.copyFileSync(path.join(media.dir, 'hls', 'seg0.ts'), path.join(root, id, 'seg0.ts'))
  const code = '2223334445'
  const server = https.createServer({ key: fs.readFileSync(path.join(work, 'k.pem')), cert: fs.readFileSync(path.join(work, 'c.pem')) })
  server.on('request', service({ code, origins: [mockBase], root, base: 'https://127.0.0.1:8766' }))
  await new Promise(r => server.listen(8766, '127.0.0.1', r))
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, ignoreHTTPSErrors: true })
    const page = await ctx.newPage()
    await page.goto('http://127.0.0.1:' + widget.address().port + '/')
    await page.waitForTimeout(250)
    await loginXtream(page)
    await click(page, /الملفات والإعدادات/)
    await click(page, /ربط الكمبيوتر/)
    await page.locator('article input').nth(0).fill('127.0.0.1')
    await page.locator('article input').nth(1).fill(code)
    await click(page, /^OK$/)
    await page.waitForTimeout(1500)
    await ensureHome(page)
    await click(page, /التسجيلات والإرجاع/, 900)
    assert.equal(await heading(page), 'DVR')
    const jobs = await labels(page)
    assert.ok(jobs.some(x => /saved/.test(x)), 'seeded recording should be listed: ' + jobs.join(' | '))
    await page.locator('article button', { hasText: /saved/ }).first().click()
    await page.waitForTimeout(400)
    await click(page, /حذف التسجيل/)
    await click(page, /تأكيد الحذف/, 900)
    assert.equal(fs.existsSync(path.join(root, id)), false, 'recording folder should be gone')
    const list = await labels(page)
    assert.ok(!list.some(x => /saved/.test(x)), 'deleted recording should leave the list')
    await ctx.close()
  } finally { server.close(); fs.rmSync(work, { recursive: true, force: true }) }
})
