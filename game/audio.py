import io
from pathlib import Path
import random
import tempfile
import wave
import numpy as np

try:
    import winsound
except ImportError:
    winsound = None  # type: ignore[assignment]

SAMPLE_RATE = 22050


def _to_wav_bytes(samples: np.ndarray) -> bytes:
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

    freq = (160.0 * pitch_mult) * np.exp(-t * 7.5) + 26.0
    phase = 2.0 * np.pi * np.cumsum(freq) / SAMPLE_RATE
    sub = np.sin(phase) * np.exp(-t * 3.8) * 1.4
    snap = rng.uniform(-1.0, 1.0, n) * np.exp(-t * 45.0) * 1.6

    noise = rng.uniform(-1.0, 1.0, n)
    kernel = np.ones(9) / 9.0
    rumble = np.convolve(noise, kernel, mode="same") * np.exp(-t * 3.2) * 1.3

    return _to_wav_bytes(sub + snap + rumble)


def _synth_bark(base_freq: float = 340.0, duration: float = 0.13, double: bool = False) -> bytes:
    def single_woof(f0: float, dur: float) -> np.ndarray:
        n = int(SAMPLE_RATE * dur)
        t = np.linspace(0.0, dur, n, endpoint=False)
        pitch_env = f0 * (1.0 + 0.65 * np.sin(np.pi * (t / dur) ** 0.7)) * np.exp(-t * 2.5)
        phase = 2.0 * np.pi * np.cumsum(pitch_env) / SAMPLE_RATE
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


def _synth_drone_loop(duration: float = 0.80) -> bytes:
    """Бесшовный зацикленный гул пропеллеров FPV-дрона."""
    n = int(SAMPLE_RATE * duration)
    t = np.linspace(0.0, duration, n, endpoint=False)
    # Целое число циклов для бесшовного лупа
    base_hz = 130.0
    lfo = 1.0 + 0.08 * np.sin(2.0 * np.pi * 10.0 * t)
    phase = 2.0 * np.pi * base_hz * t + 1.8 * np.sin(2.0 * np.pi * 10.0 * t)
    buzz = (
        0.45 * np.sin(phase)
        + 0.40 * np.sin(phase * 2.0)
        + 0.30 * np.sin(phase * 3.0)
        + 0.20 * np.sin(phase * 5.0)
    ) * lfo
    return _to_wav_bytes(buzz * 0.55)


def _synth_mine_beep(duration: float = 0.16) -> bytes:
    n = int(SAMPLE_RATE * duration)
    t = np.linspace(0.0, duration, n, endpoint=False)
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
    """Надёжное воспроизведение WAV-файлов через winsound (взрывы, лай, дроны)."""

    def __init__(self) -> None:
        self.muted = False
        self.rng = random.Random()
        self.drone_loop_playing = False

        self._sfx_dir = Path(tempfile.gettempdir()) / "patron_minesweeper_sfx"
        self._sfx_dir.mkdir(parents=True, exist_ok=True)

        self.bark_paths: list[str] = []
        bark_specs = [
            ("bark_1.wav", 330.0, 0.12, False),
            ("bark_2.wav", 410.0, 0.11, False),
            ("bark_3.wav", 290.0, 0.15, False),
            ("bark_4.wav", 360.0, 0.11, True),
        ]
        for fname, f0, dur, dbl in bark_specs:
            p = self._sfx_dir / fname
            p.write_bytes(_synth_bark(f0, dur, double=dbl))
            self.bark_paths.append(str(p))

        raw_map: dict[str, bytes] = {
            "explosion": _synth_massive_explosion(0.80, pitch_mult=1.0, seed=7),
            "chain_explosion": _synth_massive_explosion(0.90, pitch_mult=1.18, seed=19),
            "drone_hit": _synth_massive_explosion(0.95, pitch_mult=0.85, seed=31),
            "drone_mine": _synth_massive_explosion(0.85, pitch_mult=1.25, seed=42),
            "drone_blast": _synth_massive_explosion(0.75, pitch_mult=1.35, seed=53),
            "drone_loop": _synth_drone_loop(0.80),
            "mine_beep": _synth_mine_beep(0.16),
            "heal": _synth_chime([523.25, 659.25, 783.99], 0.08),
            "bone": _synth_bark(450.0, 0.10, double=True),
            "win": _synth_chime([523.25, 659.25, 783.99, 1046.5], 0.11),
            "lose": _synth_chime([330.0, 261.6, 196.0, 130.8], 0.13),
        }

        self.sound_paths: dict[str, str] = {}
        for key, data in raw_map.items():
            p = self._sfx_dir / f"{key}.wav"
            p.write_bytes(data)
            self.sound_paths[key] = str(p)

    def toggle_mute(self) -> bool:
        self.muted = not self.muted
        if self.muted:
            self.stop_all()
        return self.muted

    def stop_all(self) -> None:
        self.drone_loop_playing = False
        if winsound is not None:
            try:
                winsound.PlaySound(None, 0)
            except RuntimeError:
                pass

    def start_drone_loop(self) -> None:
        if self.muted or winsound is None or self.drone_loop_playing:
            return
        path = self.sound_paths.get("drone_loop")
        if not path:
            return
        try:
            winsound.PlaySound(
                path,
                winsound.SND_FILENAME | winsound.SND_ASYNC | winsound.SND_LOOP,
            )
            self.drone_loop_playing = True
        except RuntimeError:
            pass

    def play_bark(self) -> int:
        if self.muted or winsound is None:
            return 0
        self.drone_loop_playing = False
        try:
            winsound.PlaySound(
                self.rng.choice(self.bark_paths),
                winsound.SND_FILENAME | winsound.SND_ASYNC,
            )
            return 280
        except RuntimeError:
            return 0

    def play_event(self, kind: str) -> int:
        """Воспроизводит звук события и возвращает примерную длительность в мс."""
        if self.muted or winsound is None:
            return 0
        if kind == "step":
            if self.rng.random() < 0.40:
                return self.play_bark()
            return 0

        path = self.sound_paths.get(kind)
        if not path:
            return 0
        self.drone_loop_playing = False
        try:
            winsound.PlaySound(path, winsound.SND_FILENAME | winsound.SND_ASYNC)
        except RuntimeError:
            return 0

        if kind in ("explosion", "chain_explosion", "drone_hit", "drone_mine", "drone_blast"):
            return 850
        return 350
