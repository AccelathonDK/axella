// A tap is never lost (web/src/lib/taps.ts, components/Outbox.tsx TapsBar), on a laptop and an iPhone.
// Done on a call while the Mac mini doesn't answer (POST → 503): the card counts as handled, "Not saved yet" shows,
// nothing is lost on reload; when it answers again the tap is saved by itself, once; a tap the Mac mini already has
// (only the answer was lost) is not sent again. The Mac mini's answers are stood in here; invented data only.
// Run by hand against a TEST dashboard (never the real one):
//   AX_URL=http://127.0.0.1:8811/axella/ AX_API=http://127.0.0.1:8798 AX_LOGIN=<owner login> node web/tests/taps.cjs
const { chromium, devices } = require('playwright')
const URL = process.env.AX_URL || 'http://127.0.0.1:8811/axella/'
const CALL = { id: 'call-CAtest00000000000000000000000001', started: '2027-03-15T08:10:00Z', duration_s: 93, priority: 'p2',
  from: { number: '+4500000001', said_name: 'Robin', caller_id_match: false }, summary: 'Robin asks for a call back about the slides.', sms_draft: 'Hi Robin, I will call you back. Alex' }
;(async () => {
  const b = await chromium.launch()
  let fails = 0
  const ok = (cond, label) => { console.log((cond ? '  ok   ' : '  FAIL ') + label); fails += cond ? 0 : 1 }
  for (const [tag, opts] of [['laptop', { viewport: { width: 1280, height: 1000 } }], ['phone', { ...devices['iPhone 13'] }]]) {
    const c = await b.newContext({ ...opts, serviceWorkers: 'block' })
    await c.addInitScript(() => { try { sessionStorage.setItem('ax-splash', '1'); localStorage.setItem('ax-tour', 'seen'); localStorage.setItem('ax-tour-fab', 'off') } catch {} })
    const p = await c.newPage()
    p.on('pageerror', e => ok(false, `${tag}: no page error (${e.message})`))
    let down = true, has = false
    const posts = []
    await p.route(/\/axella\/calls\/(?:$|\?|[^/]*\.json)/, async r => {
      const u = r.request().url()
      if (/calls\/(\?|$)/.test(u)) return r.fulfill({ contentType: 'text/html', body: `<a href="${CALL.id}.json">${CALL.id}.json</a>` })
      if (u.includes(CALL.id)) return r.fulfill({ contentType: 'application/json', body: JSON.stringify(CALL) })
      return r.fulfill({ status: 404, body: '' })
    })
    await p.route('**/axella/api/**', async r => {
      const u = r.request().url(), m = r.request().method(), a = u.split('/api/')[1].split('?')[0]
      if (m === 'POST' && a === 'done') {
        posts.push(JSON.parse(r.request().postData() || '{}'))
        if (down) return r.fulfill({ status: 503, body: 'down' })
        has = true
        return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, result: 'ok' }) })
      }
      if (a === 'state') {
        const resp = await r.fetch({ url: u.replace(/^https?:\/\/[^/]+\/axella\/api/, process.env.AX_API || 'http://127.0.0.1:8798'), headers: { ...r.request().headers(), 'tailscale-user-login': process.env.AX_LOGIN || '' } })
        const j = await resp.json()
        if (has) j.state[CALL.id] = { status: 'done', at: '2027-03-15T09:00:00+01:00' }
        return r.fulfill({ contentType: 'application/json', body: JSON.stringify(j) })
      }
      try {
        const resp = await r.fetch({ url: u.replace(/^https?:\/\/[^/]+\/axella\/api/, process.env.AX_API || 'http://127.0.0.1:8798'), headers: { ...r.request().headers(), 'tailscale-user-login': process.env.AX_LOGIN || '' } })
        await r.fulfill({ response: resp })
      } catch {}
    })
    await p.goto(URL + '?v=today', { waitUntil: 'load' }); await p.waitForTimeout(4000)
    const card = p.locator('div.flex.gap-3', { hasText: 'Robin asks for a call back' }).first()
    ok(await card.count() === 1, `${tag}: the call is on Today`)
    await card.getByRole('button', { name: 'Done' }).click(); await p.waitForTimeout(1200)
    ok(posts.length >= 1 && !has, `${tag}: Done was tried – the Mac mini didn't answer`)
    ok(await p.locator('[data-taps] [data-tap="done"]').count() === 1, `${tag}: "Not saved yet · Done" while the Mac mini doesn't answer`)
    ok(await card.count() === 0, `${tag}: the call already counts as handled here (it left Today)`)
    await p.screenshot({ path: `taps-${tag}.png` })
    await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(3500)
    ok(await p.locator('[data-taps] [data-tap="done"]').count() === 1, `${tag}: still waiting after a reload – not lost`)
    down = false
    await p.waitForTimeout(32000)                             // the runner tries again every 30 s
    ok(has && posts[posts.length - 1].item_id === CALL.id, `${tag}: saved by itself once the Mac mini answers`)
    const n = posts.length
    ok(await p.locator('[data-taps]').count() === 0, `${tag}: … and the bar is gone`)
    // the Mac mini already has it (only the answer was lost): not sent again
    await p.evaluate(id => localStorage.setItem('ax-taps', JSON.stringify([{ id: 'x1', action: 'done', body: { item_id: id, title: 'Call: Robin' }, at: Date.now() }])), CALL.id)
    await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(4000)
    ok(posts.length === n && await p.locator('[data-taps]').count() === 0, `${tag}: a tap the Mac mini already has is dropped, not sent twice`)
    await p.unrouteAll({ behavior: 'ignoreErrors' }); await c.close()
  }
  await b.close()
  console.log(fails ? `${fails} failed` : 'all ok')
  process.exit(fails ? 1 : 0)
})()
