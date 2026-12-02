import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AppShell } from "@/components/AppShell";
import { getRun, nudgeRun, type QaFindingRow } from "@/lib/qa/qa.functions";
import { PERSONAS, type PersonaId } from "@/lib/qa/personas";
import { computeScore, verdictColor, verdictLabel } from "@/lib/qa/scoring";
import { analyzeFixRootCauses } from "@/lib/ai.functions";
import { ArrowLeft, ExternalLink, Wrench, Copy, X, Sparkles, Loader2, ChevronDown, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export const Route = createFileRoute("/qa/runs/$runId")({
  component: QaRunDetail,
});

function QaRunDetail() {
  const { runId } = Route.useParams();
  const [tab, setTab] = useState<"summary" | "findings" | "pages">("summary");
  const [showFixes, setShowFixes] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["qa-run", runId],
    queryFn: () => getRun({ data: { id: runId } }),
    refetchInterval: (q) => {
      const s = q.state.data?.run?.status;
      return s && s !== "completed" && s !== "failed" ? 2000 : false;
    },
  });

  // Runs execute on the server; while this page is open, nudge the engine
  // every 20s in case a background wake-up was dropped.
  const nudge = useServerFn(nudgeRun);
  const runStatus = data?.run?.status;
  useEffect(() => {
    if (!runStatus || runStatus === "completed" || runStatus === "failed") return;
    const t = setInterval(() => { void nudge({ data: { id: runId } }).catch(() => {}); }, 20000);
    return () => clearInterval(t);
  }, [runStatus, runId, nudge]);

  const score = useMemo(() => {
    if (!data) return null;
    return computeScore(
      data.findings.map((f) => ({
        id: f.id,
        runId: f.run_id,
        personaId: f.persona_id as PersonaId,
        pageUrl: f.page_url,
        category: f.category,
        severity: f.severity,
        confidence: Number(f.confidence),
        title: f.title,
        detail: f.detail,
        suggestion: f.suggestion ?? undefined,
        basis: f.basis ?? "inferred",
      })),
      data.pages.length,
      Math.max(data.run.pages_discovered ?? data.pages.length, 1),
      data.run.personas.length,
    );
  }, [data]);

  if (isLoading) return <AppShell><p className="text-sm text-muted-foreground">Loading…</p></AppShell>;
  if (!data) {
    return (
      <AppShell>
        <p className="text-sm text-muted-foreground">Run not found.</p>
        <Link to="/qa" className="text-sm underline">Back</Link>
      </AppShell>
    );
  }

  const { run, pages, findings } = data;
  const inFlight = run.status !== "completed" && run.status !== "failed";

  return (
    <AppShell>
      <div className="mb-6">
        <Link to="/qa" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3 w-3" aria-hidden="true" /> All runs
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold tracking-tight">{run.target_url}</h1>
            <div className="mt-1 text-xs text-muted-foreground">
              {new Date(run.created_at).toLocaleString()} · {run.depth} crawl · {run.personas.length} personas
            </div>
          </div>
          {run.status === "completed" && score ? (
            <div className="flex items-start gap-3">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowFixes(true)}
                disabled={findings.filter((f) => f.suggestion).length === 0}
              >
                <Wrench className="mr-1 h-4 w-4" /> Pull all fixes
              </Button>
              <div className="text-right">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">Readiness</div>
                <div className="text-4xl font-semibold">{score.score}<span className="text-base text-muted-foreground">/100</span></div>
                <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${verdictColor(score.verdict)}`}>
                  {verdictLabel(score.verdict)}
                </span>
                <div className="mt-1 max-w-[15rem] text-[10px] leading-snug text-muted-foreground">
                  Normalized across {pages.length} page{pages.length === 1 ? "" : "s"} × {run.personas.length} persona{run.personas.length === 1 ? "" : "s"}
                  {run.pages_discovered != null && (
                    <> · {pages.length}/{run.pages_discovered} discovered pages checked</>
                  )}
                  {score.excludedInferred > 0 && (
                    <> · {score.excludedInferred} unverified finding{score.excludedInferred === 1 ? "" : "s"} excluded</>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <span className="rounded-full bg-blue-500/15 px-2 py-0.5 text-xs font-medium text-blue-400">
              {run.status}
            </span>
          )}
        </div>
      </div>

      {showFixes && run.status === "completed" && (
        <FixesBubble
          findings={findings}
          onClose={() => setShowFixes(false)}
        />
      )}

      {inFlight && (
        <div className="mb-6 rounded-lg border border-border bg-card p-4">
          <div className="text-sm font-medium">{run.progress_stage ?? run.status}</div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={run.progress_pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full bg-primary transition-all" style={{ width: `${run.progress_pct}%` }} />
          </div>
        </div>
      )}

      {run.status === "failed" && (
        <div className="mb-6 rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-400" role="alert">
          {run.error || "Run failed"}
        </div>
      )}

      {run.status === "completed" && score?.lowCoverage && (
        <div className="mb-6 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-400" role="status">
          <span className="font-medium">Partial coverage.</span> Only {pages.length} of{" "}
          {run.pages_discovered ?? pages.length} discovered pages were checked, so this score cannot
          certify a release. The verdict is capped until coverage is above 60%.
        </div>
      )}

      {run.status === "completed" && run.warnings && run.warnings.length > 0 && (
        <details className="mb-6 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-400">
          <summary className="cursor-pointer font-medium">
            {run.warnings.length} step{run.warnings.length === 1 ? "" : "s"} skipped due to transient errors
          </summary>
          <ul className="mt-2 max-h-40 space-y-1 overflow-auto text-xs">
            {run.warnings.map((w, i) => (
              <li key={i} className="font-mono">{w}</li>
            ))}
          </ul>
        </details>
      )}

      <div role="tablist" className="mb-4 flex gap-1 border-b border-border">
        {(["summary", "findings", "pages"] as const).map((t) => {
          const label =
            t === "summary" ? "Summary" : t === "findings" ? `Findings (${findings.length})` : `Pages crawled (${pages.length})`;
          const active = tab === t;
          return (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm ${
                active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {tab === "summary" && score && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <Stat label="Functional" v={score.subscores.functional} />
          <Stat label="Visual" v={score.subscores.visual} />
          <Stat label="Accessibility" v={score.subscores.accessibility} />
          <Stat label="Coverage" v={score.subscores.coverage} />
          <div className="sm:col-span-4 rounded-lg border border-border bg-card p-4">
            <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">Findings by severity</div>
            <div className="flex flex-wrap gap-3 text-sm">
              <SevPill label="Critical" n={score.counts.critical} cls="bg-rose-500/15 text-rose-700" />
              <SevPill label="High" n={score.counts.high} cls="bg-orange-500/15 text-orange-700" />
              <SevPill label="Medium" n={score.counts.medium} cls="bg-amber-500/15 text-amber-700" />
              <SevPill label="Low" n={score.counts.low} cls="bg-blue-500/15 text-blue-700" />
            </div>
          </div>
        </div>
      )}

      {tab === "findings" && (
        <div className="space-y-2">
          {findings.length === 0 ? (
            <p className="text-sm text-muted-foreground">No findings yet.</p>
          ) : (
            findings
              .slice()
              .sort((a, b) => sevRank(b.severity) - sevRank(a.severity))
              .map((f) => <FindingCard key={f.id} f={f} />)
          )}
        </div>
      )}

      {tab === "pages" && (
        <div className="space-y-2">
          {pages.length === 0 && <p className="text-sm text-muted-foreground">No pages crawled yet.</p>}
          {pages.map((p) => (
            <div key={p.id} className="rounded-lg border border-border bg-card p-3">
              <div className="flex items-center justify-between gap-2">
                <a href={p.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 truncate text-sm font-medium hover:underline">
                  {p.title || p.url} <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                </a>
                <span className="text-xs text-muted-foreground">{p.links.length} links</span>
              </div>
              <div className="mt-0.5 truncate text-xs text-muted-foreground">{p.url}</div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                {p.status != null && <span>HTTP {p.status}</span>}
                {p.latency_ms != null && <span>· {p.latency_ms}ms</span>}
                {p.screenshot_url ? (
                  <a
                    href={p.screenshot_url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-400 hover:underline"
                  >
                    screenshot captured
                  </a>
                ) : (
                  <span className="rounded-full bg-muted px-2 py-0.5 font-medium">no screenshot</span>
                )}
                {p.truncated && (
                  <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-medium text-amber-400">
                    text truncated — partially inspected
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}

function Stat({ label, v }: { label: string; v: number }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{v}</div>
    </div>
  );
}

function SevPill({ label, n, cls }: { label: string; n: number; cls: string }) {
  return <span className={`rounded-full px-3 py-1 text-xs font-medium ${cls}`}>{label}: {n}</span>;
}

function sevRank(s: string) {
  return { critical: 4, high: 3, medium: 2, low: 1 }[s as "critical"] ?? 0;
}

function FindingCard({ f }: { f: QaFindingRow }) {
  const persona = PERSONAS[f.persona_id as PersonaId];
  const sevClass = {
    critical: "bg-rose-500/15 text-rose-700",
    high: "bg-orange-500/15 text-orange-700",
    medium: "bg-amber-500/15 text-amber-700",
    low: "bg-blue-500/15 text-blue-700",
  }[f.severity];

  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${sevClass}`}>{f.severity}</span>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium capitalize">{f.category}</span>
        {persona && (
          <span className="text-xs text-muted-foreground">{persona.emoji} {persona.name}</span>
        )}
        <span className="text-xs text-muted-foreground">· {Math.round(Number(f.confidence) * 100)}% conf</span>
        {(f.basis ?? "inferred") === "observed" ? (
          <span
            className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-400"
            title="Backed by a rendered screenshot, HTTP status or a measured timing"
          >
            observed
          </span>
        ) : (
          <span
            className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
            title="Inferred from page text only — needs a manual check before you act on it"
          >
            inferred · needs manual check
          </span>
        )}
      </div>
      <div className="mt-1.5 text-sm font-medium">{f.title}</div>
      <p className="mt-1 text-sm text-muted-foreground">{f.detail}</p>
      {f.suggestion && (
        <p className="mt-2 text-sm">
          <span className="font-medium">Suggested fix: </span>
          <span className="text-muted-foreground">{f.suggestion}</span>
        </p>
      )}
      <a href={f.page_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 truncate text-xs text-muted-foreground hover:underline">
        {f.page_url} <ExternalLink className="h-3 w-3" aria-hidden="true" />
      </a>
    </div>
  );
}

