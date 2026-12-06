/* Done, Later, Move and Delete you tapped while the Axella service on the Mac mini didn't answer: kept on this device
   and saved by themselves as soon as it answers again (TapsRunner in components/Outbox.tsx) – a tap is never lost.
   Until then the item counts as handled here, marked "Not saved yet". Before sending one again the runner reads the
   Mac mini's state: if it already has it (the answer was lost, not the tap), it is dropped, so nothing happens twice.
   Kept for 24 hours; removed at once when this device isn't allowed any more (HTTP 403, api.ts). */
export const TAP_ACTIONS = new Set(['done', 'snooze', 'file', 'trash'])
export interface Tap { id: string; action: string; body: Record<string, unknown>; at: number }
const KEY = 'ax-taps'
export const TAP_MAX_AGE = 24 * 3600 * 1000
const subs = new Set<(l: Tap[]) => void>()
export function taps(): Tap[] {
  try {
    const l = JSON.parse(localStorage.getItem(KEY) || '[]')
    if (!Array.isArray(l)) return []
    return l.filter((t: Tap) => t && typeof t.action === 'string' && TAP_ACTIONS.has(t.action) && t.body && Date.now() - t.at < TAP_MAX_AGE)
  } catch { return mem }
}
let mem: Tap[] = []                                          // private mode: this tab only
function save(l: Tap[]) {
  mem = l
  try { localStorage.setItem(KEY, JSON.stringify(l)) } catch { /* private mode */ }
  subs.forEach(f => f(l))
}
/** One waiting tap per item – the newest wins (Done after Later replaces it). */
export function queueTap(action: string, body: Record<string, unknown>) {
  const item = body.item_id
  save([...taps().filter(t => !(item && t.body.item_id === item)), { id: Math.random().toString(36).slice(2), action, body, at: Date.now() }])
}
export function dropTap(id: string) { save(taps().filter(t => t.id !== id)) }
export function purgeTaps() { save([]) }
export function onTaps(f: (l: Tap[]) => void) { subs.add(f); return () => { subs.delete(f) } }

/** Does the Mac mini's state already show this tap? (done/filed/deleted, or snoozed until the same time) */
export function alreadySaved(t: Tap, state: Record<string, { status?: string; how?: string; until?: string } | undefined>) {
  const s = state[String(t.body.item_id || '')]
  if (!s) return false
  if (t.action === 'snooze') return s.status === 'snoozed' && !!s.until && Math.abs(new Date(s.until).getTime() - new Date(String(t.body.until)).getTime()) < 60e3
  if (t.action === 'file') return s.status === 'done' && /^filed:/.test(String(s.how || ''))
  if (t.action === 'trash') return s.status === 'done' && s.how === 'trash'
  return s.status === 'done'
}
/** How a waiting tap shows the item meanwhile: handled (done/file/trash), or away until (snooze). */
export function pendingHandled(l: Tap[], id: string) {
  const t = l.find(x => x.body.item_id === id)
  if (!t) return null
  return t.action === 'snooze' ? new Date(String(t.body.until)) > new Date() : true
}
