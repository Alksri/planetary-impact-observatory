# -*- coding: utf-8 -*-
"""IMPACT — Planetary Collision Observatory.

One file, standard library server, one external service: the Gemini API.
Run:  python app.py      then open http://127.0.0.1:8000
"""
import hashlib
import json
import math
import os
import re
import socket
import sys
import threading
import time
import traceback
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

# ----------------------------------------------------------------- .env
def load_env(path: Path):
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ[k.strip()] = v.strip().strip('"').strip("'")

load_env(ROOT / ".env")
# A machine-level gateway override would silently hijack the SDK; make sure the
# client talks to Google's endpoint.
for _k in ("GOOGLE_GEMINI_BASE_URL", "GOOGLE_GENAI_BASE_URL", "GOOGLE_GENAI_USE_VERTEXAI"):
    os.environ.pop(_k, None)

from google import genai                    # noqa: E402
from google.genai import types             # noqa: E402
import prompts                              # noqa: E402
import schema                               # noqa: E402
import physics                              # noqa: E402

API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
API_BASE = "https://generativelanguage.googleapis.com"
CACHE_DIR = ROOT / "cache"
OUT_DIR = ROOT / "outputs"
STATIC_DIR = ROOT / "static"
CACHE_DIR.mkdir(exist_ok=True)
OUT_DIR.mkdir(exist_ok=True)
STATIC_DIR.mkdir(exist_ok=True)

COMP = {"rock", "ice", "iron"}
STRENGTH = {"intact", "fractured", "rubble"}

# ----------------------------------------------------------------- client
_client = None
if API_KEY:
    try:
        _client = genai.Client(api_key=API_KEY,
                               http_options=types.HttpOptions(base_url=API_BASE, timeout=120000))
    except Exception as exc:                # pragma: no cover
        print("client init failed:", exc)

_lock = threading.Lock()
_state = {"mode": None, "detail": "", "checked": 0.0,
          "analyst": None, "cheap": None, "project": ""}


def friendly_error(exc: Exception) -> str:
    msg = str(exc)
    code = ""
    m = re.search(r"\b(400|401|403|404|429|500|503)\b", msg)
    if m:
        code = m.group(1)
    mm = re.search(r"'message':\s*\"([^\"]+)\"", msg) or re.search(r'"message":\s*"([^"]+)"', msg)
    short = mm.group(1) if mm else msg.strip().splitlines()[0][:240]
    status = ""
    ms = re.search(r"\b([A-Z_]{4,})\b\.\s*\{", msg)
    if ms:
        status = ms.group(1)
    out = " ".join(x for x in (code, status, "— " + short if short else "") if x).strip()
    if code == "403" and "suspended" in msg.lower():
        out += "  |  The key is valid but its Google Cloud project is suspended. Put a key from a project in good standing into planetary-impact/.env and restart."
    elif code == "400" and "api key" in msg.lower():
        out += "  |  The API key was rejected as malformed. Check GEMINI_API_KEY in .env."
    elif code == "429":
        out += "  |  Rate limit reached: wait a moment or switch GEMINI_MODEL to a Flash model in .env."
    return out[:520]


def _rank(name: str):
    m = re.search(r"gemini-(\d+(?:\.\d+)?)", name)
    ver = float(m.group(1)) if m else 0.0
    stable = 0 if any(t in name for t in ("preview", "exp", "-latest")) else 1
    return (stable, ver, -len(name))


def resolve_models(client):
    names = []
    for m in client.models.list():
        n = (m.name or "").split("/")[-1]
        if n.startswith("gemini"):
            names.append(n)
    bad = ("tts", "image", "embedding", "audio", "live", "native", "vision",
           "learnlm", "robotics", "computer-use", "veo", "imagen")
    cand = [n for n in names if not any(b in n for b in bad)]
    pros = sorted([n for n in cand if "pro" in n], key=_rank, reverse=True)
    flashes = sorted([n for n in cand if "flash" in n], key=_rank, reverse=True)
    env_a = os.environ.get("GEMINI_MODEL", "").strip()
    env_c = os.environ.get("GEMINI_CHEAP", "").strip()
    analyst = env_a if env_a in names else (pros[0] if pros else (flashes[0] if flashes else None))
    cheap = env_c if env_c in names else (flashes[0] if flashes else analyst)
    return analyst, cheap, names


