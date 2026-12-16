from game.audio import SoundBank
from game.ui3d import Patron3DApp


def main() -> None:
    audio = SoundBank()
    app = Patron3DApp(audio=audio)
    app.run()


if __name__ == "__main__":
    main()
