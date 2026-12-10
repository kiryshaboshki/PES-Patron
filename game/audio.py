import io
import math
import random
import struct
import wave

try:
    import winsound
except ImportError:
    winsound = None  # type: ignore[assignment]


def _make_wav(samples: list[float], sample_rate: int = 22050) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        frames = bytearray()
        for s in samples:
            clamped = max(-1.0, min(1.0, s))
            frames.extend(struct.pack("<h", int(clamped * 32767)))
        wf.writeframes(bytes(frames))
    return buf.getvalue()


def _synth_tone(freq_start: float, freq_end: float, duration: float, volume: float = 0.35) -> bytes:
    sr = 22050
    n = int(sr * duration)
    samples: list[float] = []
    phase = 0.0
    for i in range(n):
        t = i / max(1, n - 1)
        freq = freq_start + (freq_end - freq_start) * t
        phase += 2.0 * math.pi * freq / sr
        env = 1.0 - t
        val = (1.0 if math.sin(phase) >= 0 else -1.0) * env * volume
        samples.append(val)
    return _make_wav(samples, sr)


def _synth_explosion(duration: float = 0.28, volume: float = 0.5) -> bytes:
    sr = 22050
    n = int(sr * duration)
    rng = random.Random(7)
    samples: list[float] = []
    low = 0.0
    for i in range(n):
        t = i / max(1, n - 1)
        noise = rng.uniform(-1.0, 1.0)
        low = 0.85 * low + 0.15 * noise
        env = (1.0 - t) ** 1.6
        samples.append(low * env * volume)
    return _make_wav(samples, sr)


class SoundBank:
    """Процедурные ретро-звуки через winsound (без внешних аудиофайлов)."""

    def __init__(self) -> None:
        self.muted = False
        self.sounds: dict[str, bytes] = {
            "step": _synth_tone(240, 320, 0.05, 0.14),
            "explosion": _synth_explosion(0.30, 0.50),
            "chain_explosion": _synth_explosion(0.36, 0.55),
            "drone_hit": _synth_explosion(0.42, 0.60),
            "drone_mine": _synth_tone(520, 180, 0.20, 0.32),
            "drone_blast": _synth_tone(480, 220, 0.18, 0.28),
            "heal": _synth_tone(440, 880, 0.18, 0.28),
            "bone": _synth_tone(520, 980, 0.16, 0.28),
            "win": _synth_tone(440, 1046, 0.45, 0.32),
            "lose": _synth_tone(320, 90, 0.50, 0.35),
        }

    def toggle_mute(self) -> bool:
        self.muted = not self.muted
        return self.muted

    def play_event(self, kind: str) -> None:
        if self.muted or winsound is None:
            return
        data = self.sounds.get(kind)
        if data is None:
            return
        try:
            winsound.PlaySound(data, winsound.SND_MEMORY | winsound.SND_ASYNC)
        except RuntimeError:
            pass
