import ctypes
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


def _to_wav_bytes(samples: np.ndarray, peak_scale: float = 0.96, drive: float = 1.8) -> bytes:
    saturated = np.tanh(samples * drive)
    peak = np.max(np.abs(saturated))
    if peak > 0:
        saturated = saturated / peak * peak_scale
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
    n = int(SAMPLE_RATE * duration)
    t = np.linspace(0.0, duration, n, endpoint=False)
    base_hz = 130.0
    lfo = 1.0 + 0.08 * np.sin(2.0 * np.pi * 10.0 * t)
    phase = 2.0 * np.pi * base_hz * t + 1.8 * np.sin(2.0 * np.pi * 10.0 * t)
    buzz = (
        0.45 * np.sin(phase)
        + 0.40 * np.sin(phase * 2.0)
        + 0.30 * np.sin(phase * 3.0)
        + 0.20 * np.sin(phase * 5.0)
    ) * lfo
    return _to_wav_bytes(buzz * 0.55, peak_scale=0.60, drive=1.3)


def _synth_battle_ambience(duration: float = 5.0) -> bytes:
    """Фоновый эмбиент боя: далёкая канонада, приглушённые очереди и гул."""
    n = int(SAMPLE_RATE * duration)
    rng = np.random.default_rng(101)

    # Далёкий низкий гул (сглаженный шум)
    base_noise = rng.uniform(-1.0, 1.0, n)
    kernel = np.ones(45) / 45.0
    mix = np.convolve(base_noise, kernel, mode="same") * 0.35

    # Далёкие артиллерийские удары
    for start_sec in (0.4, 2.1, 3.8):
        idx = int(start_sec * SAMPLE_RATE)
        blen = int(0.65 * SAMPLE_RATE)
        if idx + blen < n:
            bt = np.linspace(0.0, 0.65, blen, endpoint=False)
            thud = np.sin(2.0 * np.pi * 48.0 * np.exp(-bt * 4.0) * bt) * np.exp(-bt * 4.5)
            rumble = np.convolve(rng.uniform(-1.0, 1.0, blen), np.ones(25) / 25.0, mode="same") * np.exp(-bt * 4.0)
            mix[idx : idx + blen] += (thud * 0.6 + rumble * 0.5)

    # Короткие далёкие автоматные очереди
    for burst_start in (1.15, 2.95, 4.35):
        for shot in range(4):
            s_idx = int((burst_start + shot * 0.085) * SAMPLE_RATE)
            slen = int(0.045 * SAMPLE_RATE)
            if s_idx + slen < n:
                st = np.linspace(0.0, 0.045, slen, endpoint=False)
                pop = np.convolve(rng.uniform(-1.0, 1.0, slen), np.ones(6) / 6.0, mode="same") * np.exp(-st * 55.0)
                mix[s_idx : s_idx + slen] += pop * 0.55

    # Плавный фейд на границах для аккуратного повтора
    fade = int(0.05 * SAMPLE_RATE)
    mix[:fade] *= np.linspace(0.0, 1.0, fade)
    mix[-fade:] *= np.linspace(1.0, 0.0, fade)
    return _to_wav_bytes(mix, peak_scale=0.32, drive=1.2)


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


class _MciChannel:
    """Отдельный звуковой канал через Win32 winmm (не мешает winsound)."""

    def __init__(self, alias: str, wav_path: str) -> None:
        self.alias = alias
        self.wav_path = wav_path
        self.opened = False
        try:
            self._mci = ctypes.windll.winmm.mciSendStringW
            self._buf = ctypes.create_unicode_buffer(256)
        except AttributeError:
            self._mci = None
            self._buf = None

    def _send(self, cmd: str) -> int:
        if self._mci is None:
            return -1
        return int(self._mci(cmd, self._buf, 255, 0))

    def play_from_start(self) -> None:
        if self._mci is None:
            return
        if not self.opened:
            if self._send(f'open "{self.wav_path}" type waveaudio alias {self.alias}') == 0:
                self.opened = True
        if self.opened:
            self._send(f"seek {self.alias} to start")
            self._send(f"play {self.alias}")

    def stop(self) -> None:
        if self.opened:
            self._send(f"stop {self.alias}")

    def close(self) -> None:
        if self.opened:
            self._send(f"close {self.alias}")
            self.opened = False


class SoundBank:
    """Многоканальный звук: фон боя (MCI), гул FPV-дронов (MCI), взрывы и лай (winsound)."""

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
            "radar": _synth_bark(480.0, 0.11, double=True),
            "combo": _synth_chime([587.3, 783.99, 1046.5], 0.08),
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

        drone_path = self._sfx_dir / "drone_loop.wav"
        drone_path.write_bytes(_synth_drone_loop(0.80))
        battle_path = self._sfx_dir / "battle_ambience.wav"
        battle_path.write_bytes(_synth_battle_ambience(5.0))

        self._drone_ch = _MciChannel("patron_drone_ch", str(drone_path))
        self._battle_ch = _MciChannel("patron_battle_ch", str(battle_path))

    def toggle_mute(self) -> bool:
        self.muted = not self.muted
        if self.muted:
            self.stop_all()
        return self.muted

    def tick_battle_ambience(self) -> None:
        if not self.muted:
            self._battle_ch.play_from_start()

    def tick_drone_loop(self) -> None:
        if not self.muted and self.drone_loop_playing:
            self._drone_ch.play_from_start()

    def start_drone_loop(self) -> None:
        if self.muted or self.drone_loop_playing:
            return
        self.drone_loop_playing = True
        self._drone_ch.play_from_start()

    def stop_drone_loop(self) -> None:
        self.drone_loop_playing = False
        self._drone_ch.stop()

    def stop_all(self) -> None:
        self.drone_loop_playing = False
        self._drone_ch.stop()
        self._battle_ch.stop()
        if winsound is not None:
            try:
                winsound.PlaySound(None, 0)
            except RuntimeError:
                pass

    def close(self) -> None:
        self.stop_all()
        self._drone_ch.close()
        self._battle_ch.close()

    def play_bark(self) -> int:
        if self.muted or winsound is None:
            return 0
        try:
            winsound.PlaySound(
                self.rng.choice(self.bark_paths),
                winsound.SND_FILENAME | winsound.SND_ASYNC,
            )
            return 280
        except RuntimeError:
            return 0

    def play_event(self, kind: str) -> int:
        if self.muted or winsound is None:
            return 0
        if kind == "step":
            if self.rng.random() < 0.40:
                return self.play_bark()
            return 0

        path = self.sound_paths.get(kind)
        if not path:
            return 0
        try:
            winsound.PlaySound(path, winsound.SND_FILENAME | winsound.SND_ASYNC)
        except RuntimeError:
            return 0
        return 0
