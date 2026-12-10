from dataclasses import dataclass
import random
from typing import Iterator


NEIGHBOR_OFFSETS = (
    (-1, -1), (-1, 0), (-1, 1),
    (0, -1),           (0, 1),
    (1, -1),  (1, 0),  (1, 1),
)


@dataclass
class Cell:
    row: int
    col: int
    has_mine: bool = False
    mine_exploded: bool = False
    primed: bool = False
    revealed: bool = False
    flagged: bool = False
    has_bone: bool = False
    crater: bool = False

    @property
    def is_active_mine(self) -> bool:
        return self.has_mine and not self.mine_exploded


class MineGrid:
    """Поле для «Сапёра наоборот» с динамическим пересчётом оставшихся мин."""

    def __init__(self, rows: int, cols: int) -> None:
        self.rows = rows
        self.cols = cols
        self.cells: list[list[Cell]] = [
            [Cell(r, c) for c in range(cols)] for r in range(rows)
        ]

    def in_bounds(self, r: int, c: int) -> bool:
        return 0 <= r < self.rows and 0 <= c < self.cols

    def get(self, r: int, c: int) -> Cell:
        return self.cells[r][c]

    def neighbors(self, r: int, c: int) -> Iterator[Cell]:
        for dr, dc in NEIGHBOR_OFFSETS:
            nr, nc = r + dr, c + dc
            if self.in_bounds(nr, nc):
                yield self.cells[nr][nc]

    def generate(
        self,
        num_mines: int,
        num_bones: int,
        start_pos: tuple[int, int],
        rng: random.Random | None = None,
    ) -> None:
        """Расставляет мины и косточки, гарантируя безопасную стартовую клетку."""
        rng = rng or random.Random()
        sr, sc = start_pos

        candidates = [
            (r, c)
            for r in range(self.rows)
            for c in range(self.cols)
            if (r, c) != (sr, sc)
        ]
        rng.shuffle(candidates)

        mine_count = min(num_mines, len(candidates))
        for r, c in candidates[:mine_count]:
            self.cells[r][c].has_mine = True

        safe_candidates = [
            (r, c)
            for r, c in candidates[mine_count:]
            if not self.cells[r][c].has_mine
        ]
        for r, c in safe_candidates[: min(num_bones, len(safe_candidates))]:
            self.cells[r][c].has_bone = True

        self.cells[sr][sc].revealed = True

    def active_mines_adjacent(self, r: int, c: int) -> int:
        """Возвращает количество ещё не взорванных мин вокруг (r, c)."""
        return sum(1 for cell in self.neighbors(r, c) if cell.is_active_mine)

    @property
    def remaining_mines(self) -> int:
        return sum(
            1
            for row in self.cells
            for cell in row
            if cell.is_active_mine
        )

    @property
    def total_mines(self) -> int:
        return sum(
            1
            for row in self.cells
            for cell in row
            if cell.has_mine
        )
