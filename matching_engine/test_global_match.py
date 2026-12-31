"""Unit tests for exposure capping, reply probability, and global max-weight matching."""

import unittest

from matching_engine.global_match import (
    WeightedEdge,
    exposure_load_multiplier,
    is_within_exposure_cap,
    max_weight_b_matching,
    max_weight_bipartite_matching,
)
from matching_engine.reply_probability import (
    compute_style_pair_coop_stats,
    compute_user_reply_stats,
    estimate_mutual_reply_probability,
    fit_logistic_reply_model,
    laplace_probability,
    predict_logistic_probability,
    reply_probability_multiplier,
)


class TestExposureCap(unittest.TestCase):
    def test_load_multiplier_decays_with_exposure_and_active_matches(self):
        self.assertAlmostEqual(exposure_load_multiplier(0, 0), 1.0)
        self.assertAlmostEqual(exposure_load_multiplier(5, 2), 1.0 / (1.0 + 0.75 + 0.50))
        self.assertGreater(exposure_load_multiplier(1, 0), exposure_load_multiplier(10, 0))
        self.assertGreater(exposure_load_multiplier(0, 1), exposure_load_multiplier(0, 5))

    def test_is_within_exposure_cap(self):
        self.assertTrue(is_within_exposure_cap(9, 4, inbound_cap=10, active_cap=5))
        self.assertFalse(is_within_exposure_cap(10, 0, inbound_cap=10, active_cap=5))
        self.assertFalse(is_within_exposure_cap(0, 5, inbound_cap=10, active_cap=5))


class TestReplyProbability(unittest.TestCase):
    def test_laplace_neutral_prior_at_zero_data(self):
        self.assertAlmostEqual(laplace_probability(0, 0), 0.5)
        self.assertAlmostEqual(reply_probability_multiplier(0.325), 1.0)

    def test_compute_user_reply_stats_tracks_openers_and_replies(self):
        matches = [
            {"id": "m1", "user_p": "a", "user_q": "b"},
            {"id": "m2", "user_p": "a", "user_q": "c"},
        ]
        messages = [
            {"id": "1", "match_id": "m1", "sender_id": "a", "created_at": "2026-01-01T10:00:00Z"},
            {"id": "2", "match_id": "m1", "sender_id": "b", "created_at": "2026-01-01T10:05:00Z"},
            {"id": "3", "match_id": "m2", "sender_id": "a", "created_at": "2026-01-01T11:00:00Z"},
        ]
        stats = compute_user_reply_stats(matches, messages)
        self.assertEqual(stats["b"]["received_openers"], 1.0)
        self.assertEqual(stats["b"]["replied_openers"], 1.0)
        self.assertGreater(stats["b"]["smoothed_reply_prob"], 0.5)

        self.assertEqual(stats["c"]["received_openers"], 1.0)
        self.assertEqual(stats["c"]["replied_openers"], 0.0)
        self.assertLess(stats["c"]["smoothed_reply_prob"], 0.5)

    def test_mutual_reply_probability_rewards_high_reply_and_coop_pairs(self):
        user_stats = {
            "u1": {"smoothed_reply_prob": 0.9},
            "u2": {"smoothed_reply_prob": 0.85},
            "u3": {"smoothed_reply_prob": 0.15},
        }
        style_stats = compute_style_pair_coop_stats(
            [{"style_p": "Secure", "style_q": "Secure", "cooperated": True}] * 8
            + [{"style_p": "Anxious", "style_q": "Avoidant", "cooperated": False}] * 8
        )
        p_high = estimate_mutual_reply_probability(
            "u1", "u2", "Secure", "Secure", user_stats, style_stats
        )
        p_low = estimate_mutual_reply_probability(
            "u1", "u3", "Anxious", "Avoidant", user_stats, style_stats
        )
        self.assertGreater(p_high, p_low)
        self.assertGreater(reply_probability_multiplier(p_high), reply_probability_multiplier(p_low))

    def test_logistic_model_learns_linear_separation(self):
        X = [
            [1.0, 0.9],
            [0.9, 0.8],
            [0.85, 0.95],
            [0.1, 0.2],
            [0.15, 0.1],
            [0.2, 0.05],
        ]
        y = [1, 1, 1, 0, 0, 0]
        weights, bias = fit_logistic_reply_model(X, y, l2=0.1, lr=0.5, steps=600)
        self.assertGreater(predict_logistic_probability(weights, bias, [0.9, 0.9]), 0.8)
        self.assertLess(predict_logistic_probability(weights, bias, [0.1, 0.1]), 0.2)


