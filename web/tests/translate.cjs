// Translate mail – the reader and the reply box (web/src/components/Translate.tsx), on a laptop and an iPhone.
// The Mac mini's answers are stood in here (GET message with the language it detected, POST mail_translate /
// reply_translate / translate_pref) – the detection, checks and privacy rules are tested in setup/tests/test_translate.py.
// Checks: the bar for a German mail → Translate → the English text with its link → Show original; the one-time
// "Always translate German mails?"; a private contact's mail: no bar, "Can't translate"; Reply in German beside
// (laptop) or on a tab (iPhone), updated after a pause, edits stop the updates, and Send carries the German text
// (Send is recorded here only – nothing is sent).
// Invented data only (Lena Beispiel, Acme GmbH). Run by hand against a TEST dashboard (never the real one):
//   AX_URL=http://127.0.0.1:8811/axella/ AX_API=http://127.0.0.1:8798 AX_LOGIN=<owner login> node web/tests/translate.cjs
const { chromium, devices } = require('playwright')
const URL = process.env.AX_URL || 'http://127.0.0.1:8811/axella/'
const DE = 'Sehr geehrter Herr Example,\n\nvielen Dank für Ihre Nachricht. Bitte laden Sie die Vereinbarung über https://acme.example/upload/12345 hoch.\n\nMit freundlichen Grüßen\nLena Beispiel\nAcme GmbH'
const EN = 'Dear Mr Example,\n\nthank you for your message. Please upload the agreement via https://acme.example/upload/12345.\n\n- the signed agreement\n- a copy of your ID\n\n> Ihre letzte Nachricht\n\nKind regards\nLena Beispiel\nAcme GmbH'
const LANGS = { en: 'English', da: 'Danish', de: 'German', fr: 'French' }
const info = (blocked = null) => ({ lang: { code: 'de', name: 'German', confidence: 0.95 }, target: 'en', target_name: 'English', blocked, auto: false, languages: LANGS })
;(async () => {
  const b = await chromium.launch()
  let fails = 0
  const ok = (cond, label) => { console.log((cond ? '  ok   ' : '  FAIL ') + label); fails += cond ? 0 : 1 }
  for (const [tag, opts] of [['laptop', { viewport: { width: 1280, height: 1000 } }], ['phone', { ...devices['iPhone 13'] }]]) {
    const c = await b.newContext({ ...opts, serviceWorkers: 'block' })
    await c.addInitScript(() => { try { sessionStorage.setItem('ax-splash', '1'); localStorage.setItem('ax-tour', 'seen'); localStorage.setItem('ax-tour-fab', 'off') } catch {} })
    const p = await c.newPage()
    p.on('pageerror', e => ok(false, `${tag}: no page error (${e.message})`))
    p.on('dialog', d => d.accept())
    const posts = []
    let blocked = null, offer = false
    // the reply part needs a mail item to answer: the test install's newest digest is stood in by an older one that has
    // Anna Keller's mail (invented) – the reply's own text never reaches anything but the stand-ins above
    await p.route(/\/axella\/digests\/[^/]*\.json$/, async r => {
      const u = r.request().url()
      if (!/2026-11-06-2100\.json$/.test(u)) return r.continue()
      const resp = await r.fetch({ url: u.replace('2026-11-06-2100', '2026-10-31-0731') })
      await r.fulfill({ response: resp })
    })
    await p.route('**/axella/api/**', async r => {
      const u = r.request().url(), m = r.request().method(), a = u.split('/api/')[1].split('?')[0]
      if (m === 'POST') {
        const body = JSON.parse(r.request().postData() || '{}')
        posts.push({ a, body })
        const result = a === 'mail_translate' ? { subject: 'Your documents', body: EN, partial: false, cached: false, source: 'de', source_name: 'German', target: 'en', target_name: 'English', offer_always: offer }
          : a === 'reply_translate' ? { text: 'Sehr geehrte Frau Beispiel,\n\nvielen Dank – ' + body.text.length + ' Zeichen.\n\nMit freundlichen Grüßen\nAlex', target: body.target }
          : a === 'translate_pref' ? { always: ['de'], count: {}, asked: ['de'] } : a === 'reply_send' ? 'sent' : 'ok'
        return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, result }) })
      }
      if (a === 'message') return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, message: {
        subject: 'Ihre Unterlagen', from: 'Lena Beispiel <lena@acme.example>', date: '2027-03-15 09:12', mailbox: 'INBOX', attachments: [],
        body: DE, truncated: false, html: null, translate: info(blocked) } }) })
      if (a === 'reply_info') return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, to: [{ name: 'Lena Beispiel', address: 'lena@acme.example' }], cc: [] }) })
      try {
        const resp = process.env.AX_API ? await r.fetch({ url: u.replace(/^https?:\/\/[^/]+/, process.env.AX_API), headers: { ...r.request().headers(), 'tailscale-user-login': process.env.AX_LOGIN || '' } }) : await r.fetch()
        await r.fulfill({ response: resp })
      } catch {}
    })
    await p.goto(URL + '?v=today', { waitUntil: 'load' }); await p.waitForTimeout(3500)
    const openReader = async () => {
      await p.keyboard.press('Escape').catch(() => {}); await p.waitForTimeout(300)
      await p.evaluate(() => window.dispatchEvent(new CustomEvent('ax-open-mail', { detail: { account: 'Work', message_id: '<t1@acme.example>', subject: 'Ihre Unterlagen', from: 'Lena Beispiel' } })))
      await p.waitForTimeout(1200)
    }

    // ---- reading
    await openReader()
    const bar = p.locator('[data-translate-bar="de"]')
    ok(await bar.count() === 1 && /This mail is in German\./.test(await bar.innerText()), `${tag}: a German mail shows the bar`)
    await bar.getByRole('button', { name: 'Translate to English' }).click(); await p.waitForTimeout(800)
    const tr = posts.filter(x => x.a === 'mail_translate').pop()
    ok(tr && tr.body.account === 'Work' && tr.body.message_id === '<t1@acme.example>' && tr.body.target === 'en', `${tag}: Translate asks for this mail, into English`)
    const txt = p.locator('[data-translated-text]')
    ok(await txt.count() === 1 && /Dear Mr Example/.test(await txt.innerText()), `${tag}: the English text in place of the German`)
    ok(await txt.locator('a[href="https://acme.example/upload/12345"]').count() === 1, `${tag}: its link, unchanged and live`)
    ok(await txt.locator('ul li').count() === 2 && await txt.locator('blockquote').count() === 1, `${tag}: lists and quotes keep their shape`)
    ok(/Your documents/.test(await p.locator('[data-translated]').innerText()), `${tag}: the subject, translated under the original`)
    ok(await p.locator('[data-translated] iframe, [data-translated] script').count() === 0, `${tag}: rendered by Axella – no HTML from the model`)
    await p.screenshot({ path: `translate-reader-${tag}.png` })
    await p.locator('[data-translate-toggle]').click(); await p.waitForTimeout(300)
    ok(await txt.count() === 0 && /vielen Dank/.test(await p.locator('[role=dialog]').innerText()), `${tag}: Show original`)
    await p.locator('[data-translate-toggle]').click(); await p.waitForTimeout(300)
    ok(await txt.count() === 1, `${tag}: … and back`)

    offer = true
    await openReader()
    await p.locator('[data-translate-bar] button', { hasText: 'Translate to' }).click(); await p.waitForTimeout(800)
    const off = p.locator('[data-translate-offer="de"]')
    ok(await off.count() === 1 && /Always translate German mails\?/.test(await off.innerText()), `${tag}: after the second time: "Always translate German mails?"`)
    await off.getByRole('button', { name: 'Yes' }).click(); await p.waitForTimeout(500)
    ok(posts.filter(x => x.a === 'translate_pref').pop()?.body.act === 'always' && await off.count() === 0, `${tag}: Yes is saved, once`)
    offer = false

    await openReader()
    await p.locator('[data-translate-bar] button[aria-label="Hide"]').click(); await p.waitForTimeout(300)   // × – then Translate to ▾ at the top
    await p.locator('[data-translate-menu] select').selectOption('fr'); await p.locator('[data-translate-menu] button').click(); await p.waitForTimeout(700)
    ok(posts.filter(x => x.a === 'mail_translate').pop()?.body.target === 'fr', `${tag}: Translate to … any language`)

    blocked = 'private contact'
    await openReader()
    ok(await p.locator('[data-translate-bar]').count() === 0 && /Can't translate – private contact/.test(await p.locator('[data-translate-blocked]').innerText()), `${tag}: a private contact: no bar, and why`)
    blocked = null
    await p.keyboard.press('Escape'); await p.waitForTimeout(400)

    // ---- replying in their language
    await p.goto(URL + '?v=today', { waitUntil: 'load' }); await p.waitForTimeout(3500)
    const row = p.locator('[data-item-row="a1"]')
    if (await row.count() === 0) { ok(false, `${tag}: Anna Keller's mail on Today (the test digest)`); await c.close(); continue }
    await row.getByText(/new slides/).first().click(); await p.waitForTimeout(1500)
    const lang = p.locator('[data-reply-lang]')
    ok(await lang.count() === 1 && await lang.locator('select').inputValue() === 'de', `${tag}: "Reply in German" offered for a German mail`)
    await lang.locator('input[type=checkbox]').check(); await p.waitForTimeout(300)
    if (tag === 'phone') ok(await p.locator('[data-reply-tabs] [role=tab]').count() === 2, `${tag}: Yours · German as tabs`)
    else ok(await p.locator('[data-reply-theirs]').isVisible(), `${tag}: German beside yours`)
    const mine = p.getByLabel('Reply', { exact: true })
    await mine.fill('Dear Ms Beispiel, thanks – I will upload it today.')
    await p.waitForTimeout(600)
    const n0 = posts.filter(x => x.a === 'reply_translate').length
    ok(n0 === 0, `${tag}: not on every keystroke`)
    await p.waitForTimeout(1800)
    const rq = posts.filter(x => x.a === 'reply_translate').pop()
    ok(rq && rq.body.target === 'de' && /upload it today/.test(rq.body.text) && rq.body.message_id, `${tag}: after a pause: translated, with the mail it answers`)
    if (tag === 'phone') { await p.locator('[data-reply-tabs] [role=tab]', { hasText: 'German' }).click(); await p.waitForTimeout(300) }
    const theirs = p.getByLabel('Reply in German')
    ok(/^Sehr geehrte Frau Beispiel/.test(await theirs.inputValue()), `${tag}: the German reply appears`)
    await p.screenshot({ path: `translate-reply-${tag}.png` })
    await theirs.fill('Sehr geehrte Frau Beispiel,\n\nvielen Dank, ich lade es heute hoch.\n\nMit freundlichen Grüßen\nAlex')
    if (tag === 'phone') { await p.locator('[data-reply-tabs] [role=tab]', { hasText: 'Yours' }).click(); await p.waitForTimeout(200) }
    await mine.fill('Dear Ms Beispiel, thanks – I will upload it today. Have a good weekend.')
    await p.waitForTimeout(2200)
    ok(posts.filter(x => x.a === 'reply_translate').length === 1, `${tag}: hand edits stop the updates`)
    await p.locator('[data-reply-include] input').check()
    const send = p.locator('[role=dialog] [data-send]')
    await send.click(); await p.waitForTimeout(300); await send.click()       // Send, tap again – then 6 s to undo
    await p.waitForTimeout(7500)
    const dr = posts.filter(x => x.a === 'reply_send').pop()
    ok(dr && /^Sehr geehrte Frau Beispiel,\n\nvielen Dank, ich lade es heute hoch/.test(dr.body.text) && /————\nDear Ms Beispiel/.test(dr.body.text),
      `${tag}: the German text goes out, with yours below when asked`)
    await p.unrouteAll({ behavior: 'ignoreErrors' }); await c.close()
  }
  await b.close()
  console.log(fails ? `${fails} failed` : 'all ok')
  process.exit(fails ? 1 : 0)
})()
