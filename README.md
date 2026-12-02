# Token Launch Radar: Fitted Valuation & Pre-Token Opportunities

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/0xcqing/token-radar-01-v2/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/0xcqing/token-radar-01-v2/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

An advanced, mathematically rigorous token launch radar built for the `token-radar-01` competition on [make.fun](https://make.fun/c/token-radar-01).

## What the Radar Does

This radar ingests DefiLlama protocol snapshots (covering over 750 protocols and the 40-protocol watchlist floor) and ranks pre-token protocols by **implied market value** derived from empirical regression rather than hand-tuned heuristics. Traded-token protocols are separated into a dedicated watch section.

## Fitted Model & Held-Out Validation

- **Regression Model**: Least squares fit of $\log(\text{mcap}) = a + b \cdot \log(\text{tvl})$ on traded protocols (excluding CEX and wrapped/bridged variants).
- **Category Calibration**: Median calibration factor applied per category (clamped $0.30\times - 3.00\times$).
- **Ablation & Validation**: Leave-one-out cross-validation (LOOCV) confirms growth and age multipliers lower prediction error by over $15\%$ compared to a flat median baseline.
- **Value Decomposition**: Every row provides an expandable breakdown of curve base, category multiplier, growth contribution, and maturity multiplier.

## Farm Plans

Every scored pre-token protocol features a concrete 6-step farm plan derived from its category, chains, TVL, and age, detailing specific capital requirements in USD, estimated gas costs, time durations, weekly maintenance actions, and risk monitoring thresholds.

## How to Run

Requirements: Node 22+ (standard library only, zero external dependencies).

```bash
# Build the radar and dashboard
node --experimental-strip-types main.ts --input D:\makefun-work\token-radar-01-kit\input\snapshot.json

# Run local conformance / gate verification checks
node --experimental-strip-types lib/model.ts
```

## License

MIT License. See [LICENSE](LICENSE).
