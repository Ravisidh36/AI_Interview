import { useState } from "react";
import { Keyboard, Mic, Moon, Sun, Trash2 } from "lucide-react";
import { Badge, Button, ConfirmDialog, InlineError } from "../components/ui";

const SPEECH_LANGUAGES = [
  { value: "en-IN", label: "English (India)" },
  { value: "en-US", label: "English (United States)" },
  { value: "en-GB", label: "English (United Kingdom)" },
  { value: "en-AU", label: "English (Australia)" },
];

function Toggle({ id, checked, onChange, label }) {
  return (
    <label className="switch" htmlFor={id}>
      <input id={id} type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} aria-label={label} />
      <span className="switch-track" aria-hidden="true"><span className="switch-thumb" /></span>
    </label>
  );
}

export default function SettingsPage({ settings, onChange, engine, notify }) {
  const [confirmForget, setConfirmForget] = useState(false);
  const [error, setError] = useState("");
  const hasSaved = Boolean(engine.interviewId);
  const isActive = engine.status === "in_progress" && Boolean(engine.question);

  const handleForget = () => {
    setConfirmForget(false);
    engine.discardActiveSession();
    setError("");
    notify("Saved interview removed from this device.", "success");
  };

  return (
    <div className="page settings-page">
      <div className="page-head">
        <div>
          <p className="eyebrow">Preferences</p>
          <h1>Settings</h1>
          <p className="page-sub">These preferences are saved on this device.</p>
        </div>
      </div>

      {error && <InlineError onDismiss={() => setError("")}>{error}</InlineError>}

      <section className="settings-group" aria-labelledby="settings-appearance">
        <h2 id="settings-appearance">Appearance</h2>
        <div className="setting-row">
          <div className="setting-text">
            <strong>Theme</strong>
            <span>Light is the default. Dark reduces brightness in low light.</span>
          </div>
          <div className="segmented" role="group" aria-label="Theme">
            <button
              type="button"
              className={settings.theme === "light" ? "is-active" : ""}
              aria-pressed={settings.theme === "light"}
              onClick={() => onChange({ theme: "light" })}
            >
              <Sun size={15} aria-hidden="true" /> Light
            </button>
            <button
              type="button"
              className={settings.theme === "dark" ? "is-active" : ""}
              aria-pressed={settings.theme === "dark"}
              onClick={() => onChange({ theme: "dark" })}
            >
              <Moon size={15} aria-hidden="true" /> Dark
            </button>
          </div>
        </div>
      </section>

      <section className="settings-group" aria-labelledby="settings-voice">
        <h2 id="settings-voice">Voice and audio</h2>
        <div className="setting-row">
          <div className="setting-text">
            <label htmlFor="speech-enabled"><strong>Read questions aloud</strong></label>
            <span>The browser reads each interviewer question using speech synthesis.</span>
          </div>
          <Toggle
            id="speech-enabled"
            checked={Boolean(settings.speechEnabled)}
            onChange={(value) => onChange({ speechEnabled: value })}
            label="Read questions aloud"
          />
        </div>
        <div className="setting-row">
          <div className="setting-text">
            <label htmlFor="speech-lang"><strong>Speech language</strong></label>
            <span>Used for speech recognition and question playback. Chrome and Edge work best for voice input.</span>
          </div>
          <select
            id="speech-lang"
            className="settings-select"
            value={settings.speechLang}
            onChange={(event) => onChange({ speechLang: event.target.value })}
          >
            {SPEECH_LANGUAGES.map((language) => (
              <option key={language.value} value={language.value}>{language.label}</option>
            ))}
          </select>
        </div>
        <div className="setting-row">
          <div className="setting-text">
            <strong>Default answer mode</strong>
            <span>The starting mode for new interviews. You can switch mode inside the interview room.</span>
          </div>
          <div className="segmented" role="group" aria-label="Default answer mode">
            <button
              type="button"
              className={!settings.preferText ? "is-active" : ""}
              aria-pressed={!settings.preferText}
              onClick={() => onChange({ preferText: false })}
            >
              <Mic size={15} aria-hidden="true" /> Voice + text
            </button>
            <button
              type="button"
              className={settings.preferText ? "is-active" : ""}
              aria-pressed={settings.preferText}
              onClick={() => onChange({ preferText: true })}
            >
              <Keyboard size={15} aria-hidden="true" /> Text only
            </button>
          </div>
        </div>
      </section>

      <section className="settings-group" aria-labelledby="settings-session">
        <h2 id="settings-session">Saved interview on this device</h2>
        {hasSaved ? (
          <div className="setting-row">
            <div className="setting-text">
              <strong>
                {isActive ? "Interview in progress" : "Last interview"}
                {engine.role ? ` — ${engine.role}` : ""}
                {isActive && <Badge tone="accent" className="setting-badge">Active</Badge>}
              </strong>
              <span>
                An active interview is restored after a refresh or when you reopen this tab.
                Forgetting it only removes it from this browser; server data is not deleted.
              </span>
            </div>
            <Button variant="secondary" size="sm" icon={<Trash2 size={15} />} onClick={() => setConfirmForget(true)}>
              Forget saved interview
            </Button>
          </div>
        ) : (
          <p className="muted settings-empty">No interview is saved on this device.</p>
        )}
      </section>

      <p className="settings-note">More interview options live in each new interview setup and in the interview room.</p>

      <ConfirmDialog
        open={confirmForget}
        title="Forget this saved interview?"
        description={isActive
          ? "You will lose the ability to return to the interview in progress from this browser unless you reopen it with its report link. Server data is not deleted."
          : "This removes the saved interview link from this browser. Server data is not deleted."}
        confirmLabel="Forget interview"
        cancelLabel="Cancel"
        tone="danger"
        onCancel={() => setConfirmForget(false)}
        onConfirm={handleForget}
      />
    </div>
  );
}
