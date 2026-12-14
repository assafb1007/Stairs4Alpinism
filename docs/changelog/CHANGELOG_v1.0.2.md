# v1.0.2 development candidate — 2026-12-01
- Nonlinear Battery depletion: derived HR anchors and coefficients, no duplicate K.
- HR-dependent recovery during Lazy LEVEL/DESC, maximum 0.5 pp/min.
- Existing filled Battery bricks green/yellow/red; white number and geometry preserved.
- Prediction unchanged; use net Battery loss. FIT wire format unchanged; high drain rate may overflow existing diagnostic range.
- Seven FIT replays and targeted host checks passed; no full regression or watch test. Calibration remains open.
