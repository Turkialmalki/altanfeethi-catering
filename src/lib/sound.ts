// A reception-desk service bell, synthesised with Web Audio (no sound files to load).
// Browsers start audio only after a tap, so the context is created once and unlocked on the first interaction.

let ctx: AudioContext | null = null
function audio() {
  if (!ctx) {
    const C = window.AudioContext || (window as any).webkitAudioContext
    if (!C) return null
    ctx = new C()
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  return ctx
}
if (typeof window !== 'undefined') {
  const unlock = () => { audio(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock) }
  window.addEventListener('pointerdown', unlock)
  window.addEventListener('keydown', unlock)
}

/** One strike: a bright metallic partial set with a long ring-out, plus a tiny click for the hammer. */
function strike(c: AudioContext, at: number, f0: number, vol: number) {
  const out = c.createGain()
  out.gain.value = vol
  out.connect(c.destination)
  // inharmonic partials of a small bell, each with its own decay
  const partials: [number, number, number][] = [[1, 1, 1.6], [2.32, 0.55, 1.1], [4.25, 0.35, 0.7], [6.8, 0.18, 0.45], [9.4, 0.08, 0.3]]
  for (const [ratio, amp, decay] of partials) {
    const o = c.createOscillator(), g = c.createGain()
    o.type = 'sine'
    o.frequency.setValueAtTime(f0 * ratio, at)
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(amp, at + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, at + decay)
    o.connect(g); g.connect(out)
    o.start(at); o.stop(at + decay + 0.05)
  }
  // hammer click
  const n = c.createBufferSource(), b = c.createBuffer(1, Math.floor(c.sampleRate * 0.02), c.sampleRate)
  const d = b.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length)
  const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3000
  const ng = c.createGain(); ng.gain.value = 0.15
  n.buffer = b; n.connect(hp); hp.connect(ng); ng.connect(out); n.start(at)
}

export type BellKind = 'soft' | 'normal' | 'urgent'

/** soft = one quiet ding · normal = one ding · urgent = ding-ding (calls, escalations). */
export function bell(kind: BellKind = 'normal') {
  try {
    const c = audio(); if (!c) return
    const t = c.currentTime + 0.01
    if (kind === 'soft') strike(c, t, 1320, 0.18)
    else if (kind === 'normal') strike(c, t, 1245, 0.32)
    else { strike(c, t, 1245, 0.36); strike(c, t + 0.26, 1245, 0.3) }
  } catch { /* ignore */ }
}
