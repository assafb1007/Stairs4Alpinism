# Stairs4Alpinism (S4A)

A real-time SuuntoPlus training application for measuring stair-climbing performance and tracking preparation for mountaineering.

## Motivation

Stairs4Alpinism was born out of a personal need. Living in a city without regular access to mountain terrain, I wanted a practical, measurable way to assess my fitness and track my progress toward alpine climbing.

By turning ordinary staircase workouts into measurable training sessions, the application aims to bridge the gap between urban training and the physical demands of mountaineering.

## Watch display

<img src="images/watch_display.jpg" width="350" alt="Historical v1.0.6 display on a Suunto Race 2">

| Field | Meaning |
|---|---|
| Elapsed time | Time since exercise START. |
| Cycles | Number of detected ascent cycles, including the first ascent. A confirmed descent of at least 2 m rearms the counter; active statistics start after a qualifying 2 m ascent or descent. |
| A / R / D | Percentage of classified time spent ascending, level/resting or descending, respectively. LEVEL does not necessarily mean physical rest. |
| Segment timer | Duration of an eligible movement segment, shown beside its A/R/D row. The completed duration remains visible briefly after a transition. |
| ASC / LEVEL / DESC | Current vertical movement state, using the faster altitude-based detector. |
| Heart | Current heart rate (BPM). |
| Mountain | Actual accumulated ascent, followed by Alpine Gain in parentheses (ascent + 0.35 × stair descent). |
| Climb (m/h) | Smoothed active vertical climbing speed. Last valid climbing pace is held during rest/descent. |
| Alpine (m/h) | Alpine Gain divided by elapsed active workout time, including descent and rest. |
| Pace scale | Blue: below 90% of reference pace; green: 90–110%; red: above 110%. |
| Orange/yellow marker | Climb pace relative to fixed target 333 m/h. |
| White marker | Alpine pace relative to fixed target 333 m/h. |
| Body / Battery | Model-estimated remaining physical capacity, initialized to 100%. Green: 80–100%; yellow: 30–79%; red: below 30%, using the rounded displayed percentage. |
| %/hr | Cumulative net capacity depletion per hour since active workout start; may decrease with recovery. |
| Est. Power Remaining | Estimated additional activity time and equivalent Alpine Gain based on observed workload and depletion. Time is capped at three hours. `--` means insufficient information or unavailable prediction. |

Battery uses an experimental base-plus-linear HR drain for ascent and descent; recovery only on LEVEL. Alpine equivalence and capacity estimates are not validated physiological measures.

## Compatibility and testing

**All physical watch tests were conducted exclusively on the Suunto Race 2.** Compatibility, runtime stability and data accuracy on other Suunto watch models have not been verified.

Current software: **v1.0.7 candidate** (Suunto platform version 0.82). Host tests passed; full candidate physical validation and Builder compilation pending. The previous subscription-order diagnostic was physically accepted. This is not a new frozen release.

## Installation

Extract the release ZIP. The watch application consists of `manifest.json`, `main.js`, `t.html` and `body.png`. Use the SuuntoPlus development/build workflow to import and install the application on a compatible watch, then select it for your exercise. Documentation, images and offline analysis tools are not runtime resources. Availability of installation and publishing depends on the Suunto development environment and account access.

## FIT data and offline analysis

Export the original activity FIT file from Suunto. Standard FIT fields provide native timestamps, heart rate and altitude where available. S4A adds six custom numerical diagnostic channels using its S34 wire format (142 of 144 available bits). These are float32 values carrying exact integer payloads, not reinterpreted float bit patterns.

| Manifest resource | Decoded contents |
|---|---|
| `logPack1` | Lazy movement state, rounded Battery, remaining time |
| `logPack2` | HR slope, remaining Alpine Gain |
| `logS34Pack3` | Alpine Pace, raw Active Pace |
| `logS33Pack4` | Efficiency (EFF), fractional Battery, ascent segment event |
| `logS33Pack5` | Committed and provisional elevation gain |
| `logS34Pack6` | Fast movement state, Alpine Gain, commanded Battery depletion rate |

The FIT export does not directly log cycle count, held stopwatch or smoothed UI climbing pace. Missing and overflow codes are distinct from ordinary values; some decoder statuses combine these conditions. Exact UI replay requires runtime inputs and state, not just quantized diagnostics.

### Decode a FIT file

From the repository root, using Python 3:

```bash
python tools/step34_fit_decoder.py activity.fit --output decoded.json
```

The JSON includes native session and record data, raw packed values, decoded fields, per-field status and channel coverage. Example excerpt from a decoded startup record (unavailable values are `null`):

```json
{
  "movement": "LEVEL",
  "uiBattery": 100,
  "alpinePace": null,
  "alpineGain": null,
  "committedGain": 0.0,
  "provisionalGain": 0.0,
  "uiRemainSec": null,
  "uiRemainAlt": null,
  "pack_errors": {}
}
```

See the [complete S34 FIT specification](docs/FIT_PACKING_S34.md), [decoder](tools/step34_fit_decoder.py) and [native FIT parser](tools/fit_parser.py). Preserve native session totals, use actual timestamps for time-weighted HR, and report gaps rather than assuming a uniform sample rate.

## Technical documentation

- [Current specification](docs/CURRENT_SPEC.md)
- [v1.0.7 changelog](docs/changelog/CHANGELOG_v1.0.7.md)
- [v1.0.7 host validation](docs/tests/V1.0.7_VALIDATION.md)
- Regression scripts and historical validation records are under `docs/tests/`. Some require separate baseline packages and locally supplied FIT fixtures; personal activity FIT files are not distributed here.

## Limitations

S4A is an experimental training tool. Its capacity, fatigue and prediction models are not medically or physiologically validated, and do not establish readiness for high-altitude climbing. The current model uses a fixed HRmax of 177 BPM and is not individually calibrated for general users. Do not use its estimates as safety limits or guarantees of mountain performance.

## Author and copyright

Designed and developed by **[Author name to be confirmed]**.

Copyright (c) 2026 [Copyright holder to be confirmed].

License: not yet selected. No open-source license is granted by this draft notice.
