import { loadPyodide } from "pyodide";
import { readFileSync } from "node:fs";

async function initialize() {
  const py = await loadPyodide();
  for (const file of ["physics.py", "validation.py"]) {
    py.FS.writeFile(file, readFileSync(file));
  }
  return py.runPython(`
import json, physics, time
from validation import clean_inputs

def predict(body):
    start = time.monotonic()
    inputs, errors = clean_inputs(json.loads(body))
    if errors:
        return json.dumps(dict(ok=False, error=" ".join(errors)))
    forecast = physics.analyse(inputs)
    facts = forecast.pop("_facts", None)
    critic = physics.critique(inputs, forecast)
    briefing = physics.interpret(inputs, dict(forecast, _facts=facts))
    return json.dumps(dict(ok=True, engine="offline", engine_note="Analytic physics engine",
        inputs=inputs, forecast=forecast, critic=critic, briefing=briefing,
        rounds=0, cached=False, elapsed_ms=int((time.monotonic()-start)*1000)))
predict
`);
}

let engine;
export default async function handler(request) {
  if (request.method !== "POST") return new Response(null, {status: 405});
  const body = await request.json().catch(() => null);
  engine ??= initialize();
  const predict = await engine;
  return new Response(predict(JSON.stringify(body)), {
    headers: {"Content-Type":"application/json", "Cache-Control":"no-store"}
  });
}
