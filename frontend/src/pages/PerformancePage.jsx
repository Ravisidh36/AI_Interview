import { useEffect, useState } from "react";
import { AlertCircle, ArrowRight, Plus, RefreshCw } from "lucide-react";
import { Badge, Button, DeltaBadge, EmptyState, IconButton, ProgressBar, Skeleton } from "../components/ui";
import { DomainBars, ScoreTrendChart } from "../components/charts";
import {
  aggregatePerformance,
  domainComparison,
  domainLabel,
  formatDate,
  formatScore,
  sortHistory,
  summarizeHistory,
} from "../lib/format";

function shortDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function PerformanceSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="stat-row">
        {[0, 1, 2, 3].map((index) => (
          <div className="stat" key={index}>
            <Skeleton width={80} height={12} />
            <Skeleton width={64} height={28} style={{ marginTop: 12 }} />
          </div>
        ))}
      </div>
      <Skeleton height={200} radius={14} style={{ marginTop: 28 }} />
      <Skeleton height={210} radius={14} style={{ marginTop: 24 }} />
    </div>
  );
}

export default function PerformancePage({
  history,
  historyLoading,
  historyLoaded,
  historyError,
  onRefresh,
  fetchReportById,
  navigate,
  onStartNew,
}) {
  const newest = sortHistory(history, "desc");
  const chronological = sortHistory(history, "asc");
  const summary = summarizeHistory(newest);
  const [state, setState] = useState({ loading: false, items: [], error: "" });

  useEffect(() => {
    const ids = sortHistory(history, "desc").slice(0, 10).map((item) => item.interview_id);
    if (!ids.length) {
      setState({ loading: false, items: [], error: "" });
      return undefined;
    }
    let cancelled = false;
    setState((previous) => ({ ...previous, loading: true, error: "" }));
    Promise.allSettled(ids.map((id) => fetchReportById(id)))
      .then((results) => {
        if (cancelled) return;
        const items = results
          .filter((result) => result.status === "fulfilled" && result.value)
          .map((result) => ({ report: result.value }));
        setState({
          loading: false,
          items,
          error: items.length ? "" : "Could not load report details for your attempts.",
        });
      })
      .catch(() => {
        if (!cancelled) setState({ loading: false, items: [], error: "Could not load report details for your attempts." });
      });
    return () => { cancelled = true; };
  }, [history, fetchReportById]);

  const agg = aggregatePerformance(newest, state.items);
  const latestReport = newest[0] ? state.items.find((item) => item.report.interview_id === newest[0].interview_id)?.report : null;
  const previousReport = newest[1] ? state.items.find((item) => item.report.interview_id === newest[1].interview_id)?.report : null;
  const domainRows = latestReport && previousReport ? domainComparison(previousReport, latestReport) : [];
  const improvedDomains = domainRows.filter((row) => row.delta !== null && row.delta > 0.05);
  const declinedDomains = domainRows.filter((row) => row.delta !== null && row.delta < -0.05);

  const historyBusy = historyLoading && !historyLoaded;
  const reportsLoading = state.loading && state.items.length === 0 && newest.length > 0;

  const trendPoints = chronological.map((item) => ({
    label: shortDate(item.created_at),
    value: Number(item.overall_score) || 0,
  }));

  return (
    <div className="page performance-page">
      <div className="page-head">
        <div>
          <p className="eyebrow">Progress</p>
          <h1>Performance</h1>
          <p className="page-sub">Track your scores, strongest domains and recurring focus areas across attempts.</p>
        </div>
        <div className="page-actions">
          <IconButton label={historyLoading ? "Refreshing performance" : "Refresh performance"} onClick={onRefresh} disabled={historyLoading}>
            <RefreshCw size={17} className={historyLoading ? "spin" : ""} />
          </IconButton>
          <Button icon={<Plus size={16} />} onClick={onStartNew}>New interview</Button>
        </div>
      </div>

      {historyError && (
        <div className="inline-error" role="alert">
          <AlertCircle size={17} aria-hidden="true" />
          <span>{historyError}</span>
          <Button variant="ghost" size="sm" onClick={onRefresh} loading={historyLoading}>Retry</Button>
        </div>
      )}

      {historyBusy ? (
        <PerformanceSkeleton />
      ) : !summary ? (
        <section className="section">
          <EmptyState
            icon={<AlertCircle size={22} />}
            title="No performance data yet"
            description="Complete an interview to see your score trend, domain strengths and focus areas here."
          >
            <Button icon={<Plus size={16} />} onClick={onStartNew}>Start an interview</Button>
          </EmptyState>
        </section>
      ) : (
        <>
          <section className="stat-row" aria-label="Performance overview">
            <div className="stat">
              <span className="stat-label">Attempts</span>
              <strong>{summary.total}</strong>
              <small>completed interviews</small>
            </div>
            <div className="stat">
              <span className="stat-label">Average score</span>
              <strong>{formatScore(summary.average, 2)}<small> / 5</small></strong>
              <small>across all attempts</small>
            </div>
            <div className="stat">
              <span className="stat-label">Best score</span>
              <strong>{formatScore(summary.best, 2)}<small> / 5</small></strong>
              <small>personal best</small>
            </div>
            <div className="stat">
              <span className="stat-label">Latest score</span>
              <strong>{formatScore(summary.latestScore, 2)}<small> / 5</small></strong>
              <small>
                {summary.delta === null ? "first attempt" : <>vs previous <DeltaBadge delta={summary.delta} /></>}
              </small>
            </div>
          </section>

          <section className="section">
            <div className="section-head">
              <div>
                <h2>Score trend</h2>
                <p>
                  {summary.total > 1 && chronological.length > 1
                    ? `From ${formatScore(chronological[0].overall_score, 2)} on your first attempt to ${formatScore(chronological[chronological.length - 1].overall_score, 2)} on your latest.`
                    : "Complete more interviews to see your trend over time."}
                </p>
              </div>
              <Button variant="ghost" size="sm" iconRight={<ArrowRight size={15} />} onClick={() => navigate("/history")}>
                View history
              </Button>
            </div>
            <div className="chart-card">
              <ScoreTrendChart points={trendPoints} ariaLabel="Overall score trend across attempts" />
            </div>
          </section>

          {summary.total >= 2 && (
            <section className="section">
              <div className="section-head">
                <div>
                  <h2>Latest vs previous attempt</h2>
                  <p>Domain-level change from your previous interview to your latest one.</p>
                </div>
              </div>
              {reportsLoading ? (
                <Skeleton height={90} radius={14} />
              ) : domainRows.length > 0 ? (
                <div className="change-grid">
                  <div className="change-col">
                    <h3>Improved <Badge tone="success">{improvedDomains.length}</Badge></h3>
                    {improvedDomains.length > 0 ? (
                      <ul className="change-list">
                        {improvedDomains.map((row) => (
                          <li key={row.domain}>
                            <span>{domainLabel(row.domain)}</span>
                            <span className="change-values">
                              <small>{formatScore(row.left)} → {formatScore(row.right)}</small>
                              <DeltaBadge delta={row.delta} />
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="muted">No domain score improved between the last two attempts.</p>}
                  </div>
                  <div className="change-col">
                    <h3>Declined <Badge tone="warning">{declinedDomains.length}</Badge></h3>
                    {declinedDomains.length > 0 ? (
                      <ul className="change-list">
                        {declinedDomains.map((row) => (
                          <li key={row.domain}>
                            <span>{domainLabel(row.domain)}</span>
                            <span className="change-values">
                              <small>{formatScore(row.left)} → {formatScore(row.right)}</small>
                              <DeltaBadge delta={row.delta} />
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="muted">No domain score declined between the last two attempts.</p>}
                  </div>
                </div>
              ) : (
                <p className="muted">
                  Overall score changed by <DeltaBadge delta={summary.delta} />. Domain details are not available for these attempts.
                </p>
              )}
            </section>
          )}

          <section className="section">
            <div className="section-head">
              <div>
                <h2>Domain performance</h2>
                <p>Average score per assessed domain across your recent attempts.</p>
              </div>
            </div>
            {reportsLoading ? (
              <Skeleton height={200} radius={14} />
            ) : state.error && !agg.domains.length ? (
              <p className="muted">{state.error}</p>
            ) : agg.domains.length > 0 ? (
              <DomainBars
                items={agg.domains.map((item) => ({
                  domain: item.domain,
                  label: domainLabel(item.domain),
                  average: item.average,
                  meta: `${item.interviews} attempt${item.interviews === 1 ? "" : "s"}`,
                }))}
              />
            ) : (
              <p className="muted">No domain scores were recorded in the recent attempts.</p>
            )}
          </section>

          <section className="section">
            <div className="section-head">
              <div>
                <h2>Recurring focus areas</h2>
                <p>Concepts that were marked as unclear most often across your evaluated answers.</p>
              </div>
            </div>
            {reportsLoading ? (
              <Skeleton height={60} radius={14} />
            ) : agg.focusConcepts.length > 0 ? (
              <div className="focus-card">
                <div className="chips">
                  {agg.focusConcepts.map((item) => (
                    <span className="chip chip-warning" key={item.name}>
                      {item.name}{item.count > 1 ? ` ×${item.count}` : ""}
                    </span>
                  ))}
                </div>
                <div className="focus-footer">
                  <span>Based on the last {agg.reportCount} loaded attempt{agg.reportCount === 1 ? "" : "s"} ({formatDate(newest[0]?.created_at)} latest).</span>
                  <ProgressBar value={Math.min(100, agg.focusConcepts.length * 12.5)} tone="warning" label="Focus areas detected" />
                </div>
              </div>
            ) : (
              <p className="muted">
                {state.error || "No recurring weak concepts were flagged. Keep practising and review your latest report for specific feedback."}
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
