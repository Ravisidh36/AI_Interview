import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  Info,
  Keyboard,
  MessagesSquare,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  SkipForward,
  Sparkles,
  VolumeX,
} from "lucide-react";
import { Badge, Button, ConfirmDialog, EmptyState, InlineError, ProgressBar, Spinner } from "../components/ui";
import { domainLabel } from "../lib/format";

const VOICE_LABELS = {
  listening: "Listening",
  processing: "Working",
  paused: "Reconnecting",
  speaking: "Interviewer speaking",
  unavailable: "Microphone unavailable",
  error: "Microphone issue",
};

export default function InterviewRoom({ engine, navigate, onStartNew }) {
  const {
    question,
    status,
    report,
    answer,
    setAnswer,
    transcript,
    busy,
    busyKind,
    error,
    clearError,
    listening,
    mode,
    plannedCount,
    voiceStatus,
    voiceState,
    interimText,
    micSupported,
    questionExplanation,
    clarifying,
    toggleMic,
    switchMode,
    stopAudio,
    explainQuestion,
    submitAnswer,
    skipQuestion,
    endInterview,
  } = engine;

  const [whyOpen, setWhyOpen] = useState(false);
  const [transcriptOpen, setTranscriptOpen] = useState(true);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const transcriptBoxRef = useRef(null);

  useEffect(() => {
    setWhyOpen(false);
  }, [question?.id]);

  useEffect(() => {
    const box = transcriptBoxRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [transcript.length, transcriptOpen]);

  if (!question || status !== "in_progress") {
    const completed = status === "completed";
    return (
      <div className="page room-page">
        <div className="room-empty">
          <EmptyState
            icon={<Mic size={22} />}
            title={completed ? "This interview is complete" : "No interview in progress"}
            description={completed
              ? "Open your report to review your answers, scores and feedback."
              : "Start a new interview to begin a practice session. An active interview is restored after a refresh."}
          >
            {completed && report ? (
              <Button onClick={() => navigate(`/report/${report.interview_id}`)} iconRight={<ArrowRight size={16} />}>
                View report
              </Button>
            ) : (
              <Button onClick={onStartNew}>Start new interview</Button>
            )}
          </EmptyState>
        </div>
      </div>
    );
  }

  const isFollowup = question.question_type === "followup";
  const planned = Number(plannedCount) > 0 ? Number(plannedCount) : null;
  const progressPercent = planned ? Math.min(100, (Math.min(question.sequence_number, planned) / planned) * 100) : 0;
  const progressLabel = planned ? `Question ${question.sequence_number} of ${planned}` : `Question ${question.sequence_number}`;
  const isWorking = busyKind === "evaluating" || busyKind === "skipping" || busyKind === "ending";

  const voiceLabel = VOICE_LABELS[voiceState] || (mode === "text" ? "Text mode" : "Voice ready");

  const blockClipboard = (event) => event.preventDefault();
  const onAnswerKeyDown = (event) => {
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && ["c", "v", "x"].includes(key)) event.preventDefault();
    if (event.shiftKey && key === "insert") event.preventDefault();
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      if (!event.repeat && !busy && answer.trim()) submitAnswer();
    }
  };

  const workingMessage = busyKind === "evaluating"
    ? "Evaluating your answer and preparing the next question…"
    : busyKind === "ending"
      ? "Ending the interview and building your report…"
      : "Moving to the next question…";

  return (
    <div className="page room-page">
      <div className="room-top">
        <div className="room-progress">
          <div className="room-progress-line">
            <span className="room-progress-label">{progressLabel}</span>
            <Badge tone="accent">{domainLabel(question.domain)}</Badge>
            {isFollowup && <Badge tone="neutral">Follow-up</Badge>}
          </div>
          {planned && <ProgressBar value={progressPercent} label="Interview progress" />}
        </div>
        <Button
          variant="danger-ghost"
          size="sm"
          icon={<PhoneOff size={15} />}
          onClick={() => setConfirmEnd(true)}
          disabled={busy}
        >
          End interview
        </Button>
      </div>

      {isWorking && (
        <div className="room-working" role="status" aria-live="polite">
          <Spinner size={16} />
          <span>{workingMessage}</span>
        </div>
      )}

      <div className={`room-grid${isWorking ? " is-working" : ""}`} aria-busy={busy || undefined}>
        <section className="room-main" aria-label="Interview question">
          <div key={question.id} className="question-block fade-slide">
            <span className="eyebrow">Interviewer</span>
            <h1 className="question-text">{question.question_text}</h1>
            {question.topic && <p className="question-topic">{question.topic}</p>}

            <div className="why-block">
              <button
                type="button"
                className="disclosure"
                aria-expanded={whyOpen}
                aria-controls="why-panel"
                onClick={() => setWhyOpen((value) => !value)}
              >
                <Info size={15} aria-hidden="true" />
                <span>Why this question?</span>
                <ChevronDown size={16} className={whyOpen ? "chev is-open" : "chev"} aria-hidden="true" />
              </button>
              {whyOpen && (
                <div id="why-panel" className="why-panel fade-in">
                  <p>
                    <strong>Competency focus: </strong>
                    {question.rationale || "This question checks a competency from your interview plan."}
                  </p>
                  <div className="why-actions">
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<Sparkles size={15} />}
                      loading={clarifying}
                      onClick={explainQuestion}
                      disabled={busy}
                    >
                      {clarifying ? "Explaining…" : "Explain question"}
                    </Button>
                  </div>
                  {questionExplanation && (
                    <div className="explanation" role="status">
                      <span className="explanation-label">In simpler words</span>
                      <p>{questionExplanation}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="conversation">
            <button
              type="button"
              className="disclosure"
              aria-expanded={transcriptOpen}
              aria-controls="conversation-panel"
              onClick={() => setTranscriptOpen((value) => !value)}
            >
              <MessagesSquare size={15} aria-hidden="true" />
              <span>Conversation</span>
              <small>{transcript.length}</small>
              <ChevronDown size={16} className={transcriptOpen ? "chev is-open" : "chev"} aria-hidden="true" />
            </button>
            {transcriptOpen && (
              <div id="conversation-panel" className="transcript" ref={transcriptBoxRef} tabIndex={0} aria-label="Interview conversation">
                {transcript.length === 0 ? (
                  <p className="transcript-empty">Your conversation will appear here.</p>
                ) : (
                  transcript.map((item) => (
                    <div
                      key={item.id}
                      className={`transcript-line speaker-${item.speaker === "You" ? "you" : item.speaker === "System" ? "system" : "interviewer"}`}
                    >
                      <span className="transcript-speaker">{item.speaker}</span>
                      <p>{item.text}</p>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </section>

        <section className="composer" aria-label="Your answer">
          <div className="composer-head">
            <h2>Your answer</h2>
            <div className="segmented segmented-sm" role="group" aria-label="Answer mode">
              <button
                type="button"
                className={mode === "voice" ? "is-active" : ""}
                aria-pressed={mode === "voice"}
                onClick={() => switchMode("voice")}
                disabled={busy}
              >
                <Radio size={14} aria-hidden="true" /> Voice
              </button>
              <button
                type="button"
                className={mode === "text" ? "is-active" : ""}
                aria-pressed={mode === "text"}
                onClick={() => switchMode("text")}
                disabled={busy}
              >
                <Keyboard size={14} aria-hidden="true" /> Text
              </button>
            </div>
          </div>

          <div className={`voice-bar state-${voiceState}`} role="status" aria-live="polite">
            <button
              type="button"
              className={`mic-button${listening ? " is-listening" : ""}`}
              onClick={toggleMic}
              disabled={busy}
              aria-label={listening ? "Stop microphone" : "Start microphone"}
              aria-pressed={listening}
              data-tooltip={listening ? "Stop microphone" : mode === "text" ? "Switch to voice and start microphone" : "Start microphone"}
            >
              {listening ? <MicOff size={22} aria-hidden="true" /> : <Mic size={22} aria-hidden="true" />}
              {listening && <span className="mic-ring" aria-hidden="true" />}
            </button>
            <div className="voice-info">
              <div className="voice-title-row">
                <strong>{voiceLabel}</strong>
                {listening && (
                  <span className="voice-bars" aria-hidden="true">
                    <i /><i /><i /><i />
                  </span>
                )}
              </div>
              <span className="voice-text">{voiceStatus}</span>
              {listening && interimText && <span className="voice-interim">“{interimText}”</span>}
            </div>
            {voiceState === "speaking" && (
              <Button variant="ghost" size="sm" icon={<VolumeX size={15} />} onClick={stopAudio}>
                Stop audio
              </Button>
            )}
          </div>

          {!micSupported && (
            <p className="hint-warning">
              <AlertCircle size={14} aria-hidden="true" />
              Voice input is not supported in this browser. Use Chrome or Edge, or type your answer.
            </p>
          )}

          <label className="sr-only" htmlFor="answer-input">Your answer</label>
          <textarea
            id="answer-input"
            className="answer-input"
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
            onPaste={blockClipboard}
            onCopy={blockClipboard}
            onCut={blockClipboard}
            onContextMenu={blockClipboard}
            onDrop={blockClipboard}
            onKeyDown={onAnswerKeyDown}
            placeholder={busy
              ? busyKind === "evaluating" ? "Evaluating your answer…" : "Please wait…"
              : "Speak your answer, or type it here. You can edit everything before you submit."}
            rows={9}
            maxLength={8000}
            disabled={busy}
            autoComplete="off"
            spellCheck="true"
            aria-describedby="answer-meta"
          />

          <div className="composer-meta" id="answer-meta">
            <span>{answer.length} / 8000</span>
            <span className="kbd-hint"><kbd>Ctrl</kbd> + <kbd>Enter</kbd> to submit</span>
          </div>

          <InlineError onDismiss={clearError} className="composer-error">{error}</InlineError>

          <div className="composer-actions">
            <Button
              variant="secondary"
              onClick={skipQuestion}
              disabled={busy}
              loading={busyKind === "skipping"}
              icon={<SkipForward size={15} />}
            >
              Skip question
            </Button>
            <Button
              onClick={submitAnswer}
              disabled={busy || !answer.trim()}
              loading={busyKind === "evaluating"}
              iconRight={<ArrowRight size={16} />}
            >
              Submit answer
            </Button>
          </div>
          <p className="composer-note">The microphone stays in your control. Nothing is submitted until you press Submit answer.</p>
        </section>
      </div>

      <ConfirmDialog
        open={confirmEnd}
        title="End this interview?"
        description="We will build your report from the answers you have given so far. You cannot return to this session."
        confirmLabel="End interview"
        cancelLabel="Keep going"
        tone="danger"
        busy={busyKind === "ending"}
        onCancel={() => setConfirmEnd(false)}
        onConfirm={() => { setConfirmEnd(false); endInterview(); }}
      />
    </div>
  );
}
