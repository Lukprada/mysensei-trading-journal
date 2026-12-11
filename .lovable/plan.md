# Build the Finance World: Markets & Macro Desk

## Goal
Turn the trading journal into a personal, cross-asset research terminal: watch assets, follow sourced macro data, record a thesis before the event, and measure how prices reacted. Build it in reliable stages rather than pretending it is a licensed Bloomberg feed.

## Phase 1 — First usable Markets & Macro Desk
- Add a dedicated **Markets** workspace and navigation item, using the current Gold Ring visual system and existing charting dependencies.
- Create a source-aware overview for FX, bonds/rates, equities, and crypto watchlists. Every quote must show provider and last-updated time; show no invented or stale-as-live values when no verified source is connected.
- Add a macro release library and timeline with series name, source, unit, observation period, release timestamp, and revision status. Start with US labor/inflation/GDP, Treasury yields, ECB reference data, and Fed meetings, speeches, statements, and published projection materials.
- Add a private research notebook for each topic: thesis, horizon, supporting drivers, expected asset effect, scenarios, invalidation conditions, source links, and follow-up notes. Record user-entered expectations with their source rather than inventing Wall Street consensus.
- Add a release-reaction journal that links an event, its actual/forecast/prior values when available, selected assets, and the user's dated price-reaction observations.
- Keep research private by default and protect personal watchlists, theses, expectations, and reaction notes with per-user access rules.

## Phase 2 — Formula and chart workbench
- Build a safe point-and-click formula composer for series comparisons, spreads, ratios, percentage changes, and simple moving averages.
- Include the requested **four-week moving average of weekly unemployment claims**, plus adjustable rolling averages and clear frequency/unit alignment. Show formulas and source metadata with every result.
- Plot macro series with selected asset prices and mark release dates; support date ranges and export of the user's derived research.

## Phase 3 — Portfolio and deeper market context
- Add an investment book for stocks, bonds, and crypto the user holds, with quantity, cost basis, thesis, key dates, and sourced fundamentals.
- Add read-only broker imports only after selecting a provider with documented access and acceptable cost; do not enable trade execution in this phase.

## Phase 4 — Sensei and research dataset
- Let Sensei summarize the user's thesis, sourced inputs, relevant event history, and recorded price reactions, while separating facts from interpretation.
- Prepare clean, exportable research records for the user's future studies. Do not train a model on third-party datasets unless their licenses explicitly permit it; FRED's published terms currently restrict use of its content for AI development/training and place limits on storage/archiving, so it must not be used as a model-training corpus. [FRED terms notice](https://fred.stlouisfed.org/news/2024/06/weve-updated-our-terms-of-use-action-requested)

## Data and cost reality
- Use official sources first: [BEA API](https://apps.bea.gov/API/signup/) for national accounts and PCE (requires a key), [BLS public API](https://www.bls.gov/developers/home.htm), [Treasury yield feeds](https://home.treasury.gov/treasury-daily-interest-rate-xml-feed), [ECB SDMX data](https://data.ecb.europa.eu/help/getting-data-web-services-sdmx), and the [Federal Reserve calendar/projection releases](https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm).
- Official macro series are a practical free foundation; live or broad equity, bond, and FX prices plus analyst consensus/news often require provider plans or exchange permissions. The app will label sources and delays, and will not promise real-time prices or consensus without a verified licensed feed. [Exchange data licensing overview](https://www.euronext.com/en/data/pricing-specs-agreements/data-agreements-types)
- Validate reuse, caching, display, and AI-use rights provider by provider before connecting a feed.

## Technical notes
- Add a focused Markets page and small data/formatting utilities; reuse the current React, Supabase, and chart stack.
- Use Lovable Cloud migrations for new private research tables, with explicit grants and row-level access rules. Keep shared provider observations separate from user-owned notes and portfolio records.
- Store series identifiers, release/observation timestamps, units, provider attribution, and revisions so formulas and event studies remain interpretable.
- Add tests for formula rules, including a concrete four-week average example.

## Deferred until the source is selected
- True real-time quotes, paid consensus estimates, licensed news, extensive fundamentals coverage, and broker connections.
- Training or fine-tuning an AI model; this phase prepares user-owned research data, not a trained model.
