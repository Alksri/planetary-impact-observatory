import math

COMP = {"rock", "ice", "iron"}
STRENGTH = {"intact", "fractured", "rubble"}

# ----------------------------------------------------------------- validation
def _f(inp, k, lo, hi, errs, label=None):
    try:
        v = float(inp[k])
    except Exception:
        errs.append(f"{k} is required and must be a number")
        return None
    if not math.isfinite(v) or not (lo <= v <= hi):
        errs.append(f"{label or k} must be between {lo:.4g} and {hi:.4g}")
        return None
    return v


def clean_inputs(raw: dict):
    errs = []
    if not isinstance(raw, dict):
        return None, ["body must be a JSON object"]
    out = {}
    out["m1_kg"] = _f(raw, "m1_kg", 1e2, 1e28, errs, "Impactor mass (kg)")
    out["m2_kg"] = _f(raw, "m2_kg", 1e2, 1e28, errs, "Target mass (kg)")
    out["r1_km"] = _f(raw, "r1_km", 1e-4, 1e5, errs, "Impactor radius (km)")
    out["r2_km"] = _f(raw, "r2_km", 1e-4, 1e5, errs, "Target radius (km)")
    out["v_kms"] = _f(raw, "v_kms", 0.01, 200.0, errs, "Approach speed (km/s)")
    out["angle_deg"] = _f(raw, "angle_deg", 0.0, 90.0, errs, "Impact angle (deg)")
    out["b"] = _f(raw, "b", 0.0, 1.0, errs, "Impact parameter b")
    out["spin1_h"] = _f(raw, "spin1_h", 0.0, 1000.0, errs, "Impactor spin (h)")
    out["spin2_h"] = _f(raw, "spin2_h", 0.0, 1000.0, errs, "Target spin (h)")
    for k, ok in (("comp1", COMP), ("comp2", COMP)):
        v = str(raw.get(k, "rock")).lower()
        if v not in ok:
            errs.append(f"{k} must be one of {sorted(ok)}")
        out[k] = v
    for k in ("strength1", "strength2"):
        v = str(raw.get(k, "rubble")).lower()
        if v not in STRENGTH:
            errs.append(f"{k} must be one of {sorted(STRENGTH)}")
        out[k] = v
    if out["r1_km"] and out["r2_km"] and out["r1_km"] > 12 * out["r2_km"]:
        errs.append("Impactor radius is more than 12× the target radius: swap the bodies so the target is the larger one")
    if errs:
        return None, errs
    return out, []
