import math
import time
import tkinter as tk
from PIL import Image, ImageTk

from game.config import SAFE_TILES_FOR_HEAL
from game.openworld import OpenWorldEngine
from game.scores import load_scores, record_score
from game.sprites import SpriteBank, load_patron_hero
from game.voxel3d import (
    VoxelBox,
    VoxelRenderer,
    build_drone_voxels,
    build_patron_voxels,
)

NUMBER_RGB = {
    1: (96, 165, 250),
    2: (74, 222, 128),
    3: (248, 113, 113),
    4: (129, 140, 248),
    5: (251, 146, 60),
    6: (45, 212, 191),
    7: (243, 244, 246),
    8: (156, 163, 175),
}


class FloatingText:
    def __init__(self, text: str, color: str, ttl: float = 1.1) -> None:
        self.text = text
        self.color = color
        self.ttl = ttl
        self.y_offset = 0.0


class Patron3DApp:
    """3D-воксельный открытый мир «Пёс Патрон»."""

    def __init__(self, audio=None) -> None:
        self.audio = audio
        self.root = tk.Tk()
        self.root.title("Пёс Патрон 3D: Воксельный Сапёр (Открытый мир)")
        self.root.configure(bg="#141a16")
        self.root.resizable(True, True)
        self.root.geometry("920x640")
        self.root.minsize(680, 520)

        self.sprites = SpriteBank(48)
        self.patron_hero_img = load_patron_hero(230)
        self.renderer = VoxelRenderer(width=520, height=340)
        self.engine = OpenWorldEngine()

        self.in_menu = True
        self.is_fullscreen = False
        self.pressed_codes: set[int] = set()
        self.floating: list[FloatingText] = []
        self.boom_frame_idx: int = -1
        self.shake_timer: float = 0.0
        self.score_saved = False
        self._photo_ref: ImageTk.PhotoImage | None = None
        self._last_time = time.perf_counter()

        self._build_menu()
        self._build_game_ui()
        self._bind_events()
        self.show_menu()
        self.root.focus_force()

        self._loop()
        self._tick_battle_ambience()
        self._tick_drone_loop()

    def _build_menu(self) -> None:
        self.menu_frame = tk.Frame(self.root, bg="#141a16")
        center = tk.Frame(self.menu_frame, bg="#141a16")
        center.place(relx=0.5, rely=0.5, anchor=tk.CENTER)

        tk.Label(
            center,
            text="ПЁС ПАТРОН 3D: ОТКРЫТЫЙ МИР",
            fg="#fde047",
            bg="#141a16",
            font=("Segoe UI", 22, "bold"),
        ).pack(pady=(0, 4))

        tk.Label(
            center,
            text="Воксельный сапёр наоборот: бегай, взрывай мины, уворачивайся от FPV и фарми очки!",
            fg="#9ca3af",
            bg="#141a16",
            font=("Segoe UI", 10),
        ).pack(pady=(0, 18))

        body = tk.Frame(center, bg="#1f2722", padx=24, pady=24, highlightbackground="#65a30d", highlightthickness=2)
        body.pack()

        hero_card = tk.Frame(body, bg="#141a16", padx=12, pady=12, highlightbackground="#364239", highlightthickness=2)
        hero_card.pack(side=tk.LEFT, padx=(0, 24))
        tk.Label(hero_card, image=self.patron_hero_img, bg="#141a16").pack()
        tk.Label(
            hero_card,
            text="3D ВОКСЕЛЬ-РЕЖИМ",
            fg="#84cc16",
            bg="#141a16",
            font=("Consolas", 11, "bold"),
            pady=4,
        ).pack()

        controls = tk.Frame(body, bg="#1f2722")
        controls.pack(side=tk.LEFT, fill=tk.Y)

        tk.Button(
            controls,
            text="▶  ИГРАТЬ В 3D",
            command=self.start_game,
            bg="#65a30d",
            fg="#ffffff",
            activebackground="#84cc16",
            relief=tk.FLAT,
            takefocus=0,
            font=("Segoe UI", 14, "bold"),
            width=22,
            pady=10,
        ).pack(pady=(6, 12))

        for text, cmd, bg in (
            ("Настройки звука", self._show_sound_settings, "#1e3a5f"),
            ("?  Обучалка (3D)", self._show_tutorial, "#364239"),
            ("Рекорды (Top-5)", self._show_scores, "#713f12"),
            ("[ ] Полный экран (F11)", self._toggle_fullscreen, "#364239"),
        ):
            tk.Button(
                controls,
                text=text,
                command=cmd,
                bg=bg,
                fg="#ffffff",
                activebackground="#4c5c50",
                relief=tk.FLAT,
                takefocus=0,
                font=("Segoe UI", 10, "bold"),
                width=24,
                pady=6,
            ).pack(pady=4)

    def _build_game_ui(self) -> None:
        self.game_frame = tk.Frame(self.root, bg="#141a16")

        top = tk.Frame(self.game_frame, bg="#1f2722", padx=12, pady=8)
        top.pack(fill=tk.X)

        self.hp_frame = tk.Frame(top, bg="#1f2722")
        self.hp_frame.pack(side=tk.LEFT)
        self.hp_labels: list[tk.Label] = []
        for _ in range(self.engine.max_hp):
            lbl = tk.Label(self.hp_frame, image=self.sprites.vest_full, bg="#1f2722")
            lbl.pack(side=tk.LEFT, padx=2)
            self.hp_labels.append(lbl)

        self.stats_var = tk.StringVar()
        tk.Label(
            top,
            textvariable=self.stats_var,
            fg="#e5e7eb",
            bg="#1f2722",
            font=("Consolas", 11, "bold"),
            padx=12,
        ).pack(side=tk.LEFT, expand=True)

        btn_frame = tk.Frame(top, bg="#1f2722")
        btn_frame.pack(side=tk.RIGHT)

        self.radar_btn = tk.Button(
            btn_frame,
            text="Радар (F)",
            command=self._use_radar,
            bg="#0e7490",
            fg="#ffffff",
            relief=tk.FLAT,
            takefocus=0,
            font=("Segoe UI", 9, "bold"),
            padx=8,
            pady=4,
        )
        self.radar_btn.pack(side=tk.LEFT, padx=3)

        self.mute_btn = tk.Button(
            btn_frame,
            text="Звук: ВКЛ",
            command=self._toggle_mute,
            bg="#1e3a5f",
            fg="#ffffff",
            relief=tk.FLAT,
            takefocus=0,
            font=("Segoe UI", 9, "bold"),
            padx=8,
            pady=4,
        )
        self.mute_btn.pack(side=tk.LEFT, padx=3)

        tk.Button(
            btn_frame,
            text="? Обучалка",
            command=self._show_tutorial,
            bg="#4d7c0f",
            fg="#ffffff",
            relief=tk.FLAT,
            takefocus=0,
            font=("Segoe UI", 9, "bold"),
            padx=8,
            pady=4,
        ).pack(side=tk.LEFT, padx=3)

        tk.Button(
            btn_frame,
            text="Заново",
            command=self.restart_game,
            bg="#9a3412",
            fg="#ffffff",
            relief=tk.FLAT,
            takefocus=0,
            font=("Segoe UI", 9, "bold"),
            padx=8,
            pady=4,
        ).pack(side=tk.LEFT, padx=3)

        tk.Button(
            btn_frame,
            text="Меню",
            command=self.show_menu,
            bg="#374151",
            fg="#ffffff",
            relief=tk.FLAT,
            takefocus=0,
            font=("Segoe UI", 9, "bold"),
            padx=8,
            pady=4,
        ).pack(side=tk.LEFT, padx=3)

        self.canvas = tk.Canvas(
            self.game_frame,
            bg="#141a16",
            highlightthickness=0,
        )
        self.canvas.pack(fill=tk.BOTH, expand=True, padx=10, pady=6)

        tk.Label(
            self.game_frame,
            text="WASD — бег | Q/E или Стрелки — поворот камеры | Пробел — прыжок | F — Гав-радар | B — гав | F11 — экран",
            fg="#9ca3af",
            bg="#141a16",
            font=("Segoe UI", 9),
            pady=4,
        ).pack(fill=tk.X)

    def _bind_events(self) -> None:
        self.root.bind_all("<KeyPress>", self._on_key_down)
        self.root.bind_all("<KeyRelease>", self._on_key_up)
        self.root.protocol("WM_DELETE_WINDOW", self._on_close)

    def _on_close(self) -> None:
        if self.audio is not None:
            self.audio.close()
        self.root.destroy()

    def _on_key_down(self, event: tk.Event) -> None:
        kc = event.keycode
        ks = event.keysym.lower()
        self.pressed_codes.add(kc)

        if kc == 77 or ks in ("m", "cyrillic_softsign"):
            self._toggle_mute()
        elif kc == 122 or ks == "f11":
            self._toggle_fullscreen()
        elif kc == 27 or ks == "escape":
            if self.is_fullscreen:
                self._toggle_fullscreen()
        elif kc in (112, 72) or ks in ("f1", "h", "cyrillic_er"):
            self._show_tutorial()
        elif self.in_menu:
            if kc in (13, 32) or ks in ("return", "space"):
                self.start_game()
        else:
            if kc == 32 or ks == "space":
                self.engine.jump()
            elif kc in (70, 82) or ks in ("f", "r", "cyrillic_a", "cyrillic_ka"):
                if self.engine.status == "lost" and kc == 82:
                    self.restart_game()
                else:
                    self._use_radar()
            elif kc == 66 or ks in ("b", "cyrillic_i"):
                self._manual_bark()

    def _on_key_up(self, event: tk.Event) -> None:
        self.pressed_codes.discard(event.keycode)

    def show_menu(self) -> None:
        self.in_menu = True
        self.pressed_codes.clear()
        if self.audio is not None:
            self.audio.stop_drone_loop()
        self.game_frame.pack_forget()
        self.menu_frame.pack(fill=tk.BOTH, expand=True)

    def start_game(self) -> None:
        self.in_menu = False
        self.menu_frame.pack_forget()
        self.game_frame.pack(fill=tk.BOTH, expand=True)
        self.restart_game()

    def restart_game(self) -> None:
        self.engine = OpenWorldEngine()
        self.floating.clear()
        self.boom_frame_idx = -1
        self.shake_timer = 0.0
        self.score_saved = False
        self.pressed_codes.clear()
        if self.audio is not None:
            self.audio.stop_drone_loop()
        self.root.focus_force()

    def _toggle_fullscreen(self) -> None:
        self.is_fullscreen = not self.is_fullscreen
        self.root.attributes("-fullscreen", self.is_fullscreen)

    def _toggle_mute(self) -> None:
        if self.audio is not None:
            muted = self.audio.toggle_mute()
            self.mute_btn.config(
                text="Звук: ВЫКЛ" if muted else "Звук: ВКЛ",
                bg="#4b5563" if muted else "#1e3a5f",
            )
            if not muted:
                self.audio.tick_battle_ambience()
                if not self.in_menu and self.engine.drones:
                    self.audio.start_drone_loop()

    def _use_radar(self) -> None:
        if self.engine.use_radar():
            if self.audio is not None:
                self.audio.play_event("radar")
            self.floating.append(FloatingText("ГАВ-РАДАР!", "#67e8f9", 1.2))

    def _manual_bark(self) -> None:
        if self.audio is not None:
            self.audio.play_bark()
        self.floating.append(FloatingText("ГАВ!", "#fde047", 0.9))

    def _show_sound_settings(self) -> None:
        win = tk.Toplevel(self.root)
        win.title("Настройки звука — Пёс Патрон 3D")
        win.configure(bg="#141a16")
        win.resizable(False, False)
        win.transient(self.root)

        tk.Label(
            win, text="НАСТРОЙКИ ЗВУКА",
            fg="#fde047", bg="#141a16", font=("Segoe UI", 13, "bold"), pady=10
        ).pack()

        b_var = tk.IntVar(value=self.audio.vol_battle if self.audio else 36)
        d_var = tk.IntVar(value=self.audio.vol_drone if self.audio else 65)
        s_var = tk.IntVar(value=self.audio.vol_sfx if self.audio else 95)

        def apply_vols(*_args: object) -> None:
            if self.audio is not None:
                self.audio.set_volumes(b_var.get(), d_var.get(), s_var.get())

        for title, var in (
            ("Фоновые звуки боя", b_var),
            ("Гул FPV-дронов", d_var),
            ("Взрывы и лай Патрона", s_var),
        ):
            row = tk.Frame(win, bg="#1f2722", padx=14, pady=8)
            row.pack(fill=tk.X, padx=14, pady=4)
            tk.Label(row, text=title, fg="#e5e7eb", bg="#1f2722", font=("Segoe UI", 10, "bold"), anchor="w").pack(fill=tk.X)
            tk.Scale(
                row, from_=0, to=100, orient=tk.HORIZONTAL, variable=var, command=apply_vols,
                bg="#1f2722", fg="#86efac", troughcolor="#141a16", highlightthickness=0, length=260
            ).pack()

        tk.Button(
            win, text="Готово", command=win.destroy,
            bg="#4d7c0f", fg="#ffffff", relief=tk.FLAT, font=("Segoe UI", 9, "bold"), padx=16, pady=5
        ).pack(pady=10)

    def _show_scores(self) -> None:
        win = tk.Toplevel(self.root)
        win.title("Рекорды — Пёс Патрон 3D")
        win.configure(bg="#141a16")
        win.resizable(False, False)
        win.transient(self.root)

        tk.Label(
            win, text="ТОП-5 ФАРМА ОЧКОВ (3D ОТКРЫТЫЙ МИР)",
            fg="#fde047", bg="#141a16", font=("Segoe UI", 12, "bold"), pady=10
        ).pack(padx=14)

        entries = load_scores().get("normal", [])
        frame = tk.Frame(win, bg="#1f2722", padx=14, pady=10)
        frame.pack(fill=tk.X, padx=14, pady=4)
        if not entries:
            tk.Label(frame, text="Пока нет рекордов — вперёд разминировать!", fg="#9ca3af", bg="#1f2722", font=("Consolas", 10)).pack()
        else:
            for idx, item in enumerate(entries, 1):
                line = f"{idx}. {item['score']} очк. | Мин: {item['mines']} | Дронов: {item['drones']} | {item['date']}"
                tk.Label(frame, text=line, fg="#e5e7eb", bg="#1f2722", font=("Consolas", 10), anchor="w").pack(fill=tk.X)

        tk.Button(
            win, text="Закрыть", command=win.destroy,
            bg="#364239", fg="#ffffff", relief=tk.FLAT, font=("Segoe UI", 9, "bold"), padx=14, pady=4
        ).pack(pady=10)

    def _show_tutorial(self) -> None:
        win = tk.Toplevel(self.root)
        win.title("Обучалка — Пёс Патрон 3D")
        win.configure(bg="#141a16")
        win.resizable(False, False)
        win.transient(self.root)

        c = tk.Canvas(win, width=540, height=390, bg="#141a16", highlightthickness=0)
        c.pack(padx=12, pady=12)
        c.create_text(270, 20, text="ОБУЧАЛКА: 3D ОТКРЫТЫЙ МИР", fill="#fde047", font=("Segoe UI", 14, "bold"))

        win._refs = []  # type: ignore[attr-defined]
        ts = SpriteBank(44)
        win._refs.append(ts)

        items = [
            (ts.patron_right, "СВОБОДНЫЙ БЕГ И ВЗРЫВЫ МИН", "WASD — беги по открытому миру. Q/E или Стрелки — крути 3D-камеру.\nНаступай на мины, фарми очки, чинись каждые 5 безопасных клеток!", "#f3f4f6"),
            (ts.bone, "ПРЫЖОК (ПРОБЕЛ) И КОСТОЧКИ", "Прыгай через ударные волны 3×3 и FPV-дронов! Косточки лечат +1 HP.", "#86efac"),
            (ts.mine_primed, "ЦЕПНАЯ РЕАКЦИЯ И МЕГА-БАБАХ", "Соседние мины мигают 1.15 сек и взрываются! 2+ мины подряд = комбо.", "#fca5a5"),
            (ts.drone, "FPV-ДРОНЫ И ГАВ-РАДАР (F)", "Дроны летят с неба (-2 HP). Замани дрон на мину (+250 очк.)!\nКлавиша F включает Гав-радар: маяк на мину и отталкивание дронов.", "#67e8f9"),
        ]
        y = 58
        for img, title, desc, col in items:
            c.create_rectangle(8, y - 8, 532, y + 54, fill="#1f2722", outline="#364239")
            c.create_image(38, y + 23, image=img)
            c.create_text(72, y + 8, text=title, fill=col, anchor="w", font=("Segoe UI", 10, "bold"))
            c.create_text(72, y + 34, text=desc, fill="#d1d5db", anchor="w", font=("Segoe UI", 9))
            y += 72

        tk.Button(
            win, text="Понятно, в бой!", command=win.destroy,
            bg="#4d7c0f", fg="#ffffff", relief=tk.FLAT, font=("Segoe UI", 10, "bold"), padx=16, pady=5
        ).pack(pady=(0, 10))

    def _tick_battle_ambience(self) -> None:
        if self.audio is not None and not self.audio.muted:
            self.audio.tick_battle_ambience()
        self.root.after(4500, self._tick_battle_ambience)

    def _tick_drone_loop(self) -> None:
        if self.audio is not None and self.audio.drone_loop_playing and not self.audio.muted:
            self.audio.tick_drone_loop()
        self.root.after(750, self._tick_drone_loop)

    def _loop(self) -> None:
        now = time.perf_counter()
        dt = min(0.08, max(0.001, now - self._last_time))
        self._last_time = now

        if not self.in_menu:
            fwd = (1.0 if (87 in self.pressed_codes or 38 in self.pressed_codes) else 0.0) - (
                1.0 if (83 in self.pressed_codes or 40 in self.pressed_codes) else 0.0
            )
            strafe = (1.0 if 68 in self.pressed_codes else 0.0) - (
                1.0 if 65 in self.pressed_codes else 0.0
            )
            turn = (1.0 if (69 in self.pressed_codes or 39 in self.pressed_codes) else 0.0) - (
                1.0 if (81 in self.pressed_codes or 37 in self.pressed_codes) else 0.0
            )

            events = self.engine.update(dt, fwd, strafe, turn)
            self._handle_events(events)

            if self.shake_timer > 0.0:
                self.shake_timer = max(0.0, self.shake_timer - dt)

            for fl in self.floating:
                fl.ttl -= dt
                fl.y_offset -= 35.0 * dt
            self.floating = [f for f in self.floating if f.ttl > 0.0]

            if self.boom_frame_idx >= 0:
                self.boom_frame_idx += 1
                if self.boom_frame_idx >= len(self.sprites.boom_frames):
                    self.boom_frame_idx = -1

            if self.audio is not None:
                if self.engine.status == "playing" and self.engine.drones and not self.audio.muted:
                    self.audio.start_drone_loop()
                else:
                    self.audio.stop_drone_loop()

            if self.engine.status == "lost" and not self.score_saved:
                self.score_saved = True
                record_score("normal", self.engine.score, 0, self.engine.mines_defused, self.engine.drones_destroyed)

            self._render_3d()

        self.root.after(30, self._loop)

    def _handle_events(self, events: list) -> None:
        for ev in events:
            col = "#fde047"
            if ev.kind in ("explosion", "chain_explosion", "drone_hit", "drone_mine", "drone_blast"):
                col = "#fca5a5"
                self.shake_timer = 0.25
                if self.sprites.boom_frames:
                    self.boom_frame_idx = 0
            elif ev.kind in ("heal", "bone"):
                col = "#86efac"
            elif ev.kind == "combo":
                col = "#fb923c"
            if ev.text:
                self.floating.append(FloatingText(ev.text, col, 1.25))
            if self.audio is not None:
                self.audio.play_event(ev.kind)

    def _render_3d(self) -> None:
        # HUD
        for i, lbl in enumerate(self.hp_labels):
            lbl.config(image=self.sprites.vest_full if i < self.engine.hp else self.sprites.vest_empty)

        cx, cz = int(round(self.engine.px)), int(round(self.engine.pz))
        adj = self.engine.active_mines_adjacent(cx, cz)
        self.stats_var.set(
            f"Рядом мин: {adj}  |  Разминировано: {self.engine.mines_defused}  |  "
            f"Отхил: {self.engine.safe_streak}/{SAFE_TILES_FOR_HEAL}  |  Очки: {self.engine.score}"
        )
        if self.engine.radar_cooldown <= 0.0:
            self.radar_btn.config(text="Радар (F)", bg="#0e7490")
        else:
            self.radar_btn.config(text=f"Радар: {int(self.engine.radar_cooldown) + 1}с", bg="#374151")

        # Собираем 3D-воксели вокруг Патрона (окно 15x15)
        boxes: list[VoxelBox] = []
        ground_labels: list[tuple[float, float, float, str, tuple[int, int, int]]] = []
        blink = int(time.perf_counter() * 6) % 2 == 0

        for gx in range(cx - 7, cx + 8):
            for gz in range(cz - 7, cz + 8):
                t = self.engine.get_tile(gx, gz)
                if t.crater:
                    col = (74, 58, 46)
                    h = 0.38
                elif t.revealed:
                    col = (186, 178, 152) if t.terrain != "road" else (140, 134, 120)
                    h = 0.48
                else:
                    if t.terrain == "road":
                        col = (118, 108, 92)
                    elif t.terrain == "dirt":
                        col = (94, 82, 64)
                    else:
                        col = (74, 108, 66) if (gx + gz) % 2 == 0 else (66, 98, 58)
                    h = 0.50

                boxes.append(VoxelBox(gx, h * 0.5 - 0.5, gz, 0.96, h, 0.96, col))

                if t.prop == "tree":
                    boxes.append(VoxelBox(gx, 0.55, gz, 0.30, 1.1, 0.30, (110, 72, 42)))
                    boxes.append(VoxelBox(gx, 1.35, gz, 0.92, 0.72, 0.92, (48, 128, 56)))
                    boxes.append(VoxelBox(gx, 1.85, gz, 0.56, 0.45, 0.56, (62, 152, 70)))
                elif t.prop == "rock":
                    boxes.append(VoxelBox(gx, 0.25, gz, 0.72, 0.50, 0.68, (115, 122, 128)))
                elif t.prop == "crate":
                    boxes.append(VoxelBox(gx, 0.28, gz, 0.64, 0.56, 0.64, (166, 118, 64)))

                if t.is_active_mine and t.primed_timer > 0.0:
                    mcol = (239, 68, 68) if blink else (250, 204, 21)
                    boxes.append(VoxelBox(gx, 0.12, gz, 0.52, 0.22, 0.52, mcol))

                if t.has_bone:
                    boxes.append(VoxelBox(gx, 0.22, gz, 0.44, 0.16, 0.16, (250, 245, 225), yaw=time.perf_counter() * 2.0))

                if self.engine.radar_target == (gx, gz):
                    bcol = (34, 211, 238) if blink else (250, 204, 21)
                    boxes.append(VoxelBox(gx, 1.4, gz, 0.22, 2.8, 0.22, bcol))

                if t.revealed and not t.is_active_mine:
                    n_adj = self.engine.active_mines_adjacent(gx, gz)
                    if n_adj > 0:
                        ground_labels.append((gx, 0.15, gz, str(n_adj), NUMBER_RGB.get(n_adj, (255, 255, 255))))

        # 3D Патрон
        boxes.extend(
            build_patron_voxels(
                self.engine.px,
                self.engine.py,
                self.engine.pz,
                self.engine.patron_yaw,
                self.engine.walk_phase,
                soot=self.engine.soot_timer > 0.0,
            )
        )

        # 3D FPV-дроны
        r_phase = time.perf_counter() * 18.0
        for d in self.engine.drones:
            if abs(d.x - self.engine.px) <= 13 and abs(d.z - self.engine.pz) <= 13:
                boxes.extend(build_drone_voxels(d.x, d.y, d.z, r_phase))

        # 3D частицы взрыва
        for p in self.engine.particles:
            boxes.append(VoxelBox(p.x, p.y, p.z, p.size, p.size, p.size, p.color))

        # Камера следует за Патроном
        cam_dist = 7.4
        cam_x = self.engine.px - math.sin(self.engine.cam_yaw) * cam_dist
        cam_z = self.engine.pz - math.cos(self.engine.cam_yaw) * cam_dist
        cam_y = 5.8
        if self.shake_timer > 0.0:
            cam_x += math.sin(time.perf_counter() * 65.0) * 0.22
            cam_y += math.cos(time.perf_counter() * 55.0) * 0.18

        frame = self.renderer.render(
            boxes,
            cam_x=cam_x,
            cam_y=cam_y,
            cam_z=cam_z,
            cam_yaw=self.engine.cam_yaw,
            cam_pitch=0.58,
            ground_labels=ground_labels,
        )

        cw = max(320, self.canvas.winfo_width())
        ch = max(240, self.canvas.winfo_height())
        if cw > 10 and ch > 10:
            frame = frame.resize((cw, ch), Image.Resampling.NEAREST)

        self._photo_ref = ImageTk.PhotoImage(frame)
        self.canvas.delete("all")
        self.canvas.create_image(cw / 2, ch / 2, image=self._photo_ref)

        # Видео-вставка взрыва поверх экрана
        if 0 <= self.boom_frame_idx < len(self.sprites.boom_frames):
            self.canvas.create_image(cw / 2, ch * 0.45, image=self.sprites.boom_frames[self.boom_frame_idx])

        # Всплывающий текст
        for idx, fl in enumerate(self.floating):
            ty = ch * 0.25 + fl.y_offset + idx * 22
            self.canvas.create_text(cw / 2 + 1, ty + 1, text=fl.text, fill="#000000", font=("Segoe UI", 13, "bold"))
            self.canvas.create_text(cw / 2, ty, text=fl.text, fill=fl.color, font=("Segoe UI", 13, "bold"))

        if self.engine.status == "lost":
            self.canvas.create_rectangle(cw * 0.2, ch * 0.32, cw * 0.8, ch * 0.68, fill="#141a16", outline="#ef4444", width=3)
            self.canvas.create_text(cw / 2, ch * 0.42, text="ЖИЛЕТ ПРОБИТ!", fill="#f87171", font=("Segoe UI", 16, "bold"))
            self.canvas.create_text(
                cw / 2, ch * 0.52,
                text=f"Очки: {self.engine.score} | Разминировано: {self.engine.mines_defused} | Дронов сбито: {self.engine.drones_destroyed}",
                fill="#e5e7eb", font=("Segoe UI", 11)
            )
            self.canvas.create_text(cw / 2, ch * 0.61, text="Нажми R или кнопку «Заново»", fill="#9ca3af", font=("Segoe UI", 10))

    def run(self) -> None:
        self.root.mainloop()
