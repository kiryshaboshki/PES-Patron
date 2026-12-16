import { SoundManager } from "./audio.js";
import { OpenWorld3D } from "./world.js";

const SCORE_KEY = "patron_3d_scores_v1";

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
const hudRadar = document.getElementById("hud-radar");
const hudMute = document.getElementById("hud-mute");
const floatLayer = document.getElementById("float-layer");
const boomGif = document.getElementById("boom-gif");
let boomTimeout = null;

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
    hudStats.textContent = `Рядом мин: ${state.adj} | Разминировано: ${state.mines} | Отхил: ${state.safeStreak}/5 | Очки: ${state.score}`;
    if (state.radarCd <= 0) {
      hudRadar.textContent = "Радар (F)";
      hudRadar.style.background = "#0e7490";
    } else {
      hudRadar.textContent = `Радар: ${Math.ceil(state.radarCd)}с`;
      hudRadar.style.background = "#374151";
    }
  },
  onEvent(ev) {
    audio.playEvent(ev.kind);
    if (ev.boom) flashBoomGif();
    const col = ev.kind === "heal" || ev.kind === "bone" ? "#86efac" :
                ev.kind === "combo" ? "#fb923c" :
                ev.kind === "radar" ? "#67e8f9" : "#fca5a5";
    spawnFloat(ev.text, col);
  },
  onDroneCount(count) {
    audio.setDroneLoop(count > 0);
  },
  onGameOver(stats) {
    audio.setDroneLoop(false);
    saveScore(stats);
    document.getElementById("gameover-stats").textContent =
      `Очки: ${stats.score} | Разминировано мин: ${stats.mines} | Сбито дронов: ${stats.drones}`;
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
}

function showMenu() {
  world.running = false;
  audio.setDroneLoop(false);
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
    ? list.map((s, i) => `<div>${i + 1}. <b>${s.score} очк.</b> | Мин: ${s.mines} | Дронов: ${s.drones} (${s.date})</div>`).join("")
    : "<div style='color:#9ca3af;text-align:center;'>Пока нет рекордов — вперёд разминировать!</div>";
  document.getElementById("modal-scores").style.display = "flex";
}

// Кнопки
document.getElementById("btn-play").onclick = startGame;
document.getElementById("btn-sound").onclick = () => (document.getElementById("modal-sound").style.display = "flex");
document.getElementById("btn-tutorial").onclick = () => (document.getElementById("modal-tutorial").style.display = "flex");
document.getElementById("btn-scores").onclick = openScores;
document.getElementById("btn-fullscreen").onclick = toggleFullscreen;

hudRadar.onclick = () => world.useRadar();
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

// Слайдеры громкости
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
