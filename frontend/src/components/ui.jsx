import { forwardRef, useEffect, useRef } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Minus,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { formatScore, scoreTone } from "../lib/format";

export function Logo({ compact = false }) {
  return (
    <div className="brand">
      <div className="brand-mark" aria-hidden="true">A</div>
      {!compact && (
        <div className="brand-text">
          <strong>Adaptive</strong>
          <span>AI Interviewer</span>
        </div>
      )}
    </div>
  );
}

export function Spinner({ size = 18 }) {
  return <span className="spinner" style={{ width: size, height: size }} aria-hidden="true" />;
}

export const Button = forwardRef(function Button(
  { variant = "primary", size = "md", icon, iconRight, loading = false, full = false, className = "", children, type = "button", disabled, ...rest },
  ref
) {
  const hasLabel = children !== undefined && children !== null && children !== false;
  return (
    <button
      ref={ref}
      type={type}
      className={`btn btn-${variant} btn-${size}${full ? " btn-full" : ""}${!hasLabel ? " btn-icon-only" : ""}${className ? ` ${className}` : ""}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner size={size === "sm" ? 14 : 16} /> : icon}
      {hasLabel && <span className="btn-label">{children}</span>}
      {iconRight}
    </button>
  );
});

export function IconButton({ label, tooltip = true, variant = "ghost", size = "md", className = "", children, ...rest }) {
  return (
    <button
      type="button"
      className={`icon-btn icon-btn-${variant} icon-btn-${size}${className ? ` ${className}` : ""}`}
      aria-label={label}
      data-tooltip={tooltip ? label : undefined}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Badge({ tone = "neutral", children, className = "" }) {
  return <span className={`badge badge-${tone}${className ? ` ${className}` : ""}`}>{children}</span>;
}

export function ProgressBar({ value, tone = "accent", label, className = "" }) {
  const clamped = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div
      className={`bar-track${className ? ` ${className}` : ""}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      aria-label={label}
    >
      <i className={`bar-fill fill-${tone}`} style={{ width: `${clamped}%` }} />
    </div>
  );
}

export function ScoreBadge({ value, digits = 1, max = 5 }) {
  return (
    <span className={`score-badge tone-${scoreTone(value)}`}>
      {formatScore(value, digits)}<small>/{max}</small>
    </span>
  );
}

export function DeltaBadge({ delta, digits = 2, suffix = "" }) {
  if (delta === null || delta === undefined) return null;
  const value = Number(delta);
  if (!Number.isFinite(value)) return null;
  const direction = value > 0.005 ? "up" : value < -0.005 ? "down" : "flat";
  const Icon = direction === "up" ? TrendingUp : direction === "down" ? TrendingDown : Minus;
  return (
    <span className={`delta delta-${direction}`}>
      <Icon size={13} aria-hidden="true" />
      {value > 0 ? "+" : ""}{value.toFixed(digits)}{suffix}
    </span>
  );
}

export function Skeleton({ width, height = 14, radius = 8, className = "", style }) {
  return (
    <span
      className={`skeleton${className ? ` ${className}` : ""}`}
      style={{ width, height, borderRadius: radius, ...style }}
      aria-hidden="true"
    />
  );
}

export function EmptyState({ icon, title, description, children, compact = false }) {
  return (
    <div className={`empty-state${compact ? " is-compact" : ""}`}>
      {icon && <div className="empty-icon" aria-hidden="true">{icon}</div>}
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {children && <div className="empty-actions">{children}</div>}
    </div>
  );
}

export function ConfirmDialog({ open, title, description, confirmLabel = "Confirm", cancelLabel = "Cancel", tone = "danger", busy = false, onConfirm, onCancel }) {
  const cancelRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape" && !busy) onCancel?.();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.activeElement;
    const timer = window.setTimeout(() => cancelRef.current?.focus(), 30);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.clearTimeout(timer);
      if (previous instanceof HTMLElement) previous.focus?.();
    };
  }, [open, busy, onCancel]);

  if (!open) return null;
  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel?.();
      }}
    >
      <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dialog-title" aria-describedby={description ? "dialog-desc" : undefined}>
        <div className={`dialog-icon tone-${tone === "danger" ? "low" : "mid"}`} aria-hidden="true">
          {tone === "danger" ? <AlertTriangle size={20} /> : <Info size={20} />}
        </div>
        <h2 id="dialog-title">{title}</h2>
        {description && <p id="dialog-desc">{description}</p>}
        <div className="dialog-actions">
          <Button ref={cancelRef} variant="secondary" onClick={onCancel} disabled={busy}>{cancelLabel}</Button>
          <Button variant={tone === "danger" ? "danger" : "primary"} onClick={onConfirm} loading={busy}>{confirmLabel}</Button>
        </div>
      </div>
    </div>
  );
}

export function ToastStack({ toasts, onDismiss }) {
  if (!toasts.length) return null;
  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast-${toast.type || "info"}`} role={toast.type === "error" ? "alert" : "status"}>
          {toast.type === "success" ? <CheckCircle2 size={17} aria-hidden="true" /> : toast.type === "error" ? <AlertCircle size={17} aria-hidden="true" /> : <Info size={17} aria-hidden="true" />}
          <span>{toast.message}</span>
          <button type="button" className="toast-close" aria-label="Dismiss notification" onClick={() => onDismiss(toast.id)}>
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

export function InlineError({ children, onDismiss, className = "" }) {
  if (!children) return null;
  return (
    <div className={`inline-error${className ? ` ${className}` : ""}`} role="alert">
      <AlertCircle size={17} aria-hidden="true" />
      <span>{children}</span>
      {onDismiss && (
        <button type="button" className="inline-error-dismiss" aria-label="Dismiss error" onClick={onDismiss}>
          <X size={14} />
        </button>
      )}
    </div>
  );
}
