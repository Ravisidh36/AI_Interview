import { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  Link2,
  Share2,
  TrendingUp,
} from "lucide-react";
import { Badge, Button, EmptyState, ProgressBar, ScoreBadge, Skeleton } from "../components/ui";
import { DomainBars, ScoreRing } from "../components/charts";
import {
  SCORE_DIMENSIONS,
  buildInterviewSummary,
  buildReportInsights,
  buildShareSummary,
  deriveCandidateName,
  dimensionLabel,
  domainLabel,
  formatDate,
  formatScore,
  scoreTone,
  strongerAnswerGuidance,
} from "../lib/format";

const ANCHORS = [
  { id: "report-overall", label: "Overall" },
  { id: "report-domains", label: "Domains" },
  { id: "report-questions", label: "Questions" },
  { id: "report-roadmap", label: "Roadmap" },
  { id: "report-summary", label: "Summary" },
];

async function copyToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch { /* fall through to the legacy path */ }
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function ReportSkeleton() {
  return (
    <div className="report-skeleton" aria-hidden="true">
      <Skeleton width={140} height={12} />
      <Skeleton width={320} height={34} style={{ marginTop: 14 }} />
      <Skeleton width={260} height={14} style={{ marginTop: 12 }} />
      <div className="report-skeleton-row">
        <Skeleton width={128} height={128} radius={64} />
        <div style={{ flex: 1, minWidth: 240 }}>
          <Skeleton width={200} height={22} />
          <Skeleton height={14} style={{ marginTop: 14 }} />
          <Skeleton width="80%" height={14} style={{ marginTop: 10 }} />
          <Skeleton width="60%" height={14} style={{ marginTop: 10 }} />
        </div>
      </div>
      {[0, 1].map((index) => (
        <Skeleton key={index} height={170} radius={14} style={{ marginTop: 18 }} />
      ))}
    </div>
  );
}

function answerQualityLabel(quality) {
  if (quality === "off_topic") return "Off-topic";
  if (quality === "thin") return "Thin answer";
  if (quality === "no_answer") return "No answer";
  return "";
}

