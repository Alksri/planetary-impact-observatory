# IMPACT — Planetary Collision Observatory

A multi-page, planet-themed web prototype that forecasts **planetary collision outcomes** using the **Gemini API** and replays them in a deterministic 2D Canvas animation.

> Educational prototype (not an N-body/SPH solver). Results are first-order estimates.

## Features
- **Gemini-only AI pipeline** (`google-genai`): Analyst → schema/validator + repair → Critic → Interpreter (strict JSON).
- **7 collision regimes:** bounce, merge, accretion, hit-and-run, cratering, disruption, supercatastrophic.
- **Planet-themed UI/UX:** animated starfield + hero planet, multi-page site (Home / Simulator / Regime Atlas / How It Works).
- **Realistic 2D replay:** deterministic Canvas simulation (approach → impact flash/shockwave → debris → settle) driven by forecast JSON.
- **Real presets:** Theia→Earth, DART→Dimorphos, Chicxulub→Earth, Shoemaker–Levy 9→Jupiter.
- **Transparent fallback:** if Gemini is unavailable, a local analytic engine (same decision tree) runs and the UI labels it clearly.

## Run locally
**Requirements:** Python 3.10+.

```bash
pip install google-genai
# add your key
# Windows PowerShell:
#   Copy-Item .env.example .env  (then edit .env)
# or create .env with:
#   GEMINI_API_KEY=your_key_here

python app.py
```

Open the printed URL (default): http://127.0.0.1:8000

## Project structure
```text
app.py            # stdlib server + Gemini pipeline + validation/critic/repair + caching
prompts.py        # analyst/critic/repair/interpreter prompts
schema.py         # JSON schemas + validator
physics.py        # local analytic decision tree (labeled fallback)
static/
  index.html      # landing page
  simulate.html   # simulator workbench
  atlas.html      # regime atlas
  about.html      # how it works
  scene.html      # deterministic Canvas collision replay
  styles.css      # shared styles
  site.js         # shared UI (starfield/nav/status)
```

## Project report

A 23-page, plain-language write-up of everything built — the idea, the physics, the design, the animation, the Gemini pipeline, the bugs fixed and the GitHub setup: [`IMPACT-Project-Report.pdf`](IMPACT-Project-Report.pdf) (source: [`report/report.html`](report/report.html)).

## Contributors

- **[@Alksri](https://github.com/Alksri)** — project lead: architecture, Gemini pipeline, simulator, UI/UX
- **[@sonakshisingha89-cmd](https://github.com/sonakshisingha89-cmd)** — co-maintainer: project partner, review, testing, documentation

See [CONTRIBUTORS.md](CONTRIBUTORS.md) for details and contribution guidelines.

## Notes
- Put your Gemini key in `.env` (`GEMINI_API_KEY=...`). `.env` is gitignored.
- Model names auto-discover; override with `GEMINI_MODEL` / `GEMINI_CHEAP` in `.env` if needed.
- Outputs/cache are stored locally (`cache/`, `outputs/`) and are gitignored.