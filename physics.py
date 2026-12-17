# -*- coding: utf-8 -*-
"""Offline analytic fallback.

This is NOT a Gemini call. It exists so the observatory keeps working when the
API is unreachable, and every response produced here is tagged
engine = "offline" so the interface can say so plainly. It implements exactly
the decision tree and formulas that ANALYST_PROMPT / CRITIC_PROMPT ask the
model to apply, so the two engines can be compared like for like.
"""
import math

G = 6.674e-11
STRENGTH_FACTOR = {"intact": 30.0, "fractured": 5.0, "rubble": 1.0}
SUN_W = 3.828e26          # W
MT_TNT = 4.184e15         # J per megatonne of TNT


def _clip(x, lo, hi):
    return max(lo, min(hi, x))


def _fmt(x):
    if x == 0:
        return "0"
    if 1e-3 <= abs(x) < 1e5:
        return f"{x:.3g}"
    m, e = f"{x:.3e}".split("e")
    return f"{m}e{int(e)}"


def analyse(inp: dict) -> dict:
    m1, m2 = float(inp["m1_kg"]), float(inp["m2_kg"])
    r1, r2 = float(inp["r1_km"]), float(inp["r2_km"])
    v = float(inp["v_kms"])
    ang = float(inp.get("angle_deg", 45.0))
    b = float(inp.get("b", 0.5))
    comp1, comp2 = inp.get("comp1", "rock"), inp.get("comp2", "rock")
    st1, st2 = inp.get("strength1", "rubble"), inp.get("strength2", "rubble")

    M = m1 + m2
    R_m = (r1 + r2) * 1e3
    v_esc = math.sqrt(2 * G * M / R_m) / 1e3           # km/s
    ratio = v / v_esc
    mu = m1 * m2 / M
    v_ms = v * 1e3
    q_r = 0.5 * mu * v_ms ** 2 / M                      # J/kg

    # target = the more massive body
    if m1 > m2:
        r_t, st_t = r1, st1
    else:
        r_t, st_t = r2, st2
    factor = STRENGTH_FACTOR.get(str(st_t).lower(), 1.0)
    if r_t > 1000.0:
        q_star = min(8e5 * (r_t / 1000.0), 2e7) * factor
    else:
        q_star = 1e4 * factor
    q_ratio = q_r / q_star

    # angular momentum budget
    R_tot = (r1 ** 3 + r2 ** 3) ** (1.0 / 3.0) * 1e3
    L = mu * b * R_m * v_ms
    L_crit = 0.5 * M * R_tot * v_esc * 1e3
    ang_mom = L / L_crit

    mass_ratio = min(m1, m2) / max(m1, m2)

    # ---- decision order (identical to ANALYST_PROMPT step 7)
    if mass_ratio < 1e-4:
        regime = "CRATERING"
    elif ratio < 1.0:
        regime = "MERGE" if (ratio > 0.8 and ang >= 60 and q_ratio > 0.3) else "BOUNCE"
    elif ratio < 1.6 and ang < 30 and b > 0.5:
        regime = "HIT_AND_RUN"
    elif q_ratio >= 15:
        regime = "SUPERCATASTROPHIC"
    elif q_ratio >= 1.0:
        regime = "DISRUPTION"
    else:
        regime = "ACCRETION"

    # ---- fractions, fragments, ejecta
    beta = None
    if regime == "CRATERING":
        remnant, debris = 0.9995, 0.0005
        fragments, ejecta = 24, round(0.15 * v, 2)
        beta = round(2.0 + 2.0 * (1.0 - b), 2)
    elif regime in ("BOUNCE", "MERGE"):
        remnant, debris, fragments, ejecta = 1.0, 0.0, (0 if regime == "BOUNCE" else 4), 0.0
    elif regime == "HIT_AND_RUN":
        remnant = _clip(0.80 - 0.25 * (ratio - 1.0), 0.55, 0.90)
        debris = 1.0 - remnant
        fragments = int(_clip(round(6 + 60 * q_ratio), 6, 400))
        ejecta = round(v_esc * (0.36 + 0.2 * b), 2)
    elif regime == "ACCRETION":
        debris = 0.6 * (1.0 - q_ratio)
        remnant = 1.0 - debris
        fragments = int(_clip(round(6 + 60 * q_ratio), 6, 400))
        ejecta = round(v_esc * (0.36 + 0.2 * b), 2)
    elif regime == "DISRUPTION":
        remnant = 0.5 - 0.35 * math.log10(q_ratio) / math.log10(15.0)
        remnant = _clip(remnant, 0.15, 0.5)
        debris = 1.0 - remnant
        fragments = int(_clip(round(6 + 60 * q_ratio), 6, 400))
        ejecta = round(v_esc * (0.36 + 0.2 * b), 2)
    else:  # SUPERCATASTROPHIC
        remnant = _clip(0.15 * math.sqrt(15.0 / q_ratio), 0.01, 0.15)
        debris = 1.0 - remnant
        fragments = 400
        ejecta = round(v_esc * (0.36 + 0.2 * b), 2)

    # ---- confidence
    near_r = (0.75 < ratio < 1.25) or (0.75 * 1.6 < ratio < 1.25 * 1.6)
    near_q = 0.75 < q_ratio < 1.25
    near_ang = 24.0 < ang < 38.0
    if regime == "CRATERING":
        # the mass-ratio test decides first, so speed and energy boundaries do not apply
        near_r = near_q = False
        near_mass = 0.75e-4 < mass_ratio < 1.25e-4
        confidence = "medium" if near_mass else "high"
    elif near_r and near_q:
        confidence = "low"
    elif near_r or near_q or (near_ang and regime in ("HIT_AND_RUN", "ACCRETION")):
        confidence = "medium"
    else:
        confidence = "high"

    # ---- warnings
    warnings = []
    if r_t > 20000:
        warnings.append("Target radius exceeds any rocky body: a gas or ice giant has no solid "
                        "surface, so an atmospheric impact is flagged rather than modelled.")
    if mass_ratio < 1e-4:
        warnings.append(f"Projectile-to-target mass ratio is {_fmt(mass_ratio)}: this is a local "
                        "event, not a global disruption.")
    if near_r or near_q:
        warnings.append("The forecast sits within 25% of a regime boundary; the label could flip "
                        "with a small change in the inputs.")
    if r_t < 1.0:
        warnings.append("The disruption threshold for bodies under 1 km is poorly constrained; "
                        "Q*_D is an order-of-magnitude estimate.")
    if str(st_t).lower() == "rubble" and r_t > 4000:
        warnings.append("Q*_D is an estimate: the strength scaling for a rubble-pile of this size "
                        "is extrapolated from much smaller bodies.")

    # ---- nearest boundary / what would change it
    flip = _nearest_flip(regime, ratio, q_ratio, ang, b, mass_ratio, v, v_esc)

    # ---- roche check
    d_r = 2.44 * r_t
    if regime == "CRATERING":
        roche = (f"Not applicable at this scale: the ejecta curtain falls back onto the target "
                 f"(fluid Roche limit for the target would be {d_r:.3g} km).")
    elif regime in ("BOUNCE", "MERGE"):
        roche = "No debris disk: the Roche limit plays no role in this encounter."
    else:
        roche = (f"Fluid Roche limit d_R = 2.44 R_target = {d_r:.3g} km. Debris is launched from "
                 "the surface, inside the limit, and spreads outward; the part that stalls beyond "
                 "it can accrete into a moon, the rest shears into a ring.")

    # ---- narrative
    headline = {
        "BOUNCE": "A glancing contact that ends in a rebound",
        "MERGE": "Two bodies settle into one",
        "ACCRETION": "Partial accretion leaves a survivor and a disk",
        "HIT_AND_RUN": "A grazing hit that both bodies survive",
        "CRATERING": "A local impact leaves the target intact",
        "DISRUPTION": "The collision breaks both bodies apart",
        "SUPERCATASTROPHIC": "Nothing coherent is left behind",
    }[regime]
    what_happens = {
        "BOUNCE": "The impactor arrives slower than the mutual escape speed, compresses the "
                  "contact briefly and is thrown back out; neither body is reshaped at global scale.",
        "MERGE": "The bodies meet slower than the escape speed on a near head-on path, so gravity "
                 "wins: they merge into one body with at most a few fragments.",
        "ACCRETION": "The impactor is captured, but the collision deposits enough energy to throw "
                     "part of the outer layers into orbit. The target survives and a debris disk remains.",
        "HIT_AND_RUN": "The impact is fast but grazing: the impactor keeps most of its momentum, "
                       "both bodies leave the encounter intact, each stripped of some mantle.",
        "CRATERING": "The projectile is tiny against the target. It excavates a crater and its "
                     "momentum is amplified by ejecta, but the target's global structure is unchanged.",
        "DISRUPTION": "The specific impact energy exceeds the disruption threshold, so no single "
                      "body retains half the mass; a smaller remnant is surrounded by a wide debris field.",
        "SUPERCATASTROPHIC": "The collision carries far more energy than the binding energy of "
                             "either body. Both are dispersed into an expanding cloud of debris.",
    }[regime]
    analogue = {
        "BOUNCE": "The bounce regime seen in low-speed collisions between small planetesimals.",
        "MERGE": "Late-stage pebble- and planetesimal-scale accretion.",
        "ACCRETION": "The Moon-forming class of giant impacts.",
        "HIT_AND_RUN": "Grazing hit-and-run events in giant-impact simulations, invoked to explain "
                       "Mercury's oversized core.",
        "CRATERING": ("The DART kinetic impactor at Dimorphos" if 1e-9 < mass_ratio < 1e-5 and r_t < 1000
                      else "The Chicxulub-class or smaller local impacts on a terrestrial planet"),
        "DISRUPTION": "Catastrophic disruption of a Mars- to Earth-sized protoplanet.",
        "SUPERCATASTROPHIC": "A hypervelocity merger between two large protoplanets.",
    }[regime]

    justification = (
        f"v/v_esc = {ratio:.2f} and Q_R/Q*_D = {q_ratio:.2g} ({'above' if q_ratio >= 1 else 'below'} "
        f"the disruption threshold); L/L_crit = {ang_mom:.2f}. "
        + flip["justification"]
    )

    forecast = {
        "regime": regime,
        "justification": justification,
        "diagnostics": {
            "v_esc_kms": round(v_esc, 4),
            "speed_ratio": round(ratio, 4),
            "q_r_j_per_kg": float(f"{q_r:.3e}"),
            "q_star_d_j_per_kg": float(f"{q_star:.3e}"),
            "q_ratio": float(f"{q_ratio:.4g}"),
            "ang_mom_ratio": round(ang_mom, 4),
            "largest_remnant_frac": round(remnant, 4),
            "debris_frac": round(debris, 4),
            "roche_check": roche,
            "formulas": {
                "v_esc_kms": "sqrt(2G(m1+m2)/(r1+r2))",
                "speed_ratio": "v_imp / v_esc",
                "q_r_j_per_kg": "0.5 * mu * v^2 / (m1+m2),  mu = m1*m2/(m1+m2)",
                "q_star_d_j_per_kg": "8e5 * (r_target/1000) capped at 2e7, x strength factor "
                                     "(intact 30, fractured 5, rubble 1); 1e4 below 1000 km",
                "q_ratio": "q_r / q_star_d",
                "ang_mom_ratio": "mu*b*(r1+r2)*v / (0.5*M*R_tot*v_esc)",
                "largest_remnant_frac": "per regime rule (see prompts.py step 8)",
                "debris_frac": "1 - largest_remnant_frac",
            },
        },
        "scene": {
            "r1_km": r1, "r2_km": r2, "m_total_kg": M,
            "fragment_count": int(fragments),
            "ejecta_speed_kms": float(ejecta),
            "contact_time_s": 0.0, "settle_time_s": 6.0,
        },
        "narrative": {
            "headline": headline,
            "what_happens": what_happens,
            "closest_analogue": analogue,
            "what_would_change_it": flip["text"],
        },
        "confidence": confidence,
        "revisions": ["offline analytic engine: formulas evaluated locally, not by a model"],
        "warnings": warnings,
    }
    if beta is not None:
        forecast["diagnostics"]["beta"] = beta
    forecast["_facts"] = {"E_j": 0.5 * mu * v_ms ** 2, "mass_ratio": mass_ratio,
                          "flip": flip, "r_target_km": r_t}
    return forecast


