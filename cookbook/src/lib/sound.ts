let ctx: AudioContext | undefined
/** Browsers allow sound only after a tap, so this runs when a timer is started. */
export function allowSound() { try { ctx ??= new AudioContext(); void ctx.resume() } catch { /* no audio here */ } }
export function ring() {
  navigator.vibrate?.([300, 150, 300])
  if (ctx?.state !== 'running') return
  for (let i = 0; i < 3; i++) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.35
    o.frequency.value = 880; g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.3)
  }
}
