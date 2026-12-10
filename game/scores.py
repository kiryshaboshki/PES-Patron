from datetime import datetime
import json
from pathlib import Path
from typing import Any


DEFAULT_SCORES_PATH = Path.home() / ".patron_minesweeper_scores.json"


def load_scores(path: Path = DEFAULT_SCORES_PATH) -> dict[str, list[dict[str, Any]]]:
    if not path.exists():
        return {"easy": [], "normal": [], "hard": []}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return {
                k: list(data.get(k, []))[:5]
                for k in ("easy", "normal", "hard")
            }
    except (OSError, ValueError):
        pass
    return {"easy": [], "normal": [], "hard": []}


def record_score(
    difficulty_key: str,
    score: int,
    turns: int,
    mines_defused: int,
    drones_destroyed: int,
    path: Path = DEFAULT_SCORES_PATH,
) -> list[dict[str, Any]]:
    data = load_scores(path)
    entries = data.get(difficulty_key, [])
    entries.append(
        {
            "score": score,
            "turns": turns,
            "mines": mines_defused,
            "drones": drones_destroyed,
            "date": datetime.now().strftime("%d.%m %H:%M"),
        }
    )
    entries.sort(key=lambda x: (-int(x.get("score", 0)), int(x.get("turns", 999))))
    data[difficulty_key] = entries[:5]
    try:
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    except OSError:
        pass
    return data[difficulty_key]