def engine_status(force: bool = False) -> dict:
    with _lock:
        now = time.time()
        fresh = _state["mode"] and (now - _state["checked"] < 600) and not force
        if not fresh:
            _state.update(mode=None, detail="", analyst=None, cheap=None)
            if not API_KEY:
                _state.update(mode="offline", detail="No GEMINI_API_KEY configured in planetary-impact/.env")
            elif _client is None:
                _state.update(mode="offline", detail="Gemini client could not be initialised")
            else:
                try:
                    analyst, cheap, names = resolve_models(_client)
                    if not analyst:
                        raise RuntimeError("This API key cannot list any Gemini text model.")
                    _client.models.generate_content(
                        model=cheap, contents="Reply with the single word: ok",
                        config=types.GenerateContentConfig(temperature=0.0, max_output_tokens=16))
                    _state.update(mode="gemini", analyst=analyst, cheap=cheap,
                                  detail=f"{analyst} + {cheap}", project="")
                except Exception as exc:
                    _state.update(mode="offline", detail=friendly_error(exc))
            _state["checked"] = time.time()
        return {"engine": "gemini" if _state["mode"] == "gemini" else "offline",
                "mode": _state["mode"] or "offline",
                "detail": _state["detail"],
                "analyst": _state["analyst"], "cheap": _state["cheap"],
                "model_pool": None,
                "checked": _state["checked"],
                "api_base": API_BASE}


def go_offline(exc: Exception):
    with _lock:
        _state.update(mode="offline", detail=friendly_error(exc), checked=time.time())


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


# ----------------------------------------------------------------- gemini calls
def _cfg(system, schema_dict, temp):
    kw = dict(system_instruction=system, temperature=temp,
              response_mime_type="application/json")
    try:
        return types.GenerateContentConfig(response_json_schema=schema_dict, **kw)
    except TypeError:                       # older SDKs
        return types.GenerateContentConfig(response_schema=schema_dict, **kw)


def _call_json(model, contents, cfg, tries=3):
    last = None
    for i in range(tries):
        try:
            r = _client.models.generate_content(model=model, contents=contents, config=cfg)
            txt = (r.text or "").strip()
            txt = re.sub(r"^```(?:json)?\s*|\s*```$", "", txt)
            return json.loads(txt)
        except Exception as exc:
            last = exc
            if "429" in str(exc) or "503" in str(exc) or "500" in str(exc):
                time.sleep(1.5 * (2 ** i))
                continue
            if isinstance(exc, json.JSONDecodeError):
                continue
            raise
    raise last


def run_gemini(inp, st):
    t0 = time.time()
    analyst_cfg = _cfg(prompts.ANALYST_PROMPT, schema.FORECAST_SCHEMA, 0.3)
    critic_cfg = _cfg(prompts.CRITIC_PROMPT, schema.CRITIC_SCHEMA, 0.0)
    interp_cfg = _cfg(prompts.INTERPRETER_PROMPT, schema.INTERP_SCHEMA, 0.4)
    payload = json.dumps(inp)
    rounds, issues = 0, []

    f = _call_json(st["analyst"], payload, analyst_cfg)
    critic = {"verdict": "fail", "issues": []}
    for _ in range(3):
        errs = schema.validate(f)
        if errs:
            f = _call_json(st["analyst"], payload + "\n\n" + prompts.REPAIR_PROMPT.format(
                err="; ".join(errs), prev=json.dumps(f)), analyst_cfg)
            rounds += 1
            continue
        critic = _call_json(st["cheap"], json.dumps({"INPUT": inp, "FORECAST": f}), critic_cfg)
        issues = critic.get("issues", []) or []
        if critic.get("verdict") == "pass":
            f.setdefault("revisions", []).append("critic: pass")
            break
        f.setdefault("revisions", []).extend(
            f"{i.get('field', '?')}: {i.get('fix', '')}" for i in issues)
        f = _call_json(st["analyst"], payload + "\n\n" + prompts.REPAIR_PROMPT.format(
            err=json.dumps(issues), prev=json.dumps(f)), analyst_cfg)
        rounds += 1
    else:
        f.setdefault("revisions", []).append(f"critic: unresolved after {rounds} repair rounds")

    try:
        briefing = _call_json(st["cheap"], json.dumps(f), interp_cfg)
    except Exception:
        tmp = dict(f)
        tmp["_facts"] = {}
        briefing = physics.interpret(inp, tmp)
        briefing["briefing"] = briefing["briefing"].replace(
            "Confidence is", "Confidence is", 1)
    return {"engine": "gemini", "engine_note": f"{st['analyst']} (analyst) · {st['cheap']} (critic, interpreter)",
            "forecast": f, "critic": {"verdict": critic.get("verdict", "fail"),
                                      "issues": issues, "recomputed": critic.get("recomputed", {})},
            "briefing": briefing, "rounds": rounds,
            "elapsed_ms": int((time.time() - t0) * 1000)}


