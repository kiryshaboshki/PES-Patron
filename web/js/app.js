import { SoundManager } from "./audio.js";
import { OpenWorld3D } from "./world.js";

const SCORE_KEY = "patron_3d_survival_v1";

function loadScores() {
  try {
    return JSON.parse(localStorage.getItem(SCORE_KEY) || "[]");
  } catch {
    return [];
  }
}

function saveScore(entry) {
  const list = loadScores();
  list.push({ ...entry, date: new Date().toLocaleDateString("ru-RU") });
  list.sort((a, b) => b.score - a.score);
  localStorage.setItem(SCORE_KEY, JSON.stringify(list.slice(0, 5)));
}

const audio = new SoundManager();
const menuScreen = document.getElementById("menu-screen");
const hud = document.getElementById("hud");
const hintBar = document.getElementById("hint-bar");
const hpBar = document.getElementById("hp-bar");
const hudStats = document.getElementById("hud-stats");
const hudCam = document.getElementById("hud-cam");
const hudMute = document.getElementById("hud-mute");
const actionPrompt = document.getElementById("action-prompt");
const crosshair = document.getElementById("crosshair");
const floatLayer = document.getElementById("float-layer");
const boomGif = document.getElementById("boom-gif");
let boomTimeout = null;
let selectedCamMode = "third";

function spawnFloat(text, color = "#fde047") {
  if (!text) return;
  const el = document.createElement("div");
  el.className = "float-msg";
  el.style.color = color;
  el.textContent = text;
  floatLayer.appendChild(el);
  setTimeout(() => el.remove(), 1150);
}

function flashBoomGif() {
  boomGif.style.display = "block";
  boomGif.src = "assets/boom.gif?" + Date.now();
  clearTimeout(boomTimeout);
  boomTimeout = setTimeout(() => {
    boomGif.style.display = "none";
  }, 850);
}

const world = new OpenWorld3D(document.getElementById("gl-canvas"), {
  onHud(state) {
    let vests = "";
    for (let i = 0; i < 3; i++) {
      vests += `<div class="vest ${i < state.hp ? "" : "empty"}">🛡️</div>`;
    }
    hpBar.innerHTML = vests;
    hudStats.textContent = `Разминировано: ${state.mines} | ТЦК взорвано: ${state.tck} | Очки: ${state.score}`;

    if (state.nearUhilyant) {
      actionPrompt.textContent = "[E / ЛКМ] Куснуть ухилянта (+120) — или загони его к ТЦК (+350)!";
      actionPrompt.style.display = "block";
    } else if (state.carrying) {
      const mname = state.carrying === "antitank" ? "ПТ-МИНА (под ТЦК!)" : "ЛЕПЕСТОК";
      actionPrompt.textContent = `В зубах ${mname}! [G / ПКМ] — положить на дорогу`;
      actionPrompt.style.display = "block";
    } else if (state.nearMine) {
      const pts = state.nearMine === "antitank" ? "+150" : "+100";
      const label = state.nearMine === "antitank" ? "ПТ-мину" : "Лепесток";
      actionPrompt.textContent = `[E / ЛКМ] Разминировать ${label} (${pts})  |  [G / ПКМ] Взять в зубы`;
      actionPrompt.style.display = "block";
    } else {
      actionPrompt.style.display = "none";
    }
  },
  onCameraMode(mode) {
    selectedCamMode = mode;
    hudCam.textContent = mode === "first" ? "Вид: 1-е (V)" : "Вид: 3-е (V)";
    crosshair.style.display = world.running && mode === "first" ? "block" : "none";
  },
  onEvent(ev) {
    audio.playEvent(ev.kind);
    if (ev.boom) flashBoomGif();
    const col = ev.kind === "heal" || ev.kind === "bone" ? "#86efac" :
                ev.kind === "combo" ? "#fb923c" :
                ev.kind === "bark" ? "#fde047" : "#fca5a5";
    spawnFloat(ev.text, col);
  },
  onDroneCount(count) {
    audio.setDroneLoop(count > 0);
  },
  onGameOver(stats) {
    audio.setDroneLoop(false);
    crosshair.style.display = "none";
    saveScore(stats);
    document.getElementById("gameover-stats").textContent =
      `Очки: ${stats.score} | Разминировано: ${stats.mines} | ТЦК взорвано: ${stats.tck}`;
    document.getElementById("modal-gameover").style.display = "flex";
  },
});

