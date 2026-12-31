import { useCallback, useEffect, useRef, useState } from "react";
import AppShell from "./components/AppShell";
import { ConfirmDialog, Spinner, ToastStack } from "./components/ui";
import useInterviewEngine from "./hooks/useInterviewEngine";
import { useHashRoute } from "./lib/useHashRoute";
import Dashboard from "./pages/Dashboard";
import SetupFlow from "./pages/SetupFlow";
import InterviewRoom from "./pages/InterviewRoom";
import ReportPage from "./pages/ReportPage";
import HistoryPage from "./pages/HistoryPage";
import PerformancePage from "./pages/PerformancePage";
import SettingsPage from "./pages/SettingsPage";

const SETTINGS_KEY = "ai_interviewer_settings";
const SPEECH_LANGS = ["en-IN", "en-US", "en-GB", "en-AU"];
const DEFAULT_SETTINGS = { theme: "light", speechEnabled: true, speechLang: "en-IN", preferText: false };

function loadSettings() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(SETTINGS_KEY) || "{}");
    return {
      theme: parsed.theme === "dark" ? "dark" : "light",
      speechEnabled: typeof parsed.speechEnabled === "boolean" ? parsed.speechEnabled : true,
      speechLang: SPEECH_LANGS.includes(parsed.speechLang) ? parsed.speechLang : "en-IN",
      preferText: Boolean(parsed.preferText),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export default function App() {
  const { route, navigate } = useHashRoute();
  const routeRef = useRef(route);
  routeRef.current = route;

  const [settings, setSettings] = useState(loadSettings);
  const [toasts, setToasts] = useState([]);
  const [confirmNew, setConfirmNew] = useState(false);
  const toastTimers = useRef(new Map());
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", settings.theme === "dark" ? "#0f1012" : "#f7f7f5");
    try { window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* ignore */ }
  }, [settings]);

  useEffect(() => () => {
    toastTimers.current.forEach((timer) => window.clearTimeout(timer));
  }, []);

  const notify = useCallback((message, type = "info") => {
    if (!message) return;
    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    setToasts((items) => [...items.slice(-3), { id, message, type }]);
    const timer = window.setTimeout(() => {
      setToasts((items) => items.filter((item) => item.id !== id));
      toastTimers.current.delete(id);
    }, type === "error" ? 5500 : 3500);
    toastTimers.current.set(id, timer);
  }, []);

  const dismissToast = useCallback((id) => {
    const timer = toastTimers.current.get(id);
    if (timer) window.clearTimeout(timer);
    toastTimers.current.delete(id);
    setToasts((items) => items.filter((item) => item.id !== id));
  }, []);

  const engine = useInterviewEngine({
    notify,
    navigate,
    routeRef,
    routeName: route.name,
    settings,
  });

  // Load the report addressed by a #/report/<id> link (also used by shared links).
  useEffect(() => {
    if (route.name !== "report" || !route.param) return;
    if (engine.report?.interview_id === route.param) return;
    engine.dismissReportError();
    engine.openReport(route.param, { fromRoute: true });
  }, [route.name, route.param]); // eslint-disable-line react-hooks/exhaustive-deps

  const hasActiveInterview = engine.status === "in_progress" && Boolean(engine.question);

  const handleStartNew = useCallback(() => {
    if (hasActiveInterview) setConfirmNew(true);
    else navigate("/new");
  }, [hasActiveInterview, navigate]);

  const handleResume = useCallback(() => navigate("/interview"), [navigate]);

  const handleConfirmNew = () => {
    setConfirmNew(false);
    engine.discardActiveSession();
    navigate("/new");
  };

  const handleOpenReport = useCallback((id) => engine.openReport(id), [engine]);
  const handleToggleTheme = () => setSettings((prev) => ({ ...prev, theme: prev.theme === "dark" ? "light" : "dark" }));
  const handleSettingsChange = (patch) => setSettings((prev) => ({ ...prev, ...patch }));

  let content;
  if (engine.restoring) {
    content = (
      <div className="restore-screen" role="status" aria-live="polite">
        <Spinner size={22} />
        <p>Restoring your interview…</p>
      </div>
    );
  } else if (route.name === "new") {
    content = <SetupFlow engine={engine} navigate={navigate} settings={settings} notify={notify} />;
  } else if (route.name === "interview") {
    content = <InterviewRoom engine={engine} navigate={navigate} onStartNew={handleStartNew} />;
  } else if (route.name === "history") {
    content = (
      <HistoryPage
        history={engine.history}
        historyLoading={engine.historyLoading}
        historyLoaded={engine.historyLoaded}
        historyError={engine.historyError}
        onRefresh={engine.refreshHistory}
        onOpenReport={handleOpenReport}
        onStartNew={handleStartNew}
        fetchReportById={engine.fetchReportById}
      />
    );
  } else if (route.name === "performance") {
    content = (
      <PerformancePage
        history={engine.history}
        historyLoading={engine.historyLoading}
        historyLoaded={engine.historyLoaded}
        historyError={engine.historyError}
        onRefresh={engine.refreshHistory}
        fetchReportById={engine.fetchReportById}
        navigate={navigate}
        onStartNew={handleStartNew}
      />
    );
  } else if (route.name === "settings") {
    content = (
      <SettingsPage
        settings={settings}
        onChange={handleSettingsChange}
        engine={engine}
        notify={notify}
      />
    );
  } else if (route.name === "report") {
    const routeReport = engine.report?.interview_id === route.param ? engine.report : null;
    const reportLoading = engine.reportLoading || (!routeReport && !engine.reportError);
    content = (
      <ReportPage
        report={routeReport}
        loading={reportLoading}
        error={engine.reportError}
        onRetry={() => engine.openReport(route.param, { fromRoute: true })}
        navigate={navigate}
        notify={notify}
        onStartNew={handleStartNew}
      />
    );
  } else {
    content = (
      <Dashboard
        history={engine.history}
        historyLoading={engine.historyLoading}
        historyLoaded={engine.historyLoaded}
        historyError={engine.historyError}
        onRefresh={engine.refreshHistory}
        onStartNew={handleStartNew}
        onResume={handleResume}
        hasActiveInterview={hasActiveInterview}
        activeRole={engine.role}
        navigate={navigate}
        onOpenReport={handleOpenReport}
      />
    );
  }

  return (
    <>
      <AppShell
        route={route}
        navigate={navigate}
        theme={settings.theme}
        onToggleTheme={handleToggleTheme}
        hasActiveInterview={hasActiveInterview}
        activeRole={engine.role}
        onNewInterview={handleStartNew}
        onResumeInterview={handleResume}
      >
        {content}
      </AppShell>

      <ConfirmDialog
        open={confirmNew}
        title="Start a new interview?"
        description="You have an interview in progress. Starting a new one will replace it on this device. The current interview cannot be resumed from this browser afterwards."
        confirmLabel="Start new interview"
        cancelLabel="Keep current interview"
        tone="danger"
        onCancel={() => setConfirmNew(false)}
        onConfirm={handleConfirmNew}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
