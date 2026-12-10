from PIL import Image, ImageDraw, ImageTk


def _make_pixel_image(size: int = 16) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    return img, ImageDraw.Draw(img)


def _scale(img: Image.Image, target_px: int) -> ImageTk.PhotoImage:
    resized = img.resize((target_px, target_px), Image.Resampling.NEAREST)
    return ImageTk.PhotoImage(resized)


def _draw_patron_base(soot: bool = False) -> Image.Image:
    """16x16 пиксель-арт Пса Патрона в тактической разгрузке."""
    img, d = _make_pixel_image(16)
    white = (225, 220, 210, 255) if soot else (250, 248, 242, 255)
    ginger = (120, 75, 45, 255) if soot else (196, 114, 48, 255)
    dark_ginger = (90, 55, 32, 255) if soot else (150, 82, 32, 255)
    vest = (62, 78, 52, 255)
    vest_trim = (88, 108, 72, 255)
    black = (25, 25, 28, 255)
    blue = (45, 115, 210, 255)
    yellow = (240, 205, 50, 255)

    # Хвостик (слева)
    d.rectangle([1, 7, 2, 9], fill=white)
    d.point((1, 7), fill=ginger)

    # Тело + лапки
    d.rectangle([3, 8, 10, 12], fill=white)
    d.rectangle([4, 12, 5, 14], fill=white)  # задняя лапа
    d.rectangle([9, 12, 10, 14], fill=white)  # передняя лапа

    # Тактический жилет (хаки) + шеврон
    d.rectangle([4, 8, 9, 11], fill=vest)
    d.line([4, 8, 9, 8], fill=vest_trim)
    d.point((6, 9), fill=blue)
    d.point((6, 10), fill=yellow)

    # Голова джек-рассела
    d.rectangle([8, 3, 13, 8], fill=white)
    # Рыжие пятна на голове и ухо
    d.rectangle([8, 3, 11, 5], fill=ginger)
    d.rectangle([7, 4, 8, 6], fill=dark_ginger)  # ухо
    # Мордочка, глаз и нос
    d.rectangle([13, 5, 14, 7], fill=white)
    d.point((14, 5), fill=black)  # нос
    d.point((11, 5), fill=black)  # глаз

    if soot:
        # Закопчённые пятна после взрыва
        d.point((5, 10), fill=black)
        d.point((10, 4), fill=black)

    return img


def _draw_drone() -> Image.Image:
    """16x16 пиксель-арт FPV-дрона с зарядом."""
    img, d = _make_pixel_image(16)
    frame = (55, 60, 66, 255)
    rotor = (180, 190, 200, 255)
    red = (225, 45, 45, 255)
    orange = (245, 150, 40, 255)
    lens = (70, 200, 240, 255)

    # Пропеллеры по углам
    d.line([1, 3, 5, 3], fill=rotor)
    d.line([10, 3, 14, 3], fill=rotor)
    d.line([1, 11, 5, 11], fill=rotor)
    d.line([10, 11, 14, 11], fill=rotor)

    # Лучи рамы
    d.line([3, 4, 12, 10], fill=frame)
    d.line([12, 4, 3, 10], fill=frame)

    # Корпус и камера
    d.rectangle([6, 5, 9, 9], fill=frame)
    d.rectangle([7, 6, 8, 7], fill=lens)

    # Подвесной заряд взрывчатки
    d.rectangle([6, 10, 9, 13], fill=red)
    d.point((7, 11), fill=orange)
    return img


def _draw_mine(primed: bool = False) -> Image.Image:
    img, d = _make_pixel_image(16)
    body = (205, 45, 40, 255) if primed else (65, 70, 72, 255)
    rim = (255, 185, 60, 255) if primed else (105, 110, 112, 255)
    core = (255, 235, 120, 255) if primed else (210, 50, 50, 255)

    d.ellipse([3, 4, 12, 13], fill=body, outline=rim)
    d.rectangle([6, 2, 9, 4], fill=rim)
    d.rectangle([6, 7, 9, 10], fill=core)
    return img


def _draw_flag() -> Image.Image:
    img, d = _make_pixel_image(16)
    pole = (230, 230, 230, 255)
    red = (230, 60, 55, 255)
    d.line([5, 2, 5, 13], fill=pole)
    d.rectangle([4, 13, 8, 14], fill=pole)
    d.polygon([(6, 2), (13, 5), (6, 8)], fill=red)
    return img


def _draw_bone() -> Image.Image:
    img, d = _make_pixel_image(16)
    bone = (245, 240, 225, 255)
    shade = (210, 200, 180, 255)
    d.rectangle([4, 7, 11, 9], fill=bone)
    d.ellipse([2, 5, 5, 8], fill=bone)
    d.ellipse([2, 8, 5, 11], fill=shade)
    d.ellipse([10, 5, 13, 8], fill=bone)
    d.ellipse([10, 8, 13, 11], fill=shade)
    return img


def _draw_vest(full: bool = True) -> Image.Image:
    img, d = _make_pixel_image(16)
    fill = (82, 130, 72, 255) if full else (60, 64, 62, 255)
    trim = (145, 210, 125, 255) if full else (90, 95, 92, 255)
    d.rectangle([3, 2, 5, 5], fill=fill)
    d.rectangle([10, 2, 12, 5], fill=fill)
    d.rectangle([3, 5, 12, 13], fill=fill, outline=trim)
    if full:
        d.rectangle([6, 7, 9, 10], fill=(240, 205, 50, 255))
    return img


class SpriteBank:
    """Хранилище сгенерированных спрайтов (держит ссылки на PhotoImage для Tkinter)."""

    def __init__(self, tile_size: int) -> None:
        self.tile_size = tile_size
        patron_right = _draw_patron_base(soot=False)
        patron_left = patron_right.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        patron_soot_r = _draw_patron_base(soot=True)
        patron_soot_l = patron_soot_r.transpose(Image.Transpose.FLIP_LEFT_RIGHT)

        sprite_px = max(24, tile_size - 6)
        small_px = max(18, int(tile_size * 0.65))

        self.patron_right = _scale(patron_right, sprite_px)
        self.patron_left = _scale(patron_left, sprite_px)
        self.patron_soot_right = _scale(patron_soot_r, sprite_px)
        self.patron_soot_left = _scale(patron_soot_l, sprite_px)
        self.drone = _scale(_draw_drone(), sprite_px)
        self.mine = _scale(_draw_mine(primed=False), small_px)
        self.mine_primed = _scale(_draw_mine(primed=True), small_px)
        self.flag = _scale(_draw_flag(), small_px)
        self.bone = _scale(_draw_bone(), small_px)
        self.vest_full = _scale(_draw_vest(full=True), 26)
        self.vest_empty = _scale(_draw_vest(full=False), 26)
