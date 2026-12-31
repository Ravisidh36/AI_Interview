// Formatting and derived-view helpers. These only reshape real API data.

export const SCORE_DIMENSIONS = [
  { key: "correctness", label: "Correctness" },
  { key: "conceptual_understanding", label: "Conceptual understanding" },
  { key: "technical_depth", label: "Technical depth" },
  { key: "problem_solving", label: "Problem solving" },
  { key: "practical_application", label: "Practical application" },
];

const DIMENSION_LABELS = Object.fromEntries(SCORE_DIMENSIONS.map((d) => [d.key, d.label]));

export function dimensionLabel(key) {
  return DIMENSION_LABELS[key] || String(key || "").replaceAll("_", " ");
}

const DOMAIN_LABELS = {
  dsa: "DSA & Problem Solving",
  logic_dsa: "DSA & Problem Solving",
  programming: "Programming",
  backend: "Backend",
  databases: "Databases",
  systems: "Operating Systems & Networks",
  ai_ml: "AI / ML",
  data_engineering: "Data Engineering",
  cloud_devops: "Cloud & DevOps",
  web: "Web Development",
  frontend: "Frontend",
  projects: "Projects",
  finance_accounting: "Finance & Accounting",
  billing_invoicing: "Billing & Invoicing",
  spreadsheets: "Spreadsheets",
  records_admin: "Records & Administration",
  operations: "Operations",
  customer_service: "Customer Service",
  sales_marketing: "Sales & Marketing",
  human_resources: "Human Resources",
  logistics_inventory: "Logistics & Inventory",
  healthcare_support: "Healthcare Support",
  education_training: "Education & Training",
  role_expectations: "Role Expectations",
  role_skills: "Role Skills",
  general: "General",
};

export function domainLabel(domain) {
  const key = String(domain || "").trim();
  if (!key) return "General";
  return DOMAIN_LABELS[key.toLowerCase()] || key.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatDate(value, { time = false } = {}) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return date.toLocaleString(undefined, time
    ? { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }
    : { month: "short", day: "numeric", year: "numeric" });
}

export function formatScore(value, digits = 1) {
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(digits) : (0).toFixed(digits);
}

export function scoreTone(score) {
  const num = Number(score) || 0;
  if (num >= 4) return "high";
  if (num >= 2.5) return "mid";
  return "low";
}

export function completionInfo(item) {
  const planned = Number(item?.planned_primary_questions || 0);
  const answered = Number(item?.answered_primary_questions || 0);
  const coverage = Number(item?.coverage_percent ?? (planned ? (answered / planned) * 100 : 0));
  const complete = planned > 0 && answered >= planned;
  return {
    complete,
    label: complete ? "Completed" : planned ? "Partial" : "Incomplete",
    coverage: Math.round(coverage),
    planned,
    answered,
  };
}

export function sortHistory(items, order = "desc") {
  const list = [...(items || [])];
  return list.sort((a, b) => {
    const diff = new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
    return order === "asc" ? diff : -diff;
  });
}

export function summarizeHistory(items) {
  const list = items || [];
  if (!list.length) return null;
  const scores = list.map((item) => Number(item.overall_score) || 0);
  const average = scores.reduce((sum, value) => sum + value, 0) / scores.length;
  const best = Math.max(...scores);
  const latest = list[0];
  const previous = list[1] || null;
  const latestScore = Number(latest.overall_score) || 0;
  const previousScore = previous ? Number(previous.overall_score) || 0 : null;
  return {
    total: list.length,
    average,
    best,
    latest,
    previous,
    latestScore,
    previousScore,
    delta: previousScore === null ? null : latestScore - previousScore,
  };
}

