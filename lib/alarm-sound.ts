/**
 * Alarm sound utility — plays a repeating beep when the timer ends.
 *
 * Web: Web Audio API oscillator (no asset file needed).
 * Native: Vibration pattern + expo-audio if a sound file exists.
 */

import { Platform, Vibration } from 'react-native';

let audioContext: AudioContext | null = null;
let alarmInterval: ReturnType<typeof setInterval> | null = null;
let isPlaying = false;

function isWeb(): boolean {
  return Platform.OS === 'web' && typeof window !== 'undefined';
}

/**
 * Pre-initialise the AudioContext during a user gesture (e.g. button press).
 * Browsers block AudioContext creation/resumption without a prior gesture,
 * so calling this from the Start button ensures playAlarm() can beep later
 * when the timer completes (from a setInterval, not a gesture).
 */
export function initAudio(): void {
  if (!isWeb()) return;
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    audioContext = audioContext || new Ctx();
    if (audioContext.state === 'suspended') audioContext.resume();
  } catch {
    // audio not available
  }
}

export function playAlarm(): void {
  stopAlarm();
  isPlaying = true;

  if (isWeb()) {
    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return;
      audioContext = audioContext || new Ctx();
      if (audioContext.state === 'suspended') audioContext.resume();

      const beep = () => {
        if (!audioContext) return;
        const now = audioContext.currentTime;

        const osc1 = audioContext.createOscillator();
        const gain1 = audioContext.createGain();
        osc1.connect(gain1);
        gain1.connect(audioContext.destination);
        osc1.frequency.setValueAtTime(880, now);
        osc1.type = 'sine';
        gain1.gain.setValueAtTime(0, now);
        gain1.gain.linearRampToValueAtTime(0.3, now + 0.02);
        gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
        osc1.start(now);
        osc1.stop(now + 0.4);

        const osc2 = audioContext.createOscillator();
        const gain2 = audioContext.createGain();
        osc2.connect(gain2);
        gain2.connect(audioContext.destination);
        osc2.frequency.setValueAtTime(660, now + 0.25);
        osc2.type = 'sine';
        gain2.gain.setValueAtTime(0, now + 0.25);
        gain2.gain.linearRampToValueAtTime(0.25, now + 0.27);
        gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
        osc2.start(now + 0.25);
        osc2.stop(now + 0.6);
      };

      beep();
      alarmInterval = setInterval(beep, 700);
    } catch {
      // audio not available
    }
    return;
  }

  // Native: vibrate pattern + the scheduled notification handles the sound
  Vibration.vibrate([400, 200, 400, 200, 400, 200, 800]);
  alarmInterval = setInterval(() => {
    Vibration.vibrate([400, 200, 400, 200, 400, 200, 800]);
  }, 2000);
}

export function stopAlarm(): void {
  if (alarmInterval) {
    clearInterval(alarmInterval);
    alarmInterval = null;
  }
  if (audioContext && isWeb()) {
    try {
      audioContext.suspend();
    } catch {
      // ignore
    }
  }
  if (!isWeb()) {
    Vibration.cancel();
  }
  isPlaying = false;
}

export function alarmIsPlaying(): boolean {
  return isPlaying;
}