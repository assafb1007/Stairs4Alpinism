# v1.0.4 — 2026-12-03 — DEVELOPMENT CANDIDATE

- Base: v1.0.3 candidate. Platform manifest 0.73.
- Extend existing rest stopwatch to ASC/DESC/LEVEL (Lazy), show at six seconds. Hold last eligible completed segment for ten processed seconds while new segment counts independently. New eligible completion supersedes prior hold; short segments do not. Clear stopwatch on clock discontinuity or invalid clock. Display only.
- Render count on the correct A/R/D row; retain percentages and colors. Format seconds or m:ss. Reuse existing nonlogged uiRestLeft with atomic state/count encoding.
- Widen cumulative drain label 100px -> 120px with unchanged center/font/color/suffix. Actual watch clipping fix pending.
- No physiological, movement, pace, Prediction, FIT wire-format, parser or decoder change. 20 outputs / 6 logged outputs unchanged.
- Targeted host checks pass; no Builder or physical watch test for this build and no full freeze regression.
