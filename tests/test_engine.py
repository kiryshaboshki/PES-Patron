import unittest

from game.config import DRONE_DAMAGE, MAX_HP, SAFE_TILES_FOR_HEAL
from game.engine import Drone, GameEngine


def _clear_board(engine: GameEngine) -> None:
    for row in engine.grid.cells:
        for cell in row:
            cell.has_mine = False
            cell.mine_exploded = False
            cell.primed = False
            cell.has_bone = False


class TestGameEngine(unittest.TestCase):
    def test_stepping_on_mine_destroys_mine_and_damages_patron(self) -> None:
        engine = GameEngine(difficulty_key="easy", seed=1)
        _clear_board(engine)
        pr, pc = engine.patron_pos
        engine.grid.get(pr, pc + 1).has_mine = True
        engine.grid.get(0, 0).has_mine = True

        self.assertTrue(engine.step(0, 1))
        self.assertEqual(engine.hp, MAX_HP - 1)
        self.assertTrue(engine.grid.get(pr, pc + 1).mine_exploded)
        self.assertEqual(engine.mines_defused, 1)
        self.assertEqual(engine.status, "playing")

    def test_safe_streak_heals_patron(self) -> None:
        engine = GameEngine(difficulty_key="easy", seed=1)
        _clear_board(engine)
        engine.grid.get(0, 0).has_mine = True
        engine.hp = MAX_HP - 1
        engine.patron_pos = (3, 0)

        for _ in range(SAFE_TILES_FOR_HEAL):
            engine.step(0, 1)

        self.assertEqual(engine.hp, MAX_HP)

    def test_chain_reaction_primes_and_detonates_next_turn(self) -> None:
        engine = GameEngine(difficulty_key="easy", seed=1)
        _clear_board(engine)
        engine.patron_pos = (4, 2)
        engine.grid.get(4, 3).has_mine = True
        engine.grid.get(4, 4).has_mine = True
        engine.grid.get(0, 0).has_mine = True  # keep game running

        # Step onto (4, 3) -> primes (4, 4)
        engine.step(0, 1)
        self.assertTrue(engine.grid.get(4, 3).mine_exploded)
        self.assertTrue(engine.grid.get(4, 4).primed)
        self.assertFalse(engine.grid.get(4, 4).mine_exploded)

        # Step back to (4, 2) to dodge blast wave -> (4, 4) detonates at end of turn
        hp_before_dodge = engine.hp
        engine.step(0, -1)
        self.assertTrue(engine.grid.get(4, 4).mine_exploded)
        self.assertEqual(engine.hp, hp_before_dodge)
        self.assertEqual(engine.mines_defused, 2)

    def test_fpv_drone_lured_onto_mine_defuses_for_free(self) -> None:
        engine = GameEngine(difficulty_key="easy", seed=1)
        _clear_board(engine)
        engine.patron_pos = (4, 4)
        engine.grid.get(4, 2).has_mine = True
        engine.grid.get(0, 0).has_mine = True
        engine.drones.append(Drone(4, 1))

        # Patron waits (0, 0); drone moves (4, 1) -> (4, 2) and hits the mine
        engine.step(0, 0)
        self.assertTrue(engine.grid.get(4, 2).mine_exploded)
        self.assertEqual(len(engine.drones), 0)
        self.assertEqual(engine.hp, MAX_HP)
        self.assertEqual(engine.drones_destroyed, 1)

    def test_fpv_drone_hitting_patron_deals_two_damage(self) -> None:
        engine = GameEngine(difficulty_key="easy", seed=1)
        _clear_board(engine)
        engine.patron_pos = (4, 4)
        engine.grid.get(0, 0).has_mine = True
        engine.drones.append(Drone(4, 3))

        engine.step(0, 0)
        self.assertEqual(engine.hp, MAX_HP - DRONE_DAMAGE)
        self.assertEqual(len(engine.drones), 0)

    def test_bark_radar_highlights_nearest_mine_and_pushes_drone(self) -> None:
        engine = GameEngine(difficulty_key="easy", seed=1)
        _clear_board(engine)
        engine.patron_pos = (4, 4)
        engine.grid.get(2, 4).has_mine = True
        engine.grid.get(0, 0).has_mine = True
        engine.drones.append(Drone(4, 2))

        self.assertTrue(engine.use_radar())
        self.assertEqual(engine.radar_target, (2, 4))
        self.assertEqual(engine.drones[0].pos, (4, 1))
        self.assertFalse(engine.use_radar())  # on cooldown

    def test_combo_bonus_on_multiple_mines_in_one_turn(self) -> None:
        engine = GameEngine(difficulty_key="easy", seed=1)
        _clear_board(engine)
        engine.patron_pos = (4, 2)
        engine.grid.get(4, 3).has_mine = True
        engine.grid.get(4, 4).has_mine = True
        engine.grid.get(4, 4).primed = True
        engine.grid.get(0, 0).has_mine = True

        engine.step(0, 1)  # steps on (4,3) AND primed (4,4) detonates -> 2 mines in 1 turn
        self.assertGreaterEqual(engine.max_combo, 2)
        self.assertTrue(any(e.kind == "combo" for e in engine.events))


if __name__ == "__main__":
    unittest.main()
