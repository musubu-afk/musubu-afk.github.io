"""Run from the repository root with python -B -m unittest discover -s tools/nonsan."""
import unittest

from build import diff, normalized_time, point, shape, unique
from inspect_lines import locate


class RefreshTests(unittest.TestCase):
    def test_invalid_inputs(self):
        with self.assertRaises(ValueError):
            unique([{'id': 'x'}, {'id': 'x'}], 'id')
        with self.assertRaises(ValueError):
            normalized_time('09:74')
        with self.assertRaises(ValueError):
            point(36, 127)

    def test_line_breaks_and_stop_direction(self):
        items = [dict(linkSeq=i // 2, vertexSeq=i % 2, coordsX=x, coordsY=36.2)
                 for i, x in enumerate([127.1, 127.2, 127.2, 127.3])]
        line = shape(items)
        self.assertEqual(len(line), 3)
        self.assertIsNone(locate(line[::-1], line))
        self.assertEqual(locate(line, line), [0, 1, 2])
        items[2]['coordsX'] += 0.01
        with self.assertRaises(ValueError):
            shape(items)

    def test_review_instead_of_auto_retirement(self):
        old = dict(routes={'a': {}, 'b': {'hours': [1]}}, stops={'stop': []}, conflicts={})
        new = dict(routes={'b': {'hours': [2]}, 'c': {}}, stops={}, conflicts={'x': {}})
        self.assertEqual(diff(old, new), dict(added=['c'], missingReview=['a'], hours=['b'],
                                              changed=['b'], stops=['stop'], conflictsChanged=True))
        self.assertIn('a', old['routes'])
