import random
import unittest

from game.grid import MineGrid


class TestMineGrid(unittest.TestCase):
    def test_generate_respects_start_pos_and_counts(self) -> None:
        grid = MineGrid(10, 10)
        rng = random.Random(42)
        grid.generate(num_mines=15, num_bones=3, start_pos=(5, 5), rng=rng)

        self.assertFalse(grid.get(5, 5).has_mine)
        self.assertTrue(grid.get(5, 5).revealed)
        self.assertEqual(grid.total_mines, 15)
        self.assertEqual(grid.remaining_mines, 15)

        bones = sum(1 for row in grid.cells for c in row if c.has_bone)
        self.assertEqual(bones, 3)

    def test_dynamic_neighbor_count_updates_after_explosion(self) -> None:
        grid = MineGrid(5, 5)
        grid.get(1, 1).has_mine = True
        grid.get(1, 2).has_mine = True

        self.assertEqual(grid.active_mines_adjacent(2, 2), 2)

        grid.get(1, 1).mine_exploded = True
        self.assertEqual(grid.active_mines_adjacent(2, 2), 1)
        self.assertEqual(grid.remaining_mines, 1)


if __name__ == "__main__":
    unittest.main()
