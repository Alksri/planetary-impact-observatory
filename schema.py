# -*- coding: utf-8 -*-
"""Response schemas (plain JSON Schema dicts) and the validator that feeds the
repair loop."""
import math

REGIMES = ["BOUNCE", "MERGE", "ACCRETION", "HIT_AND_RUN",
           "DISRUPTION", "SUPERCATASTROPHIC", "CRATERING"]

CONFIDENCE = ["high", "medium", "low"]

FORECAST_SCHEMA = {
    "type": "object",
    "required": ["regime", "justification", "diagnostics", "scene",
                 "narrative", "confidence", "warnings"],
    "properties": {
        "regime": {"type": "string", "enum": REGIMES},
        "justification": {"type": "string"},
        "diagnostics": {
            "type": "object",
            "required": ["v_esc_kms", "speed_ratio", "q_r_j_per_kg",
                         "q_star_d_j_per_kg", "q_ratio", "ang_mom_ratio",
                         "largest_remnant_frac", "debris_frac", "roche_check"],
            "properties": {
                "v_esc_kms": {"type": "number"},
                "speed_ratio": {"type": "number"},
                "q_r_j_per_kg": {"type": "number"},
                "q_star_d_j_per_kg": {"type": "number"},
                "q_ratio": {"type": "number"},
                "ang_mom_ratio": {"type": "number"},
                "largest_remnant_frac": {"type": "number"},
                "debris_frac": {"type": "number"},
                "beta": {"type": "number"},
                "roche_check": {"type": "string"},
                "formulas": {"type": "object"},
            },
        },
        "scene": {
            "type": "object",
            "required": ["r1_km", "r2_km", "m_total_kg", "fragment_count",
                         "ejecta_speed_kms", "contact_time_s", "settle_time_s"],
            "properties": {
                "r1_km": {"type": "number"}, "r2_km": {"type": "number"},
                "m_total_kg": {"type": "number"},
                "fragment_count": {"type": "integer"},
                "ejecta_speed_kms": {"type": "number"},
                "contact_time_s": {"type": "number"},
                "settle_time_s": {"type": "number"},
            },
        },
        "narrative": {
            "type": "object",
            "required": ["headline", "what_happens", "closest_analogue",
                         "what_would_change_it"],
            "properties": {
                "headline": {"type": "string"},
                "what_happens": {"type": "string"},
                "closest_analogue": {"type": "string"},
                "what_would_change_it": {"type": "string"},
            },
        },
        "confidence": {"type": "string", "enum": CONFIDENCE},
        "revisions": {"type": "array", "items": {"type": "string"}},
        "warnings": {"type": "array", "items": {"type": "string"}},
    },
}

CRITIC_SCHEMA = {
    "type": "object",
    "required": ["verdict", "issues"],
    "properties": {
        "verdict": {"type": "string", "enum": ["pass", "fail"]},
        "recomputed": {"type": "object"},
        "issues": {
            "type": "array",
            "items": {
                "type": "object",
                "required": ["field", "problem", "fix"],
                "properties": {"field": {"type": "string"},
                               "problem": {"type": "string"},
                               "fix": {"type": "string"}},
            },
        },
    },
}

INTERP_SCHEMA = {
    "type": "object",
    "required": ["headline", "briefing", "uncertainty"],
    "properties": {"headline": {"type": "string"},
                   "briefing": {"type": "string"},
                   "uncertainty": {"type": "string"}},
}


def _num(d, key):
    v = d.get(key)
    return v if isinstance(v, (int, float)) and math.isfinite(v) else None


def validate(f: dict) -> list:
    e = []
    if not isinstance(f, dict):
        return ["reply is not a JSON object"]
    if f.get("regime") not in REGIMES:
        e.append("regime is not one of the seven labels")
    if not isinstance(f.get("justification"), str) or len(f.get("justification", "")) < 8:
        e.append("justification is missing")
    d = f.get("diagnostics") or {}
    for k in ("v_esc_kms", "q_r_j_per_kg", "q_star_d_j_per_kg", "speed_ratio"):
        if _num(d, k) is None or not d[k] > 0:
            e.append(f"diagnostics.{k} must be a positive number")
    if e:
        return e
    q_ratio = _num(d, "q_ratio")
    if q_ratio is None or abs(q_ratio - d["q_r_j_per_kg"] / max(d["q_star_d_j_per_kg"], 1e-9)) > 0.02 * max(1, abs(q_ratio)):
        e.append("diagnostics.q_ratio does not equal q_r_j_per_kg / q_star_d_j_per_kg")
    rr = _num(d, "largest_remnant_frac")
    dr = _num(d, "debris_frac")
    if rr is None or not 0 <= rr <= 1:
        e.append("diagnostics.largest_remnant_frac must be within 0..1")
    if dr is None or not 0 <= dr <= 1:
        e.append("diagnostics.debris_frac must be within 0..1")
    if rr is not None and dr is not None and rr + dr > 1.02:
        e.append("largest_remnant_frac + debris_frac exceed 1")
    if f.get("regime") == "SUPERCATASTROPHIC" and rr is not None and rr > 0.2:
        e.append("SUPERCATASTROPHIC cannot have a largest remnant above 0.2")
    if f.get("regime") in ("BOUNCE", "MERGE") and rr is not None and rr < 0.9:
        e.append(f"{f.get('regime')} should keep both bodies, largest_remnant_frac near 1")
    if f.get("regime") == "DISRUPTION" and rr is not None and rr > 0.55:
        e.append("DISRUPTION needs largest_remnant_frac at or below 0.5")
    sc = f.get("scene") or {}
    for k in ("r1_km", "r2_km", "m_total_kg", "fragment_count",
              "ejecta_speed_kms", "contact_time_s", "settle_time_s"):
        if _num(sc, k) is None:
            e.append(f"scene.{k} is missing or not a number")
    n = f.get("narrative") or {}
    for k in ("headline", "what_happens", "closest_analogue", "what_would_change_it"):
        if not isinstance(n.get(k), str) or not n.get(k).strip():
            e.append(f"narrative.{k} is missing")
    if f.get("confidence") not in CONFIDENCE:
        e.append("confidence must be high, medium or low")
    if not isinstance(f.get("warnings"), list):
        e.append("warnings must be a list")
    return e
