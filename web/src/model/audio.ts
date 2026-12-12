// Short synthesized detents. No samples, autoplay or network requests.
let context: AudioContext | undefined;
export function enableSound() {
  if (!window.AudioContext) return;
  context ??= new AudioContext();
  void context.resume();
}
export function clickSound(kind: 'select' | 'move' | 'lock' | 'done') {
  if (!context || context.state === 'suspended') return;
  const ctx = context;
  const detent = (f: number, delay: number, amplitude: number, length: number) => {
    const tone = ctx.createOscillator(),
      gain = ctx.createGain(),
      at = ctx.currentTime + delay;
    tone.type = 'sine';
    tone.frequency.setValueAtTime(f, at);
    tone.frequency.exponentialRampToValueAtTime(f * 0.55, at + length);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(amplitude, at + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    tone.connect(gain);
    gain.connect(ctx.destination);
    tone.start(at);
    tone.stop(at + length + 0.01);
  };
  detent(kind === 'move' ? 370 : 700, 0, 0.11, 0.038);
  detent(2600, 0.001, 0.026, 0.019);
  if (kind === 'done' || kind === 'lock') {
    detent(430, 0.058, 0.079, 0.052);
    detent(kind === 'done' ? 1320 : 1800, 0.059, 0.032, 0.09);
  }
}
