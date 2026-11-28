import { state } from './state.js';

let audioCtx = null;
let engineOsc = null;
let engineGain = null;

export function toggleSound() {
  state.soundEnabled = !state.soundEnabled;
  const offIcon = document.getElementById('icon-sound-off');
  const onIcon = document.getElementById('icon-sound-on');
  if (offIcon) offIcon.classList.toggle('hidden', state.soundEnabled);
  if (onIcon) onIcon.classList.toggle('hidden', !state.soundEnabled);

  if (state.soundEnabled) {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      engineOsc = audioCtx.createOscillator();
      const filter = audioCtx.createBiquadFilter();
      engineGain = audioCtx.createGain();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 70;
      filter.type = 'lowpass';
      filter.frequency.value = 340;
      engineGain.gain.value = 0.0;
      engineOsc.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(audioCtx.destination);
      engineOsc.start();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    if (state.mode === 'build') silenceAudio();
  } else {
    silenceAudio();
  }
}

export function silenceAudio() {
  if (engineGain && audioCtx) {
    engineGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.05);
  }
}

export function updateEngineAudio(rpmPct, kmh, drsOpen) {
  if (!state.soundEnabled || !engineOsc || !engineGain || !audioCtx) return;
  const baseFreq = 58 + (rpmPct / 100) * 145 + kmh * 0.25 + (drsOpen ? 18 : 0);
  engineOsc.frequency.setTargetAtTime(baseFreq, audioCtx.currentTime, 0.04);
  engineGain.gain.setTargetAtTime(0.032 + (rpmPct / 100) * 0.028, audioCtx.currentTime, 0.05);
}
