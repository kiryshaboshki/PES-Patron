from dataclasses import dataclass
import math
import numpy as np
from PIL import Image, ImageDraw, ImageTk


@dataclass
class VoxelBox:
    """3D-воксель (параллелепипед) в мировых координатах."""
    x: float
    y: float
    z: float
    sx: float
    sy: float
    sz: float
    top_color: tuple[int, int, int]
    side_x_color: tuple[int, int, int] | None = None
    side_z_color: tuple[int, int, int] | None = None
    yaw: float = 0.0

    def __post_init__(self) -> None:
        if self.side_x_color is None:
            r, g, b = self.top_color
            self.side_x_color = (int(r * 0.78), int(g * 0.78), int(b * 0.78))
        if self.side_z_color is None:
            r, g, b = self.top_color
            self.side_z_color = (int(r * 0.62), int(g * 0.62), int(b * 0.62))


# 8 углов единичного куба [-0.5, 0.5]^3
_UNIT_VERTS = np.array(
    [
        [-0.5, -0.5, -0.5],  # 0: bottom-back-left
        [0.5, -0.5, -0.5],   # 1: bottom-back-right
        [0.5, -0.5, 0.5],    # 2: bottom-front-right
        [-0.5, -0.5, 0.5],   # 3: bottom-front-left
        [-0.5, 0.5, -0.5],   # 4: top-back-left
        [0.5, 0.5, -0.5],    # 5: top-back-right
        [0.5, 0.5, 0.5],     # 6: top-front-right
        [-0.5, 0.5, 0.5],    # 7: top-front-left
    ],
    dtype=np.float32,
)

# 6 граней: (индексы 4 вершин, индекс типа цвета: 0=top, 1=side_x, 2=side_z)
_FACES = (
    ((4, 5, 6, 7), 0),  # +Y top
    ((0, 3, 2, 1), 0),  # -Y bottom
    ((1, 2, 6, 5), 1),  # +X right
    ((0, 4, 7, 3), 1),  # -X left
    ((3, 7, 6, 2), 2),  # +Z front
    ((0, 1, 5, 4), 2),  # -Z back
)