// The API has no candidate-name field, so derive a readable name from the
// uploaded resume filename. Falls back to "Candidate".
export function deriveCandidateName(report) {
  const direct = report?.candidate_name || report?.candidate?.name;
  if (direct) return String(direct);
  const stem = String(report?.resume_filename || "").replace(/\.[^.]+$/, "");
  if (!stem) return "Candidate";
  const parts = stem
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter((token) => token && !/\d/.test(token) && !/^(resume|cv|final|updated|copy)$/i.test(token));
  if (!parts.length) return "Candidate";
  return parts
    .map((token) => (token.length <= 3 ? token.toUpperCase() : token.charAt(0).toUpperCase() + token.slice(1).toLowerCase()))
    .join(" ");
}

export function buildShareSummary(report, role) {
  if (!report) return "";
  const domains = (report.domain_performance || [])
    .map((item) => `${domainLabel(item.domain)}: ${formatScore(item.average_score)}/5`)
    .join("; ");
  return [
    "Adaptive AI Interviewer — Assessment Summary",
    `Role: ${report.role || role || "N/A"}`,
    `Date: ${report.created_at ? formatDate(report.created_at) : "N/A"}`,
    `Overall score: ${formatScore(report.overall_score, 2)}/5`,
    `Coverage: ${report.coverage_percent ?? 0}%`,
    domains ? `Domain performance: ${domains}` : "",
    "AI-generated practice assessment; not a standalone hiring decision.",
  ].filter(Boolean).join("\n");
}

function topCounts(values, limit = 5) {
  const counts = new Map();
  (values || []).forEach((value) => {
    const key = String(value || "").trim();
    if (!key) return;
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }));
}

export function buildReportInsights(report) {
  const domains = [...(report?.domain_performance || [])].sort(
    (a, b) => Number(b.average_score) - Number(a.average_score)
  );
  const evaluations = report?.evaluations || [];
  const roadmap = report?.improvement_roadmap || [];

  const demonstrated = topCounts(evaluations.flatMap((item) => item.demonstrated_concepts || []), 5);
  const unclear = topCounts(evaluations.flatMap((item) => item.unclear_concepts || []), 5);

  const strongDomains = domains
    .filter((item) => Number(item.average_score) >= 3.5)
    .map((item) => ({
      title: domainLabel(item.domain),
      detail: `${formatScore(item.average_score)} / 5 across ${item.evaluated_questions} evaluated answer${item.evaluated_questions === 1 ? "" : "s"}`,
    }));
  const weakDomains = [...domains]
    .filter((item) => Number(item.average_score) < 3.5)
    .sort((a, b) => Number(a.average_score) - Number(b.average_score))
    .map((item) => ({
      title: domainLabel(item.domain),
      detail: `${formatScore(item.average_score)} / 5 — below the 3.5 target`,
    }));

  return {
    domains,
    strongDomains,
    weakDomains,
    demonstrated,
    unclear,
    roadmap,
  };
}

const DIMENSION_GUIDANCE = {
  correctness: "A more accurate treatment of the core concept",
  conceptual_understanding: "A clearer explanation of how and why it works",
  technical_depth: "Deeper technical detail, including trade-offs",
  problem_solving: "A step-by-step approach that covers edge cases",
  practical_application: "A concrete example from real work",
};

export function strongerAnswerGuidance(item, roadmap = []) {
  const unclear = (item?.unclear_concepts || []).map(String).filter(Boolean);
  if (unclear.length) return unclear.slice(0, 5);
  const plan = (roadmap || []).find(
    (entry) => String(entry.domain).toLowerCase() === String(item?.domain).toLowerCase()
  );
  if (plan?.focus_topics?.length) return plan.focus_topics.slice(0, 5);
  const scores = item?.scores || {};
  const weak = Object.entries(scores)
    .filter(([, value]) => Number(value) < 4)
    .sort((a, b) => Number(a[1]) - Number(b[1]))
    .map(([key]) => DIMENSION_GUIDANCE[key])
    .filter(Boolean);
  if (item?.answer_quality === "off_topic") {
    weak.unshift("A direct answer that addresses the main concept of the question");
  }
  return [...new Set(weak)].slice(0, 4);
}