def run_offline(inp):
    t0 = time.time()
    f = physics.analyse(inp)
    facts = f.pop("_facts", None)
    c = physics.critique(inp, f)
    tmp = dict(f)
    tmp["_facts"] = facts
    b = physics.interpret(inp, tmp)
    st = engine_status()
    return {"engine": "offline", "engine_note": st["detail"],
            "forecast": f, "critic": c, "briefing": b, "rounds": 0,
            "elapsed_ms": int((time.time() - t0) * 1000)}


def log_event(rec: dict):
    try:
        with open(OUT_DIR / "log.jsonl", "a", encoding="utf-8") as fh:
            fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
    except Exception:
        pass


def predict(raw: dict) -> dict:
    inp, errs = clean_inputs(raw)
    if errs:
        return {"ok": False, "error": " ".join(errs)}
    st = engine_status()
    ck = hashlib.sha1((json.dumps(inp, sort_keys=True) + "|" + st["engine"] + "|" +
                       str(st["analyst"])).encode()).hexdigest()[:14]
    cpath = CACHE_DIR / f"{ck}.json"
    if cpath.exists():
        try:
            out = json.loads(cpath.read_text(encoding="utf-8"))
            out["cached"] = True
            return {"ok": True, **out}
        except Exception:
            pass
    if st["engine"] == "gemini":
        try:
            out = run_gemini(inp, st)
        except Exception as exc:
            traceback.print_exc()
            go_offline(exc)
            out = run_offline(inp)
            out["engine_note"] = "Gemini call failed; offline engine used: " + friendly_error(exc)
    else:
        out = run_offline(inp)
    out["cached"] = False
    out["inputs"] = inp
    out["input_hash"] = ck
    cpath.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    log_event({"t": time.strftime("%Y-%m-%d %H:%M:%S"), "engine": out["engine"],
               "regime": out["forecast"]["regime"], "rounds": out.get("rounds", 0),
               "ms": out.get("elapsed_ms", 0), "hash": ck,
               "revisions": out["forecast"].get("revisions", [])})
    return {"ok": True, **out}


def generate_scene(forecast: dict) -> dict:
    st = engine_status()
    if st["engine"] != "gemini":
        return {"ok": False, "error": "Gemini is unavailable: " + st["detail"]}
    try:
        cfg = types.GenerateContentConfig(system_instruction=prompts.SIMULATOR_PROMPT,
                                          temperature=0.35, max_output_tokens=24000)
        r = _client.models.generate_content(model=st["analyst"],
                                            contents=json.dumps(forecast), config=cfg)
        html = (r.text or "").strip()
        html = re.sub(r"^```(?:html)?\s*|\s*```$", "", html)
        if "<html" not in html.lower() or "<canvas" not in html.lower():
            return {"ok": False, "error": "The model did not return a complete HTML document."}
        (STATIC_DIR / "scene_gen.html").write_text(html, encoding="utf-8")
        return {"ok": True, "url": "/static/scene_gen.html"}
    except Exception as exc:
        return {"ok": False, "error": friendly_error(exc)}


