/**
 * Lightweight Web Audio API synthesizer ported from neon-drift's src/engine/audio.ts
 * and tuned with warm marimba/bell tones suitable for preschool children.
 */
export class SynthAudio {
  constructor(muted = false) {
    this.ctx = null;
    this.muted = muted;
  }

  unlock() {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  isMuted() {
    return this.muted;
  }

  playTone(freqStart, freqEnd, duration, type = 'sine', volume = 0.14, delay = 0) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freqStart), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.02, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  playTap() {
    this.playTone(523.25, 659.25, 0.07, 'sine', 0.11);
  }

  playCorrect() {
    // Cheerful C-E-G major triad chime
    this.playTone(523.25, 523.25, 0.14, 'triangle', 0.15, 0);
    this.playTone(659.25, 659.25, 0.14, 'triangle', 0.15, 0.08);
    this.playTone(783.99, 1046.5, 0.24, 'sine', 0.16, 0.16);
  }

  playGentleRetry() {
    // Soft, non-punishing wooden boop
    this.playTone(340, 290, 0.16, 'sine', 0.1, 0);
  }

  playRoundComplete() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 1.02, 0.22, 'triangle', 0.15, idx * 0.09);
    });
  }

  playToneSlide(shape) {
    switch (shape) {
      case 'flat':
        this.playTone(520, 520, 0.28, 'sine', 0.14);
        break;
      case 'rising':
        this.playTone(360, 660, 0.3, 'sine', 0.14);
        break;
      case 'dipping':
        this.playTone(420, 290, 0.16, 'sine', 0.14, 0);
        this.playTone(290, 540, 0.2, 'sine', 0.14, 0.15);
        break;
      case 'falling':
        this.playTone(660, 310, 0.26, 'sine', 0.14);
        break;
      case 'dot':
      default:
        this.playTone(520, 480, 0.09, 'sine', 0.12);
        break;
    }
  }
}
