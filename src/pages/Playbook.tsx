import { useMemo, useState } from "react";
import { useTrading } from "@/contexts/TradingContext";
import { streamSenseiChat } from "@/lib/streamChat";
import { SETUP_TAGS } from "@/types/trading";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { motion } from "framer-motion";
import { Target, Sparkles, Loader2, TrendingUp, TrendingDown, BookOpen } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

interface SetupStats {
  tag: string;
  count: number;
  wins: number;
  losses: number;
  pnl: number;
  avgPnl: number;
  winRate: number;
  best: number;
  worst: number;
  avgRisk: number | null;
  expectancy: number;
}

export default function Playbook() {
  const { allTrades } = useTrading();
  const navigate = useNavigate();
  const [verdicts, setVerdicts] = useState<Record<string, string>>({});
  const [judging, setJudging] = useState<string | null>(null);

  const setups = useMemo<SetupStats[]>(() => {
    const closed = allTrades.filter((t) => typeof t.pnl === "number");
    const groups = new Map<string, typeof closed>();
    for (const t of closed) {
      const tag = t.setupTag || "Untagged";
      groups.set(tag, [...(groups.get(tag) || []), t]);
    }
    return [...groups.entries()].map(([tag, trades]) => {
      const wins = trades.filter((t) => (t.pnl || 0) > 0);
      const pnls = trades.map((t) => t.pnl || 0);
      const pnl = pnls.reduce((s, p) => s + p, 0);
      const risks = trades.map((t) => t.riskAmount).filter((r): r is number => !!r && r > 0);
      const avgRisk = risks.length ? risks.reduce((s, r) => s + r, 0) / risks.length : null;
      return {
        tag,
        count: trades.length,
        wins: wins.length,
        losses: trades.length - wins.length,
        pnl,
        avgPnl: pnl / trades.length,
        winRate: (wins.length / trades.length) * 100,
        best: Math.max(...pnls),
        worst: Math.min(...pnls),
        avgRisk,
        expectancy: avgRisk ? pnl / trades.length / avgRisk : 0,
      };
    }).sort((a, b) => b.pnl - a.pnl);
  }, [allTrades]);

  const untagged = allTrades.filter((t) => !t.setupTag).length;

  async function judgeSetup(s: SetupStats) {
    setJudging(s.tag);
    let acc = "";
    const trades = allTrades.filter((t) => (t.setupTag || "Untagged") === s.tag);
    const summary = [
      `SETUP REVIEW REQUEST: "${s.tag}"`,
      `Sample: ${s.count} trades | Win rate ${s.winRate.toFixed(0)}% | Net $${s.pnl.toFixed(2)} | Expectancy ${s.expectancy.toFixed(2)}R`,
      `Best $${s.best.toFixed(2)} / Worst $${s.worst.toFixed(2)}`,
      `Recent trades: ${trades.slice(0, 8).map((t) => `${t.asset} ${t.direction} ${(t.pnl || 0) >= 0 ? "+" : ""}$${(t.pnl || 0).toFixed(0)}${t.journalNotes ? ` (notes: ${t.journalNotes.slice(0, 80)})` : ""}`).join(" | ")}`,
      ``,
      `As my trading psychologist: is this setup actually an edge for me or a leak? Should I size it up, keep it, or cut it? Be specific and brutal. Under 150 words.`,
    ].join("\n");
    await streamSenseiChat({
      messages: [{ role: "user", content: summary }],
      onDelta: (c) => { acc += c; setVerdicts((v) => ({ ...v, [s.tag]: acc })); },
      onDone: () => setJudging(null),
      onError: (st) => { setJudging(null); toast.error(st === 429 ? "Rate limited — try again shortly" : "Sensei is unavailable"); },
    });
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <motion.header initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
        <h2 className="text-4xl font-display text-foreground flex items-center gap-3">
          <Target className="h-7 w-7 text-primary" /> Playbook
        </h2>
        <p className="text-xs text-muted-foreground mt-2 uppercase tracking-[0.2em]">
          Every setup you trade, graded by results
        </p>
      </motion.header>

      {untagged > 0 && (
        <div className="bg-card border border-primary/10 rounded-md p-4 text-sm text-muted-foreground flex items-center justify-between gap-4 flex-wrap">
          <span>
            <span className="text-foreground font-medium">{untagged} trade{untagged > 1 ? "s" : ""}</span> have no setup tag — tag them when journaling so the playbook stays honest.
          </span>
          <Button size="sm" variant="outline" onClick={() => navigate("/trade-log")}>Go tag them</Button>
        </div>
      )}

      {setups.length === 0 ? (
        <div className="bg-card border border-dashed border-primary/20 rounded-md p-16 text-center">
          <BookOpen className="h-10 w-10 mx-auto text-muted-foreground/40 mb-4" />
          <p className="text-muted-foreground">No closed trades yet. Your playbook builds itself as you trade.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {setups.map((s, i) => (
            <motion.div
              key={s.tag}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: i * 0.05 }}
              className="bg-card border border-primary/10 rounded-md p-6 hover:border-primary/30 transition-colors"
            >
              <div className="flex items-start justify-between mb-5">
                <div>
                  <h3 className="text-xl font-display text-foreground">{s.tag}</h3>
                  <p className="text-[10px] uppercase tracking-widest text-muted-foreground mt-1">
                    {s.count} trade{s.count > 1 ? "s" : ""} · {s.wins}W / {s.losses}L
                  </p>
                </div>
                <div className={`flex items-center gap-1.5 font-display text-2xl ${s.pnl >= 0 ? "text-profit" : "text-loss"}`}>
                  {s.pnl >= 0 ? <TrendingUp className="h-5 w-5" /> : <TrendingDown className="h-5 w-5" />}
                  {s.pnl >= 0 ? "+" : "−"}${Math.abs(s.pnl).toFixed(0)}
                </div>
              </div>

              <div className="mb-4 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                <div className={`h-full rounded-full ${s.winRate >= 50 ? "bg-profit" : "bg-loss"}`} style={{ width: `${s.winRate}%` }} />
              </div>

              <div className="grid grid-cols-4 gap-3 text-[11px] mb-5">
                <div>
                  <p className="uppercase text-muted-foreground">Win rate</p>
                  <p className="font-mono-numbers text-foreground">{s.winRate.toFixed(0)}%</p>
                </div>
                <div>
                  <p className="uppercase text-muted-foreground">Expectancy</p>
                  <p className={`font-mono-numbers ${s.expectancy >= 0 ? "text-profit" : "text-loss"}`}>
                    {s.avgRisk ? `${s.expectancy.toFixed(2)}R` : `$${s.avgPnl.toFixed(0)}`}
                  </p>
                </div>
                <div>
                  <p className="uppercase text-muted-foreground">Best</p>
                  <p className="font-mono-numbers text-profit">+${s.best.toFixed(0)}</p>
                </div>
                <div>
                  <p className="uppercase text-muted-foreground">Worst</p>
                  <p className="font-mono-numbers text-loss">−${Math.abs(s.worst).toFixed(0)}</p>
                </div>
              </div>

              {verdicts[s.tag] && (
                <div className="mb-4 whitespace-pre-wrap rounded-md border border-border bg-secondary/20 p-3 text-xs leading-relaxed text-foreground/90">
                  {verdicts[s.tag]}
                </div>
              )}

              <Button
                size="sm"
                variant={verdicts[s.tag] ? "ghost" : "outline"}
                onClick={() => judgeSetup(s)}
                disabled={judging === s.tag}
                className="h-7 gap-1.5 text-[11px]"
              >
                {judging === s.tag ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                {judging === s.tag ? "Sensei is thinking..." : verdicts[s.tag] ? "Re-judge" : "Sensei verdict"}
              </Button>
            </motion.div>
          ))}
        </div>
      )}

      <p className="text-[11px] text-muted-foreground">
        Setups: {SETUP_TAGS.join(" · ")} — tag each trade in the journal to sharpen these numbers.
      </p>
    </div>
  );
}
