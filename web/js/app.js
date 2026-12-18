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
const hpBarFill = document.getElementById("hp-bar-fill");
const hpBarText = document.getElementById("hp-bar-text");
const defuseWrap = document.getElementById("defuse-wrap");
const defuseFill = document.getElementById("defuse-fill");
const hudStats = document.getElementById("hud-stats");
const hudChoke = document.getElementById("hud-choke");
const hudSarmat = document.getElementById("hud-sarmat");
const hudCam = document.getElementById("hud-cam");
const hudLock = document.getElementById("hud-lock");
const hudMute = document.getElementById("hud-mute");
const invBar = document.getElementById("inv-bar");
const invSarmat = document.getElementById("inv-sarmat");
const invChapman = document.getElementById("inv-chapman");
const invVest = document.getElementById("inv-vest");
const invDrone = document.getElementById("inv-drone");
const invTitans = document.getElementById("inv-titans");
const invParty = document.getElementById("inv-party");
const missionPanel = document.getElementById("mission-panel");
const mpTitle = document.getElementById("mp-title");
const mpMines = document.getElementById("mp-mines");
const mpUhil = document.getElementById("mp-uhil");
const mpTck = document.getElementById("mp-tck");
const mpEvac = document.getElementById("mp-evac");
const rescueBanner = document.getElementById("rescue-banner");
const actionPrompt = document.getElementById("action-prompt");
const crosshair = document.getElementById("crosshair");
const floatLayer = document.getElementById("float-layer");
const boomLayer = document.getElementById("boom-layer");
let activeBooms = [];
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

function spawnWorldBoom(pos) {
  if (!pos) return;
  const img = document.createElement("img");
  img.className = "boom-world";
  img.src = "assets/boom.gif?" + Date.now() + Math.random();
  boomLayer.appendChild(img);
  activeBooms.push({ img, pos, ttl: 0.85 });
}

