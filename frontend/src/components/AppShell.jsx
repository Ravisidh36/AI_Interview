import {
  ArrowRight,
  History as HistoryIcon,
  LayoutDashboard,
  LineChart,
  Mic,
  Moon,
  Plus,
  Settings as SettingsIcon,
  Sun,
} from "lucide-react";
import { IconButton, Logo } from "./ui";

const NAV_ITEMS = [
  { name: "dashboard", label: "Dashboard", mobileLabel: "Dashboard", icon: LayoutDashboard, path: "/" },
  { name: "new", label: "New Interview", mobileLabel: "New", icon: Plus, path: "/new" },
  { name: "history", label: "Interview History", mobileLabel: "History", icon: HistoryIcon, path: "/history", match: ["history", "report"] },
  { name: "performance", label: "Performance", mobileLabel: "Progress", icon: LineChart, path: "/performance" },
  { name: "settings", label: "Settings", mobileLabel: "Settings", icon: SettingsIcon, path: "/settings" },
];

export default function AppShell({
  route,
  navigate,
  theme,
  onToggleTheme,
  hasActiveInterview,
  activeRole,
  onNewInterview,
  onResumeInterview,
  children,
}) {
  const isActive = (item) => (item.match ? item.match.includes(route.name) : route.name === item.name);
  const isDark = theme === "dark";
  const themeLabel = isDark ? "Switch to light theme" : "Switch to dark theme";

  const handleNavClick = (event, item) => {
    if (item.name === "new") {
      event.preventDefault();
      onNewInterview();
    }
  };

  return (
    <div className={`app-shell${route.name === "interview" ? " is-room" : ""}`}>
      <a href="#main-content" className="skip-link">Skip to main content</a>

      <aside className="sidebar no-print" aria-label="Primary navigation">
        <a href="#/" className="sidebar-brand" aria-label="Adaptive AI Interviewer dashboard">
          <Logo />
        </a>
        <nav className="sidebar-nav" aria-label="Sections">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item);
            return (
              <a
                key={item.name}
                href={`#${item.path}`}
                className={`nav-link${active ? " is-active" : ""}`}
                aria-current={active ? "page" : undefined}
                onClick={(event) => handleNavClick(event, item)}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{item.label}</span>
                {item.name === "new" && hasActiveInterview && <span className="nav-dot" aria-hidden="true" />}
              </a>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          {hasActiveInterview ? (
            <button type="button" className="active-session" onClick={onResumeInterview}>
              <span className="active-session-dot" aria-hidden="true" />
              <span className="active-session-text">
                <small>Interview in progress</small>
                <strong>{activeRole || "Resume interview"}</strong>
              </span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          ) : null}
          <button type="button" className="theme-row" onClick={onToggleTheme} aria-pressed={isDark}>
            {isDark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
            <span>{isDark ? "Light theme" : "Dark theme"}</span>
          </button>
        </div>
      </aside>

      <div className="mobile-topbar no-print">
        <a href="#/" className="sidebar-brand" aria-label="Adaptive AI Interviewer dashboard">
          <Logo />
        </a>
        <div className="mobile-topbar-actions">
          {hasActiveInterview ? (
            <button type="button" className="mobile-resume" onClick={onResumeInterview}>
              <span className="active-session-dot" aria-hidden="true" />
              <Mic size={14} aria-hidden="true" />
              <span>Resume</span>
            </button>
          ) : null}
          <IconButton label={themeLabel} onClick={onToggleTheme}>
            {isDark ? <Sun size={18} /> : <Moon size={18} />}
          </IconButton>
        </div>
      </div>

      <main className="app-main" id="main-content" tabIndex={-1}>
        {children}
      </main>

      <nav className="mobile-nav no-print" aria-label="Mobile navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isActive(item);
          return (
            <a
              key={item.name}
              href={`#${item.path}`}
              className={`mobile-nav-link${active ? " is-active" : ""}`}
              aria-current={active ? "page" : undefined}
              onClick={(event) => handleNavClick(event, item)}
            >
              <Icon size={20} aria-hidden="true" />
              <span>{item.mobileLabel}</span>
            </a>
          );
        })}
      </nav>
    </div>
  );
}