class TestGlobalMatching(unittest.TestCase):
    def test_hungarian_beats_greedy_on_classic_counterexample(self):
        # Greedy picks (A, X)=10 then (B, Y)=1 -> total 11.
        # Exact maximum-weight picks (A, Y)=9 and (B, X)=8 -> total 17.
        weights = {
            ("A", "X"): 10.0,
            ("A", "Y"): 9.0,
            ("B", "X"): 8.0,
            ("B", "Y"): 1.0,
        }
        chosen = max_weight_bipartite_matching(
            ["A", "B"], ["X", "Y"], weights, cap_left=1, cap_right=1
        )
        total = sum(e.weight for e in chosen)
        pairs = {(e.viewer_id, e.candidate_id) for e in chosen}
        self.assertAlmostEqual(total, 17.0)
        self.assertEqual(pairs, {("A", "Y"), ("B", "X")})

    def test_bipartite_capacity_respects_inbound_and_outbound_caps(self):
        weights = {
            ("A", "X"): 90.0,
            ("A", "Y"): 80.0,
            ("B", "X"): 85.0,
            ("B", "Y"): 70.0,
            ("C", "X"): 88.0,
            ("C", "Y"): 60.0,
        }
        chosen = max_weight_bipartite_matching(
            ["A", "B", "C"], ["X", "Y"], weights, cap_left=2, cap_right=2
        )
        in_counts: dict[str, int] = {}
        out_counts: dict[str, int] = {}
        for e in chosen:
            in_counts[e.candidate_id] = in_counts.get(e.candidate_id, 0) + 1
            out_counts[e.viewer_id] = out_counts.get(e.viewer_id, 0) + 1
        self.assertLessEqual(max(in_counts.values()), 2)
        self.assertLessEqual(max(out_counts.values()), 2)

    def test_general_b_matching_two_opt_swap_improves_total_weight(self):
        edges = [
            WeightedEdge("A", "X", 10.0),
            WeightedEdge("A", "Y", 9.0),
            WeightedEdge("B", "X", 8.0),
            WeightedEdge("B", "Y", 1.0),
        ]
        greedy_only = max_weight_b_matching(edges, out_cap=1, in_cap=1, improve_swaps=False)
        improved = max_weight_b_matching(edges, out_cap=1, in_cap=1, improve_swaps=True)
        self.assertAlmostEqual(sum(e.weight for e in greedy_only), 11.0)
        self.assertAlmostEqual(sum(e.weight for e in improved), 17.0)

    def test_general_b_matching_enforces_caps_and_deduplicates(self):
        edges = [
            WeightedEdge("u1", "pop", 99.0),
            WeightedEdge("u2", "pop", 98.0),
            WeightedEdge("u3", "pop", 97.0),
            WeightedEdge("u1", "alt", 60.0),
            WeightedEdge("u2", "alt", 55.0),
            WeightedEdge("u3", "alt", 50.0),
            WeightedEdge("u1", "pop", 99.0),  # duplicate
        ]
        chosen = max_weight_b_matching(edges, out_cap=2, in_cap=2)
        pop_count = sum(1 for e in chosen if e.candidate_id == "pop")
        self.assertEqual(pop_count, 2)
        pairs = [(e.viewer_id, e.candidate_id) for e in chosen]
        self.assertEqual(len(pairs), len(set(pairs)))


if __name__ == "__main__":
    unittest.main()