function startGame() {
  audio.unlockAndStartBattle();
  menuScreen.style.display = "none";
  hud.style.display = "flex";
  hintBar.style.display = "block";
  document.getElementById("modal-gameover").style.display = "none";
  world.resetWorld();
  world.running = true;
  world.setCameraMode(selectedCamMode);
}

function showMenu() {
  world.running = false;
  audio.setDroneLoop(false);
  crosshair.style.display = "none";
  actionPrompt.style.display = "none";
  if (document.pointerLockElement) document.exitPointerLock();
  hud.style.display = "none";
  hintBar.style.display = "none";
  document.getElementById("modal-gameover").style.display = "none";
  menuScreen.style.display = "flex";
}

function toggleMute() {
  const m = audio.toggleMute();
  hudMute.textContent = m ? "Звук: ВЫКЛ" : "Звук: ВКЛ";
  hudMute.style.background = m ? "#4b5563" : "#1e3a5f";
}

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => {});
  } else {
    document.exitFullscreen().catch(() => {});
  }
}

function openScores() {
  const list = loadScores();
  const el = document.getElementById("scores-list");
  el.innerHTML = list.length
    ? list.map((s, i) => `<div>${i + 1}. <b>${s.score} очк.</b> | Мин: ${s.mines} | ТЦК: ${s.tck} (${s.date})</div>`).join("")
    : "<div style='color:#9ca3af;text-align:center;'>Пока нет рекордов — вперёд разминировать!</div>";
  document.getElementById("modal-scores").style.display = "flex";
}

// Выбор 1-е / 3-е лицо в меню
const camThirdBtn = document.getElementById("cam-third");
const camFirstBtn = document.getElementById("cam-first");
camThirdBtn.onclick = () => {
  selectedCamMode = "third";
  camThirdBtn.classList.add("active");
  camFirstBtn.classList.remove("active");
};
camFirstBtn.onclick = () => {
  selectedCamMode = "first";
  camFirstBtn.classList.add("active");
  camThirdBtn.classList.remove("active");
};

document.getElementById("btn-play").onclick = startGame;
document.getElementById("btn-sound").onclick = () => (document.getElementById("modal-sound").style.display = "flex");
document.getElementById("btn-tutorial").onclick = () => (document.getElementById("modal-tutorial").style.display = "flex");
document.getElementById("btn-scores").onclick = openScores;
document.getElementById("btn-fullscreen").onclick = toggleFullscreen;

hudCam.onclick = () => world.toggleCameraMode();
hudMute.onclick = toggleMute;
document.getElementById("hud-tut").onclick = () => (document.getElementById("modal-tutorial").style.display = "flex");
document.getElementById("hud-restart").onclick = () => {
  document.getElementById("modal-gameover").style.display = "none";
  world.resetWorld();
};
document.getElementById("hud-menu").onclick = showMenu;
document.getElementById("btn-go-restart").onclick = startGame;
document.getElementById("btn-go-menu").onclick = showMenu;
document.getElementById("btn-modal-mute").onclick = toggleMute;

document.querySelectorAll("[data-close]").forEach((btn) => {
  btn.onclick = () => {
    document.getElementById(btn.dataset.close).style.display = "none";
  };
});

const volBattle = document.getElementById("vol-battle");
const volDrone = document.getElementById("vol-drone");
const volSfx = document.getElementById("vol-sfx");
function syncSliders() {
  document.getElementById("lbl-vol-battle").textContent = `${volBattle.value}%`;
  document.getElementById("lbl-vol-drone").textContent = `${volDrone.value}%`;
  document.getElementById("lbl-vol-sfx").textContent = `${volSfx.value}%`;
  audio.setVolumes(+volBattle.value, +volDrone.value, +volSfx.value);
}
[volBattle, volDrone, volSfx].forEach((s) => s.addEventListener("input", syncSliders));

window.addEventListener("keydown", (e) => {
  if (e.code === "KeyM") toggleMute();
  else if (e.code === "F11") {
    e.preventDefault();
    toggleFullscreen();
  }
});

let prev = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - prev) / 1000);
  prev = now;
  world.update(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