def _nearest_flip(regime, ratio, q_ratio, ang, b, mass_ratio, v, v_esc):
    """Which single change would move the verdict, and by how much."""
    raise_v = "raising the approach speed by"
    lower_v = "lowering the approach speed by"
    opts = []
    if regime == "CRATERING":
        # a local event stays local until the mass ratio clears 1e-4
        opts.append((1e-4 / max(mass_ratio, 1e-30), "raising the impactor mass by",
                     "a global event instead of a local crater"))
    elif regime == "BOUNCE":
        opts.append((1.0 / max(ratio, 1e-9), raise_v,
                     "ACCRETION, HIT_AND_RUN or DISRUPTION (above the escape speed)"))
        if ang >= 60.0:
            opts.append(((0.3 / max(q_ratio, 1e-12)) ** 0.5, raise_v,
                         "MERGE on a near head-on path"))
    elif regime == "MERGE":
        opts.append((0.8 / max(ratio, 1e-9), lower_v, "BOUNCE (speed ratio below 0.8)"))
        opts.append(((1.0 / max(q_ratio, 1e-12)) ** 0.5, raise_v,
                     "DISRUPTION (Q_R above Q*_D)"))
    elif regime == "ACCRETION":
        opts.append((1.0 / max(ratio, 1e-9), lower_v, "BOUNCE (speed ratio below 1.0)"))
        opts.append(((1.0 / max(q_ratio, 1e-12)) ** 0.5, raise_v,
                     "DISRUPTION (Q_R above Q*_D)"))
    elif regime == "HIT_AND_RUN":
        opts.append((1.6 / max(ratio, 1e-9), raise_v,
                     "ACCRETION, DISRUPTION or SUPERCATASTROPHIC (grazing window closes)"))
        opts.append((1.0 / max(ratio, 1e-9), lower_v, "BOUNCE (speed ratio below 1.0)"))
    elif regime == "DISRUPTION":
        opts.append(((1.0 / max(q_ratio, 1e-12)) ** 0.5, lower_v,
                     "ACCRETION (largest remnant keeps more than half)"))
        opts.append(((15.0 / max(q_ratio, 1e-12)) ** 0.5, raise_v,
                     "SUPERCATASTROPHIC (Q_R above 15 Q*_D)"))
    else:  # SUPERCATASTROPHIC
        opts.append(((15.0 / max(q_ratio, 1e-12)) ** 0.5, lower_v,
                     "DISRUPTION (Q_R below 15 Q*_D)"))
    opts.sort(key=lambda t: abs(t[0] - 1.0))
    mult, verb, result = opts[0]
    pct = (mult - 1.0) * 100.0
    if abs(pct) < 400:
        how = f"{verb} {abs(pct):.0f}%"
    else:
        how = f"{verb} a factor of {mult:.3g}"
    text = f"{how[0].upper() + how[1:]} would move the verdict to {result}."
    return {"text": text, "mult": mult, "verb": verb, "result": result,
            "justification": text}


