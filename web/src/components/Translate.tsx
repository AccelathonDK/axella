/* Translate mail (setup/translate.py): read a mail in your language, reply in theirs.
   The reader gets the mail's language with the mail (detected on the Mac mini, no Claude). A quiet bar offers
   "Translate to English"; Translate ▾ under the mail works for any language. The translation is plain text and is
   rendered here by Axella itself – paragraphs, lists, quotes and links – never as HTML from the model.
   In the reply box, "Reply in German" writes the reply in the sender's language next to yours. */
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Loader2, Repeat, X, axi } from '@/components/ax-icons'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/input'
import { get, post } from '@/lib/api'
import { SectionCard } from '@/components/Section'
import { cn } from '@/lib/utils'

export const TranslateIcon = axi('chat')
export interface TranslateInfo {
  lang: { code: string; name: string; confidence: number } | null
  target: string; target_name: string; blocked: string | null; auto: boolean; languages: Record<string, string>
}
export interface Translation { subject: string; body: string; partial: boolean; cached: boolean; source: string; source_name: string; target: string; target_name: string; offer_always: boolean }
export type MailSrc = { account?: string; message_id?: string; file?: string }

/* ---------- the translated text, rendered by Axella ---------- */
const LINK = /((?:https?:\/\/|www\.)[^\s<>()"']+[^\s<>()"'.,;:!?])/gi
function Inline({ text }: { text: string }) {
  const parts = text.split(LINK)
  return <>{parts.map((p, i) => i % 2
    ? <a key={i} href={/^www\./i.test(p) ? 'https://' + p : p} target="_blank" rel="noopener noreferrer nofollow" className="text-fjord break-all underline underline-offset-2">{p}</a>
    : <span key={i}>{p}</span>)}</>
}
export function TranslatedText({ text, className }: { text: string; className?: string }) {
  const blocks = text.replace(/\r\n/g, '\n').split(/\n{2,}/)
  return <div className={cn('space-y-3', className)} data-translated-text="">
    {blocks.map((b, i) => {
      const lines = b.split('\n')
      if (lines.every(l => /^\s*>/.test(l))) return <blockquote key={i} className="border-line-strong text-ink-3 border-l-2 pl-3">
        {lines.map((l, j) => <div key={j}><Inline text={l.replace(/^\s*>\s?/, '')} /></div>)}</blockquote>
      if (lines.every(l => /^\s*(?:[-*•]|\d+[.)])\s+/.test(l))) {
        const ordered = /^\s*\d/.test(lines[0])
        const items = lines.map((l, j) => <li key={j}><Inline text={l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '')} /></li>)
        return ordered ? <ol key={i} className="list-decimal pl-5">{items}</ol> : <ul key={i} className="list-disc pl-5">{items}</ul>
      }
      return <p key={i}>{lines.map((l, j) => <span key={j}>{j > 0 && <br />}<Inline text={l} /></span>)}</p>
    })}
  </div>
}

