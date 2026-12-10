from dataclasses import dataclass
import random
from typing import Literal

from game.config import (
    CHAIN_BLAST_DAMAGE,
    DIFFICULTIES,
    Difficulty,
    DRONE_DAMAGE,
    MAX_HP,
    MINE_DAMAGE,
    RADAR_COOLDOWN,
    SAFE_TILES_FOR_HEAL,
)
from game.grid import MineGrid


@dataclass
class GameEvent:
    kind: str  # "explosion", "chain_explosion", "heal", "bone", "drone_hit", "drone_mine", "drone_blast", "win", "lose"
    pos: tuple[int, int]
    text: str = ""


@dataclass
class Drone:
    row: int
    col: int
    next_dir: tuple[int, int] = (0, 0)

    @property
    def pos(self) -> tuple[int, int]:
        return (self.row, self.col)


class GameEngine:
    """Пошаговый игровой движок «Пёс Патрон: Сапёр Наоборот»."""

    def __init__(
        self,
        difficulty_key: str = "normal",
        seed: int | None = None,
    ) -> None:
        self.difficulty: Difficulty = DIFFICULTIES[difficulty_key]
        self.rng = random.Random(seed)
        self.grid = MineGrid(self.difficulty.rows, self.difficulty.cols)
        self.patron_pos: tuple[int, int] = (
            self.difficulty.rows // 2,
            self.difficulty.cols // 2,
        )
        self.grid.generate(
            num_mines=self.difficulty.mines,
            num_bones=self.difficulty.bones,
            start_pos=self.patron_pos,
            rng=self.rng,
        )

        self.hp: int = MAX_HP
        self.max_hp: int = MAX_HP
        self.score: int = 0
        self.turn: int = 0
        self.safe_streak: int = 0
        self.mines_defused: int = 0
        self.drones_destroyed: int = 0
        self.status: Literal["playing", "won", "lost"] = "playing"
        self.events: list[GameEvent] = []
        self.facing: tuple[int, int] = (0, 1)
        self.drones: list[Drone] = []
        self.pending_drone_spawn: tuple[int, int] | None = None
        self.radar_cooldown: int = 0
        self.radar_target: tuple[int, int] | None = None
        self.max_combo: int = 1

    def toggle_flag(self, r: int, c: int) -> bool:
        if self.status != "playing" or not self.grid.in_bounds(r, c):
            return False
        cell = self.grid.get(r, c)
        if cell.revealed or cell.mine_exploded:
            return False
        cell.flagged = not cell.flagged
        return True

    def can_step(self, dr: int, dc: int) -> bool:
        if self.status != "playing":
            return False
        if (dr, dc) == (0, 0):
            return True
        if abs(dr) + abs(dc) != 1:
            return False
        nr, nc = self.patron_pos[0] + dr, self.patron_pos[1] + dc
        return self.grid.in_bounds(nr, nc)

    def use_radar(self) -> bool:
        """Скилл «Гав-радар»: подсвечивает ближайшую мину и отпугивает FPV-дроны."""
        if self.status != "playing" or self.radar_cooldown > 0:
            return False

        self.events.clear()
        self.radar_cooldown = RADAR_COOLDOWN

        # Найти ближайшую активную мину
        pr, pc = self.patron_pos
        best_pos: tuple[int, int] | None = None
        best_dist = 10**9
        for r in range(self.grid.rows):
            for c in range(self.grid.cols):
                if self.grid.get(r, c).is_active_mine:
                    d = abs(r - pr) + abs(c - pc)
                    if d < best_dist:
                        best_dist = d
                        best_pos = (r, c)
        self.radar_target = best_pos

        # Оттолкнуть дронов на 1 клетку от Патрона
        for drone in self.drones:
            dr = drone.row - pr
            dc = drone.col - pc
            if abs(dr) >= abs(dc) and dr != 0:
                nr = drone.row + (1 if dr > 0 else -1)
                if self.grid.in_bounds(nr, drone.col):
                    drone.row = nr
            elif dc != 0:
                nc = drone.col + (1 if dc > 0 else -1)
                if self.grid.in_bounds(drone.row, nc):
                    drone.col = nc
            drone.next_dir = self._compute_drone_step(drone)

        self.events.append(GameEvent("radar", self.patron_pos, "ГАВ-РАДАР!"))
        return True

    def step(self, dr: int, dc: int) -> bool:
        """Выполняет один ход: шаг Патрона -> цепная реакция -> FPV-дроны."""
        if not self.can_step(dr, dc):
            return False

        self.events.clear()
        self.turn += 1
        if self.radar_cooldown > 0:
            self.radar_cooldown -= 1
        if (dr, dc) != (0, 0):
            self.facing = (dr, dc)

        defused_before = self.mines_defused

        # Фиксируем мины, активированные на прошлом ходу (взорвутся в этом ходу)
        previously_primed = [
            (r, c)
            for r in range(self.grid.rows)
            for c in range(self.grid.cols)
            if self.grid.get(r, c).primed and self.grid.get(r, c).is_active_mine
        ]

        nr, nc = self.patron_pos[0] + dr, self.patron_pos[1] + dc
        self.patron_pos = (nr, nc)
        cell = self.grid.get(nr, nc)
        was_revealed = cell.revealed
        cell.revealed = True
        cell.flagged = False

        if cell.has_bone:
            cell.has_bone = False
            self.score += 50
            if self.hp < self.max_hp:
                self.hp += 1
                self.events.append(GameEvent("bone", (nr, nc), "+1 HP Косточка!"))
            else:
                self.score += 50
                self.events.append(GameEvent("bone", (nr, nc), "+100 Очков!"))

        if cell.is_active_mine:
            if (nr, nc) in previously_primed:
                previously_primed.remove((nr, nc))
            self._detonate_mine_at(nr, nc, by_patron=True)
        elif not was_revealed:
            self.safe_streak += 1
            self.score += 10
            if self.safe_streak >= SAFE_TILES_FOR_HEAL:
                self.safe_streak = 0
                if self.hp < self.max_hp:
                    self.hp += 1
                    self.events.append(GameEvent("heal", (nr, nc), "+1 Броня!"))

        # Цепная реакция мин, активированных на прошлом ходу
        self._resolve_chain_reactions(previously_primed)

        # Движение и спавн FPV-дронов
        self._update_drones()

        # Комбо-бонус «МЕГА-БАБАХ» за 2+ мины за ход
        combo = self.mines_defused - defused_before
        if combo >= 2:
            self.max_combo = max(self.max_combo, combo)
            bonus = (combo - 1) * 100
            self.score += bonus
            self.events.append(
                GameEvent("combo", self.patron_pos, f"МЕГА-БАБАХ x{combo}! +{bonus}")
            )

        if self.radar_target is not None and not self.grid.get(*self.radar_target).is_active_mine:
            self.radar_target = None

        self._check_end_state()
        return True

    def _prime_neighbors(self, r: int, c: int) -> None:
        for neighbor in self.grid.neighbors(r, c):
            if neighbor.is_active_mine and not neighbor.primed:
                neighbor.primed = True

    def _detonate_mine_at(
        self,
        r: int,
        c: int,
        by_patron: bool = False,
        reason: str = "explosion",
    ) -> None:
        cell = self.grid.get(r, c)
        if not cell.is_active_mine:
            return
        cell.mine_exploded = True
        cell.primed = False
        cell.crater = True
        cell.revealed = True
        cell.flagged = False
        self.mines_defused += 1

        if by_patron:
            self.hp -= MINE_DAMAGE
            self.score += 100
            self.events.append(GameEvent("explosion", (r, c), "БАБАХ! -1 HP"))
        elif reason == "chain":
            self.score += 150
            self.events.append(GameEvent("chain_explosion", (r, c), "ЦЕПНАЯ! +150"))
        elif reason == "drone":
            self.score += 250
            self.events.append(GameEvent("drone_mine", (r, c), "FPV -> МИНА! +250"))

        self._prime_neighbors(r, c)

    def _resolve_chain_reactions(self, primed_coords: list[tuple[int, int]]) -> None:
        patron_hit_by_chain = False
        for pr, pc in primed_coords:
            if not self.grid.get(pr, pc).is_active_mine:
                continue
            self._detonate_mine_at(pr, pc, by_patron=False, reason="chain")

            if (
                not patron_hit_by_chain
                and max(abs(self.patron_pos[0] - pr), abs(self.patron_pos[1] - pc)) <= 1
            ):
                patron_hit_by_chain = True
                self.hp -= CHAIN_BLAST_DAMAGE
                self.events.append(
                    GameEvent("explosion", self.patron_pos, "Ударная волна! -1 HP")
                )

            # Взрывная волна сбивает дронов в радиусе 3x3
            surviving_drones: list[Drone] = []
            for drone in self.drones:
                if max(abs(drone.row - pr), abs(drone.col - pc)) <= 1:
                    self.drones_destroyed += 1
                    self.score += 200
                    self.events.append(
                        GameEvent("drone_blast", drone.pos, "Дрон сбит волной! +200")
                    )
                else:
                    surviving_drones.append(drone)
            self.drones = surviving_drones

    def _compute_drone_step(self, drone: Drone) -> tuple[int, int]:
        dr = self.patron_pos[0] - drone.row
        dc = self.patron_pos[1] - drone.col
        if dr == 0 and dc == 0:
            return (0, 0)
        if abs(dr) >= abs(dc):
            return (1 if dr > 0 else -1, 0)
        return (0, 1 if dc > 0 else -1)

    def _update_drones(self) -> None:
        surviving: list[Drone] = []
        for drone in self.drones:
            step_r, step_c = self._compute_drone_step(drone)
            drone.row += step_r
            drone.col += step_c

            cell = self.grid.get(drone.row, drone.col)
            if cell.is_active_mine:
                self.drones_destroyed += 1
                self._detonate_mine_at(drone.row, drone.col, by_patron=False, reason="drone")
                continue

            if drone.pos == self.patron_pos:
                self.hp -= DRONE_DAMAGE
                self.drones_destroyed += 1
                self.events.append(
                    GameEvent("drone_hit", self.patron_pos, f"FPV-дрон! -{DRONE_DAMAGE} HP")
                )
                continue

            drone.next_dir = self._compute_drone_step(drone)
            surviving.append(drone)

        self.drones = surviving

        # Спавн нового дрона, если на прошлом ходу было предупреждение
        if self.pending_drone_spawn is not None:
            sr, sc = self.pending_drone_spawn
            self.pending_drone_spawn = None
            new_drone = Drone(sr, sc)
            new_drone.next_dir = self._compute_drone_step(new_drone)
            if self.grid.get(sr, sc).is_active_mine:
                self.drones_destroyed += 1
                self._detonate_mine_at(sr, sc, by_patron=False, reason="drone")
            elif (sr, sc) == self.patron_pos:
                self.hp -= DRONE_DAMAGE
                self.drones_destroyed += 1
                self.events.append(
                    GameEvent("drone_hit", self.patron_pos, f"FPV-дрон! -{DRONE_DAMAGE} HP")
                )
            else:
                self.drones.append(new_drone)

        # Предупреждение о следующем дроне за 1 ход до появления
        interval = self.difficulty.drone_interval
        if interval > 0 and self.turn % interval == interval - 1 and self.grid.remaining_mines > 0:
            self.pending_drone_spawn = self._pick_edge_spawn()

    def _pick_edge_spawn(self) -> tuple[int, int]:
        edges: list[tuple[int, int]] = []
        for r in range(self.grid.rows):
            for c in range(self.grid.cols):
                if r in (0, self.grid.rows - 1) or c in (0, self.grid.cols - 1):
                    dist = abs(r - self.patron_pos[0]) + abs(c - self.patron_pos[1])
                    if dist >= 4:
                        edges.append((r, c))
        if not edges:
            return (0, 0)
        return self.rng.choice(edges)

    def _check_end_state(self) -> None:
        if self.hp <= 0:
            self.hp = 0
            self.status = "lost"
            self.events.append(GameEvent("lose", self.patron_pos, "Жилет пробит!"))
        elif self.grid.remaining_mines == 0:
            self.status = "won"
            self.score += 500
            self.events.append(GameEvent("win", self.patron_pos, "Победа! +500"))