def critique(inp: dict, forecast: dict) -> dict:
    errs = []
    for k in ("v_esc_kms", "speed_ratio", "q_r_j_per_kg", "q_star_d_j_per_kg", "q_ratio"):
        ref = forecast.get("diagnostics", {}).get(k)
        if ref is None:
            errs.append({"field": f"diagnostics.{k}", "problem": "missing", "fix": "recompute"})
    return {"verdict": "pass" if not errs else "fail", "recomputed": {}, "issues": errs,
            "note": "offline analytic check"}


def interpret(inp: dict, forecast: dict) -> dict:
    d = forecast["diagnostics"]
    facts = forecast.get("_facts") or {}
    E = facts.get("E_j") or 0.0
    regime = forecast["regime"]
    ratio, q_ratio = d["speed_ratio"], d["q_ratio"]
    remnant, debris = d["largest_remnant_frac"], d["debris_frac"]

    lead = {
        "BOUNCE": "The two bodies touch and rebound without merging",
        "MERGE": "The two bodies merge into a single survivor",
        "ACCRETION": "The target survives and sheds a bound disk of debris",
        "HIT_AND_RUN": "The impactor grazes the target and both bodies survive the encounter",
        "CRATERING": "This is a local event: the impactor excavates a crater and leaves the target globally unchanged",
        "DISRUPTION": "The collision shatters both bodies, leaving no remnant above half the mass",
        "SUPERCATASTROPHIC": "The collision disperses both bodies into an expanding debris cloud",
    }[regime]
    s1 = (f"{lead}: at {inp['v_kms']:g} km/s the impactor arrives at {ratio:.3g}× the mutual escape "
          f"speed of {_fmt(d['v_esc_kms'])} km/s, carrying {_fmt(d['q_r_j_per_kg'])} J/kg — "
          f"{'above' if q_ratio >= 1 else 'below'} the {_fmt(d['q_star_d_j_per_kg'])} J/kg "
          f"disruption threshold by a factor of {q_ratio:.3g}.")

    if E > 1e26:
        hours = E / SUN_W / 3600.0
        if hours >= 24:
            s2 = f"That is {_fmt(E)} joules, about {hours / 24.0:.3g} days of the Sun's total output."
        else:
            s2 = f"That is {_fmt(E)} joules, about {hours:.3g} hours of the Sun's total output."
    else:
        s2 = f"That is {_fmt(E)} joules, roughly {_fmt(E / MT_TNT)} megatonnes of TNT."

    fate = {
        "BOUNCE": "nothing — the bodies separate intact",
        "MERGE": "a handful of chips",
        "ACCRETION": "a disk that can gather into a moon",
        "HIT_AND_RUN": "a stream of stripped mantle strung between the two survivors",
        "CRATERING": "an ejecta curtain that falls back onto the target",
        "DISRUPTION": "a wide debris field around the remnant",
        "SUPERCATASTROPHIC": "an expanding cloud with no large remnant",
    }[regime]
    if regime == "CRATERING":
        s3 = (f"The target keeps essentially all of its mass (largest remnant {remnant * 100:.2f}%), "
              f"with {_fmt(debris * 100)}% thrown out as {fate}" +
              (f"; ejecta amplifies the momentum transfer by a factor of about {d['beta']:.1f}." if "beta" in d else "."))
    elif regime in ("BOUNCE", "MERGE"):
        s3 = (f"The largest body holds {remnant * 100:.0f}% of the total mass, and the debris is "
              f"{fate}.")
    else:
        s3 = (f"About {remnant * 100:.0f}% of the mass stays in the largest remnant; the remaining "
              f"{debris * 100:.0f}% is thrown into {fate}.")

    flip = facts.get("flip")
    conf = forecast["confidence"]
    if conf == "high":
        s4 = ("Confidence is high: both ratios sit well away from the thresholds that would change "
              "the verdict.")
    elif flip:
        s4 = (f"Confidence is {conf}: the result sits close to a boundary, and {flip['text'][0].lower() + flip['text'][1:]}")
    else:
        s4 = f"Confidence is {conf}, because the inputs sit within 25% of a regime boundary."
    return {"headline": forecast["narrative"]["headline"],
            "briefing": " ".join([s1, s2, s3, s4]),
            "uncertainty": s4}