class VoxelRenderer:
    """Быстрый 3D-рендерер вокселей с перспективной камерой и Painter's algorithm."""

    def __init__(self, width: int = 520, height: int = 340) -> None:
        self.width = width
        self.height = height
        self.fov = 440.0

    def render(
        self,
        boxes: list[VoxelBox],
        cam_x: float,
        cam_y: float,
        cam_z: float,
        cam_yaw: float,
        cam_pitch: float = 0.52,
        sky_color: tuple[int, int, int] = (28, 38, 34),
        ground_labels: list[tuple[float, float, float, str, tuple[int, int, int]]] | None = None,
    ) -> Image.Image:
        img = Image.new("RGB", (self.width, self.height), sky_color)
        draw = ImageDraw.Draw(img)

        # Лёгкий градиент неба сверху
        draw.rectangle([0, 0, self.width, int(self.height * 0.35)], fill=(38, 54, 48))

        if not boxes:
            return img

        cos_y = math.cos(cam_yaw)
        sin_y = math.sin(cam_yaw)
        cos_p = math.cos(cam_pitch)
        sin_p = math.sin(cam_pitch)

        half_w = self.width * 0.5
        half_h = self.height * 0.5

        # Собираем все вершины в один numpy-массив (N, 8, 3)
        n = len(boxes)
        centers = np.array([[b.x, b.y, b.z] for b in boxes], dtype=np.float32)
        scales = np.array([[b.sx, b.sy, b.sz] for b in boxes], dtype=np.float32)
        yaws = np.array([b.yaw for b in boxes], dtype=np.float32)

        verts = _UNIT_VERTS[None, :, :] * scales[:, None, :]

        # Локальный поворот моделей (например, Патрона и дронов)
        nonzero_yaw = yaws != 0.0
        if np.any(nonzero_yaw):
            cy_loc = np.cos(yaws[nonzero_yaw])[:, None]
            sy_loc = np.sin(yaws[nonzero_yaw])[:, None]
            vx = verts[nonzero_yaw, :, 0]
            vz = verts[nonzero_yaw, :, 2]
            verts[nonzero_yaw, :, 0] = vx * cy_loc + vz * sy_loc
            verts[nonzero_yaw, :, 2] = -vx * sy_loc + vz * cy_loc

        verts += centers[:, None, :]

        # Перевод в координаты камеры
        rel = verts - np.array([cam_x, cam_y, cam_z], dtype=np.float32)
        rx = rel[:, :, 0]
        ry = rel[:, :, 1]
        rz = rel[:, :, 2]

        # Поворот по yaw камеры
        cx_1 = rx * cos_y - rz * sin_y
        cz_1 = rx * sin_y + rz * cos_y
        # Поворот по pitch камеры
        cy_2 = ry * cos_p - cz_1 * sin_p
        cz_2 = ry * sin_p + cz_1 * cos_p

        # Глубина центра каждого бокса для сортировки от дальних к ближним
        box_depths = np.mean(cz_2, axis=1)
        order = np.argsort(-box_depths)

        # Проекция всех вершин
        safe_z = np.maximum(cz_2, 0.15)
        proj_x = half_w + (cx_1 / safe_z) * self.fov
        proj_y = half_h - (cy_2 / safe_z) * self.fov

        for idx in order:
            if box_depths[idx] < 0.45:
                continue
            b = boxes[idx]
            z_verts = cz_2[idx]
            if np.min(z_verts) < 0.2:
                continue

            px = proj_x[idx]
            py = proj_y[idx]
            colors = (b.top_color, b.side_x_color, b.side_z_color)

            # Рисуем 3 видимые грани (отбор по 2D-нормали / площади)
            for face_indices, col_idx in _FACES:
                i0, i1, i2, i3 = face_indices
                x0, y0 = float(px[i0]), float(py[i0])
                x1, y1 = float(px[i1]), float(py[i1])
                x2, y2 = float(px[i2]), float(py[i2])
                x3, y3 = float(px[i3]), float(py[i3])
                # Знак 2D-векторного произведения (back-face culling)
                cross = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0)
                if cross < 0:
                    draw.polygon([(x0, y0), (x1, y1), (x2, y2), (x3, y3)], fill=colors[col_idx])

        # 3D-текстовые метки (цифры сапёра прямо на открытых клетках)
        if ground_labels:
            for lx, ly, lz, text, col in ground_labels:
                rx_l = lx - cam_x
                ry_l = ly - cam_y
                rz_l = lz - cam_z
                cx_l = rx_l * cos_y - rz_l * sin_y
                cz_l = rx_l * sin_y + rz_l * cos_y
                cy_2l = ry_l * cos_p - cz_l * sin_p
                cz_2l = ry_l * sin_p + cz_l * cos_p
                if cz_2l > 0.6:
                    sx = half_w + (cx_l / cz_2l) * self.fov
                    sy = half_h - (cy_2l / cz_2l) * self.fov
                    if 0 <= sx < self.width and 0 <= sy < self.height:
                        draw.text((sx - 3, sy - 6), text, fill=(15, 15, 15))
                        draw.text((sx - 4, sy - 7), text, fill=col)

        return img


