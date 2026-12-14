# v1.0.3 development candidate — 2026-12-03
- Prediction now stores interval-start timestamps in one additional fixed 60-slot ring, allocated at exercise START. Actual elapsed age, 20-second sampling, maximum 1200-second window.
- Preserve Prediction history and readiness on positive clock deltas <=20 seconds; reset on invalid/backward clock or delta >20 seconds. Threshold is provisional, chosen as one existing sampling interval. Other discontinuity handling unchanged; no imputed sensor or Battery/gain samples.
- Unchanged Prediction formulas, readiness threshold, three-hour cap, Battery, OPT, Fast/Lazy, gain, UI and S33 wire format. Manifest platform version 0.72.
- Targeted host tests passed; watch build/runtime and full freeze regression pending. Not frozen.
