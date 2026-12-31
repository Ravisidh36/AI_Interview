import { AlertCircle, ArrowRight, CheckCircle2, Plus } from "lucide-react";
import { Badge, Button, DeltaBadge, EmptyState, ScoreBadge, Skeleton } from "../components/ui";
import { ScoreTrendChart } from "../components/charts";
import { completionInfo, formatDate, formatScore, sortHistory, summarizeHistory } from "../lib/format";

function shortDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function DashboardSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="stat-row">
        {[0, 1, 2, 3].map((index) => (
          <div className="stat" key={index}>
            <Skeleton width={80} height={12} />
            <Skeleton width={64} height={28} style={{ marginTop: 12 }} />
            <Skeleton width={120} height={11} style={{ marginTop: 10 }} />
          </div>
        ))}
      </div>
      <div className="section">
        <Skeleton width={220} height={20} />
        <Skeleton height={200} radius={14} style={{ marginTop: 16 }} />
      </div>
      <div className="section">
        <Skeleton width={200} height={20} />
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} height={64} radius={12} style={{ marginTop: 10 }} />
        ))}
      </div>
    </div>
  );
}

export default function Dashboard({
  history,
  historyLoading,
  historyLoaded,
  historyError,
  onRefresh,
  onStartNew,
  onResume,
  hasActiveInterview,
  activeRole,
  navigate,
  onOpenReport,
}) {
  const newest = sortHistory(history, "desc");
  const chronological = sortHistory(history, "asc");
  const summary = summarizeHistory(newest);
  const loading = historyLoading && !historyLoaded;
  const recent = newest.slice(0, 5);
  const trendPoints = chronological.map((item) => ({
    label: shortDate(item.created_at),
    value: Number(item.overall_score) || 0,
  }));

  return (
    <div className="page dashboard-page">
      <section className="hero">
        <p className="eyebrow">AI interview practice</p>
        <h1>Your next interview starts here.</h1>
        <p className="hero-copy">
          A realistic interview that adapts to your resume, the role you want and the answers you give.
          Practise with voice or text, then get a detailed, scored report.
        </p>
        <div className="hero-actions">
          <Button size="lg" icon={<Plus size={18} />} onClick={onStartNew}>
            Start New Interview
          </Button>
          {hasActiveInterview && (
            <Button size="lg" variant="secondary" onClick={onResume}>
              Resume interview
            </Button>
          )}
        </div>
        {hasActiveInterview && (
          <p className="hero-active">
            <span className="active-session-dot" aria-hidden="true" />
            In progress: {activeRole || "Technical interview"}
          </p>
        )}
        <ul className="hero-points">
          <li><CheckCircle2 size={16} aria-hidden="true" /> Questions from your resume and job description</li>
          <li><CheckCircle2 size={16} aria-hidden="true" /> Answer by voice or by typing</li>
          <li><CheckCircle2 size={16} aria-hidden="true" /> Scored report with a study roadmap</li>
        </ul>
      </section>

      {historyError && (
        <div className="inline-error" role="alert">
          <AlertCircle size={17} aria-hidden="true" />
          <span>{historyError}</span>
          <Button variant="ghost" size="sm" onClick={onRefresh} loading={historyLoading}>Retry</Button>
        </div>
      )}

      {loading ? (
        <DashboardSkeleton />
      ) : !summary ? (
        <section className="section">
          <EmptyState
            icon={<CheckCircle2 size={22} />}
            title="No interviews yet"
            description="When you finish an interview, your scores, reports and progress will appear here."
          >
            <Button icon={<Plus size={16} />} onClick={onStartNew}>Start your first interview</Button>
          </EmptyState>
        </section>
      ) : (
        <>
          <section className="stat-row" aria-label="Interview overview">
            <div className="stat">
              <span className="stat-label">Interviews</span>
              <strong>{summary.total}</strong>
              <small>completed session{summary.total === 1 ? "" : "s"}</small>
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
                <h2>Performance over time</h2>
                <p>Overall score for each completed interview.</p>
              </div>
              <Button variant="ghost" size="sm" iconRight={<ArrowRight size={15} />} onClick={() => navigate("/performance")}>
                View performance
              </Button>
            </div>
            <div className="chart-card">
              <ScoreTrendChart points={trendPoints} ariaLabel="Overall score trend over completed interviews" />
            </div>
          </section>

          <section className="section">
            <div className="section-head">
              <div>
                <h2>Recent interviews</h2>
                <p>Open any interview to read its full report.</p>
              </div>
              <Button variant="ghost" size="sm" iconRight={<ArrowRight size={15} />} onClick={() => navigate("/history")}>
                View all history
              </Button>
            </div>
            <ul className="recent-list">
              {recent.map((item) => {
                const info = completionInfo(item);
                return (
                  <li key={item.interview_id} className="recent-row">
                    <div className="recent-main">
                      <strong>{item.role || "Interview"}</strong>
                      <span>{formatDate(item.created_at, { time: true })} · {info.answered} of {info.planned} answered</span>
                    </div>
                    <div className="recent-meta">
                      <Badge tone={info.complete ? "success" : "warning"}>{info.label === "Completed" ? "Completed" : `${info.label} · ${info.coverage}%`}</Badge>
                      <ScoreBadge value={item.overall_score} digits={2} />
                      <Button variant="secondary" size="sm" onClick={() => onOpenReport(item.interview_id)}>
                        View report
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
