import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import {
  Activity, ArrowDownRight, ArrowUpRight, BarChart3, BookOpen, Check, ChevronRight,
  CircleHelp, Clock3, ExternalLink, Globe2, Loader2, Plus, RefreshCw, ShieldCheck,
  TrendingUp, X,
} from "lucide-react";
import {
  CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { calculateRollingAverage, calculateTreasurySpread, parseSourceUrls } from "@/lib/macroMetrics";

type DateValue = { date: string; value: number };
type SourceState<T> = { available: true; data: T } | { available: false; error: string };
type LaborSeries = { label: string; unit: string; observations: DateValue[] };

interface MacroFeedResponse {
  fetchedAt: string;
  range: string;
  claims: SourceState<{ name: string; unit: string; source: string; sourceUrl: string; observations: DateValue[] }>;
  labor: SourceState<{ source: string; sourceUrl: string; series: Record<string, LaborSeries> }>;
  treasury: SourceState<{ source: string; sourceUrl: string; observations: Array<{ date: string; twoYear: number; tenYear: number }> }>;
  dataBoundary: string;
}

type ResearchEntry = {
  id: string;
  entry_type: string;
  title: string;
  topic: string;
  asset_symbol: string;
  asset_class: string;
  horizon: string;
  thesis: string;
  expected_response: string;
  actual_response: string;
  invalidation_condition: string;
  event_date: string | null;
  source_urls: string[];
  notes: string;
  created_at: string;
};

type WatchlistEntry = {
  id: string;
  symbol: string;
  asset_class: string;
  display_name: string;
  created_at: string;
};

const RANGE_OPTIONS = [
  { value: "1y", label: "1 year" },
  { value: "3y", label: "3 years" },
  { value: "5y", label: "5 years" },
];

const ASSET_CLASSES = ["fx", "rates", "equity", "crypto", "commodity", "index"] as const;

function shortDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

function number(value: number | undefined, digits = 1) {
  return Number.isFinite(value) ? new Intl.NumberFormat(undefined, { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value as number) : "—";
}

function latest<T extends { date: string }>(items: T[]) {
  return items.length ? items[items.length - 1] : undefined;
}

function ChartPanel({
  title, subtitle, formula, children,
}: { title: string; subtitle: string; formula?: string; children: React.ReactNode }) {
  return (
    <Card className="glass-card overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-primary/10 px-5 py-4">
        <div>
          <h2 className="text-base font-semibold tracking-wide">{title}</h2>
          <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p>
        </div>
        {formula && <Badge variant="outline" className="border-primary/25 font-mono text-[10px] text-primary">{formula}</Badge>}
      </div>
      <div className="h-[260px] px-2 py-4 sm:px-4">{children}</div>
    </Card>
  );
}

function SourceLink({ label, href }: { label: string; href: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[10px] text-muted-foreground transition-colors hover:text-primary">
      {label}<ExternalLink className="h-3 w-3" />
    </a>
  );
}

function SeriesCard({
  label, value, unit, date, source, href, icon: Icon, quiet = false,
}: {
  label: string; value: string; unit: string; date?: string; source: string; href: string;
  icon: React.ElementType; quiet?: boolean;
}) {
  return (
    <Card className="glass-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            <Icon className="h-3.5 w-3.5 text-primary" />{label}
          </div>
          <div className={`mt-3 font-mono-numbers text-2xl tracking-tight sm:text-3xl ${quiet ? "text-foreground" : "text-primary"}`}>{value}</div>
          <div className="mt-1 text-[11px] text-muted-foreground">{unit}</div>
        </div>
        <div className="rounded-full border border-primary/15 bg-primary/5 p-2 text-primary/80"><Icon className="h-4 w-4" /></div>
      </div>
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-primary/10 pt-3">
        <span className="text-[10px] text-muted-foreground">{date ? `Observation · ${shortDate(date)}` : "Awaiting source data"}</span>
        <SourceLink label={source} href={href} />
      </div>
    </Card>
  );
}

function EmptyChart({ message }: { message: string }) {
  return <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-xs text-muted-foreground"><Activity className="h-5 w-5 text-primary/50" />{message}</div>;
}

function ResearchDialog({ userId, onSaved }: { userId: string; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [entryType, setEntryType] = useState("thesis");
  const [assetClass, setAssetClass] = useState("macro");
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const title = String(formData.get("title") ?? "").trim();
    if (!title) return;
    setSaving(true);
    const result = await supabase.from("macro_research_entries").insert({
      user_id: userId,
      entry_type: entryType,
      title,
      topic: String(formData.get("topic") ?? "").trim(),
      asset_symbol: String(formData.get("asset_symbol") ?? "").trim().toUpperCase(),
      asset_class: assetClass,
      horizon: String(formData.get("horizon") ?? "").trim(),
      thesis: String(formData.get("thesis") ?? "").trim(),
      expected_response: String(formData.get("expected_response") ?? "").trim(),
      actual_response: String(formData.get("actual_response") ?? "").trim(),
      invalidation_condition: String(formData.get("invalidation_condition") ?? "").trim(),
      event_date: String(formData.get("event_date") ?? "") || null,
      source_urls: parseSourceUrls(String(formData.get("source_urls") ?? "")),
      notes: String(formData.get("notes") ?? "").trim(),
    });
    setSaving(false);
    if (result.error) {
      toast.error("Your research note could not be saved", { description: result.error.message });
      return;
    }
    toast.success("Research saved privately");
    event.currentTarget.reset();
    setOpen(false);
    onSaved();
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="gap-2"><Plus className="h-4 w-4" />New research</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto border-primary/20 bg-card">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Add to your research ledger</DialogTitle>
          <DialogDescription>Keep your own thesis and expectations separate from official observations. This entry is private to your account.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="mt-3 grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="macro-entry-type">Record type</Label>
            <Select value={entryType} onValueChange={setEntryType}>
              <SelectTrigger id="macro-entry-type"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="thesis">Macro thesis</SelectItem>
                <SelectItem value="event">Economic event</SelectItem>
                <SelectItem value="reaction">Price reaction review</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="macro-asset-class">Asset class</Label>
            <Select value={assetClass} onValueChange={setAssetClass}>
              <SelectTrigger id="macro-asset-class"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="macro">Macro</SelectItem><SelectItem value="fx">FX</SelectItem>
                <SelectItem value="rates">Rates / bonds</SelectItem><SelectItem value="equity">Equity</SelectItem>
                <SelectItem value="crypto">Crypto</SelectItem><SelectItem value="commodity">Commodity</SelectItem>
                <SelectItem value="index">Index</SelectItem><SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2 sm:col-span-2"><Label htmlFor="macro-title">Title</Label><Input id="macro-title" name="title" placeholder="e.g. US disinflation and EUR/USD" required maxLength={140} /></div>
          <div className="space-y-2"><Label htmlFor="macro-topic">Topic / driver</Label><Input id="macro-topic" name="topic" placeholder="Inflation, rates, growth…" /></div>
          <div className="space-y-2"><Label htmlFor="macro-symbol">Related asset</Label><Input id="macro-symbol" name="asset_symbol" placeholder="EURUSD, US10Y, BTC…" /></div>
          <div className="space-y-2"><Label htmlFor="macro-horizon">Horizon</Label><Input id="macro-horizon" name="horizon" placeholder="Days, weeks, quarters…" /></div>
          <div className="space-y-2"><Label htmlFor="macro-event-date">Event / review date</Label><Input id="macro-event-date" name="event_date" type="date" /></div>
          <div className="space-y-2 sm:col-span-2"><Label htmlFor="macro-thesis">Your thesis</Label><Textarea id="macro-thesis" name="thesis" rows={3} placeholder="What is changing in the economy, and why?" /></div>
          <div className="space-y-2"><Label htmlFor="macro-expected">Expected response</Label><Textarea id="macro-expected" name="expected_response" rows={3} placeholder="Your expectation, not a provider forecast." /></div>
          <div className="space-y-2"><Label htmlFor="macro-invalidation">What would invalidate it?</Label><Textarea id="macro-invalidation" name="invalidation_condition" rows={3} placeholder="State a condition you can later evaluate." /></div>
          <div className="space-y-2"><Label htmlFor="macro-actual">Observed reaction</Label><Textarea id="macro-actual" name="actual_response" rows={3} placeholder="Complete after the event or review." /></div>
          <div className="space-y-2"><Label htmlFor="macro-notes">Notes</Label><Textarea id="macro-notes" name="notes" rows={3} placeholder="Context, caveats, questions…" /></div>
          <div className="space-y-2 sm:col-span-2"><Label htmlFor="macro-source-urls">Source links</Label><Textarea id="macro-source-urls" name="source_urls" rows={2} placeholder="Paste official or research URLs, one per line." /></div>
          <div className="flex items-center justify-between gap-3 border-t border-primary/10 pt-4 sm:col-span-2">
            <span className="flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="h-4 w-4 text-primary" />Private research · owner-only access</span>
            <Button type="submit" disabled={saving}>{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}Save research</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function MacroTerminal() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const rangeParam = searchParams.get("range");
  const range = RANGE_OPTIONS.some((option) => option.value === rangeParam) ? rangeParam! : "3y";
  const [symbol, setSymbol] = useState("");
  const [assetClass, setAssetClass] = useState<(typeof ASSET_CLASSES)[number]>("fx");

  const feedQuery = useQuery({
    queryKey: ["macro-terminal-feed", range],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke<MacroFeedResponse>("macro-data", { body: { range } });
      if (error) throw new Error(error.message);
      if (!data) throw new Error("Official data sources returned an empty response.");
      return data;
    },
    staleTime: 15 * 60 * 1000,
  });

  const watchlistQuery = useQuery({
    queryKey: ["macro-watchlist", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase.from("market_watchlist").select("*").order("created_at", { ascending: false }).limit(50);
      if (error) throw error;
      return (data ?? []) as WatchlistEntry[];
    },
  });

  const researchQuery = useQuery({
    queryKey: ["macro-research", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase.from("macro_research_entries").select("*").order("created_at", { ascending: false }).limit(30);
      if (error) throw error;
      return (data ?? []) as ResearchEntry[];
    },
  });

  const addWatchlistItem = useMutation({
    mutationFn: async () => {
      if (!user?.id) throw new Error("Sign in to save a watchlist.");
      const cleanSymbol = symbol.trim().toUpperCase();
      if (!cleanSymbol) throw new Error("Enter a symbol first.");
      const { error } = await supabase.from("market_watchlist").insert({ user_id: user.id, symbol: cleanSymbol, asset_class: assetClass, display_name: "" });
      if (error) throw error;
    },
    onSuccess: () => {
      setSymbol("");
      queryClient.invalidateQueries({ queryKey: ["macro-watchlist", user?.id] });
      toast.success("Added to your private watchlist");
    },
    onError: (error) => toast.error("Could not add that symbol", { description: error.message }),
  });

  const removeWatchlistItem = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("market_watchlist").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["macro-watchlist", user?.id] }),
    onError: (error) => toast.error("Could not remove that symbol", { description: error.message }),
  });

  const feed = feedQuery.data;
  const claimObservations = feed?.claims.available ? feed.claims.data.observations : [];
  const claimsAverage = useMemo(() => calculateRollingAverage(claimObservations), [claimObservations]);
  const treasuryObservations = feed?.treasury.available ? feed.treasury.data.observations : [];
  const spreadSeries = useMemo(() => calculateTreasurySpread(treasuryObservations), [treasuryObservations]);
  const latestClaim = latest(claimObservations);
  const latestAverage = latest(claimsAverage);
  const latestSpread = latest(spreadSeries);
  const currentTreasury = latest(treasuryObservations);
  const labor = feed?.labor.available ? feed.labor.data.series : undefined;
  const latestUnemployment = latest(labor?.unemployment?.observations ?? []);
  const latestCoreCpi = latest(labor?.coreCpi?.observations ?? []);
  const latestPayrolls = latest(labor?.nonfarmPayrolls?.observations ?? []);
  const startDate = `${new Date().getUTCFullYear() - Number(range.slice(0, 1)) + 1}-01-01`;
  const chartClaims = claimsAverage.filter((point) => point.date >= startDate);
  const chartTreasury = treasuryObservations.filter((point) => point.date >= startDate);
  const chartSpread = spreadSeries.filter((point) => point.date >= startDate);

  function changeRange(value: string) {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set("range", value);
      return next;
    }, { replace: true });
  }

  const commonChartProps = {
    margin: { top: 8, right: 12, bottom: 0, left: 0 },
  };
  const tooltipStyle = { background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8, color: "hsl(var(--foreground))", fontSize: 12 };

  return (
    <div className="mx-auto max-w-[1500px] space-y-6 pb-12">
      <header className="relative overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-background p-5 sm:p-8">
        <div className="pointer-events-none absolute -right-10 -top-20 h-64 w-64 rounded-full border border-primary/10" />
        <div className="pointer-events-none absolute -right-2 -top-12 h-48 w-48 rounded-full border border-primary/10" />
        <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-3xl">
            <div className="mb-3 flex items-center gap-2 text-[10px] uppercase tracking-[0.24em] text-primary"><Globe2 className="h-4 w-4" />Macro research workspace</div>
            <h1 className="font-display text-4xl leading-none tracking-wide sm:text-5xl">Macro Terminal</h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">A sourced economic desk connected to your own thesis and reaction journal. Start with labor data and the U.S. Treasury curve.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Select value={range} onValueChange={changeRange}>
              <SelectTrigger className="w-[145px] border-primary/20 bg-background/70"><SelectValue /></SelectTrigger>
              <SelectContent>{RANGE_OPTIONS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
            </Select>
            <Button variant="outline" className="gap-2 border-primary/25" onClick={() => feedQuery.refetch()} disabled={feedQuery.isFetching}>
              {feedQuery.isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Refresh data
            </Button>
          </div>
        </div>
        <div className="relative mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-primary/10 pt-4 text-[10px] text-muted-foreground">
          <span className="flex items-center gap-1.5"><span className={`h-1.5 w-1.5 rounded-full ${feed && !feedQuery.error ? "bg-profit" : "bg-primary animate-pulse"}`} />{feed ? `Source check · ${new Date(feed.fetchedAt).toLocaleString()}` : feedQuery.isError ? "Source check needs attention" : "Checking official sources"}</span>
          <span className="flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-primary" />Private notes · owner-only access</span>
          <span className="flex items-center gap-1.5"><CircleHelp className="h-3.5 w-3.5 text-primary" />No consensus or live quotes are represented</span>
        </div>
      </header>

      {feedQuery.isError && (
        <Card className="border-loss/30 bg-loss/5 p-4 text-sm">
          <div className="flex items-start gap-3"><CircleHelp className="mt-0.5 h-4 w-4 text-loss" /><div><p className="font-medium">Official data could not be loaded.</p><p className="mt-1 text-xs text-muted-foreground">{feedQuery.error.message}. Your private notes remain available below.</p></div></div>
        </Card>
      )}

      <section aria-label="Latest official observations" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SeriesCard label="Initial claims" value={number(latestClaim?.value, 1)} unit="Thousands · seasonally adjusted" date={latestClaim?.date} source="DOL" href="https://oui.doleta.gov/unemploy/DataDownloads.asp" icon={Activity} />
        <SeriesCard label="4-week claims average" value={number(latestAverage?.average, 1)} unit="Thousands · rolling average" date={latestAverage?.date} source="DOL" href="https://oui.doleta.gov/unemploy/DataDownloads.asp" icon={TrendingUp} />
        <SeriesCard label="Unemployment rate" value={number(latestUnemployment?.value, 1)} unit="Percent · civilian labor force" date={latestUnemployment?.date} source="BLS" href="https://www.bls.gov/developers/" icon={BarChart3} quiet />
        <SeriesCard label="10Y − 2Y spread" value={latestSpread ? `${latestSpread.spread > 0 ? "+" : ""}${number(latestSpread.spread, 2)}` : "—"} unit="Percentage points · Treasury yields" date={latestSpread?.date} source="Treasury" href="https://home.treasury.gov/resource-center/data-chart-center/interest-rates" icon={latestSpread && latestSpread.spread < 0 ? ArrowDownRight : ArrowUpRight} quiet={!!latestSpread && latestSpread.spread < 0} />
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.8fr)_minmax(300px,0.8fr)]">
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartPanel title="Labor pulse" subtitle="Initial unemployment claims · weekly series" formula="SIMPLE 4-WEEK MOVING AVERAGE">
              {feedQuery.isLoading ? <EmptyChart message="Loading Department of Labor observations…" /> : chartClaims.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartClaims} {...commonChartProps}>
                    <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 5" vertical={false} />
                    <XAxis dataKey="date" tickFormatter={(value: string) => value.slice(0, 7)} tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }} minTickGap={30} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }} axisLine={false} tickLine={false} domain={["auto", "auto"]} width={44} />
                    <Tooltip contentStyle={tooltipStyle} labelFormatter={(value) => shortDate(String(value))} formatter={(value: number) => [`${number(value, 1)} thousand`, "4-week average"]} />
                    <Line type="monotone" dataKey="average" name="4-week average" stroke="hsl(var(--primary))" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              ) : <EmptyChart message={feed?.claims.available === false ? feed.claims.error : "Claims observations are not available for this range."} />}
            </ChartPanel>

            <ChartPanel title="Treasury curve" subtitle="Daily constant-maturity yields · percent" formula="2Y / 10Y">
              {feedQuery.isLoading ? <EmptyChart message="Loading Treasury observations…" /> : chartTreasury.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartTreasury} {...commonChartProps}>
                    <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 5" vertical={false} />
                    <XAxis dataKey="date" tickFormatter={(value: string) => value.slice(0, 7)} tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }} minTickGap={30} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }} axisLine={false} tickLine={false} domain={["auto", "auto"]} width={38} />
                    <Tooltip contentStyle={tooltipStyle} labelFormatter={(value) => shortDate(String(value))} formatter={(value: number, name: string) => [`${number(value, 2)}%`, name]} />
                    <Legend wrapperStyle={{ fontSize: 11, color: "hsl(var(--muted-foreground))" }} />
                    <Line type="monotone" dataKey="twoYear" name="2-year" stroke="hsl(var(--muted-foreground))" strokeWidth={1.8} dot={false} />
                    <Line type="monotone" dataKey="tenYear" name="10-year" stroke="hsl(var(--primary))" strokeWidth={2.4} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              ) : <EmptyChart message={feed?.treasury.available === false ? feed.treasury.error : "Treasury yields are not available for this range."} />}
            </ChartPanel>
          </div>

          <ChartPanel title="Curve spread" subtitle="Term spread built from the same-day Treasury observations" formula="10Y − 2Y · percentage points">
            {feedQuery.isLoading ? <EmptyChart message="Calculating the yield spread…" /> : chartSpread.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartSpread} {...commonChartProps}>
                  <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 5" vertical={false} />
                  <XAxis dataKey="date" tickFormatter={(value: string) => value.slice(0, 7)} tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }} minTickGap={30} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }} axisLine={false} tickLine={false} domain={["auto", "auto"]} width={44} />
                  <Tooltip contentStyle={tooltipStyle} labelFormatter={(value) => shortDate(String(value))} formatter={(value: number) => [`${number(value, 2)} percentage points`, "10Y − 2Y"]} />
                  <Line type="monotone" dataKey="spread" name="10Y − 2Y" stroke="hsl(var(--primary))" strokeWidth={2.4} dot={false} activeDot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            ) : <EmptyChart message="The Treasury spread is unavailable until both maturities are present." />}
          </ChartPanel>
        </div>

        <aside className="space-y-4">
          <Card className="glass-card overflow-hidden">
            <div className="flex items-start justify-between border-b border-primary/10 px-5 py-4">
              <div><div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.15em]"><Activity className="h-4 w-4 text-primary" />Cross-asset watchlist</div><p className="mt-1 text-[11px] text-muted-foreground">Symbols to research; no quote feed is connected.</p></div>
              <Badge variant="outline" className="border-primary/20 text-[9px] text-muted-foreground">PRIVATE</Badge>
            </div>
            <form className="flex gap-2 p-4" onSubmit={(event) => { event.preventDefault(); addWatchlistItem.mutate(); }}>
              <div className="min-w-0 flex-1 space-y-2">
                <Input aria-label="Asset symbol" value={symbol} onChange={(event) => setSymbol(event.target.value)} placeholder="EURUSD, US10Y, BTC…" maxLength={24} />
                <Select value={assetClass} onValueChange={(value) => setAssetClass(value as (typeof ASSET_CLASSES)[number])}>
                  <SelectTrigger aria-label="Asset class" className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fx">FX</SelectItem><SelectItem value="rates">Rates / bonds</SelectItem>
                    <SelectItem value="equity">Equity</SelectItem><SelectItem value="crypto">Crypto</SelectItem>
                    <SelectItem value="commodity">Commodity</SelectItem><SelectItem value="index">Index</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button type="submit" size="icon" aria-label="Add symbol" className="mt-0.5 shrink-0" disabled={addWatchlistItem.isPending}><Plus className="h-4 w-4" /></Button>
            </form>
            <div className="divide-y divide-primary/10 border-t border-primary/10">
              {watchlistQuery.isLoading ? <div className="p-4 text-xs text-muted-foreground">Loading your watchlist…</div> : null}
              {watchlistQuery.isError ? <div className="p-4 text-xs text-loss">Your watchlist could not be loaded.</div> : null}
              {!watchlistQuery.isLoading && !watchlistQuery.data?.length && <div className="px-4 pb-5 text-center text-xs text-muted-foreground">Add a symbol to start building your cross-asset desk.</div>}
              {watchlistQuery.data?.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0"><div className="flex items-center gap-2"><span className="font-mono-numbers text-sm font-semibold">{item.symbol}</span><Badge variant="secondary" className="h-5 px-1.5 text-[9px] uppercase">{item.asset_class}</Badge></div><div className="mt-1 text-[10px] text-muted-foreground">Quote feed not connected</div></div>
                  <button type="button" aria-label={`Remove ${item.symbol}`} onClick={() => removeWatchlistItem.mutate(item.id)} className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-loss/10 hover:text-loss"><X className="h-3.5 w-3.5" /></button>
                </div>
              ))}
            </div>
          </Card>

          <Card className="glass-card p-5">
            <div className="flex items-center justify-between gap-3">
              <div><div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.15em]"><BarChart3 className="h-4 w-4 text-primary" />BLS releases</div><p className="mt-1 text-[11px] text-muted-foreground">Latest published observations</p></div>
              {labor && <SourceLink label="BLS API" href="https://www.bls.gov/developers/" />}
            </div>
            {labor ? (
              <div className="mt-4 space-y-3">
                <div className="flex items-center justify-between gap-3 border-b border-primary/10 pb-3"><div><div className="text-xs">Core CPI index</div><div className="mt-0.5 text-[10px] text-muted-foreground">1982–84=100 · {shortDate(latestCoreCpi?.date)}</div></div><span className="font-mono-numbers text-sm">{number(latestCoreCpi?.value, 2)}</span></div>
                <div className="flex items-center justify-between gap-3 border-b border-primary/10 pb-3"><div><div className="text-xs">Total nonfarm employment</div><div className="mt-0.5 text-[10px] text-muted-foreground">Thousands of jobs · {shortDate(latestPayrolls?.date)}</div></div><span className="font-mono-numbers text-sm">{number(latestPayrolls?.value, 0)}</span></div>
                <p className="text-[10px] leading-relaxed text-muted-foreground">These are reported values, not forecasts or analyst consensus. CPI is shown as an index, not an annual inflation rate.</p>
              </div>
            ) : <div className="mt-4 rounded-lg border border-dashed border-primary/20 p-4 text-xs text-muted-foreground">{feed?.labor.available === false ? feed.labor.error : feedQuery.isLoading ? "Loading BLS observations…" : "BLS data is not available."}</div>}
          </Card>

          <Card className="border-primary/15 bg-primary/[0.035] p-5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.15em]"><CircleHelp className="h-4 w-4 text-primary" />Current data boundary</div>
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">The first data desk uses official U.S. observations. Wall Street expectations, live asset prices, Euro-area series, FOMC speaker records, and Fed dot-plot history are not connected in this slice.</p>
            <div className="mt-4 flex items-center gap-2 border-t border-primary/10 pt-3 text-[10px] text-muted-foreground"><Clock3 className="h-3.5 w-3.5 text-primary" />Observation dates are shown; release timestamps are not inferred.</div>
          </Card>
        </aside>
      </div>

      <section id="research-ledger" className="scroll-mt-6 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="mb-2 flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-primary"><BookOpen className="h-4 w-4" />Your private research</div>
            <h2 className="font-display text-3xl">Thesis & reaction ledger</h2>
            <p className="mt-1 text-xs text-muted-foreground">Record what you expected, what happened, and what would change your mind.</p>
          </div>
          {user?.id && <ResearchDialog userId={user.id} onSaved={() => queryClient.invalidateQueries({ queryKey: ["macro-research", user.id] })} />}
        </div>

        {researchQuery.isError && <Card className="border-loss/25 p-4 text-xs text-loss">Your research entries could not be loaded. Try refreshing the page.</Card>}
        {researchQuery.isLoading && <Card className="glass-card p-5 text-xs text-muted-foreground">Loading your private research…</Card>}
        {!researchQuery.isLoading && !researchQuery.isError && !researchQuery.data?.length && (
          <Card className="glass-card flex flex-col items-start gap-3 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div><div className="font-medium">Your macro notebook starts here.</div><p className="mt-1 max-w-2xl text-xs text-muted-foreground">Capture a thesis before the catalyst, then return to add the observed reaction. That keeps expectation and outcome distinct.</p></div>
            <div className="flex items-center gap-2 text-[10px] text-primary"><ShieldCheck className="h-4 w-4" />Private by default</div>
          </Card>
        )}
        <div className="grid gap-3 lg:grid-cols-2">
          {researchQuery.data?.map((entry) => (
            <Card key={entry.id} className="glass-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2"><Badge variant="outline" className="border-primary/25 text-[9px] uppercase text-primary">{entry.entry_type}</Badge>{entry.asset_symbol && <Badge variant="secondary" className="font-mono text-[9px]">{entry.asset_symbol}</Badge>}</div>
                <span className="text-[10px] text-muted-foreground">{shortDate(entry.event_date ?? entry.created_at)}</span>
              </div>
              <h3 className="mt-3 text-base font-semibold">{entry.title}</h3>
              {(entry.topic || entry.horizon) && <p className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground">{[entry.topic, entry.horizon].filter(Boolean).join(" · ")}</p>}
              {entry.thesis && <p className="mt-3 line-clamp-3 whitespace-pre-wrap text-xs leading-relaxed text-foreground/85">{entry.thesis}</p>}
              <div className="mt-4 grid gap-3 border-t border-primary/10 pt-3 sm:grid-cols-2">
                {entry.expected_response && <div><div className="text-[9px] uppercase tracking-wider text-primary">Expected</div><p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">{entry.expected_response}</p></div>}
                {entry.actual_response && <div><div className="text-[9px] uppercase tracking-wider text-muted-foreground">Observed</div><p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">{entry.actual_response}</p></div>}
              </div>
              {entry.invalidation_condition && <div className="mt-3 flex gap-2 rounded-md bg-background/60 p-2.5 text-[10px] text-muted-foreground"><ChevronRight className="h-3.5 w-3.5 shrink-0 text-primary" /><span><b className="font-medium text-foreground">Invalidation:</b> {entry.invalidation_condition}</span></div>}
              {!!entry.source_urls.length && <div className="mt-3 flex flex-wrap gap-3">{entry.source_urls.map((url) => <SourceLink key={url} label={new URL(url).hostname} href={url} />)}</div>}
            </Card>
          ))}
        </div>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-primary/10 pt-4 text-[10px] text-muted-foreground">
        <span className="flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-primary" />Research is stored in your private account space.</span>
        <span className="flex items-center gap-1.5"><TrendingUp className="h-3.5 w-3.5 text-primary" />Formulas are transparent and reproducible.</span>
      </footer>
    </div>
  );
}