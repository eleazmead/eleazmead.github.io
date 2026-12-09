import { Injectable } from '@angular/core';

/** A soft two-note chime made with WebAudio, so no audio file is needed. */
@Injectable()
export class BingoSoundService {
  private context: AudioContext | null = null;

  /** Call from a user gesture so the browser autoplay rules allow later chimes. */
  unlock(): void {
    try {
      if (typeof AudioContext === 'undefined') return;
      this.context ??= new AudioContext();
      void this.context.resume();
    } catch {
      this.context = null;
    }
  }

  chime(): void {
    this.unlock();
    const context = this.context;
    if (!context) return;
    [659.25, 987.77].forEach((frequency, index) => {
      const start = context.currentTime + index * 0.14;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.1);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 1.2);
    });
  }
}
