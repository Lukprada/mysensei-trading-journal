import { useEffect, useMemo, useState } from "react";
import { Brain, Loader2, RefreshCw, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useTrading } from "@/contexts/TradingContext";
import { streamDailyBriefing } from "@/lib/streamChat";

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

export function DailyBriefing() {
  const { allTrades, cashFlows, accounts } = useTrading();
  const [brief, setBrief] = useState("");
  const [loading, setLoading] = useState(false);
  const cacheKey = `sensei-brief-${todayKey()}`;

  const stats = useMemo(() => {
    const closed = [...allTrades]
      .filter((t) => typeof t.pnl === "number")
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    let streak = 0;
    for (const t of closed) {
      const win = (t.pnl || 0) > 0;
      if (streak === 0) streak = win ? 1 : -1;
      else if ((streak > 0) === win) streak += streak > 0 ? 1 : -1;
      else break;
    }
    const last5 = closed.slice(0, 5);
    const weekAgo = Date.now() - 7 * 864e5;
    const weekPnl = closed.filter((t) => new Date(t.date).getTime() > weekAgo).reduce((s, t) => s + (t.pnl || 0), 0);
    let peak = 0, eq = 0, dd = 0;
    for (const t of [...closed].reverse()) {
      eq += t.pnl || 0;
      peak = Math.max(peak, eq);
      dd = Math.max(dd, peak - eq);
    }
    const monthAgo = Date.now() - 30 * 864e5;
    const withdrawals = cashFlows
      .filter((c) => c.flowType === "withdrawal" && new Date(c.occurredAt).getTime() > monthAgo)
      .reduce((s, c) => s + c.amount, 0);
    return { streak, last5, weekPnl, dd, withdrawals, total: closed.length };
  }, [allTrades, cashFlows]);

  useEffect(() => {
    const cached = localStorage.getItem(cacheKey);
    if (cached) setBrief(cached);
  }, [cacheKey]);

  async function generate(force = false) {
    if (loading) return;
    if (!force && localStorage.getItem(cacheKey)) return;
    setLoading(true);
    setBrief("");
    const date = todayKey();
    let newsLine = "No major scheduled news found for today.";
    try {
      const { data } = await supabase.functions.invoke("forex-news", { body: { date } });
      const events = (data?.events || []) as Array<{ currency: string; title: string; impact: string }>;
      if (events.length) {
        newsLine = events.slice(0, 15).map((e) => `- ${e.currency} ${e.title} [${e.impact} impact]`).join("\n");
      }
    } catch { /* proceed without news */ }

    const context = [
      `DATE: ${date} (${new Date().toLocaleDateString("en-US", { weekday: "long" })})`,
      `ACCOUNTS: ${accounts.map((a) => `${a.name} (${a.type})`).join(", ") || "none"}`,
      "",
      `TODAY'S NEWS:\n${newsLine}`,
      "",
      `TRADER'S RECENT FORM:`,
      `- Current streak: ${stats.streak === 0 ? "none" : stats.streak > 0 ? `${stats.streak} wins` : `${Math.abs(stats.streak)} losses`}`,
      `- Last 5: ${stats.last5.map((t) => `${t.asset} ${(t.pnl || 0) >= 0 ? "+" : ""}$${(t.pnl || 0).toFixed(0)}`).join(", ") || "no trades"}`,
      `- Last 7 days P&L: $${stats.weekPnl.toFixed(2)}`,
      `- Max drawdown from peak: $${stats.dd.toFixed(2)}`,
      `- Withdrawn in last 30 days: $${stats.withdrawals.toFixed(2)}`,
      `- Total trades on record: ${stats.total}`,
    ].join("\n");

    let acc = "";
    await streamDailyBriefing(
      context,
      (c) => { acc += c; setBrief(acc); },
      () => { setLoading(false); if (acc.trim()) localStorage.setItem(cacheKey, acc); },
      () => { setLoading(false); setBrief("Sensei is unavailable right now — try again shortly."); },
    );
  }

  return (
    <div className="bg-card border border-primary/10 rounded-md p-6 relative overflow-hidden">
      <div className="absolute top-0 right-0 w-48 h-48 bg-[radial-gradient(circle_at_100%_0%,hsl(var(--primary)/0.08),transparent_70%)] pointer-events-none" />
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Brain className="h-4 w-4 text-primary" />
          <h4 className="text-xs font-semibold uppercase tracking-widest text-foreground">Sensei's Morning Brief</h4>
        </div>
        <Button
          size="sm"
          variant={brief ? "ghost" : "outline"}
          onClick={() => generate(true)}
          disabled={loading}
          className="h-7 gap-1.5 text-[11px]"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          {loading ? "Reading the market..." : brief ? "Regenerate" : "Brief me"}
        </Button>
      </div>
      {stats.streak <= -2 && (
        <p className="mb-3 flex items-center gap-1.5 text-[11px] text-loss">
          <AlertTriangle className="h-3.5 w-3.5" /> {Math.abs(stats.streak)}-trade losing streak — Sensei will factor this in
        </p>
      )}
      {brief ? (
        <div className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">{brief}</div>
      ) : !loading ? (
        <p className="text-sm text-muted-foreground">
          One tap and Sensei reads today's news, your streak, drawdown and recent withdrawals — then sets your rules for the session.
        </p>
      ) : (
        <p className="text-sm text-muted-foreground animate-pulse">Reading the tape...</p>
      )}
    </div>
  );
}
