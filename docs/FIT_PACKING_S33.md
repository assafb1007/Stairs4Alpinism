# v1.0.5 FIT diagnostic contract — S33 wire format
Six numerical float32 integer payloads, no bit reinterpretation. 142/144 allocated bits. Native HR, altitude and timestamps remain standard FIT fields. 20 manifest outputs including six unchanged logged resources.

| Resource | Bits | Field | Encoding |
|---|---|---|---|
|logPack1|0–1|Lazy state|0 LEVEL,1 ASC,2 DESC|
|logPack1|2–8|rounded Battery|0–100 percent|
|logPack1|9–22|remaining seconds|0–10800, 16383 unavailable; 10800 cap|
|logPack2|0–10|HR slope|−100..100 BPM/min, offset +100, x10; 2047 missing, 2046 overflow|
|logPack2|11–22|remaining altitude|0–3000 m, rounded; 4095 missing, 4094 overflow|
|logPack3|0–11|OPT|0–4094 m/h rounded, 4095 unavailable/overflow|
|logPack3|12–23|raw live PACE|same; not UI-smoothed|
|logS33Pack4|0–9|EFF|0–20, x50; 1023 missing, 1022 overflow|
|logS33Pack4|10–19|fractional Battery|0–100, x10; same sentinels|
|logS33Pack4|20–23|segment event|0 none,1 start,2 commit,3 reject,4 merge|
|logS33Pack5|0–13|committed gain|0–1638.1m, x10; 16383 missing,16382 overflow|
|logS33Pack5|14–23|provisional gain|0–102.1m, x10; 1023 missing,1022 overflow|
|logS33Pack6|0–1|Fast state|0 LEVEL,1 ASC,2 DESC|
|logS33Pack6|2–13|raw OPT|0–4094 m/h rounded; 4095 unavailable/overflow|
|logS33Pack6|14–23|Battery rate|0–10.21 pp/min, x100; 1023 missing,1022 overflow|

Battery rate is commanded ASC depletion before zero clamp, zero outside eligible ASC. Nonlinear rates above 10.21 pp/min use existing overflow code 1022; no truncation in model. Recovery during LEVEL/DESC is reflected in Battery values, not independently logged or encoded as negative drain. Cumulative drain is net depletion since start. Cumulative drain UI is separate nonlogged output. In v1.0.4 raw OPT during override was override target; v1.0.5 removes the override. Logging limits are not model clamps. Decoder tools/step33_fit_decoder.py retains backwards compatibility and independent partial channel validity; raw codes retained, missing/overflow may be combined in decoded status. No dedicated cycle field. Reconstruct retrospective start from native altitude and Fast state (12s lookback, latest strict minimum), endpoint maximum finite Fast ASC altitude within the segment; provisional gain uses this retained peak, raw PACE still uses current altitude. Prediction uses 20-second interval-start snapshots; reconstructing from quantized logs is not exact runtime replay. Gap/end events may not export separately. Preserve native session totals and time-weight HR by actual sample intervals. Never duplicate native fields. No FIT wire-format changes in v1.0.2.

In v1.0.3 Prediction snapshots use real elapsed timestamps; short forward gaps (delta <=20 s) preserve history. No changes to wire fields, packing or decoder.

In v1.0.4, the nonlogged UI resource `uiRestLeft` is reused for a state stopwatch (-1 hidden, otherwise 3*seconds+Lazy-state). This is not a FIT field and has no effect on the six S33 packed outputs, decoder, parser or native FIT fields. The held display timer is not directly logged. Exact UI reconstruction requires replay of the runtime inputs, including continuity; do not infer exact displayed timer from Fast state.

In v1.0.5 logged OPT and raw OPT refer to OPT Active. OPT Total is UI-only (uiOptTotal replaces unused uiCurrentPace); reconstruct from exact runtime state and elapsed observations, not from quantized OPT alone. S33 decoder and wire format unchanged.
