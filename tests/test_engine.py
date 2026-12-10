import unittest

from game.config import MAX_HP, SAFE_TILES_FOR_HEAL
from game.engine import GameEngine


class TestGameEnginePlayer(unittest.TestCase):
    def test_stepping_on_mine_destroys_mine_and_damages_patron(self) -> None:
        engine = GameEngine(difficulty_key="easy", seed=1)
        # Clear all mines and place one deterministically next to Patron
        for row in engine.grid.cells:
            for cell in row:
                cell.has_mine = False
                cell.has_bone = False
        pr, pc = engine.patron_pos
        engine.grid.get(pr, pc + 1).has_mine = True
        engine.grid.get(pr + 1, pc).has_mine = True  # second mine so game doesn't end immediately

        moved = engine.step(0, 1)
        self.assertTrue(moved)
        self.assertEqual(engine.hp, MAX_HP - 1)
        self.assertTrue(engine.grid.get(pr, pc + 1).mine_exploded)
        self.assertEqual(engine.mines_defused, 1)
        self.assertEqual(engine.status, "playing")

    def test_safe_streak_heals_patron(self) -> None:
        engine = GameEngine(difficulty_key="easy", seed=1)
        for row in engine.grid.cells:
            for cell in row:
                cell.has_mine = False
                cell.has_bone = False
        engine.grid.get(0, 0).has_mine = True
        engine.hp = MAX_HP - 1
        engine.patron_pos = (3, 0)

        for _ in range(SAFE_TILES_FOR_HEAL):
            engine.step(0, 1)

        self.assertEqual(engine.hp, MAX_HP)


if __name__ == "__main__":
    unittest.main()
