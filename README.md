# Prot Stock · v0.0.0

Personal PWA for end-of-day analysis of a curated Vietnamese stock universe.

## Product boundaries

- Permanently personal, single-user, non-commercial application for Prot.
- The current active trading universe is the 277 symbols in `data/universe.csv`, including TLG. The manifest may change when Prot chooses.
- End-of-day processing only; no real-time market data.
- Daily, weekly, and monthly analysis.
- Deterministic, versioned rules and explainable price-pattern detection.
- Supabase for Postgres/Auth, GitHub Actions for batch jobs, and Vercel for deployment.

## Current release

Prot Stock restarts its current release numbering at v0.0.0. Stock and VN-Index OHLCV use public VCI endpoints directly, with direct KBS as a whole-series fallback. No vnstock SDK, API key or data subscription is required. The full historical programme starts on 1 January 2021. EOD calculations use the selected vendor's reported prices and volume without a separate corporate-action reconciliation gate. Source and data revision remain recorded. See [v0.0.0 release plan and checklist](docs/release-v0.0.0.md). Historical revision IDs remain available for reproducibility.

The Thị trường page has a Sức mạnh dẫn dắt tab that charts one universe symbol against VN-Index with a normalized Relative Strength line from 2021. See [Sức mạnh dẫn dắt](docs/suc-manh-dan-dat.md).

## Historical development

Windows provides the full research workspace. iPhone navigation prioritizes Overview, Watchlist and Journal, with remaining tools in the account menu according to account permissions.

Investment theses have immutable versions and conflict detection. Journal decisions retain their original system evidence and thesis version. Watchlist and new journal entries retain pending changes on the device for retry after connection failures.

Backtests use the live engine dispatcher and policy, VND cash accounting, indicator warm-up, next-session open execution and lot-level T+2 afternoon settlement constraints. Portfolio NAV replays transactions and capital movements chronologically. Database RPCs provide atomic, idempotent capital/trade writes and complete report histories beyond REST row limits.

Daily processing uses balanced shards, bounded retries, heartbeat checks and explicit COMPLETE/PARTIAL publication status. Analysis and screening queries are bounded and share a publication date/revision.

See [v4 release notes and validation](docs/release-v4.0.0.md).

## Version 4.1

The interface uses Plus Jakarta Sans and Inter, restores layered glass surfaces, improves light-theme contrast and control sizing, and adds a concise takeaway to stock analysis. The full UI acceptance criteria are in [the v4.1 specification](docs/ui-ux-v4-1-polish-specification.md).

Version 4.1.1 groups signal research into four tabs, unifies table filters and pagination, restores the v3 Watchlist and mobile bars, and refreshes the decision journal timeline.

See:

- [Phase 0 specification](docs/phase-0-spec.md)
- [Phase 1 data foundation](docs/phase-1-data-foundation.md)
- [Phase 2 core analysis](docs/phase-2-core-analysis.md)
- [Phase 3–5 implementation](docs/phases-3-5.md)
- [Pattern engine specification](docs/pattern-engine-spec.md)
- [Initial universe](data/universe.csv)

## Planned phases

1. Data foundation — implemented
2. Core analysis and pattern engine — implemented
3. Screener and rules — implemented in code
4. Backtesting — engine and result workspace implemented
5. Portfolio and journal — implemented in code

## Scope limits

- No backup infrastructure is included, as requested.
- Backtests use the selected vendor's historical price series and the stated execution assumptions.
- Historical sector statistics use the stored/current sector classification.
- Market Health and pattern scores are heuristics, not win probabilities. Prot Flow is a price/volume pressure measure, not identified or net investor flows.
- No new paid service or native app is required. Provider and free hosting limits still apply.

## Data source

- Independent CAN SLIM and price-cycle modules reuse stored EOD prices. C/A/N/I
  remain owner-verified checklists, with sources, reporting periods, expiry and
  device-local drafts; no automatic fundamental feed is enabled. See
  [module policy and rollout](docs/growth-and-cycle-modules.md).

- EOD OHLCV uses direct public VCI by default. KBS is used when VCI fails, with a whole-series source switch. New bars record their source, fetch time, price unit, and adapter version.
- The provisional vnstock/VCI fundamentals collector is disabled, and its old rows are hidden from stock analysis. Historical records remain in the database for audit.
- Monthly context, weekly setup, and daily trigger research runs in a shadow funnel. It does not change live signals while historical outcomes and corporate-action coverage are being validated.
- Champion–Challenger v2 research uses separate shadow assessments and matured T+2 outcome cohorts. Shadow records never enter Champion signals, alerts, or portfolio transactions. The baseline audit requires verified historical price coverage before its parameters can be treated as measured results.
