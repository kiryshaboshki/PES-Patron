from dataclasses import dataclass
import math
import random
from typing import Literal

from game.config import MAX_HP, SAFE_TILES_FOR_HEAL
from game.engine import GameEvent


@dataclass
class WorldTile:
    gx: int
    gz: int
    terrain: str = "grass"  # "grass", "road", "dirt"
    prop: str = ""          # "", "tree", "rock", "crate"
    has_mine: bool = False
    mine_exploded: bool = False
    primed_timer: float = 0.0
    revealed: bool = False
    has_bone: bool = False
    crater: bool = False

    @property
    def is_active_mine(self) -> bool:
        return self.has_mine and not self.mine_exploded

    @property
    def is_solid(self) -> bool:
        return self.prop in ("tree", "rock", "crate")


@dataclass
class Drone3D:
    x: float
    y: float
    z: float
    speed: float = 2.2
    bob_phase: float = 0.0


@dataclass
class VoxelParticle:
    x: float
    y: float
    z: float
    vx: float
    vy: float
    vz: float
    color: tuple[int, int, int]
    size: float
    ttl: float


NEIGHBOR_OFFSETS = (
    (-1, -1), (0, -1), (1, -1),
    (-1, 0),           (1, 0),
    (-1, 1),  (0, 1),  (1, 1),
)


