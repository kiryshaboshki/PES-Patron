import io
import random
import wave
import numpy as np

try:
    import winsound
except ImportError:
    winsound = None  # type: ignore[assignment]

SAMPLE_RATE = 22050


def _to_wav_bytes(samples: np.ndarray) -> bytes:
    # Мягкий лимитер (tanh) + нормализация почти под максимум для громкого плотного звука
    saturated = np.tanh(samples * 1.8)
    peak = np.max(np.abs(saturated))
    if peak > 0:
        saturated = saturated / peak * 0.96
    pcm = (np.clip(saturated, -1.0, 1.0) * 32767).astype(np.int16)

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(pcm.tobytes())
    return buf.getvalue()


def _synth_massive_explosion(duration: float = 0.75, pitch_mult: float = 1.0, seed: int = 7) -> bytes:
    n = int(SAMPLE_RATE * duration)
    t = np.linspace(0.0, duration, n, endpoint=False)
    rng = np.random.default_rng(seed)

    # 1. Мощный саб-бас удар (160 Гц -> 26 Гц)
    freq = (160.0 * pitch_mult) * np.exp(-t * 7.5) + 26.0
    phase = 2.0 * np.pi * np.cumsum(freq) / SAMPLE_RATE
    sub = np.sin(phase) * np.exp(-t * 3.8) * 1.4

    # 2. Резкий стартовый щелчок (ударная волна)
    snap = rng.uniform(-1.0, 1.0, n) * np.exp(-t * 45.0) * 1.6

    # 3. Густой рокот и осколки (сглаженный шум)
    noise = rng.uniform(-1.0, 1.0, n)
    kernel = np.ones(9) / 9.0
    rumble = np.convolve(noise, kernel, mode="same") * np.exp(-t * 3.2) * 1.3

    mix = sub + snap + rumble
    return _to_wav_bytes(mix)


def _synth_bark(base_freq: float = 340.0, duration: float = 0.13, double: bool = False) -> bytes:
    def single_woof(f0: float, dur: float) -> np.ndarray:
        n = int(SAMPLE_RATE * dur)
        t = np.linspace(0.0, dur, n, endpoint=False)
        # Быстрый подъём и спад тона — характерный «гав!»
        pitch_env = f0 * (1.0 + 0.65 * np.sin(np.pi * (t / dur) ** 0.7)) * np.exp(-t * 2.5)
        phase = 2.0 * np.pi * np.cumsum(pitch_env) / SAMPLE_RATE
        # Пилообразная волна + формантный призвук
        wave_form = (2.0 * ((phase / (2.0 * np.pi)) % 1.0) - 1.0) * 0.7
        wave_form += 0.45 * np.sin(phase * 2.1)
        rng = np.random.default_rng(11)
        breath = rng.uniform(-0.25, 0.25, n) * np.exp(-t * 14.0)
        amp_env = np.sin(np.pi * (t / dur)) ** 0.55
        return (wave_form + breath) * amp_env * 0.9

    if not double:
        return _to_wav_bytes(single_woof(base_freq, duration))

    gap = np.zeros(int(SAMPLE_RATE * 0.055))
    w1 = single_woof(base_freq, duration * 0.85)
    w2 = single_woof(base_freq * 1.15, duration)
    return _to_wav_bytes(np.concatenate([w1, gap, w2]))


def _synth_drone_buzz(duration: float = 0.24) -> bytes:
    n = int(SAMPLE_RATE * duration)
    t = np.linspace(0.0, duration, n, endpoint=False)
    # Жужжание пропеллеров FPV-дрона с модуляцией оборотов
    flutter = 1.0 + 0.12 * np.sin(2.0 * np.pi * 26.0 * t)
    f = 135.0 * flutter + 35.0 * (t / duration)
    phase = 2.0 * np.pi * np.cumsum(f) / SAMPLE_RATE
    buzz = (
        0.5 * np.sin(phase)
        + 0.4 * np.sin(phase * 2.0)
        + 0.35 * np.sin(phase * 3.0)
        + 0.25 * np.sin(phase * 5.0)
    )
    env = np.sin(np.pi * t / duration) ** 0.4
    return _to_wav_bytes(buzz * env * 0.75)


def _synth_mine_beep(duration: float = 0.16) -> bytes:
    n = int(SAMPLE_RATE * duration)
    t = np.linspace(0.0, duration, n, endpoint=False)
    # Двойной писк взведения мины
    beep1 = np.sin(2.0 * np.pi * 1950.0 * t) * ((t < 0.055).astype(float))
    beep2 = np.sin(2.0 * np.pi * 2350.0 * t) * (((t >= 0.085) & (t < 0.145)).astype(float))
    return _to_wav_bytes((beep1 + beep2) * 0.7)


def _synth_chime(freqs: list[float], step_dur: float = 0.09) -> bytes:
    parts = []
    for f in freqs:
        n = int(SAMPLE_RATE * step_dur)
        t = np.linspace(0.0, step_dur, n, endpoint=False)
        sig = np.sin(2.0 * np.pi * f * t) * np.exp(-t * 8.0)
        parts.append(sig * 0.8)
    return _to_wav_bytes(np.concatenate(parts))


class SoundBank:
    """Громкие взрывы, гавканье Патрона, писк мин и жужжание FPV-дронов."""

    def __init__(self) -> None:
        self.muted = False
        self.rng = random.Random()
        self.barks = [
            _synth_bark(330.0, 0.12, double=False),
            _synth_bark(410.0, 0.11, double=False),
            _synth_bark(290.0, 0.15, double=False),
            _synth_bark(360.0, 0.11, double=True),
        ]
        self.sounds: dict[str, bytes] = {
            "explosion": _synth_massive_explosion(0.80, pitch_mult=1.0, seed=7),
            "chain_explosion": _synth_massive_explosion(0.90, pitch_mult=1.18, seed=19),
            "drone_hit": _synth_massive_explosion(0.95, pitch_mult=0.85, seed=31),
            "drone_mine": _synth_massive_explosion(0.85, pitch_mult=1.25, seed=42),
            "drone_blast": _synth_massive_explosion(0.75, pitch_mult=1.35, seed=53),
            "drone_buzz": _synth_drone_buzz(0.24),
            "mine_beep": _synth_mine_beep(0.16),
            "heal": _synth_chime([523.25, 659.25, 783.99], 0.08),
            "bone": _synth_bark(450.0, 0.10, double=True),
            "win": _synth_chime([523.25, 659.25, 783.99, 1046.5], 0.11),
            "lose": _synth_chime([330.0, 261.6, 196.0, 130.8], 0.13),
        }

    def toggle_mute(self) -> bool:
        self.muted = not self.muted
        return self.muted

    def play_bark(self) -> None:
        if self.muted or winsound is None:
            return
        try:
            winsound.PlaySound(
                self.rng.choice(self.barks),
                winsound.SND_MEMORY | winsound.SND_ASYNC,
            )
        except RuntimeError:
            pass

    def play_event(self, kind: str) -> None:
        if self.muted or winsound is None:
            return
        if kind == "step":
            # На шагах Патрон периодически гавкает!
            if self.rng.random() < 0.38:
                self.play_bark()
            return
        data = self.sounds.get(kind)
        if data is None:
            return
        try:
            winsound.PlaySound(data, winsound.SND_MEMORY | winsound.SND_ASYNC)
        except RuntimeError:
            pass
