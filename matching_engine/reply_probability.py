"""Empirical directional reply probability and logistic affinity helpers."""

from __future__ import annotations

import math
from typing import Mapping, Optional, Sequence

NEUTRAL_PRIOR = 0.5
NEUTRAL_MUTUAL_PROB = 0.325  # 0.7 * (0.5 * 0.5) + 0.3 * 0.5


def laplace_probability(
    successes: int,
    total: int,
    alpha: float = 2.0,
    beta: float = 2.0,
) -> float:
    """Beta-Binomial / Laplace smoothed probability in [0, 1]."""
    s = max(0, int(successes))
    n = max(0, int(total))
    return (s + alpha) / (n + alpha + beta)


def compute_user_reply_stats(
    matches: Sequence[Mapping[str, object]],
    messages: Sequence[Mapping[str, object]],
    alpha: float = 2.0,
    beta: float = 2.0,
) -> dict[str, dict[str, float]]:
    """
    Compute per-user directional reply probabilities from matches and messages.

    An opener is the earliest message in a match; the recipient replied if they
    sent at least one message in the same match at or after the opener timestamp.
    """
    match_participants: dict[str, tuple[str, str]] = {}
    for row in matches:
        mid = str(row.get("id", ""))
        p = str(row.get("user_p", ""))
        q = str(row.get("user_q", ""))
        if mid and p and q and p != q:
            match_participants[mid] = (p, q)

    messages_by_match: dict[str, list[Mapping[str, object]]] = {}
    for msg in messages:
        mid = str(msg.get("match_id", ""))
        if mid in match_participants:
            messages_by_match.setdefault(mid, []).append(msg)

    counts: dict[str, list[int]] = {}
    for mid, msgs in messages_by_match.items():
        ordered = sorted(
            msgs,
            key=lambda m: (str(m.get("created_at", "")), str(m.get("id", ""))),
        )
        opener = ordered[0]
        opener_sender = str(opener.get("sender_id", ""))
        user_p, user_q = match_participants[mid]
        if opener_sender == user_p:
            recipient = user_q
        elif opener_sender == user_q:
            recipient = user_p
        else:
            continue

        did_reply = any(str(m.get("sender_id", "")) == recipient for m in ordered[1:])
        bucket = counts.setdefault(recipient, [0, 0])
        bucket[0] += 1  # received_openers
        if did_reply:
            bucket[1] += 1  # replied_openers

    stats: dict[str, dict[str, float]] = {}
    for uid, (received, replied) in counts.items():
        stats[uid] = {
            "received_openers": float(received),
            "replied_openers": float(replied),
            "smoothed_reply_prob": laplace_probability(replied, received, alpha=alpha, beta=beta),
        }
    return stats


def compute_style_pair_coop_stats(
    feedback_rows: Sequence[Mapping[str, object]],
    alpha: float = 2.0,
    beta: float = 2.0,
) -> dict[tuple[str, str], dict[str, float]]:
    """Compute smoothed cooperation rate per unordered attachment-style pair."""
    counts: dict[tuple[str, str], list[int]] = {}
    for row in feedback_rows:
        sp = row.get("style_p")
        sq = row.get("style_q")
        if not sp or not sq:
            continue
        key = tuple(sorted((str(sp).strip().capitalize(), str(sq).strip().capitalize())))
        bucket = counts.setdefault(key, [0, 0])
        bucket[0] += 1
        if bool(row.get("cooperated")):
            bucket[1] += 1

    return {
        key: {
            "total_outcomes": float(total),
            "coop_outcomes": float(coop),
            "smoothed_coop_prob": laplace_probability(coop, total, alpha=alpha, beta=beta),
        }
        for key, (total, coop) in counts.items()
    }


def _sigmoid(z: float) -> float:
    if z >= 35.0:
        return 1.0
    if z <= -35.0:
        return 0.0
    return 1.0 / (1.0 + math.exp(-z))


def fit_logistic_reply_model(
    features: Sequence[Sequence[float]],
    labels: Sequence[int],
    l2: float = 1.0,
    lr: float = 0.1,
    steps: int = 400,
) -> tuple[list[float], float]:
    """
    Fit an L2-regularized logistic regression classifier in pure Python.
    Returns (weights, bias).
    """
    if not features or len(features) != len(labels):
        return [], 0.0
    n = len(features)
    dim = len(features[0])
    weights = [0.0] * dim
    bias = 0.0

    for _ in range(max(1, int(steps))):
        grad_w = [0.0] * dim
        grad_b = 0.0
        for x, y in zip(features, labels):
            z = bias + sum(wj * xj for wj, xj in zip(weights, x))
            err = _sigmoid(z) - float(y)
            grad_b += err
            for j in range(dim):
                grad_w[j] += err * x[j]

        bias -= lr * (grad_b / n)
        for j in range(dim):
            weights[j] -= lr * ((grad_w[j] / n) + (l2 / n) * weights[j])

    return weights, bias


def predict_logistic_probability(
    weights: Sequence[float],
    bias: float,
    x: Sequence[float],
) -> float:
    """Predict directional reply probability from fitted logistic parameters."""
    if not weights or len(weights) != len(x):
        return NEUTRAL_PRIOR
    z = bias + sum(wj * xj for wj, xj in zip(weights, x))
    return _sigmoid(z)


def estimate_mutual_reply_probability(
    viewer_id: str,
    candidate_id: str,
    viewer_style: Optional[str],
    candidate_style: Optional[str],
    user_stats: Mapping[str, Mapping[str, float]],
    style_stats: Mapping[tuple[str, str], Mapping[str, float]],
    model_prob_uv: Optional[float] = None,
    model_prob_vu: Optional[float] = None,
) -> float:
    """
    Estimate P(viewer replies to candidate) * P(candidate replies to viewer)
    blended with the attachment-style cooperation prior, clamped to [0.05, 1.0].
    Matches profile_private.estimate_mutual_reply_probability in Postgres.
    """
    if model_prob_uv is not None:
        p_viewer = max(0.0, min(1.0, float(model_prob_uv)))
    else:
        p_viewer = float(user_stats.get(viewer_id, {}).get("smoothed_reply_prob", NEUTRAL_PRIOR))

    if model_prob_vu is not None:
        p_candidate = max(0.0, min(1.0, float(model_prob_vu)))
    else:
        p_candidate = float(user_stats.get(candidate_id, {}).get("smoothed_reply_prob", NEUTRAL_PRIOR))

    s_a = (viewer_style or "Secure").strip().capitalize()
    s_b = (candidate_style or "Secure").strip().capitalize()
    style_key = tuple(sorted((s_a, s_b)))
    p_style_coop = float(style_stats.get(style_key, {}).get("smoothed_coop_prob", NEUTRAL_PRIOR))

    blended = 0.7 * (p_viewer * p_candidate) + 0.3 * p_style_coop
    return max(0.05, min(1.0, blended))


def reply_probability_multiplier(mutual_reply_prob: float) -> float:
    """
    Map mutual reply probability onto a ranking multiplier centered at 1.0 for
    the neutral prior (0.325). Matches Postgres reply_probability_multiplier.
    """
    val = NEUTRAL_MUTUAL_PROB if mutual_reply_prob is None else float(mutual_reply_prob)
    return max(0.4, min(1.5, 0.675 + val))
