import { formatScore, scoreTone } from "../lib/format";

export function ScoreRing({ value, size = 124, stroke = 10, max = 5, label = "Overall score" }) {
  const num = Math.max(0, Math.min(max, Number(value) || 0));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - num / max);
  const tone = scoreTone(num);
  return (
    <div
      className={`score-ring tone-${tone}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${label}: ${formatScore(num, 2)} out of ${max}`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke} fill="none" />
        <circle
          className="ring-progress"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="ring-value" aria-hidden="true">
        <strong>{formatScore(num, 2)}</strong>
        <span>/ {max}</span>
      </div>
    </div>
  );
}

// Lightweight SVG line chart. No chart dependency is added.
export function ScoreTrendChart({ points, ariaLabel = "Score trend over time" }) {
  const data = (points || [])
    .map((point) => ({ ...point, value: Number(point.value) }))
    .filter((point) => Number.isFinite(point.value));
  if (!data.length) return null;

  const W = 640;
  const H = 200;
  const padL = 34;
  const padR = 18;
  const padT = 16;
  const padB = 34;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const x = (index) => (data.length === 1 ? padL + innerW / 2 : padL + (index / (data.length - 1)) * innerW);
  const y = (value) => padT + (1 - Math.max(0, Math.min(5, Number(value))) / 5) * innerH;
  const line = data
    .map((point, index) => `${index === 0 ? "M" : "L"} ${x(index).toFixed(1)} ${y(point.value).toFixed(1)}`)
    .join(" ");
  const area = `${line} L ${x(data.length - 1).toFixed(1)} ${(padT + innerH).toFixed(1)} L ${x(0).toFixed(1)} ${(padT + innerH).toFixed(1)} Z`;
  const labelEvery = Math.max(1, Math.ceil(data.length / 6));

  return (
    <svg className="trend-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel}>
      {[0, 2.5, 5].map((tick) => (
        <g key={tick}>
          <line x1={padL} x2={W - padR} y1={y(tick)} y2={y(tick)} className="chart-grid" />
          <text x={padL - 8} y={y(tick) + 4} textAnchor="end" className="chart-axis">{tick}</text>
        </g>
      ))}
      {data.length > 1 && <path d={area} className="chart-area" />}
      {data.length > 1 && <path d={line} className="chart-line" />}
      {data.map((point, index) => (
        <g key={`${point.label}-${index}`}>
          <circle cx={x(index)} cy={y(point.value)} r={4.5} className="chart-dot" />
          <title>{`${point.label}: ${formatScore(point.value, 2)} / 5`}</title>
          {(index % labelEvery === 0 || index === data.length - 1) && (
            <text x={x(index)} y={H - 10} textAnchor="middle" className="chart-axis">{point.label}</text>
          )}
        </g>
      ))}
    </svg>
  );
}

export function DomainBars({ items, max = 5 }) {
  if (!items.length) return null;
  return (
    <ul className="domain-bars">
      {items.map((item) => {
        const score = Number(item.average ?? item.average_score ?? 0);
        const width = Math.max(0, Math.min(100, (score / max) * 100));
        return (
          <li key={item.domain} className="domain-bar-row">
            <div className="domain-bar-head">
              <span className="domain-bar-name">{item.label}</span>
              <span className="domain-bar-meta">
                {item.meta && <small>{item.meta}</small>}
                <ScoreBadgeInline value={score} />
              </span>
            </div>
            <div className="bar-track" aria-hidden="true">
              <i className={`bar-fill fill-${scoreTone(score)}`} style={{ width: `${width}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function ScoreBadgeInline({ value }) {
  return (
    <span className={`domain-bar-score tone-${scoreTone(value)}`}>
      {formatScore(value, 1)}<small> / 5</small>
    </span>
  );
}
