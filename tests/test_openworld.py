import unittest

from game.config import MAX_HP
from game.openworld import Drone3D, OpenWorldEngine


class TestOpenWorldEngine(unittest.TestCase):
    def test_open_world_generates_chunks_and_safe_origin(self) -> None:
        eng = OpenWorldEngine(seed=123)
        origin = eng.get_tile(0, 0)
        self.assertFalse(origin.has_mine)
        self.assertTrue(origin.revealed)
        self.assertGreater(len(eng.tiles), 100)

    def test_mine_explosion_and_chain_reaction(self) -> None:
        eng = OpenWorldEngine(seed=42)
        t1 = eng.get_tile(1, 0)
        t1.prop = ""
        t1.has_mine = True
        t1.mine_exploded = False

        t2 = eng.get_tile(2, 0)
        t2.prop = ""
        t2.has_mine = True
        t2.mine_exploded = False

        eng._enter_tile(1, 0)
        self.assertTrue(t1.mine_exploded)
        self.assertEqual(eng.hp, MAX_HP - 1)
        self.assertGreater(t2.primed_timer, 0.0)

        # Advance 1.25s -> t2 detonates via chain reaction
        eng.update(0.05, 0, 0, 0)
        for _ in range(25):
            eng.update(0.05, 0, 0, 0)
        self.assertTrue(t2.mine_exploded)

    def test_drone_lured_onto_mine_defuses_without_damage(self) -> None:
        eng = OpenWorldEngine(seed=7)
        eng.px, eng.pz = 0.0, 0.0
        mt = eng.get_tile(2, 0)
        mt.prop = ""
        mt.has_mine = True
        mt.mine_exploded = False
        eng.drones.append(Drone3D(2.2, 1.5, 0.0, speed=3.0))

        eng.update(0.1, 0, 0, 0)
        self.assertTrue(mt.mine_exploded)
        self.assertEqual(len(eng.drones), 0)
        self.assertEqual(eng.hp, MAX_HP)


if __name__ == "__main__":
    unittest.main()
