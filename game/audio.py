import ctypes
import io
from pathlib import Path
import random
import sys
import tempfile
import wave
import numpy as np

try:
    import winsound
except ImportError:
    winsound = None  # type: ignore[assignment]

SAMPLE_RATE = 22050


def _resource_path(rel_path: str) -> Path:
    base = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent))
    return base / rel_path


def _to_wav_bytes(samples: np.ndarray, peak_scale: float = 0.85, drive: float = 1.4) -> bytes:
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
    return _to_wav_bytes(buzz * 0.55, peak_scale=0.55, drive=1.2)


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
    """Отдельный аудио-канал через Win32 winmm (поддерживает MP3 и WAV, микшируется параллельно)."""

    def __init__(self, alias: str, file_path: Path, media_type: str = "mpegvideo", volume: int = 1000) -> None:
        self.alias = alias
        self.file_path = str(file_path)
        self.media_type = media_type
        self.volume = volume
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

    def ensure_open(self) -> bool:
        if self._mci is None or not Path(self.file_path).exists():
            return False
        if not self.opened:
            rc = self._send(f'open "{self.file_path}" type {self.media_type} alias {self.alias}')
            if rc == 0:
                self.opened = True
                if self.media_type == "mpegvideo":
                    self._send(f"setaudio {self.alias} volume to {self.volume}")
        return self.opened

    def set_volume(self, volume: int) -> None:
        self.volume = max(0, min(1000, int(volume)))
        if self.opened and self.media_type == "mpegvideo":
            self._send(f"setaudio {self.alias} volume to {self.volume}")

    def play(self, repeat: bool = False) -> None:
        if not self.ensure_open():
            return
        self._send(f"seek {self.alias} to start")
        if repeat and self.media_type == "mpegvideo":
            rc = self._send(f"play {self.alias} repeat")
            if rc != 0:
                self._send(f"play {self.alias}")
        else:
            self._send(f"play {self.alias}")

    def stop(self) -> None:
        if self.opened:
            self._send(f"stop {self.alias}")

    def close(self) -> None:
        if self.opened:
            self._send(f"close {self.alias}")
            self.opened = False


class SoundBank:
    """Реальные MP3-звуки (лай, взрывы, FPV, комбо, фон боя) + гул дронов."""

    def __init__(self) -> None:
        self.muted = False
        self.rng = random.Random()
        self.drone_loop_playing = False
        self.battle_loop_playing = False

        self.vol_battle = 36
        self.vol_drone = 65
        self.vol_sfx = 95

        self._sfx_dir = Path(tempfile.gettempdir()) / "patron_minesweeper_sfx"
        self._sfx_dir.mkdir(parents=True, exist_ok=True)

        # Реальные MP3-каналы из assets/sfx/
        self._mp3_channels: dict[str, _MciChannel] = {
            "bark": _MciChannel("p_bark", _resource_path("assets/sfx/bark.mp3"), "mpegvideo", volume=self.vol_sfx * 10),
            "lose": _MciChannel("p_lose", _resource_path("assets/sfx/lose_bark.mp3"), "mpegvideo", volume=self.vol_sfx * 10),
            "explosion": _MciChannel("p_expl", _resource_path("assets/sfx/explosion.mp3"), "mpegvideo", volume=self.vol_sfx * 10),
            "fpv_explosion": _MciChannel("p_fpv", _resource_path("assets/sfx/fpv_explosion.mp3"), "mpegvideo", volume=self.vol_sfx * 10),
            "combo_explosion": _MciChannel("p_combo", _resource_path("assets/sfx/combo_explosion.mp3"), "mpegvideo", volume=self.vol_sfx * 10),
        }

        self._battle_ch = _MciChannel(
            "p_battle", _resource_path("assets/sfx/battle_ambience.mp3"), "mpegvideo", volume=self.vol_battle * 10
        )
        self._drone_ch = _MciChannel(
            "p_drone", _resource_path("assets/sfx/fpv_drone.mp3"), "mpegvideo", volume=self.vol_drone * 10
        )

        # Короткие UI-сигналы (писк мины, хил, победа)
        self.wav_paths: dict[str, str] = {}
        for key, data in {
            "mine_beep": _synth_mine_beep(0.16),
            "heal": _synth_chime([523.25, 659.25, 783.99], 0.08),
            "win": _synth_chime([523.25, 659.25, 783.99, 1046.5], 0.11),
        }.items():
            p = self._sfx_dir / f"{key}.wav"
            p.write_bytes(data)
            self.wav_paths[key] = str(p)

    def set_volumes(self, battle: int, drone: int, sfx: int) -> None:
        self.vol_battle = max(0, min(100, int(battle)))
        self.vol_drone = max(0, min(100, int(drone)))
        self.vol_sfx = max(0, min(100, int(sfx)))
        self._battle_ch.set_volume(self.vol_battle * 10)
        self._drone_ch.set_volume(self.vol_drone * 10)
        for ch in self._mp3_channels.values():
            ch.set_volume(self.vol_sfx * 10)

    def toggle_mute(self) -> bool:
        self.muted = not self.muted
        if self.muted:
            self.stop_all()
        return self.muted

    def start_battle_ambience(self) -> None:
        if self.muted or self.battle_loop_playing:
            return
        self.battle_loop_playing = True
        self._battle_ch.play(repeat=True)

    def tick_battle_ambience(self) -> None:
        if not self.muted and not self.battle_loop_playing:
            self.start_battle_ambience()

    def start_drone_loop(self) -> None:
        if self.muted or self.drone_loop_playing:
            return
        self.drone_loop_playing = True
        self._drone_ch.play(repeat=True)

    def tick_drone_loop(self) -> None:
        if not self.muted and not self.drone_loop_playing:
            self.start_drone_loop()

    def stop_drone_loop(self) -> None:
        self.drone_loop_playing = False
        self._drone_ch.stop()

    def stop_all(self) -> None:
        self.drone_loop_playing = False
        self.battle_loop_playing = False
        self._drone_ch.stop()
        self._battle_ch.stop()
        for ch in self._mp3_channels.values():
            ch.stop()
        if winsound is not None:
            try:
                winsound.PlaySound(None, 0)
            except RuntimeError:
                pass

    def close(self) -> None:
        self.stop_all()
        self._drone_ch.close()
        self._battle_ch.close()
        for ch in self._mp3_channels.values():
            ch.close()

    def play_bark(self) -> int:
        if self.muted:
            return 0
        self._mp3_channels["bark"].play(repeat=False)
        return 0

    def play_event(self, kind: str) -> int:
        if self.muted:
            return 0

        if kind == "step":
            if self.rng.random() < 0.35:
                self.play_bark()
            return 0

        if kind in ("bark", "bone", "radar"):
            self._mp3_channels["bark"].play(repeat=False)
            return 0

        if kind == "lose":
            self._mp3_channels["lose"].play(repeat=False)
            return 0

        if kind == "explosion":
            self._mp3_channels["explosion"].play(repeat=False)
            return 0

        if kind in ("drone_hit", "drone_mine", "drone_blast"):
            self._mp3_channels["fpv_explosion"].play(repeat=False)
            return 0

        if kind in ("chain_explosion", "combo"):
            self._mp3_channels["combo_explosion"].play(repeat=False)
            return 0

        path = self.wav_paths.get(kind)
        if path and winsound is not None:
            try:
                winsound.PlaySound(path, winsound.SND_FILENAME | winsound.SND_ASYNC)
            except RuntimeError:
                pass
        return 0
