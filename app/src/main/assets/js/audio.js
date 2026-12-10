export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuffer = null;
    this.lastStepTime = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this._createNoiseBuffer();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = muted;
  }

  _createNoiseBuffer() {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
  }

  _canPlay() {
    return !this.muted && this.ctx && this.ctx.state === 'running';
  }

  playShot(weaponId, distance = 0) {
    if (!this._canPlay()) return;
    const vol = Math.max(0.05, Math.min(1, 1 - distance / 52));
    const now = this.ctx.currentTime;
    if (weaponId === 'ar') {
      this._noiseBurst(now, 0.08, 1450, 0.32 * vol, 'bandpass');
      this._tone(now, 195, 65, 0.08, 'sawtooth', 0.25 * vol);
    } else if (weaponId === 'shotgun') {
      this._noiseBurst(now, 0.2, 850, 0.48 * vol, 'lowpass');
      this._tone(now, 130, 38, 0.16, 'triangle', 0.42 * vol);
    } else if (weaponId === 'pistol') {
      this._noiseBurst(now, 0.06, 2100, 0.28 * vol, 'bandpass');
      this._tone(now, 340, 95, 0.07, 'square', 0.24 * vol);
    }
  }

  playHitMarker(isElim = false, isHeadshot = false) {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    this._tone(now, isHeadshot ? 1500 : 980, isElim ? 1850 : 760, 0.07, 'triangle', 0.26);
    if (isElim) {
      this._tone(now + 0.06, 1560, 2100, 0.12, 'sine', 0.22);
    }
  }

  playDamageTaken() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    this._tone(now, 150, 52, 0.12, 'sawtooth', 0.26);
  }

  playJump() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    this._tone(now, 190, 390, 0.1, 'sine', 0.16);
  }

  playReload(start = true) {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    if (start) {
      this._tone(now, 400, 240, 0.06, 'square', 0.14);
      this._tone(now + 0.09, 320, 520, 0.05, 'triangle', 0.12);
    } else {
      this._tone(now, 540, 880, 0.08, 'triangle', 0.18);
    }
  }

  playFootstep(nowMs) {
    if (!this._canPlay()) return;
    if (nowMs - this.lastStepTime < 290) return;
    this.lastStepTime = nowMs;
    this._noiseBurst(this.ctx.currentTime, 0.04, 360 + Math.random() * 110, 0.08, 'lowpass');
  }

  playPickup() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    this._tone(now, 520, 820, 0.09, 'sine', 0.18);
    this._tone(now + 0.08, 820, 1080, 0.1, 'sine', 0.18);
  }

  _tone(t, f1, f2, dur, type, vol) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f1, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _noiseBurst(t, dur, freq, vol, filterType) {
    if (!this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(t);
    src.stop(t + dur + 0.02);
  }
}
