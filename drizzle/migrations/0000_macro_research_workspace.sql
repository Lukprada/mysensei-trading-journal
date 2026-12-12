CREATE TABLE public.market_watchlist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  symbol TEXT NOT NULL,
  asset_class TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT market_watchlist_asset_class_check CHECK (asset_class IN ('fx', 'rates', 'equity', 'crypto', 'commodity', 'index')),
  CONSTRAINT market_watchlist_user_symbol_unique UNIQUE (user_id, symbol)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.market_watchlist TO authenticated;
GRANT ALL ON public.market_watchlist TO service_role;
ALTER TABLE public.market_watchlist ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own market watchlist" ON public.market_watchlist
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));
CREATE INDEX market_watchlist_user_created_idx ON public.market_watchlist (user_id, created_at DESC);

CREATE TABLE public.macro_research_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  entry_type TEXT NOT NULL DEFAULT 'thesis',
  title TEXT NOT NULL,
  topic TEXT NOT NULL DEFAULT '',
  asset_symbol TEXT NOT NULL DEFAULT '',
  asset_class TEXT NOT NULL DEFAULT 'fx',
  horizon TEXT NOT NULL DEFAULT '',
  thesis TEXT NOT NULL DEFAULT '',
  expected_response TEXT NOT NULL DEFAULT '',
  actual_response TEXT NOT NULL DEFAULT '',
  invalidation_condition TEXT NOT NULL DEFAULT '',
  event_date DATE,
  source_urls TEXT[] NOT NULL DEFAULT '{}',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT macro_research_entry_type_check CHECK (entry_type IN ('thesis', 'reaction', 'event')),
  CONSTRAINT macro_research_asset_class_check CHECK (asset_class IN ('fx', 'rates', 'equity', 'crypto', 'commodity', 'index', 'macro', 'other'))
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.macro_research_entries TO authenticated;
GRANT ALL ON public.macro_research_entries TO service_role;
ALTER TABLE public.macro_research_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own macro research entries" ON public.macro_research_entries
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));
CREATE INDEX macro_research_user_created_idx ON public.macro_research_entries (user_id, created_at DESC);
CREATE INDEX macro_research_user_event_date_idx ON public.macro_research_entries (user_id, event_date DESC);