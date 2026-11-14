export type SoundName =
  | 'alarm'
  | 'tagged'
  | 'meeting'
  | 'ejection'
  | 'victory'
  | 'defeat'
  | 'task'
  | 'reveal'
  | 'click';

const MUSIC_FILE = '/sounds/music.mp3';

const missing = new Set<string>();
let muted = localStorage.getItem('aul-mute') === '1';
let musicEnabled = false;
let music: HTMLAudioElement | null = null;
let alarm: HTMLAudioElement | null = null;
let gestureHooked = false;

function hookAutoplayGesture(): void {
  if (gestureHooked) return;
  gestureHooked = true;
  const kick = () => {
    if (musicEnabled && !muted && (!music || music.paused)) sound.startMusic();
    if (music && !music.paused) {
      window.removeEventListener('pointerdown', kick);
      window.removeEventListener('keydown', kick);
    }
  };
  window.addEventListener('pointerdown', kick);
  window.addEventListener('keydown', kick);
}

function audioFor(name: SoundName): HTMLAudioElement | null {
  if (missing.has(name)) return null;
  const el = new Audio(`/sounds/${name}.mp3`);
  el.addEventListener('error', () => missing.add(name));
  return el;
}

export const sound = {
  get muted(): boolean {
    return muted;
  },
  toggleMute(): boolean {
    muted = !muted;
    localStorage.setItem('aul-mute', muted ? '1' : '0');
    if (muted) sound.stopMusic();
    else if (musicEnabled) sound.startMusic();
    return muted;
  },
  setMusicEnabled(enabled: boolean): void {
    musicEnabled = enabled;
    if (!enabled) {
      sound.stopMusic();
      return;
    }
    if (!muted) sound.startMusic();
    hookAutoplayGesture();
  },
  play(name: SoundName): void {
    if (muted || missing.has(name)) return;
    const el = audioFor(name);
    if (!el) return;
    el.volume = 0.8;
    el.play().catch(() => missing.add(name));
  },
  startAlarm(): void {
    if (muted || missing.has('alarm')) return;
    if (!alarm) {
      alarm = audioFor('alarm');
      if (!alarm) return;
      alarm.loop = true;
    }
    alarm.currentTime = 0;
    alarm.play().catch(() => {});
  },
  stopAlarm(): void {
    if (alarm) {
      alarm.pause();
      alarm.currentTime = 0;
    }
  },
  startMusic(): void {
    if (muted) return;
    if (!music) {
      music = new Audio(MUSIC_FILE);
      music.loop = true;
      music.volume = 0.25;
      music.addEventListener('error', () => {
        music = null;
      });
    }
    if (!music) return;
    music.play().catch(() => {});
  },
  stopMusic(): void {
    if (music) {
      music.pause();
      music.currentTime = 0;
    }
  },
};
