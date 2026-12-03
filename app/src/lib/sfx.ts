// Pure Web Audio API tactile hit-sounds inspired by osu! skin hitsounds.
// Zero external audio assets required; respects user mute preference.

import type { Grade } from '@scoring';

let ctx: AudioContext | null = null;

function getAudio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) ctx = new Ctor();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export function playHitClap(enabled = true, pitchStep = 0) {
  if (!enabled) return;
  const ac = getAudio();
  if (!ac) return;
  const t = ac.currentTime;

  // Tonal body (woodblock / hitnormal)
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  const baseFreq = 520 * Math.pow(1.06, Math.min(pitchStep, 12));
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(baseFreq * 1.4, t);
  osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.65, t + 0.065);

  gain.gain.setValueAtTime(0.18, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);

  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start(t);
  osc.stop(t + 0.08);
}

export function playMapStart(enabled = true) {
  if (!enabled) return;
  const ac = getAudio();
  if (!ac) return;
  const t = ac.currentTime;
  [440, 554.37, 659.25].forEach((freq, i) => {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t + i * 0.055);
    g.gain.setValueAtTime(0.0001, t + i * 0.055);
    g.gain.linearRampToValueAtTime(0.12, t + i * 0.055 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.055 + 0.24);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(t + i * 0.055);
    osc.stop(t + i * 0.055 + 0.25);
  });
}

export function playComboBreak(enabled = true) {
  if (!enabled) return;
  const ac = getAudio();
  if (!ac) return;
  const t = ac.currentTime;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(190, t);
  osc.frequency.exponentialRampToValueAtTime(68, t + 0.22);
  g.gain.setValueAtTime(0.12, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
  osc.connect(g);
  g.connect(ac.destination);
  osc.start(t);
  osc.stop(t + 0.25);
}

export function playDayClear(enabled = true, grade: Grade = 'A') {
  if (!enabled) return;
  const ac = getAudio();
  if (!ac) return;
  const t = ac.currentTime;
  const notes = grade === 'SS' || grade === 'S' ? [523.25, 659.25, 783.99, 1046.5] : [440, 523.25, 659.25];
  notes.forEach((freq, i) => {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t + i * 0.075);
    g.gain.setValueAtTime(0.14, t + i * 0.075);
    g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.075 + 0.35);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(t + i * 0.075);
    osc.stop(t + i * 0.075 + 0.36);
  });
}
