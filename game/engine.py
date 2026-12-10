from dataclasses import dataclass, field
import random
from typing import Literal

from game.config import (
    DIFFICULTIES,
    Difficulty,
    MAX_HP,
    MINE_DAMAGE,
    SAFE_TILES_FOR_HEAL,
)
from game.grid import MineGrid


@dataclass
class GameEvent:
    kind: str  # "explosion", "chain_explosion", "heal", "bone", "drone_hit", "drone_mine", "win", "lose"
    pos: tuple[int, int]
    text: str = ""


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
        self.status: Literal["playing", "won", "lost"] = "playing"
        self.events: list[GameEvent] = []
        self.facing: tuple[int, int] = (0, 1)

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

    def step(self, dr: int, dc: int) -> bool:
        """Выполняет один ход Патрона (шаг на соседнюю клетку или (0, 0) — пропуск)."""
        if not self.can_step(dr, dc):
            return False

        self.events.clear()
        self.turn += 1
        if (dr, dc) != (0, 0):
            self.facing = (dr, dc)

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
            self._detonate_mine_at(nr, nc, by_patron=True)
        elif not was_revealed:
            self.safe_streak += 1
            self.score += 10
            if self.safe_streak >= SAFE_TILES_FOR_HEAL:
                self.safe_streak = 0
                if self.hp < self.max_hp:
                    self.hp += 1
                    self.events.append(GameEvent("heal", (nr, nc), "+1 Броня!"))

        self._check_end_state()
        return True

    def _detonate_mine_at(self, r: int, c: int, by_patron: bool) -> None:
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

    def _check_end_state(self) -> None:
        if self.hp <= 0:
            self.hp = 0
            self.status = "lost"
            self.events.append(GameEvent("lose", self.patron_pos, "Жилет пробит!"))
        elif self.grid.remaining_mines == 0:
            self.status = "won"
            self.score += 500
            self.events.append(GameEvent("win", self.patron_pos, "Победа! +500"))
