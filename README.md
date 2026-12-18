# IMPACT — Planetary Collision Observatory

A multi-page, planet-themed web prototype that forecasts **planetary collision outcomes** using the **Gemini API** and replays them in an interactive 3D WebGL scene with a 2D Canvas fallback.

> Educational prototype (not an N-body/SPH solver). Results are first-order estimates.

## Features
- **Gemini-only AI pipeline** (`google-genai`): Analyst → schema/validator + repair → Critic → Interpreter (strict JSON).
- **7 collision regimes:** bounce, merge, accretion, hit-and-run, cratering, disruption, supercatastrophic.
- **Solar system menu** — select a planet, drag to orbit, scroll or pinch to zoom, and press Escape to return. The controls pause or accelerate the orbits, change the simulated day and toggle full screen. Four encounter cards open the simulator.
- **Interactive replay** — drag or use the arrow keys to orbit, use +/− to zoom with the canvas focused, and select Recenter to reset. The 3D button switches to a 2D view. WebGL is optional. The replay uses artistic time and size scaling to illustrate forecast outcomes.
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
  index.html      # planetary collision landing page
  galaxy.html     # Our Solar System menu and solar system explorer
  demo.js         # shared collision demo dialog
  solar.js        # orbit projection, camera, labels and time controls
  globes.js       # textured WebGL planets and rings
  solar.css       # responsive solar system menu
  simulate.html   # simulator workbench
  atlas.html      # regime atlas
  about.html      # how it works
  scene.html      # deterministic Canvas collision replay
  styles.css      # shared styles
  site.js         # shared navigation and engine status
  tour.html       # captioned video walkthrough and chapter links
```

## Solar system display

The menu uses circular paths with illustrative starting positions, compressed sizes and distances, and artistic rotation speeds. Day zero is the beginning of the animation. Changing the timeline affects only the display. Collision presets use their own input values.

Planetary maps in `static/assets/planets/` are from [Solar System Scope](https://www.solarsystemscope.com/textures/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). IMPACT applies lighting, cloud blending and procedural ring shading at render time. Rounded planetary radii and orbital periods are based on [JPL Solar System Dynamics](https://ssd.jpl.nasa.gov/planets/phys_par.html).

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