const world = new OpenWorld3D(document.getElementById("gl-canvas"), {
  onHud(state) {
    const pct = Math.max(0, Math.min(100, (state.hp / state.maxHp) * 100));
    hpBarFill.style.width = `${pct}%`;
    hpBarFill.style.background =
      state.hp >= 4 ? "linear-gradient(90deg, #16a34a, #84cc16)" :
      state.hp >= 2 ? "linear-gradient(90deg, #ca8a04, #facc15)" :
      "linear-gradient(90deg, #991b1b, #ef4444)";
    hpBarText.textContent = `HP: ${state.hp} / ${state.maxHp}`;
    let extra = "";
    if (state.rebTimer > 0) extra += ` | 🛡️РЭБ:${Math.ceil(state.rebTimer)}с`;
    if (state.superVestTimer > 0) extra += ` | 🦺Броня:${Math.ceil(state.superVestTimer)}с`;
    if (state.megaDroneTimer > 0) extra += ` | 🛸Дрон:${Math.ceil(state.megaDroneTimer)}с`;
    if (state.titansTimer > 0) extra += ` | ⚡Титаны:${Math.ceil(state.titansTimer)}с`;
    if (state.partyTimer > 0) extra += ` | 🎵Туса:${Math.ceil(state.partyTimer)}с`;
    if (state.sarmatDelay > 0) extra += ` | 🚀Сармат:${Math.ceil(state.sarmatDelay)}с`;
    hudStats.textContent = `Мины: ${state.mines} | ТЦК: ${state.tck} | Очки: ${state.score}${extra}`;
    const inv = state.inventory || {};
    hudSarmat.style.display = inv.sarmat > 0 ? "inline-block" : "none";
    hudChoke.style.display = state.partyTimer > 0 ? "inline-block" : "none";

    const setBtn = (btn, label, count) => {
      btn.textContent = `${label}: ${count || 0}`;
      btn.disabled = !(count > 0);
      btn.classList.toggle("ready", count > 0);
    };
    setBtn(invSarmat, "[T] Сармат", inv.sarmat);
    setBtn(invChapman, "[C] Чапман", inv.chapman);
    setBtn(invVest, "[X] Супер-броник", inv.superVest);
    setBtn(invDrone, "[Z] Ключ FPV", inv.droneKey);
    setBtn(invTitans, "[U] Титаны", inv.titans);
    setBtn(invParty, "[P] Грязнулька", inv.emoParty);

    if (state.defuseProgress > 0 && state.nearMine) {
      defuseWrap.style.display = "block";
      defuseFill.style.width = `${Math.min(100, Math.round(state.defuseProgress * 100))}%`;
    } else {
      defuseWrap.style.display = "none";
    }

    if (state.sectorGoals && state.sectorProgress) {
      mpTitle.textContent = `СЕКТОР ${state.sector || 1}`;
      const setGoal = (el, label, cur, goal) => {
        const done = cur >= goal;
        el.textContent = `${done ? "✓ " : ""}${label}: ${Math.min(cur, goal)}/${goal}`;
        el.classList.toggle("mp-done", done);
      };
      setGoal(mpMines, "Мины", state.sectorProgress.mines, state.sectorGoals.mines);
      setGoal(mpUhil, "Ухилянты", state.sectorProgress.uhilyanty, state.sectorGoals.uhilyanty);
      setGoal(mpTck, "ТЦК", state.sectorProgress.tck, state.sectorGoals.tck);
      if (state.evac) {
        mpEvac.style.display = "block";
        mpEvac.textContent = `🚁 ЭВАКУАЦИЯ: ${Math.ceil(state.evac.timer)}с (${state.evac.dist}м)`;
      } else {
        mpEvac.style.display = "none";
      }
    }

    if (state.rescue) {
      rescueBanner.style.display = "block";
      rescueBanner.textContent = `🩷 СПАСИ ГРЯЗНУЛЬКУ! ПОДБЕЙ БУСИК ТЦК: ${Math.ceil(state.rescue.timer)}с (${state.rescue.dist}м)`;
    } else {
      rescueBanner.style.display = "none";
    }

    if (state.nearUhilyant) {
      actionPrompt.textContent = "[E / ЛКМ] Куснуть ухилянта (3 укуса = орёт, 5 = падает!)";
      actionPrompt.style.display = "block";
    } else if (state.nearTckBites !== null && state.nearTckBites !== undefined && state.nearTckBites < 3) {
      actionPrompt.textContent = `[E / ЛКМ] Прокусить шину ТЦК (${state.nearTckBites}/3 — на 3-м встанет!)`;
      actionPrompt.style.display = "block";
    } else if (state.carrying) {
      actionPrompt.textContent = "В зубах ЛЕПЕСТОК! [G / ПКМ] — выплюнуть вперёд под ТЦК (-1 HP)";
      actionPrompt.style.display = "block";
    } else if (state.nearMine) {
      const pts = state.nearMine === "antitank" ? "+150" : "+100";
      const label = state.nearMine === "antitank" ? "ПТ-мину" : "Лепесток";
      const gHint = state.nearMine === "antitank" ? "  |  [G / ПКМ] Пнуть на дорогу!" : "  |  [G / ПКМ] Взять в зубы";
      actionPrompt.textContent = `Зажать [E / ЛКМ] Разминировать ${label} (${pts})${gHint}`;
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
    if (ev.boomPos) spawnWorldBoom(ev.boomPos);
    const col = ev.kind === "heal" || ev.kind === "bone" ? "#86efac" :
                ev.kind === "combo" || ev.kind === "grad" ? "#fb923c" :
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
  audio.stopSarmatTrack();
  audio.stopPartyTrack();
  audio.stopTitanTrack();
  menuScreen.style.display = "none";
  hud.style.display = "flex";
  invBar.style.display = "flex";
  missionPanel.style.display = "flex";
  hintBar.style.display = "block";
  document.getElementById("modal-gameover").style.display = "none";
  world.resetWorld();
  world.running = true;
  world.setCameraMode(selectedCamMode);
}

function showMenu() {
  world.running = false;
  audio.setDroneLoop(false);
  audio.stopSarmatTrack();
  audio.stopPartyTrack();
  audio.stopTitanTrack();
  crosshair.style.display = "none";
  actionPrompt.style.display = "none";
  if (document.pointerLockElement) document.exitPointerLock();
  hud.style.display = "none";
  invBar.style.display = "none";
  missionPanel.style.display = "none";
  rescueBanner.style.display = "none";
  hintBar.style.display = "none";
  document.getElementById("modal-gameover").style.display = "none";
  menuScreen.style.display = "flex";
}

function toggleMute() {
  const m = audio.toggleMute();
  hudMute.textContent = m ? "Звук: ВЫКЛ" : "Звук: ВКЛ";
  hudMute.style.background = m ? "#4b5563" : "#1e3a5f";
}

hudLock.onclick = () => world.togglePointerLock();
document.addEventListener("pointerlockchange", () => {
  const locked = document.pointerLockElement === document.getElementById("gl-canvas");
  hudLock.textContent = locked ? "🔒 Курсор (Shift)" : "🔓 Курсор (Shift)";
  hudLock.style.background = locked ? "#166534" : "#364239";
  crosshair.style.display = world.running && (locked || selectedCamMode === "first") ? "block" : "none";
});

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

hudChoke.onclick = () => world.chokeParty();
hudSarmat.onclick = () => world.launchSarmatFromRemote();
invSarmat.onclick = () => world.launchSarmatFromRemote();
invChapman.onclick = () => world.useChapman();
invVest.onclick = () => world.useSuperVest();
invDrone.onclick = () => world.useMegaDrone();
invTitans.onclick = () => world.useTitansBattle();
invParty.onclick = () => world.useEmoParty();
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
const volConcert = document.getElementById("vol-concert");
function syncSliders() {
  document.getElementById("lbl-vol-battle").textContent = `${volBattle.value}%`;
  document.getElementById("lbl-vol-drone").textContent = `${volDrone.value}%`;
  document.getElementById("lbl-vol-sfx").textContent = `${volSfx.value}%`;
  document.getElementById("lbl-vol-concert").textContent = `${volConcert.value}%`;
  audio.setVolumes(+volBattle.value, +volDrone.value, +volSfx.value, +volConcert.value);
}
[volBattle, volDrone, volSfx, volConcert].forEach((s) => s.addEventListener("input", syncSliders));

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

  activeBooms = activeBooms.filter((b) => {
    b.ttl -= dt;
    if (b.ttl <= 0) {
      b.img.remove();
      return false;
    }
    const pt = world.projectToScreen(b.pos.x, b.pos.y, b.pos.z);
    if (!pt) {
      b.img.style.display = "none";
    } else {
      b.img.style.display = "block";
      b.img.style.left = `${pt.x}px`;
      b.img.style.top = `${pt.y}px`;
    }
    return true;
  });

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
