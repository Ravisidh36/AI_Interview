import { useEffect, useState } from "react";
import { AlertCircle, ArrowRight, ArrowUpDown, Plus, RefreshCw } from "lucide-react";
import { Badge, Button, DeltaBadge, EmptyState, IconButton, ScoreBadge, Skeleton } from "../components/ui";
import { ScoreTrendChart } from "../components/charts";
import {
  completionInfo,
  domainComparison,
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

function HistorySkeleton() {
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
      {[0, 1, 2, 3].map((index) => (
        <Skeleton key={index} height={56} radius={10} style={{ marginTop: 10 }} />
      ))}
    </div>
  );
}

export default function HistoryPage({
  history,
  historyLoading,
  historyLoaded,
  historyError,
  onRefresh,
  onOpenReport,
  onStartNew,
  fetchReportById,
}) {
  const newest = sortHistory(history, "desc");
  const chronological = sortHistory(history, "asc");
  const summary = summarizeHistory(newest);

  const [leftId, setLeftId] = useState("");
  const [rightId, setRightId] = useState("");
  const [compare, setCompare] = useState(null);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState("");

  useEffect(() => {
    if (!newest.length) {
      setLeftId("");
      setRightId("");
      return;
    }
    const ids = newest.map((item) => item.interview_id);
    setRightId((current) => (ids.includes(current) ? current : ids[0]));
    setLeftId((current) => (ids.includes(current) ? current : (ids[1] || "")));
  }, [history]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!leftId || !rightId || leftId === rightId) {
      setCompare(null);
      setCompareError("");
      setCompareLoading(false);
      return undefined;
    }
    let cancelled = false;
    setCompareLoading(true);
    setCompareError("");
    Promise.all([fetchReportById(leftId), fetchReportById(rightId)])
      .then(([leftReport, rightReport]) => {
        if (!cancelled) setCompare({ left: leftReport, right: rightReport });
      })
      .catch((err) => {
        if (!cancelled) {
          setCompare(null);
          setCompareError(err.message || "Could not load the selected reports.");
        }
      })
      .finally(() => {
        if (!cancelled) setCompareLoading(false);
      });
    return () => { cancelled = true; };
  }, [leftId, rightId, fetchReportById]);

  const loading = historyLoading && !historyLoaded;
  const trendPoints = chronological.map((item) => ({
    label: shortDate(item.created_at),
    value: Number(item.overall_score) || 0,
  }));
  const domainRows = compare ? domainComparison(compare.left, compare.right) : [];
  const improved = domainRows.filter((row) => row.delta !== null && row.delta > 0.05);
  const declined = domainRows.filter((row) => row.delta !== null && row.delta < -0.05);

  const options = newest.map((item) => (
    <option key={item.interview_id} value={item.interview_id}>
      {formatDate(item.created_at)} — {item.role || "Interview"} — {formatScore(item.overall_score, 2)}/5
    </option>
  ));

  const compareRows = compare ? [
    {
      label: "Overall score",
      left: `${formatScore(compare.left.overall_score, 2)} / 5`,
      right: `${formatScore(compare.right.overall_score, 2)} / 5`,
      delta: (Number(compare.right.overall_score) || 0) - (Number(compare.left.overall_score) || 0),
      digits: 2,
    },
    {
      label: "Answered average",
      left: `${formatScore(compare.left.answered_average_score ?? 0, 2)} / 5`,
      right: `${formatScore(compare.right.answered_average_score ?? 0, 2)} / 5`,
      delta: (Number(compare.right.answered_average_score) || 0) - (Number(compare.left.answered_average_score) || 0),
      digits: 2,
    },
    {
      label: "Coverage",
      left: `${compare.left.coverage_percent ?? 0}%`,
      right: `${compare.right.coverage_percent ?? 0}%`,
      delta: (Number(compare.right.coverage_percent) || 0) - (Number(compare.left.coverage_percent) || 0),
      digits: 0,
      suffix: " pts",
    },
    {
      label: "Questions answered",
      left: `${compare.left.answered_primary_questions ?? 0} / ${compare.left.planned_primary_questions ?? 0}`,
      right: `${compare.right.answered_primary_questions ?? 0} / ${compare.right.planned_primary_questions ?? 0}`,
    },
    {
      label: "Skipped",
      left: `${compare.left.skipped_primary_questions ?? 0}`,
      right: `${compare.right.skipped_primary_questions ?? 0}`,
    },
    {
      label: "Assessment reliability",
      left: compare.left.assessment_reliable ? "Reliable" : "Low coverage",
      right: compare.right.assessment_reliable ? "Reliable" : "Low coverage",
    },
  ] : [];

  return (
    <div className="page history-page">
      <div className="page-head">
        <div>
          <p className="eyebrow">History</p>
          <h1>Interview history</h1>
          <p className="page-sub">Review past interviews, open their reports and compare attempts.</p>
        </div>
        <div className="page-actions">
          <IconButton label={historyLoading ? "Refreshing history" : "Refresh history"} onClick={onRefresh} disabled={historyLoading}>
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

      {loading ? (
        <HistorySkeleton />
      ) : !summary ? (
        <section className="section">
          <EmptyState
            icon={<AlertCircle size={22} />}
            title="No completed interviews yet"
            description="Finish an interview and it will appear here with its score, status and full report."
          >
            <Button icon={<Plus size={16} />} onClick={onStartNew}>Start an interview</Button>
          </EmptyState>
        </section>
      ) : (
        <>
          <section className="stat-row" aria-label="History overview">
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
                <p>Overall score for each attempt, oldest to newest.</p>
              </div>
            </div>
            <div className="chart-card">
              <ScoreTrendChart points={trendPoints} ariaLabel="Score trend across interview attempts" />
            </div>
          </section>

          <section className="section">
            <div className="section-head">
              <div>
                <h2>All attempts</h2>
                <p>Select any row to open its full assessment report.</p>
              </div>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <caption className="sr-only">Completed interview attempts</caption>
                <thead>
                  <tr>
                    <th scope="col">Role</th>
                    <th scope="col">Date</th>
                    <th scope="col">Score</th>
                    <th scope="col">Status</th>
                    <th scope="col">Answered</th>
                    <th scope="col"><span className="sr-only">Action</span></th>
                  </tr>
                </thead>
                <tbody>
                  {newest.map((item) => {
                    const info = completionInfo(item);
                    return (
                      <tr key={item.interview_id} className="is-clickable" onClick={() => onOpenReport(item.interview_id)}>
                        <th scope="row" data-label="Role"><strong>{item.role || "Interview"}</strong></th>
                        <td data-label="Date">{formatDate(item.created_at)}</td>
                        <td data-label="Score"><ScoreBadge value={item.overall_score} digits={2} /></td>
                        <td data-label="Status">
                          <Badge tone={info.complete ? "success" : "warning"}>
                            {info.complete ? "Completed" : `${info.label} · ${info.coverage}%`}
                          </Badge>
                        </td>
                        <td data-label="Answered">{info.answered} / {info.planned}</td>
                        <td data-label="Action" className="cell-action">
                          <Button
                            variant="ghost"
                            size="sm"
                            iconRight={<ArrowRight size={14} />}
                            onClick={(event) => { event.stopPropagation(); onOpenReport(item.interview_id); }}
                          >
                            View report
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {newest.length >= 2 ? (
            <section className="section compare-section">
              <div className="section-head">
                <div>
                  <h2>Compare attempts</h2>
                  <p>Previous versus latest performance, with domain-wise improvement.</p>
                </div>
              </div>

              <div className="compare-controls">
                <div className="select-field">
                  <label htmlFor="compare-left">Attempt A (previous)</label>
                  <select id="compare-left" value={leftId} onChange={(event) => setLeftId(event.target.value)}>
                    {options}
                  </select>
                </div>
                <IconButton
                  label="Swap attempts"
                  className="swap-btn"
                  onClick={() => { setLeftId(rightId); setRightId(leftId); }}
                >
                  <ArrowUpDown size={16} />
                </IconButton>
                <div className="select-field">
                  <label htmlFor="compare-right">Attempt B (latest)</label>
                  <select id="compare-right" value={rightId} onChange={(event) => setRightId(event.target.value)}>
                    {options}
                  </select>
                </div>
              </div>

              {leftId && rightId && leftId === rightId && (
                <p className="muted">Choose two different interviews to compare them.</p>
              )}
              {compareLoading && <Skeleton height={200} radius={14} style={{ marginTop: 16 }} />}
              {compareError && (
                <div className="inline-error" role="alert">
                  <AlertCircle size={17} aria-hidden="true" />
                  <span>{compareError}</span>
                </div>
              )}

              {compare && !compareLoading && (
                <div className="compare-results fade-in">
                  <div className="table-wrap">
                    <table className="data-table compare-table">
                      <caption className="sr-only">Attempt comparison</caption>
                      <thead>
                        <tr>
                          <th scope="col">Metric</th>
                          <th scope="col">
                            <span className="compare-col-title">Attempt A</span>
                            <small>{formatDate(compare.left.created_at)} · {compare.left.role}</small>
                          </th>
                          <th scope="col">
                            <span className="compare-col-title">Attempt B</span>
                            <small>{formatDate(compare.right.created_at)} · {compare.right.role}</small>
                          </th>
                          <th scope="col">Change (B − A)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {compareRows.map((row) => (
                          <tr key={row.label}>
                            <th scope="row">{row.label}</th>
                            <td data-label="Attempt A">{row.left}</td>
                            <td data-label="Attempt B">{row.right}</td>
                            <td data-label="Change">
                              {row.delta === undefined ? <span className="muted">—</span> : <DeltaBadge delta={row.delta} digits={row.digits ?? 2} suffix={row.suffix || ""} />}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="compare-domain-head">
                    <h3>Domain-wise comparison</h3>
                    {domainRows.length > 0 && (
                      <span className="compare-domain-summary">
                        {improved.length} improved · {declined.length} declined
                      </span>
                    )}
                  </div>
                  {domainRows.length > 0 ? (
                    <div className="table-wrap">
                      <table className="data-table compare-table">
                        <caption className="sr-only">Domain-wise comparison</caption>
                        <thead>
                          <tr>
                            <th scope="col">Domain</th>
                            <th scope="col">Attempt A</th>
                            <th scope="col">Attempt B</th>
                            <th scope="col">Change</th>
                          </tr>
                        </thead>
                        <tbody>
                          {domainRows.map((row) => (
                            <tr key={row.domain}>
                              <th scope="row">{row.label}</th>
                              <td data-label="Attempt A">{row.left !== null ? `${formatScore(row.left)} / 5` : "—"}</td>
                              <td data-label="Attempt B">{row.right !== null ? `${formatScore(row.right)} / 5` : "—"}</td>
                              <td data-label="Change">
                                {row.delta !== null ? <DeltaBadge delta={row.delta} digits={2} /> : <span className="muted">—</span>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="muted">No domain scores were recorded for these two attempts.</p>
                  )}
                </div>
              )}
            </section>
          ) : (
            <p className="muted compare-hint">Complete another interview to compare attempts and track domain-wise improvement.</p>
          )}
        </>
      )}
    </div>
  );
}