def build_patron_voxels(
    x: float,
    y: float,
    z: float,
    yaw: float,
    walk_phase: float = 0.0,
    soot: bool = False,
) -> list[VoxelBox]:
    """Собирает 3D-воксельную модель Пса Патрона в разгрузке."""
    white = (210, 205, 195) if soot else (248, 246, 240)
    ginger = (120, 75, 45) if soot else (204, 118, 46)
    vest = (64, 84, 54)
    black = (24, 24, 28)
    blue = (45, 120, 220)
    yellow = (245, 205, 50)

    leg_swing = math.sin(walk_phase) * 0.14
    cos_y = math.cos(yaw)
    sin_y = math.sin(yaw)

    def place(lx: float, ly: float, lz: float, sx: float, sy: float, sz: float, col: tuple[int, int, int]) -> VoxelBox:
        wx = x + lx * cos_y + lz * sin_y
        wz = z - lx * sin_y + lz * cos_y
        return VoxelBox(wx, y + ly, wz, sx, sy, sz, col, yaw=yaw)

    boxes = [
        # Тень на земле
        VoxelBox(x, 0.02, z, 0.68, 0.02, 0.68, (22, 28, 24)),
        # Лапы (4 шт.)
        place(-0.14, 0.15, 0.18 + leg_swing, 0.13, 0.30, 0.13, white),
        place(0.14, 0.15, 0.18 - leg_swing, 0.13, 0.30, 0.13, white),
        place(-0.14, 0.15, -0.18 - leg_swing, 0.13, 0.30, 0.13, white),
        place(0.14, 0.15, -0.18 + leg_swing, 0.13, 0.30, 0.13, white),
        # Тело и тактический жилет
        place(0.0, 0.40, 0.0, 0.42, 0.30, 0.56, white),
        place(0.0, 0.42, 0.02, 0.46, 0.28, 0.34, vest),
        place(0.24, 0.45, 0.02, 0.04, 0.08, 0.10, blue),
        place(0.24, 0.37, 0.02, 0.04, 0.08, 0.10, yellow),
        # Хвост
        place(0.0, 0.55, -0.32, 0.10, 0.22, 0.10, white),
        # Голова, мордочка, нос, уши
        place(0.0, 0.68, 0.24, 0.36, 0.30, 0.32, white),
        place(0.0, 0.78, 0.22, 0.38, 0.14, 0.26, ginger),
        place(-0.20, 0.72, 0.22, 0.08, 0.18, 0.12, ginger),
        place(0.20, 0.72, 0.22, 0.08, 0.18, 0.12, ginger),
        place(0.0, 0.64, 0.42, 0.18, 0.14, 0.12, white),
        place(0.0, 0.67, 0.48, 0.08, 0.06, 0.05, black),
    ]
    return boxes


def build_drone_voxels(x: float, y: float, z: float, rotor_phase: float) -> list[VoxelBox]:
    """Собирает 3D-воксельную модель FPV-дрона с пропеллерами и зарядом."""
    frame = (48, 54, 60)
    rotor = (195, 210, 225)
    red = (220, 38, 38)
    lens = (56, 189, 248)
    yaw = rotor_phase * 0.25

    return [
        # Тень на земле
        VoxelBox(x, 0.03, z, 0.65, 0.02, 0.65, (20, 25, 22)),
        # Рама + камера
        VoxelBox(x, y, z, 0.55, 0.10, 0.55, frame, yaw=yaw),
        VoxelBox(x, y + 0.08, z, 0.24, 0.14, 0.28, (35, 40, 45), yaw=yaw),
        VoxelBox(x, y + 0.09, z + 0.14, 0.12, 0.10, 0.06, lens, yaw=yaw),
        # Пропеллеры
        VoxelBox(x - 0.28, y + 0.10, z - 0.28, 0.34, 0.03, 0.08, rotor, yaw=rotor_phase),
        VoxelBox(x + 0.28, y + 0.10, z - 0.28, 0.34, 0.03, 0.08, rotor, yaw=-rotor_phase),
        VoxelBox(x - 0.28, y + 0.10, z + 0.28, 0.34, 0.03, 0.08, rotor, yaw=-rotor_phase),
        VoxelBox(x + 0.28, y + 0.10, z + 0.28, 0.34, 0.03, 0.08, rotor, yaw=rotor_phase),
        # Боевой заряд снизу
        VoxelBox(x, y - 0.14, z, 0.22, 0.18, 0.30, red, yaw=yaw),
    ]
