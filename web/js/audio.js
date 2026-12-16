export class SoundManager {
  constructor() {
    this.muted = false;
    this.volBattle = 0.35;
    this.volDrone = 0.65;
    this.volSfx = 0.95;

    this.battleAudio = new Audio("assets/sfx/battle_ambience.mp3");
    this.battleAudio.loop = true;
    this.battleAudio.volume = this.volBattle;

    this.droneAudio = new Audio("assets/sfx/fpv_drone.mp3");
    this.droneAudio.loop = true;
    this.droneAudio.volume = this.volDrone;

    this.sfxTemplates = {
      bark: "assets/sfx/bark.mp3",
      lose: "assets/sfx/lose_bark.mp3",
      explosion: "assets/sfx/explosion.mp3",
      fpv_explosion: "assets/sfx/fpv_explosion.mp3",
      combo_explosion: "assets/sfx/combo_explosion.mp3",
    };

    this.dronePlaying = false;
    this.battleStarted = false;
  }

  unlockAndStartBattle() {
    if (this.muted) return;
    if (!this.battleStarted) {
      this.battleStarted = true;
      this.battleAudio.volume = this.volBattle;
      this.battleAudio.play().catch(() => {});
    } else if (this.battleAudio.paused) {
      this.battleAudio.play().catch(() => {});
    }
  }

  setVolumes(battlePct, dronePct, sfxPct) {
    this.volBattle = Math.max(0, Math.min(1, battlePct / 100));
    this.volDrone = Math.max(0, Math.min(1, dronePct / 100));
    this.volSfx = Math.max(0, Math.min(1, sfxPct / 100));
    this.battleAudio.volume = this.muted ? 0 : this.volBattle;
    this.droneAudio.volume = this.muted ? 0 : this.volDrone;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) {
      this.battleAudio.pause();
      this.droneAudio.pause();
      this.dronePlaying = false;
    } else {
      this.battleAudio.volume = this.volBattle;
      this.droneAudio.volume = this.volDrone;
      this.battleAudio.play().catch(() => {});
    }
    return this.muted;
  }

  setDroneLoop(active) {
    if (this.muted || !active) {
      if (this.dronePlaying) {
        this.droneAudio.pause();
        this.dronePlaying = false;
      }
      return;
    }
    if (!this.dronePlaying) {
      this.dronePlaying = true;
      this.droneAudio.volume = this.volDrone;
      this.droneAudio.play().catch(() => {});
    }
  }

  playOneShot(key) {
    if (this.muted) return;
    const src = this.sfxTemplates[key];
    if (!src) return;
    const a = new Audio(src);
    a.volume = this.volSfx;
    a.play().catch(() => {});
  }

  playEvent(kind) {
    if (kind === "step") {
      if (Math.random() < 0.35) this.playOneShot("bark");
      return;
    }
    if (kind === "bark" || kind === "bone" || kind === "radar") {
      this.playOneShot("bark");
    } else if (kind === "lose" || kind === "scream") {
      this.playOneShot("lose");
    } else if (kind === "explosion") {
      this.playOneShot("explosion");
    } else if (kind === "drone_hit" || kind === "drone_mine" || kind === "drone_blast") {
      this.playOneShot("fpv_explosion");
    } else if (kind === "chain_explosion" || kind === "combo" || kind === "grad") {
      this.playOneShot("combo_explosion");
    } else if (kind === "sarmat") {
      this.playOneShot("combo_explosion");
      this.playConcertBeat(9.0);
    }
  }

  playConcertBeat(durationSec = 9.0) {
    if (this.muted) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const bpm = 154;
      const step = 60 / bpm / 2; // 8th note
      const totalSteps = Math.floor(durationSec / step);
      const notes = [146.83, 146.83, 174.61, 130.81, 146.83, 220.0, 196.0, 174.61];

      for (let i = 0; i < totalSteps; i++) {
        const t = ctx.currentTime + i * step;
        // 808 Bass on beats 0, 3, 6
        if (i % 8 === 0 || i % 8 === 3 || i % 8 === 6) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(110, t);
          osc.frequency.exponentialRampToValueAtTime(38, t + 0.25);
          gain.gain.setValueAtTime(0.45 * this.volSfx, t);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
          osc.connect(gain).connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.36);
        }
        // Synth bell riff
        if (i % 2 === 0) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(notes[(i / 2) % notes.length] * 2, t);
          gain.gain.setValueAtTime(0.16 * this.volSfx, t);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
          osc.connect(gain).connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.24);
        }
        // Trap hi-hat
        const bufSize = Math.floor(ctx.sampleRate * 0.04);
        const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let j = 0; j < bufSize; j++) data[j] = (Math.random() * 2 - 1) * (1 - j / bufSize);
        const noise = ctx.createBufferSource();
        noise.buffer = buf;
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.08 * this.volSfx, t);
        noise.connect(nGain).connect(ctx.destination);
        noise.start(t);
      }
      setTimeout(() => ctx.close().catch(() => {}), (durationSec + 0.5) * 1000);
    } catch {
      // ignore audio context errors
    }
  }
}
