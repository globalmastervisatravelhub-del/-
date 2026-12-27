let ctx: AudioContext | null = null;
function ac() {
  if (!ctx) { try { ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)(); } catch { return null; } }
  return ctx;
}
function tone(freq: number, start: number, dur: number, type: OscillatorType = "sine", gain = 0.12) {
  const a = ac(); if (!a) return;
  const o = a.createOscillator(); const g = a.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(gain, a.currentTime + start);
  g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + start + dur);
  o.connect(g); g.connect(a.destination);
  o.start(a.currentTime + start); o.stop(a.currentTime + start + dur);
}
export const playWin = () => { tone(659, 0, .18); tone(784, .12, .18); tone(988, .24, .3); tone(1319, .36, .45, "sine", .1); };
export const playLose = () => { tone(220, 0, .25, "triangle", .08); tone(165, .18, .35, "triangle", .08); };
export const playClick = () => tone(880, 0, .07, "sine", .06);
export const playCoin = () => { tone(1568, 0, .12, "square", .05); tone(2093, .08, .25, "square", .05); };
export const vibrate = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch {} };
