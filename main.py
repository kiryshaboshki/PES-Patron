from game.audio import SoundBank
from game.ui import PatronGameApp


def main() -> None:
    audio = SoundBank()
    app = PatronGameApp(audio=audio)
    app.run()


if __name__ == "__main__":
    main()