# ----------------------------------------------------------------- http
class Handler(SimpleHTTPRequestHandler):
    server_version = "Impact/1.0"

    def send_error(self, code, message=None, explain=None):
        if code != 404 or self.command not in ("GET", "HEAD"):
            return super().send_error(code, message, explain)
        if self.path.startswith("/api/"):
            return self._json(404, {"ok": False, "error": "Unknown endpoint"})
        body = (STATIC_DIR / "404.html").read_bytes()
        self.send_response(404)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def send_head(self):
        if self.path.split("?")[0] in ("/404.html", "/static/404.html"):
            return self.send_error(404)
        return super().send_head()

    def send_response(self, code, message=None):
        self._status = code
        super().send_response(code, message)

    def end_headers(self):
        path = self.path.split("?")[0]
        policy = "no-store"
        if self._status < 400 and self.command in ("GET", "HEAD") and not path.startswith("/api/"):
            policy = "no-cache"
            if path.endswith((".jpg", ".webp", ".png", ".svg", ".mp4")):
                policy = "public, max-age=86400"
        self.send_header("Cache-Control", policy)
        if self._status < 400 and path.endswith(".mp4"):
            self.send_header("Accept-Ranges", "bytes")
        super().end_headers()

    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _read_json(self):
        try:
            n = int(self.headers.get("Content-Length", 0) or 0)
            return json.loads(self.rfile.read(n) or b"{}")
        except Exception:
            return None

    def translate_path(self, path):
        # serve the static folder at both / and /static/
        if path.startswith("/static/"):
            path = "/" + path[len("/static/"):]
        return super().translate_path(path)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path.endswith(".mp4") and "Range" in self.headers and "If-Range" not in self.headers:
            match = re.fullmatch(r"bytes=(\d{0,18})-(\d{0,18})", self.headers["Range"])
            video = Path(self.translate_path(self.path))
            if match and any(match.groups()) and video.is_file():
                size = video.stat().st_size
                first, last = match.groups()
                start = int(first) if first else max(0, size - int(last))
                end = min(int(last), size - 1) if first and last else size - 1
                if start > end:
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{size}")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                remaining = end - start + 1
                self.send_response(206)
                self.send_header("Content-Type", "video/mp4")
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
                self.send_header("Content-Length", str(remaining))
                self.end_headers()
                try:
                    with video.open("rb") as stream:
                        stream.seek(start)
                        while remaining:
                            chunk = stream.read(min(remaining, 65536))
                            if not chunk:
                                break
                            self.wfile.write(chunk)
                            remaining -= len(chunk)
                except (BrokenPipeError, ConnectionResetError):
                    pass  # Browser sought to another chapter.
                return
        if path == "/api/status":
            force = "refresh=1" in self.path
            return self._json(200, engine_status(force=force))
        if path == "/api/scene":
            return self._json(405, {"error": "POST a forecast to /api/scene"})
        return super().do_GET()

    def do_POST(self):
        path = self.path.split("?")[0]
        body = self._read_json()
        if path == "/predict":
            if body is None:
                return self._json(400, {"ok": False, "error": "Body is not valid JSON"})
            try:
                return self._json(200, predict(body))
            except Exception as exc:
                traceback.print_exc()
                return self._json(500, {"ok": False, "error": f"Server error: {exc}"})
        if path == "/api/scene":
            if not isinstance(body, dict) or "regime" not in body:
                return self._json(400, {"ok": False, "error": "Send the forecast JSON"})
            return self._json(200, generate_scene(body))
        if path == "/api/status":
            return self._json(200, engine_status(force=True))
        return self._json(404, {"ok": False, "error": "Unknown endpoint"})

    def log_message(self, fmt, *args):
        if "/api/" in (args[0] if args else ""):
            return
        sys.stderr.write("  %s\n" % (fmt % args))


def free_port(start=8000):
    for p in range(start, start + 20):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", p)) != 0:
                return p
    return start


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    port = int(os.environ.get("PORT", "0") or 0) or free_port(8000)
    st = engine_status(force=True)
    print()
    print("  IMPACT — Planetary Collision Observatory")
    print("  " + "-" * 46)
    if st["engine"] == "gemini":
        print(f"  Engine   : Gemini live  ({st['detail']})")
    else:
        print("  Engine   : OFFLINE FALLBACK (analytic)")
        print(f"             {st['detail']}")
    print(f"  Open     : http://127.0.0.1:{port}")
    print("  Stop     : Ctrl+C")
    print()
    srv = ThreadingHTTPServer(("127.0.0.1", port), partial(Handler, directory=str(STATIC_DIR)))
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\n  stopped.")


if __name__ == "__main__":
    main()
