# MySensei Trading Journal

**Live app:** https://mysensei-trading-journal.lovable.app

MySensei is a personal trading journal, quantitative analytics workspace, and macro research hub built for active FX and multi-asset traders. It brings execution records, written trade reviews, macro context, and AI coaching into one place instead of splitting them across spreadsheets, notes apps, and separate tools.

## Why I built this

I'm building MySensei to solve my own workflow as a trader:

1. **Strict journaling** — every trade is more than a row in a table. Layered fills can be bundled into one position with shared notes, TradingView chart links, news context, and behavioral context.
2. **Quantitative analysis** — turn raw execution history into structured metrics, explainers, trend views, and exportable PDF reports.
3. **Shareable theses** — write weekly analysis and market theses in a blog-style editor and publish selected posts to a public link.
4. **Macro-to-execution alignment** — track watchlists, macro research entries, and economic data alongside trades so the fundamental environment stays connected to actual decisions.

## Core features

- **Dashboard (`/`)** — performance overview, win rate, equity curve with range filtering, and trading calendar.
- **Trade Log (`/trade-log`) & Manual Entry (`/new-trade`, `/trade/:id`)** — bundled multi-fill positions, expandable linked fills, full-screen trade journal popup, notes, SL/TP, TradingView link previews, and Forex Factory event context.
- **Notebook Journal (`/journal`)** — standalone rich-text journal with mood tracking and linked trades.
- **Quant Lab (`/quant`)** — 30+ quantitative and behavioral metrics with formula/history explainers ("Sensei Archive"), trend charts, and styled PDF report export.
- **Sensei AI (`/sensei`)** — AI trading psychologist and trade-review assistant.
- **Analysis & Thesis Blog (`/analysis`)** — markdown-based market analysis posts with cover images/links, private/public toggle, and shareable public pages (`/shared/analysis/:id`).
- **Macro Terminal (`/macro-terminal`)** — private watchlists, macro research ledger, and official economic data feed integration.
- **Myfxbook Sync (`/myfxbook-sync`)** — manual and scheduled trade syncing, including lot size, commission, swap, and cash flows (with CSV import fallback for full trade history).

## Tech stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui, React Router, TanStack Query, Recharts, Framer Motion, React Markdown, Zod, jsPDF
- **Backend:** Lovable Cloud / Supabase (authentication, PostgreSQL with row-level security, and serverless edge functions)

## Backend functions

- `analyze-trade-sensei` — trade and journal analysis via AI
- `sync-myfxbook` — manual broker sync
- `auto-sync-myfxbook` — scheduled broker updates
- `forex-news` — economic calendar/news context
- `macro-data` — official macro series fetching
- `og-analysis` — social preview metadata for shared analysis posts
- `daily-briefing` — briefing generator *(present, not yet wired into the UI)*

## Getting started locally

Requirements: Node.js and npm (or Bun).

```sh
git clone [https://github.com/Lukprada/mysensei-trading-journal.git](https://github.com/Lukprada/mysensei-trading-journal.git) 
npm install
npm run dev