class OpenWorldEngine:
    """3D открытый мир «Пёс Патрон: Воксельный Сапёр» для фарма очков."""

    def __init__(self, seed: int | None = None) -> None:
        self.seed = seed if seed is not None else random.randint(1, 999999)
        self.rng = random.Random(self.seed)
        self.tiles: dict[tuple[int, int], WorldTile] = {}

        # Координаты и физика Патрона
        self.px: float = 0.0
        self.py: float = 0.0
        self.pz: float = 0.0
        self.vy: float = 0.0
        self.patron_yaw: float = 0.0
        self.cam_yaw: float = 0.0
        self.walk_phase: float = 0.0
        self.soot_timer: float = 0.0

        self.hp: int = MAX_HP
        self.max_hp: int = MAX_HP
        self.score: int = 0
        self.safe_streak: int = 0
        self.mines_defused: int = 0
        self.drones_destroyed: int = 0
        self.max_combo: int = 1
        self.status: Literal["playing", "lost"] = "playing"

        self.drones: list[Drone3D] = []
        self.particles: list[VoxelParticle] = []
        self.events: list[GameEvent] = []

        self.drone_spawn_timer: float = 9.0
        self.radar_cooldown: float = 0.0
        self.radar_target: tuple[int, int] | None = None

        self._last_tile: tuple[int, int] = (0, 0)
        self._combo_window: float = 0.0
        self._combo_count: int = 0

        # Прогружаем стартовую область и открываем старт
        self.ensure_area_around(0, 0, radius=10)
        self.get_tile(0, 0).revealed = True

    def get_tile(self, gx: int, gz: int) -> WorldTile:
        key = (gx, gz)
        if key not in self.tiles:
            self.tiles[key] = self._generate_tile(gx, gz)
        return self.tiles[key]

    def ensure_area_around(self, cx: int, cz: int, radius: int = 10) -> None:
        for gx in range(cx - radius, cx + radius + 1):
            for gz in range(cz - radius, cz + radius + 1):
                if (gx, gz) not in self.tiles:
                    self.tiles[(gx, gz)] = self._generate_tile(gx, gz)

    def _generate_tile(self, gx: int, gz: int) -> WorldTile:
        tile_rng = random.Random(hash((self.seed, gx, gz)))
        dist_origin = abs(gx) + abs(gz)

        # Просёлочные дороги через каждые ~11 клеток
        is_road = (abs(gx % 11) == 0 and tile_rng.random() < 0.85) or (
            abs(gz % 13) == 0 and tile_rng.random() < 0.85
        )
        terrain = "road" if is_road else ("dirt" if tile_rng.random() < 0.2 else "grass")

        prop = ""
        has_mine = False
        has_bone = False

        if dist_origin > 2:
            roll = tile_rng.random()
            if not is_road and roll < 0.06:
                prop = tile_rng.choice(("tree", "tree", "rock", "crate"))
            elif roll < 0.22:
                has_mine = True
            elif roll < 0.245:
                has_bone = True

        return WorldTile(
            gx=gx,
            gz=gz,
            terrain=terrain,
            prop=prop,
            has_mine=has_mine,
            has_bone=has_bone,
        )

    def active_mines_adjacent(self, gx: int, gz: int) -> int:
        count = 0
        for dx, dz in NEIGHBOR_OFFSETS:
            t = self.tiles.get((gx + dx, gz + dz))
            if t is not None and t.is_active_mine:
                count += 1
        return count

    def jump(self) -> bool:
        if self.status != "playing" or self.py > 0.02:
            return False
        self.vy = 6.2
        return True

    def use_radar(self) -> bool:
        if self.status != "playing" or self.radar_cooldown > 0.0:
            return False
        self.radar_cooldown = 8.0

        cx, cz = int(round(self.px)), int(round(self.pz))
        best: tuple[int, int] | None = None
        best_d2 = 1e9
        for (gx, gz), t in self.tiles.items():
            if t.is_active_mine:
                d2 = (gx - cx) ** 2 + (gz - cz) ** 2
                if d2 < best_d2:
                    best_d2 = d2
                    best = (gx, gz)
        self.radar_target = best

        for d in self.drones:
            dx = d.x - self.px
            dz = d.z - self.pz
            dist = math.hypot(dx, dz) or 1.0
            d.x += (dx / dist) * 3.0
            d.z += (dz / dist) * 3.0

        self.events.append(GameEvent("radar", (cz, cx), "ГАВ-РАДАР!"))
        return True

    def update(
        self,
        dt: float,
        move_forward: float,
        move_strafe: float,
        turn_cam: float,
    ) -> list[GameEvent]:
        self.events.clear()
        if self.status != "playing":
            self._update_particles(dt)
            return list(self.events)

        dt = min(dt, 0.08)
        self.cam_yaw += turn_cam * 2.4 * dt

        if self.radar_cooldown > 0.0:
            self.radar_cooldown = max(0.0, self.radar_cooldown - dt)
        if self.soot_timer > 0.0:
            self.soot_timer = max(0.0, self.soot_timer - dt)

        # Движение Патрона относительно угла камеры
        speed = 4.6
        if move_forward != 0.0 or move_strafe != 0.0:
            sin_y = math.sin(self.cam_yaw)
            cos_y = math.cos(self.cam_yaw)
            wx = move_forward * sin_y + move_strafe * cos_y
            wz = move_forward * cos_y - move_strafe * sin_y
            mag = math.hypot(wx, wz) or 1.0
            wx /= mag
            wz /= mag

            nx = self.px + wx * speed * dt
            nz = self.pz + wz * speed * dt
            if not self.get_tile(int(round(nx)), int(round(self.pz))).is_solid:
                self.px = nx
            if not self.get_tile(int(round(self.px)), int(round(nz))).is_solid:
                self.pz = nz

            self.patron_yaw = math.atan2(wx, wz)
            self.walk_phase += dt * 14.0

        # Прыжок (гравитация)
        if self.py > 0.0 or self.vy != 0.0:
            self.py += self.vy * dt
            self.vy -= 18.0 * dt
            if self.py <= 0.0:
                self.py = 0.0
                self.vy = 0.0

        cur_tile = (int(round(self.px)), int(round(self.pz)))
        self.ensure_area_around(cur_tile[0], cur_tile[1], radius=10)

        if cur_tile != self._last_tile:
            self._last_tile = cur_tile
            self._enter_tile(cur_tile[0], cur_tile[1])

        self._update_primed_mines(dt)
        self._update_drones(dt)
        self._update_particles(dt)

        # Окно комбо
        if self._combo_window > 0.0:
            self._combo_window -= dt
            if self._combo_window <= 0.0:
                if self._combo_count >= 2:
                    self.max_combo = max(self.max_combo, self._combo_count)
                    bonus = (self._combo_count - 1) * 100
                    self.score += bonus
                    self.events.append(
                        GameEvent("combo", (cur_tile[1], cur_tile[0]), f"МЕГА-БАБАХ x{self._combo_count}! +{bonus}")
                    )
                self._combo_count = 0

        if self.radar_target is not None:
            rt = self.tiles.get(self.radar_target)
            if rt is None or not rt.is_active_mine:
                self.radar_target = None

        if self.hp <= 0:
            self.hp = 0
            self.status = "lost"
            self.events.append(GameEvent("lose", (cur_tile[1], cur_tile[0]), "Жилет пробит!"))

        return list(self.events)

    def _enter_tile(self, gx: int, gz: int) -> None:
        tile = self.get_tile(gx, gz)
        was_revealed = tile.revealed
        tile.revealed = True

        if tile.has_bone:
            tile.has_bone = False
            self.score += 50
            if self.hp < self.max_hp:
                self.hp += 1
                self.events.append(GameEvent("bone", (gz, gx), "+1 HP Косточка!"))
            else:
                self.score += 50
                self.events.append(GameEvent("bone", (gz, gx), "+100 Очков!"))

        if tile.is_active_mine:
            self._detonate_mine(tile, by_patron=True, reason="explosion")
        elif not was_revealed:
            self.safe_streak += 1
            self.score += 10
            if self.safe_streak >= SAFE_TILES_FOR_HEAL:
                self.safe_streak = 0
                if self.hp < self.max_hp:
                    self.hp += 1
                    self.events.append(GameEvent("heal", (gz, gx), "+1 Броня!"))

    def _detonate_mine(self, tile: WorldTile, by_patron: bool, reason: str) -> None:
        if not tile.is_active_mine:
            return
        tile.mine_exploded = True
        tile.primed_timer = 0.0
        tile.crater = True
        tile.revealed = True
        self.mines_defused += 1
        self._combo_count += 1
        self._combo_window = 0.9

        self._spawn_explosion_particles(tile.gx, tile.gz)

        if by_patron:
            self.hp -= 1
            self.score += 100
            self.soot_timer = 1.6
            self.events.append(GameEvent("explosion", (tile.gz, tile.gx), "БАБАХ! -1 HP"))
        elif reason == "chain":
            self.score += 150
            self.events.append(GameEvent("chain_explosion", (tile.gz, tile.gx), "ЦЕПНАЯ! +150"))
        elif reason == "drone":
            self.score += 250
            self.events.append(GameEvent("drone_mine", (tile.gz, tile.gx), "FPV -> МИНА! +250"))

        # Запустить цепную реакцию соседей с задержкой 1.15 сек
        for dx, dz in NEIGHBOR_OFFSETS:
            nt = self.tiles.get((tile.gx + dx, tile.gz + dz))
            if nt is not None and nt.is_active_mine and nt.primed_timer <= 0.0:
                nt.primed_timer = 1.15

    def _update_primed_mines(self, dt: float) -> None:
        cx, cz = int(round(self.px)), int(round(self.pz))
        to_detonate: list[WorldTile] = []
        for gx in range(cx - 12, cx + 13):
            for gz in range(cz - 12, cz + 13):
                t = self.tiles.get((gx, gz))
                if t is not None and t.is_active_mine and t.primed_timer > 0.0:
                    t.primed_timer -= dt
                    if t.primed_timer <= 0.0:
                        to_detonate.append(t)

        for t in to_detonate:
            self._detonate_mine(t, by_patron=False, reason="chain")
            dist = math.hypot(self.px - t.gx, self.pz - t.gz)
            if dist <= 1.35 and self.py < 0.45:
                self.hp -= 1
                self.soot_timer = 1.4
                self.events.append(GameEvent("explosion", (t.gz, t.gx), "Волна! -1 HP"))

            surviving: list[Drone3D] = []
            for d in self.drones:
                if math.hypot(d.x - t.gx, d.z - t.gz) <= 1.6:
                    self.drones_destroyed += 1
                    self.score += 200
                    self._spawn_explosion_particles(d.x, d.z)
                    self.events.append(GameEvent("drone_blast", (int(d.z), int(d.x)), "Дрон сбит волной! +200"))
                else:
                    surviving.append(d)
            self.drones = surviving

    def _update_drones(self, dt: float) -> None:
        self.drone_spawn_timer -= dt
        if self.drone_spawn_timer <= 0.0:
            self.drone_spawn_timer = 11.0
            angle = self.rng.uniform(0.0, 2.0 * math.pi)
            dist = 11.5
            sx = self.px + math.cos(angle) * dist
            sz = self.pz + math.sin(angle) * dist
            self.drones.append(Drone3D(sx, 1.5, sz))

        surviving: list[Drone3D] = []
        for d in self.drones:
            d.bob_phase += dt * 7.0
            dx = self.px - d.x
            dz = self.pz - d.z
            dist = math.hypot(dx, dz) or 1.0
            d.x += (dx / dist) * d.speed * dt
            d.z += (dz / dist) * d.speed * dt
            d.y = 1.35 + math.sin(d.bob_phase) * 0.18

            # Проверка наезда дрона на мину
            tile = self.get_tile(int(round(d.x)), int(round(d.z)))
            if tile.is_active_mine and math.hypot(d.x - tile.gx, d.z - tile.gz) < 0.55:
                self.drones_destroyed += 1
                self._detonate_mine(tile, by_patron=False, reason="drone")
                continue

            # Попадание по Патрону
            if math.hypot(self.px - d.x, self.pz - d.z) < 0.60 and self.py < 0.55:
                self.hp -= 2
                self.drones_destroyed += 1
                self.soot_timer = 1.8
                self._spawn_explosion_particles(d.x, d.z)
                self.events.append(GameEvent("drone_hit", (int(d.z), int(d.x)), "FPV-дрон! -2 HP"))
                continue

            surviving.append(d)
        self.drones = surviving

    def _spawn_explosion_particles(self, wx: float, wz: float) -> None:
        colors = ((239, 68, 68), (249, 115, 22), (250, 204, 21), (80, 80, 80))
        for _ in range(16):
            ang = self.rng.uniform(0.0, 2.0 * math.pi)
            spd = self.rng.uniform(1.8, 5.5)
            self.particles.append(
                VoxelParticle(
                    x=wx,
                    y=0.35,
                    z=wz,
                    vx=math.cos(ang) * spd,
                    vy=self.rng.uniform(3.5, 7.5),
                    vz=math.sin(ang) * spd,
                    color=self.rng.choice(colors),
                    size=self.rng.uniform(0.14, 0.28),
                    ttl=self.rng.uniform(0.45, 0.85),
                )
            )

    def _update_particles(self, dt: float) -> None:
        alive: list[VoxelParticle] = []
        for p in self.particles:
            p.ttl -= dt
            if p.ttl <= 0.0:
                continue
            p.x += p.vx * dt
            p.y += p.vy * dt
            p.z += p.vz * dt
            p.vy -= 14.0 * dt
            if p.y < 0.05:
                p.y = 0.05
                p.vy *= -0.35
            alive.append(p)
        self.particles = alive