export function buildInterviewSummary(report) {
  const answered = Number(report?.answered_primary_questions || 0);
  const skipped = Number(report?.skipped_primary_questions || 0);
  const planned = Number(report?.planned_primary_questions || 0);
  const coverage = Number(report?.coverage_percent ?? 0);
  const answeredAverage = Number(report?.answered_average_score ?? 0);
  const insights = buildReportInsights(report);

  const observations = [
    `You answered ${answered} of ${planned} planned question${planned === 1 ? "" : "s"}${skipped ? ` and skipped ${skipped}` : ""}.`,
    `Coverage was ${coverage}%${report?.assessment_reliable ? ", which is enough for a reliable assessment." : ", which is below the 60% needed for a reliable assessment."}`,
    answered ? `Your average score across answered questions was ${formatScore(answeredAverage, 2)} out of 5.` : "",
    report?.ended_early ? "You ended the interview before all planned questions were asked." : "",
  ].filter(Boolean).join(" ");

  const strongest = insights.strongDomains.map((item) => `${item.title} (${item.detail.split(" / ")[0]}/5)`);
  const gaps = insights.weakDomains.map((item) => item.title);
  const nextSteps = insights.roadmap.slice(0, 3).map((entry) => entry.suggestion);
  if (!nextSteps.length) {
    nextSteps.push(
      gaps.length
        ? `Revise ${gaps.join(", ")} and practise explaining the core ideas with concrete examples.`
        : answered
          ? "Keep practising timed answers on the topics from this interview and try a role with a different job description."
          : "Answer a few questions in a new interview to get specific study recommendations."
    );
  }

  return {
    observations,
    strongest: strongest.length ? strongest : insights.demonstrated.slice(0, 3).map((item) => item.name),
    gaps: gaps.length ? gaps : insights.unclear.slice(0, 3).map((item) => item.name),
    nextSteps,
    candidateSummary: report?.candidate_summary || "",
  };
}

export function aggregatePerformance(historyItems, reportsWithMeta) {
  const reports = reportsWithMeta || [];
  const domainTotals = new Map();
  const conceptCounts = new Map();

  reports.forEach(({ report }) => {
    (report?.domain_performance || []).forEach((item) => {
      const bucket = domainTotals.get(item.domain) || { total: 0, count: 0, interviews: 0 };
      bucket.total += Number(item.average_score) || 0;
      bucket.count += 1;
      bucket.interviews += 1;
      domainTotals.set(item.domain, bucket);
    });
    (report?.evaluations || []).forEach((evaluation) => {
      (evaluation.unclear_concepts || []).forEach((concept) => {
        const key = String(concept || "").trim();
        if (!key) return;
        conceptCounts.set(key, (conceptCounts.get(key) || 0) + 1);
      });
    });
  });

  const domains = [...domainTotals.entries()]
    .map(([domain, values]) => ({
      domain,
      average: values.total / values.count,
      interviews: values.interviews,
    }))
    .sort((a, b) => b.average - a.average);

  const focusConcepts = [...conceptCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([name, count]) => ({ name, count }));

  return { domains, focusConcepts, reportCount: reports.length };
}

export function domainComparison(leftReport, rightReport) {
  const left = new Map((leftReport?.domain_performance || []).map((item) => [item.domain, Number(item.average_score) || 0]));
  const right = new Map((rightReport?.domain_performance || []).map((item) => [item.domain, Number(item.average_score) || 0]));
  const keys = [...new Set([...left.keys(), ...right.keys()])];
  return keys.map((domain) => {
    const a = left.has(domain) ? left.get(domain) : null;
    const b = right.has(domain) ? right.get(domain) : null;
    return {
      domain,
      label: domainLabel(domain),
      left: a,
      right: b,
      delta: a !== null && b !== null ? b - a : null,
    };
  }).sort((x, y) => (y.right ?? y.left ?? 0) - (x.right ?? x.left ?? 0));
}