export default function ReportPage({ report, loading, error, onRetry, navigate, notify, onStartNew }) {
  const [shareBusy, setShareBusy] = useState("");

  if (!report) {
    return (
      <div className="page report-page">
        <div className="report-toolbar no-print">
          <Button variant="ghost" icon={<ArrowLeft size={16} />} onClick={() => navigate("/history")}>Back</Button>
        </div>
        {loading ? (
          <ReportSkeleton />
        ) : (
          <EmptyState
            icon={<AlertTriangle size={22} />}
            title="Report could not be opened"
            description={error || "This report may not exist, or the server is unavailable."}
          >
            {error && <Button variant="secondary" onClick={onRetry}>Try again</Button>}
            <Button variant="ghost" onClick={() => navigate("/")}>Return to dashboard</Button>
          </EmptyState>
        )}
      </div>
    );
  }

  const insights = buildReportInsights(report);
  const summary = buildInterviewSummary(report);
  const evaluations = report.evaluations || [];
  const answered = Number(report.answered_primary_questions || 0);
  const skipped = Number(report.skipped_primary_questions || 0);
  const planned = Number(report.planned_primary_questions || 0);
  const coverage = Number(report.coverage_percent ?? 0);
  const roleName = report.role || "Interview";
  const candidateName = deriveCandidateName(report);
  const reportLink = `${window.location.origin}${window.location.pathname}${window.location.search}#/report/${report.interview_id}`;

  const scrollToSection = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handlePrint = () => {
    window.print();
  };

  const handleCopyLink = async () => {
    setShareBusy("link");
    const ok = await copyToClipboard(reportLink);
    setShareBusy("");
    if (ok) notify("Report link copied. Anyone with access to this app can open it.", "success");
    else notify("Could not copy the link. Copy the address bar URL instead.", "error");
  };

  const handleShareSummary = async () => {
    const text = buildShareSummary(report, roleName);
    if (!text) return;
    setShareBusy("share");
    try {
      if (navigator.share) {
        await navigator.share({ title: "Interview assessment summary", text });
        notify("Share sheet opened.", "success");
      } else {
        const ok = await copyToClipboard(text);
        if (ok) notify("Assessment summary copied. You can paste it into a message or email.", "success");
        else notify("Sharing is not supported in this browser. Download the PDF and share it manually.", "error");
      }
    } catch (err) {
      if (err.name !== "AbortError") {
        notify("Could not open sharing. Download the PDF and share it manually.", "error");
      }
    } finally {
      setShareBusy("");
    }
  };

  return (
    <div className="page report-page">
      <div className="report-toolbar no-print">
        <Button variant="ghost" icon={<ArrowLeft size={16} />} onClick={() => navigate("/")}>
          Dashboard
        </Button>
        <div className="report-toolbar-actions">
          <Button variant="secondary" icon={<Link2 size={15} />} onClick={handleCopyLink} loading={shareBusy === "link"}>
            Copy link
          </Button>
          <Button variant="secondary" icon={<Share2 size={15} />} onClick={handleShareSummary} loading={shareBusy === "share"}>
            Share summary
          </Button>
          <Button icon={<Download size={15} />} onClick={handlePrint}>
            Download PDF
          </Button>
        </div>
      </div>

      <article className="report-document" id="report-document">
        <header className="report-hero">
          <p className="eyebrow">Assessment report</p>
          <div className="report-hero-head">
            <div>
              <h1>{candidateName}</h1>
              <p className="report-meta">
                {roleName} · {formatDate(report.created_at, { time: true })}
                {report.resume_filename ? ` · ${report.resume_filename}` : ""}
              </p>
            </div>
            <div className="report-hero-badges">
              {report.ended_early && <Badge tone="warning">Ended early</Badge>}
              <Badge tone={report.assessment_reliable ? "success" : "warning"}>
                {report.assessment_reliable ? "Reliable assessment" : "Low reliability"}
              </Badge>
            </div>
          </div>

          <div className="report-score-row">
            <ScoreRing value={report.overall_score} size={128} label="Overall score" />
            <div className="report-score-info">
              <div className="report-score-headline">
                <span>Overall score</span>
                <strong>{formatScore(report.overall_score, 2)} / 5</strong>
              </div>
              <div className="mini-stats">
                <div>
                  <span>Questions answered</span>
                  <strong>{answered}<small> / {planned}</small></strong>
                </div>
                <div>
                  <span>Skipped</span>
                  <strong>{skipped}</strong>
                </div>
                <div>
                  <span>Coverage</span>
                  <strong>{coverage}%</strong>
                </div>
                <div>
                  <span>Answered average</span>
                  <strong>{formatScore(report.answered_average_score ?? 0, 2)}<small> / 5</small></strong>
                </div>
              </div>
              {report.assessment_reliable ? (
                <p className="report-reliability">
                  <CheckCircle2 size={14} aria-hidden="true" />
                  Reliable: {answered} of {planned} planned questions answered ({coverage}% coverage), which is enough for a reliable assessment.
                </p>
              ) : (
                <p className="report-reliability is-warning">
                  <AlertTriangle size={14} aria-hidden="true" />
                  Insufficient interview coverage for a reliable assessment. Answer more questions to receive a meaningful overall evaluation.
                </p>
              )}
            </div>
          </div>

          {report.candidate_summary && (
            <p className="report-candidate-summary">
              <span>Resume summary</span>
              {report.candidate_summary}
            </p>
          )}
        </header>

        <nav className="report-anchors no-print" aria-label="Report sections">
          {ANCHORS.map((anchor) => (
            <button key={anchor.id} type="button" onClick={() => scrollToSection(anchor.id)}>
              {anchor.label}
            </button>
          ))}
        </nav>

        {/* A. Overall performance */}
        <section className="report-section" id="report-overall">
          <div className="report-section-head">
            <span className="section-letter" aria-hidden="true">A</span>
            <div>
              <h2>Overall performance</h2>
              <p>What went well and where to focus next.</p>
            </div>
          </div>

          <div className="overall-grid">
            <div className="insight-col">
              <h3><CheckCircle2 size={16} aria-hidden="true" /> Strengths</h3>
              {insights.strongDomains.length > 0 ? (
                <ul className="insight-list">
                  {insights.strongDomains.map((item) => (
                    <li key={item.title}>
                      <strong>{item.title}</strong>
                      <span>{item.detail}</span>
                    </li>
                  ))}
                </ul>
              ) : insights.demonstrated.length > 0 ? (
                <p className="muted">No domain reached 3.5 yet. These concepts were still demonstrated in your answers:</p>
              ) : (
                <p className="muted">No strengths were flagged in this assessment. Answer more questions to get a clearer signal.</p>
              )}
              {insights.demonstrated.length > 0 && (
                <div className="insight-concepts">
                  <span className="mini-label">Demonstrated concepts</span>
                  <div className="chips">
                    {insights.demonstrated.map((item) => (
                      <span className="chip chip-success" key={item.name}>{item.name}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="insight-col">
              <h3><TrendingUp size={16} aria-hidden="true" /> Areas needing improvement</h3>
              {insights.weakDomains.length > 0 ? (
                <ul className="insight-list insight-list-warn">
                  {insights.weakDomains.map((item) => (
                    <li key={item.title}>
                      <strong>{item.title}</strong>
                      <span>{item.detail}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No assessed domain fell below the 3.5 target. Keep practising to stay sharp.</p>
              )}
              {insights.unclear.length > 0 && (
                <div className="insight-concepts">
                  <span className="mini-label">Concepts to revise</span>
                  <div className="chips">
                    {insights.unclear.map((item) => (
                      <span className="chip chip-warning" key={item.name}>
                        {item.name}{item.count > 1 ? ` ×${item.count}` : ""}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="coverage-block">
            <div className="coverage-head">
              <span>Coverage</span>
              <strong>{coverage}%</strong>
            </div>
            <ProgressBar value={coverage} tone={coverage >= 60 ? "success" : "warning"} label="Interview coverage" />
            <small>Unanswered planned questions count as zero in the overall score.</small>
          </div>
        </section>

        {/* B. Domain-wise performance */}
        {insights.domains.length > 0 && (
          <section className="report-section" id="report-domains">
            <div className="report-section-head">
              <span className="section-letter" aria-hidden="true">B</span>
              <div>
                <h2>Domain-wise performance</h2>
                <p>Only domains assessed in this interview are shown.</p>
              </div>
            </div>
            <DomainBars
              items={insights.domains.map((item) => ({
                domain: item.domain,
                label: domainLabel(item.domain),
                average: item.average_score,
                meta: `${item.evaluated_questions} evaluated answer${item.evaluated_questions === 1 ? "" : "s"}`,
              }))}
            />
          </section>
        )}

        {/* C. Question-wise evaluation */}
        <section className="report-section" id="report-questions">
          <div className="report-section-head">
            <span className="section-letter" aria-hidden="true">C</span>
            <div>
              <h2>Question-wise evaluation</h2>
              <p>{evaluations.length} evaluated answer{evaluations.length === 1 ? "" : "s"}.</p>
            </div>
          </div>

          {evaluations.length === 0 ? (
            <p className="muted">No answers were evaluated for this interview.</p>
          ) : evaluations.map((item) => {
            const stronger = strongerAnswerGuidance(item, insights.roadmap);
            const average = Number(item.average_score) || 0;
            const extraKeys = Object.keys(item.scores || {}).filter((key) => !SCORE_DIMENSIONS.some((dim) => dim.key === key));
            const dimensions = [
              ...SCORE_DIMENSIONS,
              ...extraKeys.map((key) => ({ key, label: dimensionLabel(key) })),
            ];
            const qualityLabel = answerQualityLabel(item.answer_quality);
            return (
              <article className="question-result" key={`${item.sequence_number}-${item.question_type || "q"}`}>
                <div className="question-result-head">
                  <div className="question-result-tags">
                    <span className="q-number">Question {item.sequence_number}</span>
                    {item.question_type === "followup" && <Badge tone="neutral">Follow-up</Badge>}
                    {item.domain && <Badge tone="neutral">{domainLabel(item.domain)}</Badge>}
                    {qualityLabel && <Badge tone="warning">{qualityLabel}</Badge>}
                  </div>
                  <ScoreBadge value={average} digits={2} />
                </div>

                <h3 className="question-result-question">{item.question}</h3>

                <div className="answer-block">
                  <span className="mini-label">Candidate answer</span>
                  <p className="answer-text">{item.answer || "No answer recorded."}</p>
                </div>

                <div className="dims-block">
                  <span className="mini-label">Score breakdown</span>
                  <ul className="dims-grid">
                    {dimensions.map((dim) => {
                      const value = Number(item.scores?.[dim.key] ?? 0);
                      const pct = Math.max(0, Math.min(100, (value / 5) * 100));
                      return (
                        <li key={dim.key} className="dim-item">
                          <div className="dim-head">
                            <span>{dim.label}</span>
                            <strong>{formatScore(value, 1)}<small>/5</small></strong>
                          </div>
                          <div className="bar-track" aria-hidden="true">
                            <i className={`bar-fill fill-${scoreTone(value)}`} style={{ width: `${pct}%` }} />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {item.evidence?.length > 0 && (
                  <div className="evidence-block">
                    <span className="mini-label">Evidence from your answer</span>
                    <ul className="evidence-list">
                      {item.evidence.map((entry, index) => (
                        <li key={index}>
                          <q>{entry.quote}</q>
                          {entry.supports && <small>{entry.supports}</small>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {item.feedback && (
                  <div className="feedback-block">
                    <span className="mini-label">Feedback</span>
                    <p>{item.feedback}</p>
                  </div>
                )}

                {(item.demonstrated_concepts?.length > 0 || item.unclear_concepts?.length > 0) && (
                  <div className="concept-rows">
                    {item.demonstrated_concepts?.length > 0 && (
                      <div className="concept-row">
                        <span className="mini-label">Demonstrated</span>
                        <div className="chips">
                          {item.demonstrated_concepts.map((concept) => (
                            <span className="chip chip-success" key={concept}>{concept}</span>
                          ))}
                        </div>
                      </div>
                    )}
                    {item.unclear_concepts?.length > 0 && (
                      <div className="concept-row">
                        <span className="mini-label">Needs work</span>
                        <div className="chips">
                          {item.unclear_concepts.map((concept) => (
                            <span className="chip chip-warning" key={concept}>{concept}</span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="stronger-block">
                  <span className="mini-label">What a stronger answer would have included</span>
                  {stronger.length > 0 ? (
                    <ul className="stronger-list">
                      {stronger.map((line, index) => <li key={index}>{line}</li>)}
                    </ul>
                  ) : (
                    <p className="muted">This was a strong answer. No major gaps were flagged.</p>
                  )}
                </div>
              </article>
            );
          })}
        </section>

        {/* D. Improvement roadmap */}
        <section className="report-section" id="report-roadmap">
          <div className="report-section-head">
            <span className="section-letter" aria-hidden="true">D</span>
            <div>
              <h2>Improvement roadmap</h2>
              <p>Study priorities based on your weakest assessed domains.</p>
            </div>
          </div>
          {insights.roadmap.length > 0 ? (
            <ol className="roadmap-list">
              {insights.roadmap.map((entry, index) => (
                <li key={`${entry.domain}-${index}`} className="roadmap-item">
                  <div className="roadmap-head">
                    <div className="roadmap-title">
                      <span className="roadmap-rank" aria-hidden="true">{index + 1}</span>
                      <div>
                        <strong>{domainLabel(entry.domain)}</strong>
                        <small>Current score {formatScore(entry.current_score)} / 5 · learning priority {index + 1}</small>
                      </div>
                    </div>
                    <Badge tone={entry.priority === "High" ? "danger" : "warning"}>{entry.priority} priority</Badge>
                  </div>
                  <p>{entry.suggestion}</p>
                  {entry.focus_topics?.length > 0 && (
                    <div className="roadmap-topics">
                      <span className="mini-label">Concepts to revise</span>
                      <div className="chips">
                        {entry.focus_topics.map((topic) => <span className="chip" key={topic}>{topic}</span>)}
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">No clearly weak assessed domain was identified. Keep practising and review the question-level feedback above.</p>
          )}
        </section>

        {/* E. Interview summary */}
        <section className="report-section" id="report-summary">
          <div className="report-section-head">
            <span className="section-letter" aria-hidden="true">E</span>
            <div>
              <h2>Interview summary</h2>
              <p>Key takeaways and suggested next steps.</p>
            </div>
          </div>
          <div className="summary-grid">
            <div className="summary-block summary-wide">
              <h3>Overall observations</h3>
              <p>{summary.observations}</p>
            </div>
            <div className="summary-block">
              <h3>Strongest competencies</h3>
              {summary.strongest.length > 0 ? (
                <ul className="bullet-list">
                  {summary.strongest.map((item, index) => <li key={index}>{item}</li>)}
                </ul>
              ) : <p className="muted">Not enough signal yet.</p>}
            </div>
            <div className="summary-block">
              <h3>Biggest knowledge gaps</h3>
              {summary.gaps.length > 0 ? (
                <ul className="bullet-list">
                  {summary.gaps.map((item, index) => <li key={index}>{item}</li>)}
                </ul>
              ) : <p className="muted">No major gaps were flagged.</p>}
            </div>
            <div className="summary-block summary-wide">
              <h3>Suggested next steps</h3>
              <ol className="numbered-list">
                {summary.nextSteps.map((item, index) => <li key={index}>{item}</li>)}
              </ol>
            </div>
          </div>
          <p className="report-disclaimer">This report is an AI-generated interview aid, not a standalone hiring decision.</p>
        </section>

        <footer className="report-footer no-print">
          <div>
            <strong>{candidateName}</strong>
            <small>{roleName} · {formatDate(report.created_at)}</small>
          </div>
          <div className="report-footer-actions">
            <Button variant="secondary" icon={<ArrowLeft size={16} />} onClick={() => navigate("/")}>
              Return to dashboard
            </Button>
            <Button icon={<ArrowRight size={16} />} onClick={onStartNew}>
              Start another interview
            </Button>
          </div>
        </footer>
      </article>
    </div>
  );
}