/* ---------- reading ---------- */
export function useMailTranslation(info: TranslateInfo | undefined, src: MailSrc) {
  const [tr, setTr] = useState<Translation | null>(null)
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [bar, setBar] = useState(true)
  const [offer, setOffer] = useState<string | null>(null)
  const key = JSON.stringify(src)
  async function translate(target?: string, auto = false) {
    setBusy(true); setErr(null)
    try {
      const r = await post<{ result: Translation }>('mail_translate', { ...src, target: target || info?.target, auto })
      setTr(r.result); setShow(true); setBar(false)
      if (r.result.offer_always) setOffer(r.result.source)
    } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  useEffect(() => { setTr(null); setShow(false); setBar(true); setOffer(null); setErr(null) }, [key])
  // "Always translate German": such a mail opens translated (on open – never in the background)
  useEffect(() => { if (info?.auto && !tr && !busy) translate(info.target, true) }, [info?.auto, key])   // eslint-disable-line react-hooks/exhaustive-deps
  const foreign = !!info?.lang && info.lang.code !== info.target && !info.blocked
  return { tr, show, setShow, busy, err, bar: bar && foreign && !info?.auto, hideBar: () => setBar(false), offer, setOffer, translate, foreign }
}
export type MailTr = ReturnType<typeof useMailTranslation>

/** "This mail is in German. Translate to English · ×" */
export function TranslateBar({ info, t }: { info: TranslateInfo; t: MailTr }) {
  if (!t.bar || t.tr) return null
  return <div className="bg-card text-ink-2 mb-2 flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 rounded-md border px-3 py-1.5 text-[13px]" data-translate-bar={info.lang!.code}>
    <TranslateIcon className="text-ink-3 size-4 shrink-0" />
    <span className="flex-1">This mail is in {info.lang!.name}.</span>
    <Button size="pill" variant="outline" disabled={t.busy} onClick={() => t.translate()}>{t.busy && <Loader2 className="animate-spin" />}Translate to {info.target_name}</Button>
    <Button size="icon-pill" variant="ghost" aria-label="Hide" onClick={t.hideBar}><X /></Button>
  </div>
}

/** Translate ▾ under the mail: any language, for any mail – or why it can't be */
export function TranslateMenu({ info, t }: { info: TranslateInfo; t: MailTr }) {
  const [to, setTo] = useState(info.lang?.code === info.target ? (info.target === 'en' ? 'da' : 'en') : info.target)
  if (info.blocked) return <span className="text-ink-3" data-translate-blocked="">Can't translate – {info.blocked}</span>
  if (t.tr && t.show) return null
  return <span className="inline-flex items-center gap-1.5" data-translate-menu="">
    <button className="hover:text-ink font-semibold" disabled={t.busy} onClick={() => t.translate(to)}>{t.busy ? 'Translating…' : 'Translate to'}</button>
    <NativeSelect aria-label="Translate to" value={to} onChange={e => setTo(e.target.value)} className="h-7 w-auto py-0 text-[12px] sm:h-7 sm:text-[12px]">
      {Object.entries(info.languages).filter(([c]) => c !== info.lang?.code).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
    </NativeSelect>
  </span>
}

/** The translated mail, with "Show original" and the one-time "Always translate …?" */
export function TranslatedMail({ subject, t, onAlways }: { subject: string; t: MailTr; onAlways: (lang: string, yes: boolean) => void }) {
  if (!t.tr) return null
  const tr = t.tr
  return <div data-translated="">
    <div className="text-ink-3 mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
      <span className="flex items-center gap-1.5"><TranslateIcon className="size-3.5" />Translated from {tr.source_name}</span>
      <button className="text-fjord font-semibold hover:underline" onClick={() => t.setShow(!t.show)} data-translate-toggle="">{t.show ? 'Show original' : 'Show translation'}</button>
    </div>
    {t.show && <>
      {tr.subject && tr.subject !== subject && <div className="mb-2"><div className="text-ink-3 text-[12px]">{subject}</div><div className="text-ink text-sm font-semibold">{tr.subject}</div></div>}
      <TranslatedText text={tr.body} className="text-ink-2 text-[14px] leading-relaxed break-words" />
      {tr.partial && <div className="text-ink-3 mt-3 text-xs">Only the first part of this long mail was translated.</div>}
    </>}
    {t.offer && <div className="bg-card mt-3 flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-[13px]" data-translate-offer={t.offer}>
      <span className="flex-1">Always translate {tr.source_name} mails?</span>
      <Button size="pill" variant="outline" onClick={() => { onAlways(t.offer!, true); t.setOffer(null) }}>Yes</Button>
      <Button size="pill" variant="ghost" onClick={() => { onAlways(t.offer!, false); t.setOffer(null) }}>No thanks</Button>
    </div>}
  </div>
}
export async function setAlways(lang: string, yes: boolean, name: string) {
  try { await post('translate_pref', { act: yes ? 'always' : 'no', lang }); if (yes) toast(`${name} mails open translated from now on – change it in Settings → Mailbox`) }
  catch (e: any) { toast.error('Not saved: ' + e.message) }
}

/* ---------- replying in their language ---------- */
export interface ReplyTr { on: boolean; lang: string; text: string; edited: boolean; include: boolean }
const DEBOUNCE = 1500
/** The reply in the sender's language, kept with the reply you write (both survive closing the sheet). */
export function useReplyTranslation(keep: string, src: MailSrc, own: string, offerLang: string | null) {
  const load = (): ReplyTr => { try { const j = JSON.parse(sessionStorage.getItem(keep) || 'null'); if (j && typeof j.text === 'string') return j } catch { /* none */ }
    return { on: false, lang: offerLang || 'en', text: '', edited: false, include: false } }
  const [s, setS] = useState<ReplyTr>(load)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { try { if (s.on || s.text) sessionStorage.setItem(keep, JSON.stringify(s)); else sessionStorage.removeItem(keep) } catch { /* private mode */ } }, [s, keep])
  useEffect(() => { if (offerLang && !s.on && !s.text) setS(x => ({ ...x, lang: offerLang })) }, [offerLang])   // eslint-disable-line react-hooks/exhaustive-deps
  const seq = useRef(0), lastSrc = useRef<string | null>(null)
  async function run(force = false) {
    if (!s.on || (s.edited && !force) || !own.trim()) return
    const n = ++seq.current
    setBusy(true); setErr(null)
    try {
      const r = await post<{ result: { text: string } }>('reply_translate', { ...src, text: own, target: s.lang })
      if (n === seq.current) { setS(x => ({ ...x, text: r.result.text, edited: false })); lastSrc.current = own + '\u0000' + s.lang }
    } catch (e: any) { if (n === seq.current) setErr(e.message) } finally { if (n === seq.current) setBusy(false) }
  }
  // on a pause in typing – never on every keystroke – and only when what you wrote changed
  useEffect(() => {
    if (!s.on || s.edited || !own.trim() || lastSrc.current === own + '\u0000' + s.lang) return
    const t = setTimeout(() => run(), DEBOUNCE)
    return () => clearTimeout(t)
  }, [own, s.on, s.lang, s.edited])   // eslint-disable-line react-hooks/exhaustive-deps
  const final = !s.on ? own : (s.text + (s.include && own.trim() ? '\n\n————\n' + own : ''))
  return { s, setS, busy, err, run, final }
}
export type ReplyCtl = ReturnType<typeof useReplyTranslation>

/** The toggle in the reply box's toolbar */
export function ReplyLangToggle({ r, languages, mine }: { r: ReplyCtl; languages: Record<string, string>; mine: string }) {
  return <span className="inline-flex items-center gap-1.5" data-reply-lang="">
    <label className="inline-flex items-center gap-1.5 font-semibold">
      <input type="checkbox" className="accent-fjord size-4" checked={r.s.on} onChange={e => r.setS(x => ({ ...x, on: e.target.checked }))} />
      Reply in</label>
    <NativeSelect aria-label="Reply language" value={r.s.lang} onChange={e => r.setS(x => ({ ...x, lang: e.target.value, edited: false, text: x.text }))} className="h-7 w-auto py-0 text-[12px] sm:h-7 sm:text-[12px]">
      {Object.entries(languages).filter(([c]) => c !== mine).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
    </NativeSelect>
  </span>
}

/** Their language, next to yours (laptop) or on its own tab (iPhone) */
export function ReplyTheirs({ r, name, wide }: { r: ReplyCtl; name: string; wide: boolean }) {
  return <div className={cn('flex min-w-0 flex-col', wide && 'border-l')} data-reply-theirs="">
    <div className="text-ink-3 flex items-center gap-2 px-4 pt-3 text-[12px] sm:px-5">
      <span className="ax-label">{name}</span>
      {r.busy && <Loader2 className="size-3.5 animate-spin" />}
      {r.s.edited ? <button className="text-fjord ml-auto font-semibold hover:underline" data-reply-retranslate=""
          onClick={() => { if (confirm('Translate again? Your edits to the ' + name + ' text will be replaced.')) r.run(true) }}><Repeat className="mr-1 inline size-3.5" />Re-translate</button>
        : <button className="text-fjord ml-auto font-semibold hover:underline" disabled={r.busy} onClick={() => r.run(true)} data-reply-update="">Update translation</button>}
    </div>
    <textarea aria-label={'Reply in ' + name} value={r.s.text} placeholder={'Your reply in ' + name + ' appears here as you write…'}
      onChange={e => r.setS(x => ({ ...x, text: e.target.value, edited: true }))}
      rows={Math.min(22, Math.max(9, r.s.text.split('\n').length + 2))}
      className="placeholder:text-ink-3 block min-h-[180px] w-full flex-1 resize-y border-0 bg-transparent px-4 py-3 text-[16px] leading-[1.6] outline-none sm:min-h-[200px] sm:px-5" />
    {r.err && <div className="text-destructive px-4 pb-2 text-[12px] sm:px-5">{r.err}</div>}
    {r.s.edited && <div className="text-ink-3 px-4 pb-2 text-[12px] sm:px-5">Edited by you – it no longer follows your text.</div>}
  </div>
}

/* ---------- Settings → Mailbox: the languages that open translated ---------- */
export function TranslateSettingsCard() {
  const [d, setD] = useState<{ prefs: { always: string[] }; languages: Record<string, string>; target: string } | null>(null)
  const load = () => get<any>('translate_prefs').then(setD).catch(() => setD(null))
  useEffect(() => { load() }, [])
  if (!d) return null
  const name = (c: string) => d.languages[c] || c
  return <SectionCard id="translate" icon={TranslateIcon} title="Translate mail" sub={`Into ${name(d.target)}, your Axella language`}>
    <div className="space-y-2 p-4 text-sm" data-translate-settings="">
      <p className="text-muted-foreground">A mail in another language offers “Translate” in the reader, and the reply box can write your answer in theirs. Mail from private contacts is never translated. A protected workplace's mail is sent to Claude only when you tap Translate – never automatically.</p>
      <div className="text-muted-foreground pt-1 text-xs font-semibold tracking-wide uppercase">Translate automatically</div>
      <div className="flex flex-wrap gap-1.5">
        {d.prefs.always.map(c => <span key={c} className="bg-bg-2 inline-flex items-center gap-1 rounded-sm py-1 pr-1.5 pl-2.5 text-xs font-medium">{name(c)}
          <button aria-label={'Stop translating ' + name(c) + ' automatically'} onClick={() => post('translate_pref', { act: 'remove', lang: c }).then(() => { toast(name(c) + ' mails open as they are again'); load() }, (e: any) => toast.error('Failed: ' + e.message))}>
            <X className="text-muted-foreground hover:text-destructive size-3.5" /></button></span>)}
        {!d.prefs.always.length && <span className="text-muted-foreground text-xs">None yet – after you translate a language twice, Axella asks.</span>}
      </div>
    </div>
  </SectionCard>
}
