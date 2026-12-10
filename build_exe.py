"""Сборка автономного .exe через PyInstaller."""
import subprocess
import sys


def main() -> int:
    cmd = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--onefile",
        "--windowed",
        "--add-data",
        "assets;assets",
        "--name",
        "PatronMinesweeper",
        "main.py",
    ]
    print("Running:", " ".join(cmd))
    return subprocess.call(cmd)


if __name__ == "__main__":
    raise SystemExit(main())
