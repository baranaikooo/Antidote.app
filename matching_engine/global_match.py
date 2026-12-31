"""Inbound exposure capping and global maximum-weight matching."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Mapping, Sequence


@dataclass(frozen=True)
class WeightedEdge:
    viewer_id: str
    candidate_id: str
    weight: float


def exposure_load_multiplier(
    inbound_picks: int,
    active_matches: int,
    inbound_weight: float = 0.15,
    active_weight: float = 0.25,
) -> float:
    """
    Soft load-balancing multiplier for a candidate.
    Matches profile_private.exposure_load_multiplier in Postgres.
    """
    inbound = max(0, int(inbound_picks))
    active = max(0, int(active_matches))
    return 1.0 / (1.0 + inbound_weight * inbound + active_weight * active)


def is_within_exposure_cap(
    inbound_picks: int,
    active_matches: int,
    inbound_cap: int = 10,
    active_cap: int = 5,
) -> bool:
    """Return True when a candidate is still within daily inbound and active caps."""
    return int(inbound_picks) < int(inbound_cap) and int(active_matches) < int(active_cap)


def _hungarian_max_weight(matrix: list[list[float]]) -> list[int]:
    """
    Exact Kuhn-Munkres (Hungarian) algorithm for maximum-weight assignment.
    Given n x m matrix with n <= m, returns col index assigned to each row.
    """
    n = len(matrix)
    if n == 0:
        return []
    m = len(matrix[0])
    if m == 0:
        return [-1] * n

    max_val = max(max(row) for row in matrix)
    # Transform to non-negative minimization cost matrix.
    cost = [[max_val - val for val in row] for row in matrix]

    u = [0.0] * (n + 1)
    v = [0.0] * (m + 1)
    p = [0] * (m + 1)
    way = [0] * (m + 1)

    for i in range(1, n + 1):
        p[0] = i
        j0 = 0
        minv = [float("inf")] * (m + 1)
        used = [False] * (m + 1)
        while True:
            used[j0] = True
            i0 = p[j0]
            delta = float("inf")
            j1 = 0
            for j in range(1, m + 1):
                if not used[j]:
                    cur = cost[i0 - 1][j - 1] - u[i0] - v[j]
                    if cur < minv[j]:
                        minv[j] = cur
                        way[j] = j0
                    if minv[j] < delta:
                        delta = minv[j]
                        j1 = j
            for j in range(m + 1):
                if used[j]:
                    u[p[j]] += delta
                    v[j] -= delta
                else:
                    minv[j] -= delta
            j0 = j1
            if p[j0] == 0:
                break
        while True:
            j1 = way[j0]
            p[j0] = p[j1]
            j0 = j1
            if j0 == 0:
                break

    assignment = [-1] * n
    for j in range(1, m + 1):
        if p[j] != 0:
            assignment[p[j] - 1] = j - 1
    return assignment


def max_weight_bipartite_matching(
    left_ids: Sequence[str],
    right_ids: Sequence[str],
    weights: Mapping[tuple[str, str], float],
    cap_left: int = 3,
    cap_right: int = 10,
) -> list[WeightedEdge]:
    """
    Exact maximum-weight bipartite b-matching via node expansion + Hungarian algorithm.

    For positive-weight edges only; unmatched capacity slots map to weight 0.0.
    """
    if not left_ids or not right_ids or cap_left <= 0 or cap_right <= 0:
        return []

    left_slots = [(lid, s) for lid in left_ids for s in range(cap_left)]
    right_slots = [(rid, s) for rid in right_ids for s in range(cap_right)]

    n_left = len(left_slots)
    n_right = len(right_slots)
    # Pad columns with zero-weight dummy slots so every left slot can stay unmatched
    # and n_rows <= n_cols always holds.
    n_cols = n_right + n_left

    swapped = False
    if n_left > n_cols:  # pragma: no cover (never happens due to padding)
        swapped = True

    matrix: list[list[float]] = []
    for lid, _ in left_slots:
        row = [max(0.0, float(weights.get((lid, rid), 0.0))) for rid, _ in right_slots]
        row.extend([0.0] * n_left)
        matrix.append(row)

    # Note: duplicating a candidate across cap_right slots could assign the same
    # (lid, rid) pair to multiple left slots of the same lid. To enforce simple
    # edges (at most one edge per unique pair), we resolve exact 1:1 when cap_left == 1
    # or iteratively run Hungarian rounds for cap_left > 1.
    if cap_left == 1 and not swapped:
        cols = _hungarian_max_weight(matrix)
        chosen: list[WeightedEdge] = []
        for i, j in enumerate(cols):
            if 0 <= j < n_right:
                lid = left_slots[i][0]
                rid = right_slots[j][0]
                w = float(weights.get((lid, rid), 0.0))
                if w > 0.0:
                    chosen.append(WeightedEdge(viewer_id=lid, candidate_id=rid, weight=w))
        return chosen

    # Multi-slot exact round matching: each round assigns at most 1 candidate per
    # viewer using exact Hungarian maximum weight, banning already-picked pairs
    # and decrementing remaining candidate inbound capacity.
    remaining_right: dict[str, int] = {rid: cap_right for rid in right_ids}
    used_pairs: set[tuple[str, str]] = set()
    chosen = []

    for _ in range(cap_left):
        active_right_slots = [
            (rid, s)
            for rid in right_ids
            for s in range(remaining_right[rid])
        ]
        if not active_right_slots:
            break
        r_count = len(active_right_slots)
        round_matrix: list[list[float]] = []
        for lid in left_ids:
            row = [
                0.0
                if (lid, rid) in used_pairs
                else max(0.0, float(weights.get((lid, rid), 0.0)))
                for rid, _ in active_right_slots
            ]
            row.extend([0.0] * len(left_ids))
            round_matrix.append(row)

        cols = _hungarian_max_weight(round_matrix)
        added = 0
        for i, j in enumerate(cols):
            if 0 <= j < r_count:
                lid = left_ids[i]
                rid = active_right_slots[j][0]
                w = float(weights.get((lid, rid), 0.0))
                if w > 0.0 and (lid, rid) not in used_pairs and remaining_right[rid] > 0:
                    chosen.append(WeightedEdge(viewer_id=lid, candidate_id=rid, weight=w))
                    used_pairs.add((lid, rid))
                    remaining_right[rid] -= 1
                    added += 1
        if added == 0:
            break

    return chosen


def max_weight_b_matching(
    edges: Sequence[WeightedEdge],
    out_cap: int = 3,
    in_cap: int = 10,
    improve_swaps: bool = True,
) -> list[WeightedEdge]:
    """
    Global maximum-weight b-matching for general (non-bipartite / mixed-orientation)
    pools with deterministic tie-breaking and optional 2-opt swap improvement.
    """
    if not edges or out_cap <= 0 or in_cap <= 0:
        return []

    ordered = sorted(
        (e for e in edges if e.viewer_id != e.candidate_id and e.weight > 0.0),
        key=lambda e: (-e.weight, e.viewer_id, e.candidate_id),
    )

    out_counts: dict[str, int] = {}
    in_counts: dict[str, int] = {}
    selected: list[WeightedEdge] = []
    selected_pairs: set[tuple[str, str]] = set()

    for edge in ordered:
        pair = (edge.viewer_id, edge.candidate_id)
        if pair in selected_pairs:
            continue
        if out_counts.get(edge.viewer_id, 0) >= out_cap:
            continue
        if in_counts.get(edge.candidate_id, 0) >= in_cap:
            continue
        selected.append(edge)
        selected_pairs.add(pair)
        out_counts[edge.viewer_id] = out_counts.get(edge.viewer_id, 0) + 1
        in_counts[edge.candidate_id] = in_counts.get(edge.candidate_id, 0) + 1

    if not improve_swaps or len(selected) < 2:
        return selected

    # Fast 2-opt improvement for simple 1-for-1 cross swaps:
    # (u1 -> v1) + (u2 -> v2) vs (u1 -> v2) + (u2 -> v1).
    weight_map: dict[tuple[str, str], float] = {}
    for edge in ordered:
        key = (edge.viewer_id, edge.candidate_id)
        if key not in weight_map:
            weight_map[key] = edge.weight

    improved = True
    while improved:
        improved = False
        n = len(selected)
        for i in range(n):
            e1 = selected[i]
            for j in range(i + 1, n):
                e2 = selected[j]
                if e1.viewer_id == e2.viewer_id or e1.candidate_id == e2.candidate_id:
                    continue
                if e1.viewer_id == e2.candidate_id or e2.viewer_id == e1.candidate_id:
                    continue
                alt1 = (e1.viewer_id, e2.candidate_id)
                alt2 = (e2.viewer_id, e1.candidate_id)
                if alt1 in selected_pairs or alt2 in selected_pairs:
                    continue
                w_alt1 = weight_map.get(alt1, 0.0)
                w_alt2 = weight_map.get(alt2, 0.0)
                if w_alt1 <= 0.0 or w_alt2 <= 0.0:
                    continue
                if (w_alt1 + w_alt2) > (e1.weight + e2.weight) + 1e-9:
                    selected_pairs.remove((e1.viewer_id, e1.candidate_id))
                    selected_pairs.remove((e2.viewer_id, e2.candidate_id))
                    selected_pairs.add(alt1)
                    selected_pairs.add(alt2)
                    selected[i] = WeightedEdge(e1.viewer_id, e2.candidate_id, w_alt1)
                    selected[j] = WeightedEdge(e2.viewer_id, e1.candidate_id, w_alt2)
                    improved = True
                    break
            if improved:
                break

    return sorted(selected, key=lambda e: (e.viewer_id, -e.weight, e.candidate_id))
