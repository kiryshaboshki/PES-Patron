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

  setVolumes(battlePct, dronePct, sfxPct, concertPct = 100) {
    this.volBattle = Math.max(0, Math.min(1, battlePct / 100));
    this.volDrone = Math.max(0, Math.min(1, dronePct / 100));
    this.volSfx = Math.max(0, Math.min(1, sfxPct / 100));
    this.volConcert = Math.max(0, Math.min(1, concertPct / 100));
    this.battleAudio.volume = this.muted ? 0 : this.volBattle;
    this.droneAudio.volume = this.muted ? 0 : this.volDrone;
    this.concertAudio.volume = this.muted ? 0 : this.volConcert;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) {
      this.battleAudio.pause();
      this.droneAudio.pause();
      this.concertAudio.pause();
      this.dronePlaying = false;
    } else {
      this.battleAudio.volume = this.volBattle;
      this.droneAudio.volume = this.volDrone;
      this.concertAudio.volume = this.volConcert;
      this.battleAudio.play().catch(() => {});
    }
    return this.muted;
  }

  playSarmatTrack() {
    if (this.muted) return;
    this.concertAudio.currentTime = 0;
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
      this.playSarmatTrack();
    } else if (kind === "sarmat_end") {
      this.stopSarmatTrack();
    } else if (kind === "sarmat") {
      this.playOneShot("combo_explosion");
    }
  }
}
