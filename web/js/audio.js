export class SoundManager {
  constructor() {
    this.muted = false;
    this.volBattle = 0.35;
    this.volDrone = 0.65;
    this.volSfx = 0.95;
    this.volConcert = 1.0;

    this.battleAudio = new Audio("assets/sfx/battle_ambience.mp3");
    this.battleAudio.loop = true;
    this.battleAudio.volume = this.volBattle;

    this.droneAudio = new Audio("assets/sfx/fpv_drone.mp3");
    this.droneAudio.loop = true;
    this.droneAudio.volume = this.volDrone;

    this.concertAudio = new Audio("assets/sfx/sicko_mode.mp3");
    this.concertAudio.loop = false;
    this.concertAudio.volume = this.volConcert;

    this.partyAudio = new Audio("assets/sfx/dynasty.mp3");
    this.partyAudio.loop = false;
    this.partyAudio.volume = this.volConcert;

    this.titanAudio = new Audio("assets/sfx/titan_battle.mp3");
    this.titanAudio.loop = false;
    this.titanAudio.volume = this.volConcert;

    this.sfxTemplates = {
      bark: "assets/sfx/bark.mp3",
      lose: "assets/sfx/lose_bark.mp3",
      explosion: "assets/sfx/explosion.mp3",
      fpv_explosion: "assets/sfx/fpv_explosion.mp3",
      combo_explosion: "assets/sfx/combo_explosion.mp3",
      uhilyant_pantera: "assets/sfx/uhilyant_pantera.mp3",
      uhilyant_koch: "assets/sfx/uhilyant_koch.mp3",
      uhilyant_golda: "assets/sfx/uhilyant_golda.mp3",
      tck_drive: "assets/sfx/tck_drive.mp3",
      putin_win: "assets/sfx/putin_win.mp3",
    };

    this.uhilyantVoiceAudio = null;
    this.tckDriveAudio = null;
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

  setVolumes(battlePct, dronePct, sfxPct, concertPct = 100) {
    this.volBattle = Math.max(0, Math.min(1, battlePct / 100));
    this.volDrone = Math.max(0, Math.min(1, dronePct / 100));
    this.volSfx = Math.max(0, Math.min(1, sfxPct / 100));
    this.volConcert = Math.max(0, Math.min(1, concertPct / 100));
    this.battleAudio.volume = this.muted ? 0 : this.volBattle;
    this.droneAudio.volume = this.muted ? 0 : this.volDrone;
    this.concertAudio.volume = this.muted ? 0 : this.volConcert;
    this.partyAudio.volume = this.muted ? 0 : this.volConcert;
    this.titanAudio.volume = this.muted ? 0 : this.volConcert;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) {
      this.battleAudio.pause();
      this.droneAudio.pause();
      this.concertAudio.pause();
      this.partyAudio.pause();
      this.titanAudio.pause();
      if (this.uhilyantVoiceAudio) this.uhilyantVoiceAudio.pause();
      if (this.tckDriveAudio) this.tckDriveAudio.pause();
      this.dronePlaying = false;
    } else {
      this.battleAudio.volume = this.volBattle;
      this.droneAudio.volume = this.volDrone;
      this.concertAudio.volume = this.volConcert;
      this.partyAudio.volume = this.volConcert;
      this.titanAudio.volume = this.volConcert;
      this.battleAudio.play().catch(() => {});
    }
    return this.muted;
  }

  playTitanTrack() {
    if (this.muted) return;
    this.titanAudio.currentTime = 50;
    this.titanAudio.volume = this.volConcert;
    this.titanAudio.play().catch(() => {});
  }

  stopTitanTrack() {
    this.titanAudio.pause();
    this.titanAudio.currentTime = 0;
  }

  playPartyTrack() {
    if (this.muted) return;
    this.partyAudio.currentTime = 0;
    this.partyAudio.volume = this.volConcert;
    this.partyAudio.play().catch(() => {});
  }

  stopPartyTrack() {
    this.partyAudio.pause();
    this.partyAudio.currentTime = 0;
  }

  playSarmatTrack(startSec = 0) {
    if (this.muted) return;
    this.concertAudio.currentTime = startSec;
    this.concertAudio.volume = this.volConcert;
    this.concertAudio.play().catch(() => {});
  }

  stopSarmatTrack() {
    this.concertAudio.pause();
    this.concertAudio.currentTime = 0;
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
    } else if (kind === "sarmat_launch") {
      this.playSarmatTrack(42);
    } else if (kind === "sarmat_drop58") {
      this.playSarmatTrack(52);
    } else if (kind === "sarmat_end") {
      this.stopSarmatTrack();
    } else if (kind === "titan_start") {
      this.playTitanTrack();
    } else if (kind === "titan_end") {
      this.stopTitanTrack();
    } else if (kind === "party_start") {
      this.playPartyTrack();
    } else if (kind === "party_end") {
      this.stopPartyTrack();
    } else if (kind === "sarmat") {
      this.playOneShot("combo_explosion");
    } else if (kind === "uhilyant_phrase") {
      this.playUhilyantPhrase();
    } else if (kind === "tck_drive") {
      this.playTckDrive();
    } else if (kind === "putin_win") {
      this.playPutinWin();
    } else if (kind === "gun") {
      this.playGunShot();
    }
  }

  playUhilyantPhrase() {
    if (this.muted) return;
    const keys = ["uhilyant_pantera", "uhilyant_koch", "uhilyant_golda"];
    const key = keys[Math.floor(Math.random() * keys.length)];
    if (this.uhilyantVoiceAudio) {
      this.uhilyantVoiceAudio.pause();
      this.uhilyantVoiceAudio.currentTime = 0;
    }
    const a = new Audio(this.sfxTemplates[key]);
    a.volume = this.volSfx;
    this.uhilyantVoiceAudio = a;
    a.play().catch(() => {});
  }

  playTckDrive() {
    if (this.muted) return;
    if (this.tckDriveAudio && !this.tckDriveAudio.paused) return;
    const a = new Audio(this.sfxTemplates.tck_drive);
    a.volume = this.volSfx;
    this.tckDriveAudio = a;
    a.play().catch(() => {});
  }

  playPutinWin() {
    if (this.muted) return;
    const a = new Audio(this.sfxTemplates.putin_win);
    a.volume = this.volConcert;
    a.play().catch(() => {});
  }

  playGunShot() {
    if (this.muted) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!this._ctx) this._ctx = new Ctx();
      const ctx = this._ctx;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.exponentialRampToValueAtTime(55, t + 0.08);
      gain.gain.setValueAtTime(0.25 * this.volSfx, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.09);
    } catch {}
  }
}
