from pathlib import Path
import sys
from PIL import Image, ImageDraw, ImageEnhance, ImageSequence, ImageTk


def _resource_path(rel_path: str) -> Path:
    base = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent))
    return base / rel_path


def _load_patron_png() -> Image.Image:
    png_path = _resource_path("assets/patron.png")
    if png_path.exists():
        return Image.open(png_path).convert("RGBA")
    # Резервная заглушка, если файл не найден
    img = Image.new("RGBA", (64, 64), (250, 248, 240, 255))
    return img


def _make_soot_variant(img: Image.Image) -> Image.Image:
    darkened = ImageEnhance.Brightness(img).enhance(0.55)
    return darkened


def _scale_smooth(img: Image.Image, target_px: int) -> ImageTk.PhotoImage:
    resized = img.resize((target_px, target_px), Image.Resampling.LANCZOS)
    return ImageTk.PhotoImage(resized)


def load_patron_hero(size: int = 230) -> ImageTk.PhotoImage:
    """Большая картинка Пса Патрона для главного меню."""
    return _scale_smooth(_load_patron_png(), size)


def _draw_drone_hd() -> Image.Image:
    s = 64
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # Полупрозрачные круги вращающихся пропеллеров
    rotor_fill = (200, 215, 230, 120)
    rotor_rim = (230, 240, 250, 220)
    for cx, cy in ((14, 14), (50, 14), (14, 46), (50, 46)):
        d.ellipse([cx - 11, cy - 11, cx + 11, cy + 11], fill=rotor_fill, outline=rotor_rim, width=2)
        d.ellipse([cx - 3, cy - 3, cx + 3, cy + 3], fill=(40, 45, 50, 255))

    # Карбоновая Х-рама
    d.line([14, 14, 50, 46], fill=(45, 50, 56, 255), width=5)
    d.line([50, 14, 14, 46], fill=(45, 50, 56, 255), width=5)

    # Корпус и FPV-камера
    d.rounded_rectangle([22, 20, 42, 38], radius=5, fill=(35, 40, 46, 255), outline=(110, 120, 130, 255), width=2)
    d.ellipse([27, 23, 37, 33], fill=(56, 189, 248, 255), outline=(224, 242, 254, 255), width=2)

    # Боевой заряд снизу
    d.rounded_rectangle([21, 38, 43, 56], radius=4, fill=(185, 28, 28, 255), outline=(252, 165, 165, 255), width=2)
    d.rectangle([28, 43, 36, 51], fill=(250, 204, 21, 255))
    return img


def _draw_mine_hd(primed: bool = False) -> Image.Image:
    s = 64
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    body = (185, 35, 35, 255) if primed else (62, 68, 64, 255)
    rim = (253, 224, 71, 255) if primed else (115, 125, 118, 255)
    core = (254, 240, 138, 255) if primed else (220, 38, 38, 255)

    d.ellipse([8, 12, 56, 56], fill=body, outline=rim, width=3)
    d.ellipse([16, 20, 48, 48], fill=(45, 50, 48, 255) if not primed else (220, 38, 38, 255), outline=rim, width=2)
    d.rounded_rectangle([24, 6, 40, 16], radius=3, fill=rim)
    d.ellipse([26, 28, 38, 40], fill=core)
    return img


def _draw_flag_hd() -> Image.Image:
    s = 64
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.line([20, 10, 20, 54], fill=(240, 240, 240, 255), width=4)
    d.rounded_rectangle([12, 50, 32, 56], radius=2, fill=(200, 200, 200, 255))
    d.polygon([(22, 10), (54, 22), (22, 34)], fill=(239, 68, 68, 255), outline=(127, 29, 29, 255))
    return img


def _draw_bone_hd() -> Image.Image:
    s = 64
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    bone = (254, 249, 231, 255)
    outline = (161, 98, 7, 255)
    d.rounded_rectangle([16, 26, 48, 38], radius=4, fill=bone, outline=outline, width=2)
    for cx, cy in ((14, 24), (14, 40), (50, 24), (50, 40)):
        d.ellipse([cx - 7, cy - 7, cx + 7, cy + 7], fill=bone, outline=outline, width=2)
    d.rectangle([18, 28, 46, 36], fill=bone)
    return img


def _draw_vest_hd(full: bool = True) -> Image.Image:
    s = 48
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    fill = (77, 124, 65, 255) if full else (55, 60, 58, 255)
    trim = (163, 230, 53, 255) if full else (95, 102, 98, 255)
    d.rounded_rectangle([10, 6, 17, 16], radius=2, fill=fill, outline=trim, width=2)
    d.rounded_rectangle([31, 6, 38, 16], radius=2, fill=fill, outline=trim, width=2)
    d.rounded_rectangle([8, 14, 40, 42], radius=5, fill=fill, outline=trim, width=2)
    if full:
        d.rectangle([19, 22, 29, 27], fill=(59, 130, 246, 255))
        d.rectangle([19, 27, 29, 32], fill=(250, 204, 21, 255))
    return img


class SpriteBank:
    """Хранилище HD-спрайтов и PNG Пса Патрона."""

    def __init__(self, tile_size: int) -> None:
        self.tile_size = tile_size
        patron_right = _load_patron_png()
        patron_left = patron_right.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        patron_soot_r = _make_soot_variant(patron_right)
        patron_soot_l = _make_soot_variant(patron_left)

        sprite_px = max(36, tile_size - 2)
        small_px = max(24, int(tile_size * 0.70))

        self.patron_right = _scale_smooth(patron_right, sprite_px)
        self.patron_left = _scale_smooth(patron_left, sprite_px)
        self.patron_soot_right = _scale_smooth(patron_soot_r, sprite_px)
        self.patron_soot_left = _scale_smooth(patron_soot_l, sprite_px)
        self.drone = _scale_smooth(_draw_drone_hd(), sprite_px)
        self.mine = _scale_smooth(_draw_mine_hd(primed=False), small_px)
        self.mine_primed = _scale_smooth(_draw_mine_hd(primed=True), small_px)
        self.flag = _scale_smooth(_draw_flag_hd(), small_px)
        self.bone = _scale_smooth(_draw_bone_hd(), small_px)
        self.vest_full = _scale_smooth(_draw_vest_hd(full=True), 28)
        self.vest_empty = _scale_smooth(_draw_vest_hd(full=False), 28)
        self.boom_frames: list[ImageTk.PhotoImage] = self._load_boom_frames()

    def _load_boom_frames(self) -> list[ImageTk.PhotoImage]:
        gif_path = _resource_path("assets/boom.gif")
        if not gif_path.exists():
            return []
        frames: list[ImageTk.PhotoImage] = []
        with Image.open(gif_path) as im:
            for frame in ImageSequence.Iterator(im):
                frames.append(ImageTk.PhotoImage(frame.convert("RGBA")))
        return frames
