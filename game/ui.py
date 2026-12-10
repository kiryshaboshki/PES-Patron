import tkinter as tk

from game.config import DIFFICULTIES, SAFE_TILES_FOR_HEAL
from game.engine import GameEngine
from game.scores import load_scores, record_score
from game.sprites import SpriteBank, load_patron_hero

NUMBER_COLORS = {
    1: "#2563eb",
    2: "#15803d",
    3: "#dc2626",
    4: "#1e3a8a",
    5: "#7f1d1d",
    6: "#0f766e",
    7: "#111827",
    8: "#4b5563",
}


class FloatingEffect:
    def __init__(self, x: float, y: float, text: str, color: str, ttl: int = 26) -> None:
        self.x = x
        self.y = y
        self.text = text
        self.color = color
        self.ttl = ttl


class BlastRing:
    def __init__(self, x: float, y: float, max_r: float, color: str, ttl: int = 12) -> None:
        self.x = x
        self.y = y
        self.max_r = max_r
        self.color = color
        self.ttl = ttl
        self.max_ttl = ttl


class BoomClip:
    def __init__(self, x: float, y: float) -> None:
        self.x = x
        self.y = y
        self.frame_idx = 0


class PatronGameApp:
    """Графический интерфейс игры на Tkinter + Canvas."""

    def __init__(self, audio=None) -> None:
        self.audio = audio
        self.root = tk.Tk()
        self.root.title("Пёс Патрон: Сапёр Наоборот")
        self.root.configure(bg="#1a201c")
        self.root.resizable(True, True)
        self.root.minsize(640, 560)

        self.difficulty_key = "normal"
        self.engine = GameEngine(self.difficulty_key)
        self.tile_size = 56
        self.sprites = SpriteBank(self.tile_size)
        self.patron_hero_img = load_patron_hero(230)

        self.effects: list[FloatingEffect] = []
        self.blasts: list[BlastRing] = []
        self.boom_clips: list[BoomClip] = []
        self.soot_turns = 0
        self.shake_frames = 0
        self.blink_phase = False
        self.is_fullscreen = False
        self.in_menu = True
        self._resize_job: str | None = None
        self._score_recorded = False

        self._build_menu()
        self._build_ui()
        self._bind_events()
        self.show_menu()
        self.root.focus_force()
        self._tick_animations()
        self._tick_battle_ambience()
        self._tick_drone_loop()

    def _build_menu(self) -> None:
        self.menu_frame = tk.Frame(self.root, bg="#1a201c")

        center = tk.Frame(self.menu_frame, bg="#1a201c")
        center.place(relx=0.5, rely=0.5, anchor=tk.CENTER)

        tk.Label(
            center,
            text="ПЁС ПАТРОН: САПЁР НАОБОРОТ",
            fg="#fde047",
            bg="#1a201c",
            font=("Segoe UI", 22, "bold"),
        ).pack(pady=(0, 4))

        tk.Label(
            center,
            text="Пошаговое разминирование с FPV-дронами и цепными реакциями",
            fg="#9ca3af",
            bg="#1a201c",
            font=("Segoe UI", 10),
        ).pack(pady=(0, 18))

        body = tk.Frame(center, bg="#232b26", padx=24, pady=24, highlightbackground="#4d7c0f", highlightthickness=2)
        body.pack()

        # Огромная картинка Пса Патрона слева
        hero_card = tk.Frame(body, bg="#1a201c", padx=12, pady=12, highlightbackground="#364239", highlightthickness=2)
        hero_card.pack(side=tk.LEFT, padx=(0, 24))
        tk.Label(hero_card, image=self.patron_hero_img, bg="#1a201c").pack()
        tk.Label(
            hero_card,
            text="ПАТРОН НА СВЯЗИ",
            fg="#84cc16",
            bg="#1a201c",
            font=("Consolas", 11, "bold"),
            pady=4,
        ).pack()

        # Правая колонка с кнопками
        controls = tk.Frame(body, bg="#232b26")
        controls.pack(side=tk.LEFT, fill=tk.Y)

        tk.Label(
            controls,
            text="СЛОЖНОСТЬ:",
            fg="#d1d5db",
            bg="#232b26",
            font=("Segoe UI", 9, "bold"),
            anchor="w",
        ).pack(fill=tk.X, pady=(0, 4))

        self.menu_diff_var = tk.StringVar(value=self.difficulty_key)
        diff_row = tk.Frame(controls, bg="#232b26")
        diff_row.pack(fill=tk.X, pady=(0, 14))
        for key, label in (("easy", "8×8"), ("normal", "10×10"), ("hard", "12×12")):
            tk.Radiobutton(
                diff_row,
                text=label,
                variable=self.menu_diff_var,
                value=key,
                indicatoron=False,
                bg="#364239",
                selectcolor="#4d7c0f",
                fg="#ffffff",
                activebackground="#4c5c50",
                activeforeground="#ffffff",
                relief=tk.FLAT,
                font=("Segoe UI", 10, "bold"),
                padx=12,
                pady=6,
                takefocus=0,
            ).pack(side=tk.LEFT, padx=3)

        tk.Button(
            controls,
            text="▶  ИГРАТЬ",
            command=lambda: self.start_game(self.menu_diff_var.get()),
            bg="#65a30d",
            fg="#ffffff",
            activebackground="#84cc16",
            relief=tk.FLAT,
            takefocus=0,
            font=("Segoe UI", 14, "bold"),
            width=20,
            pady=10,
        ).pack(pady=(0, 10))

        for text, cmd, bg in (
            ("Настройки звука", self._show_sound_settings, "#1e3a5f"),
            ("?  Обучалка", self._show_tutorial, "#364239"),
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
            ).pack(pady=3)

    def show_menu(self) -> None:
        self.in_menu = True
        if self.audio is not None:
            self.audio.stop_drone_loop()
        self.game_frame.pack_forget()
        self.menu_frame.pack(fill=tk.BOTH, expand=True)

    def start_game(self, difficulty_key: str) -> None:
        self.in_menu = False
        self.menu_frame.pack_forget()
        self.game_frame.pack(fill=tk.BOTH, expand=True)
        self.new_game(difficulty_key)

    def _build_ui(self) -> None:
        self.game_frame = tk.Frame(self.root, bg="#1a201c")

        # Верхняя панель
        top = tk.Frame(self.game_frame, bg="#232b26", padx=12, pady=8)
        top.pack(fill=tk.X)

        self.hp_frame = tk.Frame(top, bg="#232b26")
        self.hp_frame.pack(side=tk.LEFT)
        self.hp_labels: list[tk.Label] = []
        for _ in range(self.engine.max_hp):
            lbl = tk.Label(self.hp_frame, image=self.sprites.vest_full, bg="#232b26")
            lbl.pack(side=tk.LEFT, padx=2)
            self.hp_labels.append(lbl)

        self.stats_var = tk.StringVar()
        stats_lbl = tk.Label(
            top,
            textvariable=self.stats_var,
            fg="#e5e7eb",
            bg="#232b26",
            font=("Consolas", 11, "bold"),
            padx=14,
        )
        stats_lbl.pack(side=tk.LEFT, expand=True)

        btn_frame = tk.Frame(top, bg="#232b26")
        btn_frame.pack(side=tk.RIGHT)

        for key, label in (("easy", "8x8"), ("normal", "10x10"), ("hard", "12x12")):
            tk.Button(
                btn_frame,
                text=label,
                command=lambda k=key: self.new_game(k),
                bg="#364239",
                fg="#f3f4f6",
                activebackground="#4c5c50",
                relief=tk.FLAT,
                takefocus=0,
                font=("Segoe UI", 9, "bold"),
                padx=8,
                pady=3,
            ).pack(side=tk.LEFT, padx=2)

        self.radar_btn = tk.Button(
            btn_frame,
            text="Радар (Q)",
            command=self._use_radar,
            bg="#0e7490",
            fg="#ffffff",
            activebackground="#0891b2",
            relief=tk.FLAT,
            takefocus=0,
            font=("Segoe UI", 9, "bold"),
            padx=8,
            pady=3,
        )
        self.radar_btn.pack(side=tk.LEFT, padx=(6, 0))

        self.mute_btn = tk.Button(
            btn_frame,
            text="Звук: ВКЛ",
            command=self._toggle_mute,
            bg="#1e3a5f",
            fg="#ffffff",
            activebackground="#2563eb",
            relief=tk.FLAT,
            takefocus=0,
            font=("Segoe UI", 9, "bold"),
            padx=8,
            pady=3,
        )
        self.mute_btn.pack(side=tk.LEFT, padx=(6, 0))

        tk.Button(
            btn_frame,
            text="Рекорды",
            command=self._show_scores,
            bg="#713f12",
            fg="#fef08a",
            activebackground="#a16207",
            relief=tk.FLAT,
            takefocus=0,
            font=("Segoe UI", 9, "bold"),
            padx=8,
            pady=3,
        ).pack(side=tk.LEFT, padx=(4, 0))

        tk.Button(
            btn_frame,
            text="? Обучалка",
            command=self._show_tutorial,
            bg="#4d7c0f",
            fg="#ffffff",
            activebackground="#65a30d",
            relief=tk.FLAT,
            takefocus=0,
            font=("Segoe UI", 9, "bold"),
            padx=8,
            pady=3,
        ).pack(side=tk.LEFT, padx=(6, 0))

        self.fs_btn = tk.Button(
            btn_frame,
            text="[ ] Экран",
            command=self._toggle_fullscreen,
            bg="#364239",
            fg="#f3f4f6",
            activebackground="#4c5c50",
            relief=tk.FLAT,
            takefocus=0,
            font=("Segoe UI", 9, "bold"),
            padx=8,
            pady=3,
        )
        self.fs_btn.pack(side=tk.LEFT, padx=(4, 0))

        tk.Button(
            btn_frame,
            text="Рестарт (R)",
            command=lambda: self.new_game(self.difficulty_key),
            bg="#9a3412",
            fg="#ffffff",
            activebackground="#c2410c",
            relief=tk.FLAT,
            takefocus=0,
            font=("Segoe UI", 9, "bold"),
            padx=8,
            pady=3,
        ).pack(side=tk.LEFT, padx=(6, 0))

        tk.Button(
            btn_frame,
            text="Меню",
            command=self.show_menu,
            bg="#374151",
            fg="#ffffff",
            activebackground="#4b5563",
            relief=tk.FLAT,
            takefocus=0,
            font=("Segoe UI", 9, "bold"),
            padx=8,
            pady=3,
        ).pack(side=tk.LEFT, padx=(4, 0))

        # Контейнер игрового поля (центрирует поле при растягивании окна)
        self.board_container = tk.Frame(self.game_frame, bg="#1a201c")
        self.board_container.pack(fill=tk.BOTH, expand=True, padx=12, pady=8)

        self.canvas = tk.Canvas(
            self.board_container,
            width=self.engine.grid.cols * self.tile_size,
            height=self.engine.grid.rows * self.tile_size,
            bg="#1a201c",
            highlightthickness=2,
            highlightbackground="#364239",
        )
        self.canvas.pack(expand=True)

        # Нижняя подсказка
        self.hint_var = tk.StringVar(
            value="WASD/Стрелки или ЛКМ — шаг | ПКМ — флаг | Пробел — ждать | B — гавкнуть | M — звук"
        )
        tk.Label(
            self.game_frame,
            textvariable=self.hint_var,
            fg="#9ca3af",
            bg="#1a201c",
            font=("Segoe UI", 9),
            pady=4,
        ).pack(fill=tk.X)

    def _bind_events(self) -> None:
        self.root.bind_all("<KeyPress>", self._on_key_press)
        self.board_container.bind("<Configure>", self._on_container_resize)
        self.canvas.bind("<Button-1>", self._on_left_click)
        self.canvas.bind("<Button-3>", self._on_right_click)
        self.root.protocol("WM_DELETE_WINDOW", self._on_close)

    def _on_container_resize(self, _event: tk.Event) -> None:
        if self._resize_job is not None:
            self.root.after_cancel(self._resize_job)
        self._resize_job = self.root.after(60, self._apply_resize)

    def _apply_resize(self) -> None:
        self._resize_job = None
        w = self.board_container.winfo_width()
        h = self.board_container.winfo_height()
        if w < 100 or h < 100:
            return
        new_ts = max(32, min((w - 8) // self.engine.grid.cols, (h - 8) // self.engine.grid.rows))
        if abs(new_ts - self.tile_size) >= 2:
            self.tile_size = new_ts
            self.sprites = SpriteBank(self.tile_size)
            self.canvas.config(
                width=self.engine.grid.cols * self.tile_size,
                height=self.engine.grid.rows * self.tile_size,
            )
            self._render()

    def _toggle_fullscreen(self) -> None:
        self.is_fullscreen = not self.is_fullscreen
        self.root.attributes("-fullscreen", self.is_fullscreen)
        self.fs_btn.config(text="Окно (F11)" if self.is_fullscreen else "[ ] Экран")
        self.root.after(80, self._apply_resize)

    def _show_tutorial(self) -> None:
        win = tk.Toplevel(self.root)
        win.title("Обучалка — Пёс Патрон: Сапёр Наоборот")
        win.configure(bg="#1a201c")
        win.resizable(False, False)
        win.transient(self.root)

        c = tk.Canvas(win, width=560, height=500, bg="#1a201c", highlightthickness=0)
        c.pack(padx=12, pady=12)

        c.create_text(
            280, 22,
            text="КАК ИГРАТЬ: САПЁР НАОБОРОТ",
            fill="#fde047", font=("Segoe UI", 14, "bold")
        )

        win._refs = []  # type: ignore[attr-defined]
        tut_sprites = SpriteBank(44)
        win._refs.append(tut_sprites)

        rows = [
            (
                tut_sprites.patron_right,
                "ЦЕЛЬ: ПОДОРВАТЬ ВСЕ МИНЫ И ВЫЖИТЬ",
                "Бегай по полю (WASD / Стрелки / ЛКМ) и наступай на мины.\nКаждая мина снимает 1 HP жилета, но приближает победу!",
                "#f3f4f6",
            ),
            (
                tut_sprites.vest_full,
                "ЦИФРЫ И ОТХИЛ (+1 HP)",
                "Цифра на клетке (и в углу под Патроном) = сколько мин вокруг.\nКаждые 5 новых безопасных клеток чинят +1 HP жилета!",
                "#86efac",
            ),
            (
                tut_sprites.bone,
                "КОСТОЧКИ, ФЛАЖКИ И РАДАР (Q / E)",
                "Косточка = +1 HP. ПКМ = флажок. Скилл «Гав-радар» (Q) подсветит\nближайшую мину и оттолкнёт FPV-дронов (перезарядка 7 ходов)!",
                "#67e8f9",
            ),
            (
                tut_sprites.mine_primed,
                "ЦЕПНАЯ РЕАКЦИЯ И КОМБО МЕГА-БАБАХ",
                "Соседние мины мигают 1 ход и взрываются! Успей отбежать от 3×3.\nВзорвал 2+ мины за 1 ход — получай бонус МЕГА-БАБАХ!",
                "#fca5a5",
            ),
            (
                tut_sprites.drone,
                "FPV-ДРОНЫ С ВЗРЫВЧАТКОЙ",
                "Летят к Патрону (-2 HP при попадании). Замани дрон на мину —\nон взорвёт её БЕСПЛАТНО и даст +250 очков!",
                "#93c5fd",
            ),
        ]

        y = 62
        for img, title, desc, color in rows:
            c.create_rectangle(10, y - 10, 550, y + 54, fill="#232b26", outline="#364239", width=1)
            c.create_image(42, y + 22, image=img)
            c.create_text(78, y + 6, text=title, fill=color, anchor="w", font=("Segoe UI", 10, "bold"))
            c.create_text(78, y + 32, text=desc, fill="#d1d5db", anchor="w", font=("Segoe UI", 9))
            y += 70

        c.create_text(
            280, y + 22,
            text="Q — Гав-радар | B — гавкнуть | Пробел — ждать | M — звук | F11 — весь экран | R — рестарт",
            fill="#9ca3af", font=("Segoe UI", 9)
        )

        tk.Button(
            win,
            text="Погнали разминировать!",
            command=win.destroy,
            bg="#4d7c0f", fg="#ffffff", activebackground="#65a30d",
            relief=tk.FLAT, font=("Segoe UI", 10, "bold"), padx=16, pady=5
        ).pack(pady=(0, 12))

    def _show_sound_settings(self) -> None:
        win = tk.Toplevel(self.root)
        win.title("Настройки звука — Пёс Патрон")
        win.configure(bg="#1a201c")
        win.resizable(False, False)
        win.transient(self.root)

        tk.Label(
            win, text="НАСТРОЙКИ ЗВУКА",
            fg="#fde047", bg="#1a201c", font=("Segoe UI", 13, "bold"), pady=10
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
            row = tk.Frame(win, bg="#232b26", padx=14, pady=8)
            row.pack(fill=tk.X, padx=14, pady=4)
            tk.Label(row, text=title, fg="#e5e7eb", bg="#232b26", font=("Segoe UI", 10, "bold"), anchor="w").pack(fill=tk.X)
            tk.Scale(
                row, from_=0, to=100, orient=tk.HORIZONTAL, variable=var, command=apply_vols,
                bg="#232b26", fg="#86efac", troughcolor="#1a201c", highlightthickness=0, length=260
            ).pack()

        btn_row = tk.Frame(win, bg="#1a201c")
        btn_row.pack(pady=10)
        tk.Button(
            btn_row,
            text="Вкл/Выкл звук (M)",
            command=self._toggle_mute,
            bg="#1e3a5f", fg="#ffffff", relief=tk.FLAT, font=("Segoe UI", 9, "bold"), padx=12, pady=5
        ).pack(side=tk.LEFT, padx=6)
        tk.Button(
            btn_row,
            text="Готово",
            command=win.destroy,
            bg="#4d7c0f", fg="#ffffff", relief=tk.FLAT, font=("Segoe UI", 9, "bold"), padx=16, pady=5
        ).pack(side=tk.LEFT, padx=6)

    def _show_scores(self) -> None:
        win = tk.Toplevel(self.root)
        win.title("Рекорды — Пёс Патрон")
        win.configure(bg="#1a201c")
        win.resizable(False, False)
        win.transient(self.root)

        tk.Label(
            win, text="ТАБЛИЦА РЕКОРДОВ (TOP-5)",
            fg="#fde047", bg="#1a201c", font=("Segoe UI", 13, "bold"), pady=10
        ).pack()

        scores = load_scores()
        for key in ("easy", "normal", "hard"):
            diff = DIFFICULTIES[key]
            frame = tk.Frame(win, bg="#232b26", padx=12, pady=8)
            frame.pack(fill=tk.X, padx=14, pady=4)
            tk.Label(
                frame, text=f"{diff.name} ({diff.rows}x{diff.cols})",
                fg="#86efac", bg="#232b26", font=("Segoe UI", 10, "bold"), anchor="w"
            ).pack(fill=tk.X)
            entries = scores.get(key, [])
            if not entries:
                tk.Label(
                    frame, text="Пока нет побед",
                    fg="#9ca3af", bg="#232b26", font=("Consolas", 9), anchor="w"
                ).pack(fill=tk.X)
            else:
                for idx, item in enumerate(entries, 1):
                    line = (
                        f"{idx}. {item['score']} очк. | "
                        f"Ходов: {item['turns']} | Мин: {item['mines']} | {item['date']}"
                    )
                    tk.Label(
                        frame, text=line,
                        fg="#e5e7eb", bg="#232b26", font=("Consolas", 9), anchor="w"
                    ).pack(fill=tk.X)

        tk.Button(
            win, text="Закрыть", command=win.destroy,
            bg="#364239", fg="#ffffff", relief=tk.FLAT, font=("Segoe UI", 9, "bold"), padx=14, pady=4
        ).pack(pady=10)

    def _on_close(self) -> None:
        if self.audio is not None:
            self.audio.close()
        self.root.destroy()

    def _tick_battle_ambience(self) -> None:
        if self.audio is not None and not self.audio.muted:
            self.audio.tick_battle_ambience()
        self.root.after(4850, self._tick_battle_ambience)

    def _tick_drone_loop(self) -> None:
        if self.audio is not None and self.audio.drone_loop_playing and not self.audio.muted:
            self.audio.tick_drone_loop()
        self.root.after(750, self._tick_drone_loop)

    def _on_key_press(self, event: tk.Event) -> None:
        kc = event.keycode
        ks = event.keysym.lower()

        if kc == 77 or ks in ("m", "cyrillic_softsign"):
            self._toggle_mute()
            return
        if kc == 122 or ks == "f11":
            self._toggle_fullscreen()
            return
        if kc == 27 or ks == "escape":
            if self.is_fullscreen:
                self._toggle_fullscreen()
            return
        if kc in (112, 72) or ks in ("f1", "h", "cyrillic_er"):
            self._show_tutorial()
            return

        if self.in_menu:
            if kc in (13, 32) or ks in ("return", "space"):
                self.start_game(self.menu_diff_var.get())
            return

        if kc in (38, 87) or ks in ("up", "w", "cyrillic_tse"):
            self._try_move(-1, 0)
        elif kc in (40, 83) or ks in ("down", "s", "cyrillic_yeru"):
            self._try_move(1, 0)
        elif kc in (37, 65) or ks in ("left", "a", "cyrillic_ef"):
            self._try_move(0, -1)
        elif kc in (39, 68) or ks in ("right", "d", "cyrillic_ve"):
            self._try_move(0, 1)
        elif kc == 32 or ks == "space":
            self._try_move(0, 0)
        elif kc in (81, 69) or ks in ("q", "e", "cyrillic_shorti", "cyrillic_u"):
            self._use_radar()
        elif kc == 82 or ks in ("r", "cyrillic_ka"):
            self.new_game(self.difficulty_key)
        elif kc == 66 or ks in ("b", "cyrillic_i"):
            self._manual_bark()
        elif kc == 49 or ks == "1":
            self.new_game("easy")
        elif kc == 50 or ks == "2":
            self.new_game("normal")
        elif kc == 51 or ks == "3":
            self.new_game("hard")

    def _sync_drone_sound(self) -> None:
        if self.audio is None:
            return
        if self.engine.status == "playing" and self.engine.drones and not self.audio.muted:
            self.audio.start_drone_loop()
        else:
            self.audio.stop_drone_loop()

    def _use_radar(self) -> None:
        if not self.engine.use_radar():
            return
        if self.audio is not None:
            self.audio.play_event("radar")
        pr, pc = self.engine.patron_pos
        cx = (pc + 0.5) * self.tile_size
        cy = (pr + 0.2) * self.tile_size
        self.effects.append(FloatingEffect(cx, cy, "ГАВ-РАДАР!", "#67e8f9", ttl=18))
        self._render()

    def _manual_bark(self) -> None:
        if self.audio is not None:
            self.audio.play_bark()
        pr, pc = self.engine.patron_pos
        cx = (pc + 0.5) * self.tile_size
        cy = (pr + 0.2) * self.tile_size
        self.effects.append(FloatingEffect(cx, cy, "ГАВ!", "#fde047", ttl=14))
        self._render()

    def _toggle_mute(self) -> None:
        if self.audio is not None:
            muted = self.audio.toggle_mute()
            self.mute_btn.config(
                text="Звук: ВЫКЛ" if muted else "Звук: ВКЛ",
                bg="#4b5563" if muted else "#1e3a5f",
            )
            self.hint_var.set("Звук выключен (M)" if muted else "Звук включён (M)")
            if not muted:
                self.audio.tick_battle_ambience()
                self._sync_drone_sound()

    def new_game(self, difficulty_key: str) -> None:
        if self.audio is not None:
            self.audio.stop_drone_loop()
        self.difficulty_key = difficulty_key
        self.engine = GameEngine(difficulty_key)
        self._score_recorded = False
        self.tile_size = 48 if difficulty_key == "hard" else 56
        self.sprites = SpriteBank(self.tile_size)
        self.effects.clear()
        self.blasts.clear()
        self.boom_clips.clear()
        self.soot_turns = 0
        self.shake_frames = 0
        self.canvas.config(
            width=self.engine.grid.cols * self.tile_size,
            height=self.engine.grid.rows * self.tile_size,
        )
        self.root.focus_force()
        self._apply_resize()
        self._render()

    def _on_left_click(self, event: tk.Event) -> None:
        c = event.x // self.tile_size
        r = event.y // self.tile_size
        pr, pc = self.engine.patron_pos
        dr, dc = r - pr, c - pc
        if abs(dr) + abs(dc) <= 1:
            self._try_move(dr, dc)

    def _on_right_click(self, event: tk.Event) -> None:
        c = event.x // self.tile_size
        r = event.y // self.tile_size
        if self.engine.toggle_flag(r, c):
            self._render()

    def _try_move(self, dr: int, dc: int) -> None:
        if not self.engine.step(dr, dc):
            return

        if self.soot_turns > 0:
            self.soot_turns -= 1

        delay_ms = 0
        sound_played = False
        for ev in self.engine.events:
            cx = (ev.pos[1] + 0.5) * self.tile_size
            cy = (ev.pos[0] + 0.5) * self.tile_size
            color = "#facc15"
            if ev.kind in ("explosion", "chain_explosion", "drone_hit", "drone_mine", "drone_blast"):
                ring_color = "#fb923c" if ev.kind == "chain_explosion" else "#ef4444"
                self.blasts.append(BlastRing(cx, cy, self.tile_size * 1.6, ring_color, ttl=14))
                if self.sprites.boom_frames:
                    w = self.engine.grid.cols * self.tile_size
                    h = self.engine.grid.rows * self.tile_size
                    bx = max(112, min(w - 112, cx))
                    by = max(64, min(h - 64, cy))
                    self.boom_clips.append(BoomClip(bx, by))
                color = "#fca5a5"
                self.shake_frames = 6
                if ev.kind in ("explosion", "drone_hit"):
                    self.soot_turns = 2
            elif ev.kind in ("heal", "bone"):
                color = "#86efac"
            elif ev.kind == "win":
                color = "#fde047"

            if ev.text:
                self.effects.append(FloatingEffect(cx, cy - 10, ev.text, color))

            if self.audio is not None:
                if not sound_played or ev.kind in ("lose", "win", "combo"):
                    self.audio.play_event(ev.kind)
                    sound_played = True

        if self.audio is not None and not sound_played:
            has_primed = any(
                cell.primed and cell.is_active_mine
                for row in self.engine.grid.cells
                for cell in row
            )
            if has_primed:
                self.audio.play_event("mine_beep")
            elif (dr, dc) != (0, 0):
                self.audio.play_event("step")

        self._sync_drone_sound()

        if self.engine.status == "won" and not self._score_recorded:
            self._score_recorded = True
            record_score(
                self.difficulty_key,
                self.engine.score,
                self.engine.turn,
                self.engine.mines_defused,
                self.engine.drones_destroyed,
            )

        self._render()

    def _tick_animations(self) -> None:
        self.blink_phase = not self.blink_phase
        dirty = bool(self.effects or self.blasts or self.boom_clips or self.shake_frames > 0)
        if self.shake_frames > 0:
            self.shake_frames -= 1
        has_primed = any(
            cell.primed and cell.is_active_mine
            for row in self.engine.grid.cells
            for cell in row
        )
        if has_primed or self.engine.pending_drone_spawn is not None:
            dirty = True

        for eff in self.effects:
            eff.y -= 1.1
            eff.ttl -= 1
        self.effects = [e for e in self.effects if e.ttl > 0]

        for b in self.blasts:
            b.ttl -= 1
        self.blasts = [b for b in self.blasts if b.ttl > 0]

        for clip in self.boom_clips:
            clip.frame_idx += 1
        self.boom_clips = [
            c for c in self.boom_clips if c.frame_idx < len(self.sprites.boom_frames)
        ]

        if dirty:
            self._render()
        self.root.after(65, self._tick_animations)

    def _render(self) -> None:
        # HUD
        for i, lbl in enumerate(self.hp_labels):
            lbl.config(
                image=self.sprites.vest_full if i < self.engine.hp else self.sprites.vest_empty
            )

        pr, pc = self.engine.patron_pos
        under_patron = self.engine.grid.active_mines_adjacent(pr, pc)

        if self.engine.radar_cooldown == 0:
            self.radar_btn.config(text="Радар (Q)", bg="#0e7490")
        else:
            self.radar_btn.config(text=f"Радар: {self.engine.radar_cooldown}х", bg="#374151")

        self.stats_var.set(
            f"Мины: {self.engine.grid.remaining_mines}/{self.engine.grid.total_mines}  |  "
            f"Рядом: {under_patron}  |  "
            f"Ход: {self.engine.turn}  |  "
            f"Отхил: {self.engine.safe_streak}/{SAFE_TILES_FOR_HEAL}  |  "
            f"Очки: {self.engine.score}"
        )

        self.canvas.delete("all")
        ts = self.tile_size

        for r in range(self.engine.grid.rows):
            for c in range(self.engine.grid.cols):
                cell = self.engine.grid.get(r, c)
                x0, y0 = c * ts, r * ts
                x1, y1 = x0 + ts, y0 + ts
                cx, cy = x0 + ts / 2, y0 + ts / 2

                if cell.crater:
                    bg = "#4b3b2f"
                elif cell.revealed:
                    bg = "#cfc8b0"
                else:
                    bg = "#4b6048" if (r + c) % 2 == 0 else "#42563f"

                outline = "#2a332b"
                width = 1
                if cell.primed and cell.is_active_mine:
                    bg = "#991b1b" if self.blink_phase else "#7f1d1d"
                    outline = "#facc15"
                    width = 2
                elif self.engine.status == "playing" and abs(r - pr) + abs(c - pc) == 1:
                    outline = "#84cc16"

                self.canvas.create_rectangle(x0, y0, x1, y1, fill=bg, outline=outline, width=width)

                if cell.crater:
                    self.canvas.create_oval(
                        x0 + 8, y0 + 8, x1 - 8, y1 - 8,
                        fill="#2d231c", outline="#1f1813"
                    )

                if cell.primed and cell.is_active_mine:
                    self.canvas.create_image(cx, cy, image=self.sprites.mine_primed)
                elif self.engine.status != "playing" and cell.is_active_mine:
                    self.canvas.create_image(cx, cy, image=self.sprites.mine)
                elif cell.revealed and not cell.is_active_mine:
                    adj = self.engine.grid.active_mines_adjacent(r, c)
                    if adj > 0:
                        self.canvas.create_text(
                            cx, cy,
                            text=str(adj),
                            fill=NUMBER_COLORS.get(adj, "#111827"),
                            font=("Consolas", int(ts * 0.42), "bold"),
                        )
                elif cell.flagged:
                    self.canvas.create_image(cx, cy, image=self.sprites.flag)

                if cell.has_bone and cell.revealed:
                    self.canvas.create_image(cx, cy, image=self.sprites.bone)
                elif cell.has_bone and not cell.revealed and self.engine.status != "playing":
                    self.canvas.create_image(cx, cy, image=self.sprites.bone)

        # Подсветка цели Гав-радара
        if self.engine.radar_target is not None:
            rr, rc = self.engine.radar_target
            rx0, ry0 = rc * ts + 3, rr * ts + 3
            rx1, ry1 = (rc + 1) * ts - 3, (rr + 1) * ts - 3
            rc_color = "#22d3ee" if self.blink_phase else "#fde047"
            self.canvas.create_rectangle(rx0, ry0, rx1, ry1, outline=rc_color, width=3)
            self.canvas.create_text(
                (rx0 + rx1) / 2, (ry0 + ry1) / 2,
                text="МИНА!", fill=rc_color, font=("Consolas", 9, "bold")
            )

        # Предупреждение о спавне дрона
        if self.engine.pending_drone_spawn is not None:
            sr, sc = self.engine.pending_drone_spawn
            sx, sy = (sc + 0.5) * ts, (sr + 0.5) * ts
            warn_color = "#ef4444" if self.blink_phase else "#f97316"
            self.canvas.create_rectangle(
                sc * ts + 2, sr * ts + 2, (sc + 1) * ts - 2, (sr + 1) * ts - 2,
                outline=warn_color, width=3
            )
            self.canvas.create_text(
                sx, sy, text="FPV!", fill=warn_color, font=("Consolas", 11, "bold")
            )

        # Пёс Патрон
        px, py = (pc + 0.5) * ts, (pr + 0.5) * ts
        facing_left = self.engine.facing == (0, -1)
        if self.soot_turns > 0:
            p_sprite = self.sprites.patron_soot_left if facing_left else self.sprites.patron_soot_right
        else:
            p_sprite = self.sprites.patron_left if facing_left else self.sprites.patron_right
        self.canvas.create_image(px, py, image=p_sprite)

        # Бейдж с цифрой мин вокруг Патрона поверх спрайта, чтобы всегда было видно
        bx0, by0 = pc * ts + 2, pr * ts + 2
        bx1, by1 = bx0 + 18, by0 + 18
        badge_bg = "#fef08a" if under_patron > 0 else "#e5e7eb"
        self.canvas.create_rectangle(
            bx0, by0, bx1, by1,
            fill=badge_bg, outline="#1f2937", width=1
        )
        self.canvas.create_text(
            (bx0 + bx1) / 2, (by0 + by1) / 2,
            text=str(under_patron),
            fill=NUMBER_COLORS.get(under_patron, "#4b5563"),
            font=("Consolas", 11, "bold"),
        )

        # FPV-дроны + вектор следующего шага
        for drone in self.engine.drones:
            dx_px, dy_px = (drone.col + 0.5) * ts, (drone.row + 0.5) * ts
            self.canvas.create_image(dx_px, dy_px, image=self.sprites.drone)
            nd_r, nd_c = drone.next_dir
            if (nd_r, nd_c) != (0, 0):
                self.canvas.create_line(
                    dx_px, dy_px,
                    dx_px + nd_c * (ts * 0.45), dy_px + nd_r * (ts * 0.45),
                    fill="#ef4444", width=2, arrow=tk.LAST
                )

        # Кольца взрывов и всплывающий текст
        for b in self.blasts:
            progress = 1.0 - (b.ttl / b.max_ttl)
            rad = 8 + b.max_r * progress
            self.canvas.create_oval(
                b.x - rad, b.y - rad, b.x + rad, b.y + rad,
                outline=b.color, width=4
            )
            inner_r = rad * 0.55
            self.canvas.create_oval(
                b.x - inner_r, b.y - inner_r, b.x + inner_r, b.y + inner_r,
                outline="#fde047", width=2
            )

        # Видео-вставка жёсткого взрыва
        for clip in self.boom_clips:
            if clip.frame_idx < len(self.sprites.boom_frames):
                self.canvas.create_image(
                    clip.x, clip.y,
                    image=self.sprites.boom_frames[clip.frame_idx]
                )

        if self.shake_frames > 0:
            dx = (-5 if self.shake_frames % 2 == 0 else 5)
            dy = (-4 if self.shake_frames % 3 == 0 else 4)
            self.canvas.move("all", dx, dy)

        for eff in self.effects:
            self.canvas.create_text(
                eff.x + 1, eff.y + 1, text=eff.text, fill="#111827", font=("Segoe UI", 10, "bold")
            )
            self.canvas.create_text(
                eff.x, eff.y, text=eff.text, fill=eff.color, font=("Segoe UI", 10, "bold")
            )

        # Баннер победы / поражения
        if self.engine.status != "playing":
            w = self.engine.grid.cols * ts
            h = self.engine.grid.rows * ts
            self.canvas.create_rectangle(
                w * 0.12, h * 0.32, w * 0.88, h * 0.68,
                fill="#181d1a", outline="#facc15" if self.engine.status == "won" else "#ef4444", width=3
            )
            title = "ПОБЕДА! ВСЕ МИНЫ ОБЕЗВРЕЖЕНЫ!" if self.engine.status == "won" else "ЖИЛЕТ ПРОБИТ..."
            title_color = "#fde047" if self.engine.status == "won" else "#f87171"
            self.canvas.create_text(w / 2, h * 0.43, text=title, fill=title_color, font=("Segoe UI", 13, "bold"))
            self.canvas.create_text(
                w / 2, h * 0.52,
                text=f"Очки: {self.engine.score} | Разминировано: {self.engine.mines_defused} | Дронов сбито: {self.engine.drones_destroyed}",
                fill="#e5e7eb", font=("Segoe UI", 10)
            )
            self.canvas.create_text(
                w / 2, h * 0.60,
                text="Нажми R для новой игры",
                fill="#9ca3af", font=("Segoe UI", 9)
            )

    def run(self) -> None:
        self.root.mainloop()
