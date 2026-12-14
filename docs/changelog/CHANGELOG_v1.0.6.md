# v1.0.6 development candidate — 2026-12-14

- Replace OPT Total per-second history arrays with 15 elapsed-minute buckets (ASC and valid observation counts), current minute scalar counters, and aggregate totals.
- Initialize all 30 slots at START; no growth or diagnostic prefill.
- Approximate rolling window by excluding up to 59 oldest seconds; preserve formula, one-second observation resolution and updates.
- Platform 0.77; UI, S33, Battery, Prediction, OPT Active and other algorithms unchanged.
- Host validation in docs/tests/V1.0.6_VALIDATION.md; Builder, physical runtime and freeze pending.