function FixesBubble({ findings, onClose }: { findings: QaFindingRow[]; onClose: () => void }) {
  const withFix = findings.filter((f) => f.suggestion);
  const sorted = withFix.slice().sort((a, b) => sevRank(b.severity) - sevRank(a.severity));

  const asText = useMemo(
    () =>
      sorted
        .map(
          (f, i) =>
            `${i + 1}. [${f.severity.toUpperCase()}] ${f.title}\n   Page: ${f.page_url}\n   Fix: ${f.suggestion}`,
        )
        .join("\n\n"),
    [sorted],
  );

  const analyze = useServerFn(analyzeFixRootCauses);
  const [analysis, setAnalysis] = useState<Exclude<Awaited<ReturnType<typeof analyze>>, { planError: string }> | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});

  async function copy() {
    try {
      await navigator.clipboard.writeText(asText);
      toast.success(`Copied ${sorted.length} fix${sorted.length === 1 ? "" : "es"}`);
    } catch {
      toast.error("Copy failed");
    }
  }

  async function runAnalysis() {
    if (sorted.length === 0) return;
    setAnalyzing(true);
    try {
      const result = await analyze({
        data: {
          findings: sorted.map((f) => ({
            id: f.id,
            severity: f.severity,
            title: f.title,
            suggestion: f.suggestion ?? "",
            page_url: f.page_url,
          })),
        },
      });
      if ("planError" in result) {
        const aiLimit = result.planError.includes("AI limit");
        toast.error(aiLimit ? "AI limit reached" : "Free runs used up", {
          description: aiLimit ? result.planError.replace("PLAN:", "").trim() : "Upgrade to a paid plan to keep analyzing.",
          action: { label: "Upgrade", onClick: () => window.location.assign("/upgrade") },
        });
        return;
      }
      setAnalysis(result);
      toast.success(`Grouped into ${result.clusters.length} root cause${result.clusters.length === 1 ? "" : "s"}`);
    } catch (err: any) {
      toast.error(err?.message ?? "Analysis failed");
    } finally {
      setAnalyzing(false);
    }
  }

  async function copyPlan() {
    if (!analysis) return;
    const md =
      `# Root-cause fix plan\n\n${analysis.summary}\n\n` +
      analysis.clusters
        .map(
          (c, i) =>
            `## ${i + 1}. [${c.severity.toUpperCase()}] ${c.title}\n\n**Root cause:** ${c.rootCause}\n\n**Unified fix:** ${c.unifiedFix}\n\n**Covers ${c.findingIds.length} finding${c.findingIds.length === 1 ? "" : "s"} across ${c.affectedPages.length} page${c.affectedPages.length === 1 ? "" : "s"}:**\n${c.affectedPages.map((p) => `- ${p}`).join("\n")}`,
        )
        .join("\n\n");
    try {
      await navigator.clipboard.writeText(md);
      toast.success("Copied root-cause plan");
    } catch {
      toast.error("Copy failed");
    }
  }

  return (
    <div className="mb-6 rounded-2xl border border-primary/30 bg-primary/5 p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Wrench className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold">Suggested fixes ({sorted.length})</h2>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {sorted.length > 0 && !analysis && (
            <Button size="sm" variant="default" onClick={runAnalysis} disabled={analyzing}>
              {analyzing ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1 h-4 w-4" />}
              {analyzing ? "Analyzing…" : "Analyze root causes"}
            </Button>
          )}
          {analysis && (
            <Button size="sm" variant="outline" onClick={copyPlan}>
              <Copy className="mr-1 h-4 w-4" /> Copy root-cause plan
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={copy}>
            <Copy className="mr-1 h-4 w-4" /> Copy all
          </Button>
          <Button size="sm" variant="ghost" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {analysis && (
        <div className="mb-4 rounded-xl border border-fuchsia-500/30 bg-gradient-to-br from-fuchsia-500/10 via-purple-500/5 to-cyan-500/10 p-3">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-fuchsia-300">
            <Sparkles className="h-3 w-3" /> Root causes ({analysis.clusters.length})
          </div>
          <p className="mb-3 text-sm text-foreground/80">{analysis.summary}</p>
          <ol className="space-y-2">
            {analysis.clusters.map((c, i) => {
              const findingsById = new Map(sorted.map((f) => [f.id, f]));
              const covered = c.findingIds.map((id) => findingsById.get(id)).filter(Boolean) as QaFindingRow[];
              const isOpen = !!expanded[i];
              return (
                <li key={i} className="rounded-lg border border-border bg-background/70 p-3 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-muted-foreground">{i + 1}.</span>
                        <span className={"rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider " + sevPill(c.severity)}>
                          {c.severity}
                        </span>
                        <span className="font-semibold">{c.title}</span>
                      </div>
                      <p className="mt-1 text-muted-foreground">{c.rootCause}</p>
                      <div className="mt-2 rounded-md border border-primary/30 bg-primary/5 p-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-primary">Unified fix</div>
                        <p className="mt-0.5">{c.unifiedFix}</p>
                      </div>
                      <div className="mt-2 text-xs text-muted-foreground">
                        Covers {c.findingIds.length} finding{c.findingIds.length === 1 ? "" : "s"} across {c.affectedPages.length} page{c.affectedPages.length === 1 ? "" : "s"}.
                      </div>
                      <button
                        onClick={() => setExpanded({ ...expanded, [i]: !isOpen })}
                        className="mt-1 inline-flex items-center gap-1 text-xs text-primary hover:underline"
                      >
                        {isOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                        {isOpen ? "Hide" : "Show"} underlying findings
                      </button>
                      {isOpen && (
                        <ul className="mt-2 space-y-1 border-l-2 border-border pl-3">
                          {covered.map((f) => (
                            <li key={f.id} className="text-xs text-muted-foreground">
                              • {f.title} <span className="opacity-60">({f.page_url})</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <Button aria-label="Copy"
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        const text = `Fix: ${c.unifiedFix}\n\nAffected pages:\n${c.affectedPages.map((p) => `- ${p}`).join("\n")}`;
                        try {
                          await navigator.clipboard.writeText(text);
                          toast.success("Copied fix");
                        } catch {
                          toast.error("Copy failed");
                        }
                      }}
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {sorted.length === 0 ? (
        <p className="text-sm text-muted-foreground">No suggested fixes in this run.</p>
      ) : (
        <>
          {analysis && (
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Raw findings
            </div>
          )}
          <ol className="space-y-2">
            {sorted.map((f, i) => (
              <li key={f.id} className="rounded-lg border border-border bg-background/60 p-3 text-sm">
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 text-xs text-muted-foreground">{i + 1}.</span>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{f.title}</div>
                    <div className="mt-0.5 text-muted-foreground">{f.suggestion}</div>
                    <a
                      href={f.page_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex items-center gap-1 truncate text-xs text-muted-foreground hover:underline"
                    >
                      {f.page_url} <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

function sevPill(sev: string): string {
  switch (sev) {
    case "critical": return "bg-destructive/20 text-destructive";
    case "high": return "bg-orange-500/20 text-orange-500";
    case "medium": return "bg-amber-500/20 text-amber-600";
    default: return "bg-muted text-muted-foreground";
  }
}
