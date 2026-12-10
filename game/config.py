from dataclasses import dataclass


@dataclass(frozen=True)
class Difficulty:
    name: str
    rows: int
    cols: int
    mines: int
    bones: int
    drone_interval: int


DIFFICULTIES: dict[str, Difficulty] = {
    "easy": Difficulty(
        name="Учебный полигон",
        rows=8,
        cols=8,
        mines=10,
        bones=2,
        drone_interval=7,
    ),
    "normal": Difficulty(
        name="Боевой выезд",
        rows=10,
        cols=10,
        mines=15,
        bones=3,
        drone_interval=6,
    ),
    "hard": Difficulty(
        name="Горячая точка",
        rows=12,
        cols=12,
        mines=24,
        bones=4,
        drone_interval=5,
    ),
}

MAX_HP = 3
SAFE_TILES_FOR_HEAL = 5
MINE_DAMAGE = 1
CHAIN_BLAST_DAMAGE = 1
DRONE_DAMAGE = 2
RADAR_COOLDOWN = 7
