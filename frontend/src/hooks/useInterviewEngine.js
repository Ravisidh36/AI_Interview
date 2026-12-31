import { useCallback, useEffect, useRef, useState } from "react";
import * as api from "../lib/api";

const SAVED_KEY = "adaptive_interview_id";
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

// Kept identical to the backend runtime's welcome_message() output.
function welcomeMessage(role) {
  const roleText = String(role || "").trim();
  const target = roleText ? `the ${roleText} role` : "this role";
  return `Welcome to your interview for ${target}. I will ask about your experience, your skills and how you would handle real situations from this job. Please answer in your own words, and let me know if you would like a question repeated.`;
}
const INTERVIEW_CLOSING = "That brings us to the end of the interview. Thank you for your time and for sharing your experience. Your assessment report is ready. Have a great day!";

export const VOICE_IDLE_TEXT = "Voice ready — click the microphone to speak.";
export const VOICE_TEXT_MODE_TEXT = "Text answer mode — type your answer.";

function makeId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

// Owns the entire interview session: setup start, voice input, speech output,
// answer submission, skipping, ending and report/history loading.
export default function useInterviewEngine({ notify, navigate, routeRef, routeName, settings }) {
  const [interviewId, setInterviewId] = useState("");
  const [role, setRole] = useState("");
  const [question, setQuestion] = useState(null);
  const [answer, setAnswer] = useState("");
  const [transcript, setTranscript] = useState([]);
  const [status, setStatus] = useState("idle");
  const [voiceStatus, setVoiceStatus] = useState(VOICE_IDLE_TEXT);
  const [voiceState, setVoiceState] = useState("idle");
  const [interimText, setInterimText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyKind, setBusyKind] = useState("");
  const [mode, setMode] = useState(settings?.preferText ? "text" : "voice");
  const [listening, setListening] = useState(false);
  const [report, setReport] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState("");
  const [interviewHistory, setInterviewHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [questionExplanation, setQuestionExplanation] = useState("");
  const [clarifying, setClarifying] = useState(false);
  const [plannedCount, setPlannedCount] = useState(null);
  const [restoring, setRestoring] = useState(() => {
    try { return Boolean(window.localStorage.getItem(SAVED_KEY)); } catch { return false; }
  });

  const recognitionRef = useRef(null);
  const shouldListenRef = useRef(false);
  const answerRef = useRef("");
  const recognitionBaseRef = useRef("");
  const modeRef = useRef(mode);
  const busyRef = useRef(false);
  const recognitionGenerationRef = useRef(0);
  const speechGenerationRef = useRef(0);
  const requestLockRef = useRef(false);
  const questionRef = useRef(null);
  const recognitionRetryTimerRef = useRef(null);
  const recognitionRetryCountRef = useRef(0);
  const previousStatusRef = useRef("idle");
  const technicalTermsRef = useRef([]);
  const settingsRef = useRef(settings || {});
  const notifyRef = useRef(notify);
  const statusRef = useRef("idle");
  const interviewIdRef = useRef("");
  const routeNameRef = useRef(routeName);
  const reportCacheRef = useRef(new Map());

  settingsRef.current = settings || {};
  notifyRef.current = notify;

  useEffect(() => { answerRef.current = answer; }, [answer]);
  useEffect(() => { modeRef.current = mode; }, [mode]);
  useEffect(() => { busyRef.current = busy; }, [busy]);
  useEffect(() => { statusRef.current = status; }, [status]);
  useEffect(() => { interviewIdRef.current = interviewId; }, [interviewId]);

  const notifySafe = (message, type = "info") => {
    if (message && notifyRef.current) notifyRef.current(message, type);
  };

  const cancelSpeech = useCallback(() => {
    speechGenerationRef.current += 1;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setVoiceState((prev) => (prev === "speaking" ? "idle" : prev));
  }, []);

  const pushTranscript = useCallback((speaker, text) => {
    setTranscript((items) => [...items, { speaker, text, id: makeId() }]);
  }, []);

  const speakQuestion = (text) => {
    if (!("speechSynthesis" in window)) {
      setVoiceState("unavailable");
      setVoiceStatus("Speech playback is not supported in this browser — use Text mode.");
      return;
    }
    cancelSpeech();
    const generation = speechGenerationRef.current;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.95;
    utterance.lang = settingsRef.current.speechLang || "en-IN";
    utterance.onstart = () => {
      if (generation !== speechGenerationRef.current) return;
      setVoiceState("speaking");
      setVoiceStatus("Interviewer is speaking…");
    };
    utterance.onend = () => {
      if (generation !== speechGenerationRef.current) return;
      setVoiceState("idle");
      if (modeRef.current === "voice") {
        setVoiceStatus("Question read aloud — click the microphone when you are ready.");
      }
    };
    utterance.onerror = () => {
      if (generation === speechGenerationRef.current) {
        setVoiceState("idle");
        setVoiceStatus("Speech playback unavailable.");
      }
    };
    window.speechSynthesis.speak(utterance);
  };

  const canonicalizeTechnicalTerms = (text) => {
    const aliases = [
      [/\breliance chain\b/gi, "LangChain"],
      [/\breliant chain\b/gi, "LangChain"],
      [/\blang chain\b/gi, "LangChain"],
      [/\blang graph\b/gi, "LangGraph"],
      [/\bfast api\b/gi, "FastAPI"],
      [/\bpie torch\b/gi, "PyTorch"],
    ];
    const glossary = new Set(technicalTermsRef.current.map((term) => String(term).toLowerCase()));
    return aliases.reduce(
      (value, [pattern, canonical]) => (glossary.has(canonical.toLowerCase()) ? value.replace(pattern, canonical) : value),
      text
    );
  };

  const stopListening = useCallback((message = "Microphone stopped.", nextVoiceState = "idle") => {
    shouldListenRef.current = false;
    recognitionGenerationRef.current += 1;
    if (recognitionRetryTimerRef.current) {
      window.clearTimeout(recognitionRetryTimerRef.current);
      recognitionRetryTimerRef.current = null;
    }
    recognitionRetryCountRef.current = 0;
    setListening(false);
    setInterimText("");
    const activeRecognition = recognitionRef.current;
    recognitionRef.current = null;
    try { activeRecognition?.abort(); } catch { /* ignore */ }
    setVoiceStatus(message);
    setVoiceState(nextVoiceState);
  }, []);

  const startListening = () => {
    if (!SpeechRecognition) {
      setError("Speech recognition is not supported in this browser. Use Google Chrome or Microsoft Edge, or switch to Text mode.");
      setVoiceStatus("Voice recognition is not supported in this browser.");
      setVoiceState("unavailable");
      return;
    }
    if (recognitionRef.current) return;
    setError("");
    cancelSpeech();
    const recognition = new SpeechRecognition();
    const generation = ++recognitionGenerationRef.current;
    recognition.lang = settingsRef.current.speechLang || "en-IN";
    recognition.continuous = true;
    recognition.interimResults = true;
    shouldListenRef.current = true;
    recognitionBaseRef.current = answerRef.current;
    recognitionRef.current = recognition;

    recognition.onstart = () => {
      if (generation !== recognitionGenerationRef.current || recognitionRef.current !== recognition) return;
      recognitionRetryCountRef.current = 0;
      setListening(true);
      setVoiceState("listening");
      setVoiceStatus("Listening — speak your answer.");
    };
    recognition.onresult = (event) => {
      // A stopped recognition session can still emit a late result in Chrome.
      // Ignore it so the previous answer cannot leak into the next question.
      if (generation !== recognitionGenerationRef.current || recognitionRef.current !== recognition || busyRef.current) return;
      let finalText = "";
      let interimTextValue = "";
      let newlyFinal = "";
      for (let i = 0; i < event.results.length; i++) {
        const segment = event.results[i][0]?.transcript || "";
        if (event.results[i].isFinal) {
          finalText += `${segment} `;
          if (i >= event.resultIndex) newlyFinal += `${segment} `;
        } else {
          interimTextValue += `${segment} `;
        }
      }
      const stable = [recognitionBaseRef.current, finalText.trim()].filter(Boolean).join(" ").trim();
      const visible = [stable, interimTextValue.trim()].filter(Boolean).join(" ");
      const correctedVisible = canonicalizeTechnicalTerms(visible);
      const correctedStable = canonicalizeTechnicalTerms(stable);
      setAnswer(correctedVisible);
      answerRef.current = correctedStable;
      setInterimText(interimTextValue.trim());
      if (newlyFinal.trim()) pushTranscript("You", canonicalizeTechnicalTerms(newlyFinal.trim()));
      setVoiceStatus("Listening — speak your answer.");
    };
    recognition.onerror = (event) => {
      if (generation !== recognitionGenerationRef.current || recognitionRef.current !== recognition) return;
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        shouldListenRef.current = false;
        setListening(false);
        setInterimText("");
        setVoiceState("unavailable");
        setVoiceStatus("Microphone permission denied.");
        setError("Allow microphone access for this site in your browser settings, then click the microphone again.");
      } else if (event.error === "no-speech") {
        setVoiceStatus("Didn't catch speech — keep talking or try again.");
      } else if (event.error !== "aborted") {
        setVoiceState("paused");
        setVoiceStatus(`Microphone issue (${event.error}) — reconnecting…`);
        setError(`Speech recognition had a temporary issue: ${event.error}. Keep this tab active and try the microphone again if it does not recover.`);
      }
    };
    recognition.onend = () => {
      if (generation !== recognitionGenerationRef.current || recognitionRef.current !== recognition) return;
      recognitionRef.current = null;
      recognitionBaseRef.current = answerRef.current;
      setListening(false);
      setInterimText("");
      if (shouldListenRef.current && modeRef.current === "voice" && !busyRef.current) {
        setVoiceState("paused");
        setVoiceStatus("Microphone paused — reconnecting…");
        if (recognitionRetryTimerRef.current) window.clearTimeout(recognitionRetryTimerRef.current);
        recognitionRetryTimerRef.current = window.setTimeout(() => {
          recognitionRetryTimerRef.current = null;
          if (!shouldListenRef.current || recognitionRef.current || busyRef.current) return;
          if (recognitionRetryCountRef.current >= 5) {
            shouldListenRef.current = false;
            setListening(false);
            setVoiceState("error");
            setVoiceStatus("Microphone stopped — click the microphone to reconnect.");
            return;
          }
          recognitionRetryCountRef.current += 1;
          startListening();
        }, 650);
      }
    };
    try {
      recognition.start();
    } catch (err) {
      recognitionRef.current = null;
      shouldListenRef.current = false;
      setListening(false);
      setVoiceState("error");
      setVoiceStatus("Could not start the microphone — click to retry.");
      setError(err.message || "Could not start speech recognition.");
    }
  };

  const toggleMic = () => {
    if (busyRef.current) return;
    if (listening) {
      stopListening("Microphone stopped — click to speak again.");
      return;
    }
    if (modeRef.current !== "voice") {
      setMode("voice");
      modeRef.current = "voice";
      try { window.localStorage.setItem("adaptive_interview_mode", "voice"); } catch { /* ignore */ }
    }
    startListening();
  };

  const switchMode = (next) => {
    if (next === modeRef.current) {
      if (next === "voice" && !listening && !busyRef.current) startListening();
      return;
    }
    setMode(next);
    modeRef.current = next;
    try { window.localStorage.setItem("adaptive_interview_mode", next); } catch { /* ignore */ }
    if (next === "text") {
      stopListening(VOICE_TEXT_MODE_TEXT);
    } else if (!listening && !busyRef.current) {
      setError("");
      startListening();
    }
  };

  const stopAudio = () => {
    cancelSpeech();
    setVoiceState(listening ? "listening" : "idle");
    setVoiceStatus(listening ? "Listening — speak your answer." : modeRef.current === "voice" ? "Interviewer audio stopped." : VOICE_TEXT_MODE_TEXT);
  };

  const loadInterviewHistory = useCallback(async ({ silent = false } = {}) => {
    setHistoryLoading(true);
    setHistoryError("");
    try {
      const data = await api.getHistory(20);
      setInterviewHistory(data.items || []);
      setHistoryLoaded(true);
      return true;
    } catch (err) {
      const message = err.message || "Could not load interview history.";
      setHistoryError(message);
      setHistoryLoaded(true);
      if (!silent) notifySafe(message, "error");
      return false;
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const fetchReportById = useCallback(async (id, { fresh = false } = {}) => {
    if (!id) throw new Error("Report ID is missing.");
    if (!fresh && reportCacheRef.current.has(id)) return reportCacheRef.current.get(id);
    const data = await api.getReport(id);
    reportCacheRef.current.set(id, data);
    return data;
  }, []);

  const loadReportForActive = async (id, { notifyOnError = false } = {}) => {
    try {
      const data = await fetchReportById(id, { fresh: true });
      setReport(data);
      return data;
    } catch (err) {
      console.error("Could not load interview report", err);
      if (notifyOnError) notifySafe(err.message || "Could not load your report.", "error");
      return null;
    }
  };

  const openReport = useCallback(async (id, { fromRoute = false } = {}) => {
    if (!id) return null;
    setReportLoading(true);
    setReportError("");
    try {
      const data = await fetchReportById(id, { fresh: true });
      const activeInProgress = statusRef.current === "in_progress" && interviewIdRef.current && interviewIdRef.current !== id;
      if (activeInProgress) {
        // Viewing another report must not lose the active interview.
        setReport(data);
        if (!fromRoute) navigate(`/report/${id}`);
        return data;
      }
      stopListening("Microphone stopped.");
      cancelSpeech();
      setInterviewId(id);
      interviewIdRef.current = id;
      let savedId = "";
      try { savedId = window.localStorage.getItem(SAVED_KEY) || ""; } catch { /* ignore */ }
      const shouldPersist = !savedId || savedId === id || statusRef.current === "completed";
      if (shouldPersist) {
        try {
          window.localStorage.setItem(SAVED_KEY, id);
          window.localStorage.removeItem("adaptive_interview_mode");
          window.localStorage.removeItem("adaptive_interview_planned");
        } catch { /* ignore */ }
      }
      setRole(data.role || "Software Engineer");
      setReport(data);
      setStatus("completed");
      statusRef.current = "completed";
      previousStatusRef.current = "completed";
      setAnswer("");
      answerRef.current = "";
      recognitionBaseRef.current = "";
      setQuestion(null);
      setPlannedCount(null);
      setQuestionExplanation("");
      setClarifying(false);
      setError("");
      setVoiceState("idle");
      setVoiceStatus("Report ready.");
      if (!fromRoute) navigate(`/report/${id}`);
      return data;
    } catch (err) {
      const message = err.message || "Could not open this report.";
      setReportError(message);
      notifySafe(message, "error");
      return null;
    } finally {
      setReportLoading(false);
    }
  }, [fetchReportById, navigate, cancelSpeech, stopListening]);

  useEffect(() => {
    if (previousStatusRef.current === "in_progress" && status === "completed") {
      pushTranscript("Interviewer", INTERVIEW_CLOSING);
      if (settingsRef.current.speechEnabled !== false) speakQuestion(INTERVIEW_CLOSING);
    }
    previousStatusRef.current = status;
  }, [status, pushTranscript]);

  useEffect(() => {
    questionRef.current = question;
    setQuestionExplanation("");
    setClarifying(false);
  }, [question?.id]);

  // Restore the saved server-side interview instead of creating a new one
  // whenever the candidate refreshes or reopens the tab.
  useEffect(() => {
    let savedId = "";
    try { savedId = window.localStorage.getItem(SAVED_KEY) || ""; } catch { /* ignore */ }
    if (!savedId) {
      setRestoring(false);
      return undefined;
    }
    let cancelled = false;
    const restore = async () => {
      try {
        const data = await api.getState(savedId);
        if (cancelled) return;
        const currentRoute = routeRef?.current || { name: "dashboard", param: null };
        const mappedTranscript = (data.transcript || []).map((item) => ({
          speaker: item.speaker === "candidate" ? "You" : item.speaker === "interviewer" ? "Interviewer" : "System",
          text: item.text,
          id: item.id || makeId(),
        }));

        if (data.status === "in_progress") {
          setInterviewId(savedId);
          interviewIdRef.current = savedId;
          setRole(data.role || "Software Engineer");
          setQuestion(data.question || null);
          setTranscript(mappedTranscript);
          setStatus("in_progress");
          statusRef.current = "in_progress";
          previousStatusRef.current = "in_progress";
              let storedMode = "";
          let storedPlanned = null;
          try {
            storedMode = window.localStorage.getItem("adaptive_interview_mode") || "";
            const rawPlanned = Number(window.localStorage.getItem("adaptive_interview_planned"));
            storedPlanned = Number.isFinite(rawPlanned) && rawPlanned > 0 ? rawPlanned : null;
          } catch { /* ignore */ }
          const restoredMode = storedMode === "text" || storedMode === "voice"
            ? storedMode
            : settingsRef.current.preferText ? "text" : "voice";
          setMode(restoredMode);
          modeRef.current = restoredMode;
          if (storedPlanned) setPlannedCount(storedPlanned);
          setVoiceState("idle");
          setVoiceStatus("Interview restored — click the microphone when you are ready.");
          if (currentRoute.name === "dashboard" || currentRoute.name === "interview") {
            navigate("/interview");
          }
        } else if (data.status === "completed") {
          if (currentRoute.name === "report" && currentRoute.param && currentRoute.param !== savedId) {
            // A different shared report link is open. Do not override it.
            return;
          }
          setInterviewId(savedId);
          interviewIdRef.current = savedId;
          setRole(data.role || "Software Engineer");
          setStatus("completed");
          statusRef.current = "completed";
          previousStatusRef.current = "completed";
          setTranscript(mappedTranscript);
          const savedReport = await fetchReportById(savedId, { fresh: true }).catch(() => null);
          if (cancelled) return;
          if (savedReport) {
            setReport(savedReport);
            setRole(savedReport.role || data.role || "Software Engineer");
            if (currentRoute.name === "dashboard" || currentRoute.name === "interview") {
              navigate(`/report/${savedId}`);
            }
          }
        } else {
          try { window.localStorage.removeItem(SAVED_KEY); } catch { /* ignore */ }
          setVoiceStatus("No active interview to restore.");
        }
      } catch (restoreError) {
        console.warn("Could not restore saved interview", restoreError);
        if (!cancelled) {
          try { window.localStorage.removeItem(SAVED_KEY); } catch { /* ignore */ }
          setVoiceStatus("No active interview to restore.");
        }
      } finally {
        if (!cancelled) setRestoring(false);
      }
    };
    restore();
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadInterviewHistory({ silent: true });
  }, [loadInterviewHistory]);

  useEffect(() => {
    const previousRoute = routeNameRef.current;
    routeNameRef.current = routeName;
    if (previousRoute === "interview" && routeName !== "interview") {
      if (shouldListenRef.current || recognitionRef.current) stopListening("Microphone stopped.");
      if (statusRef.current === "in_progress" && questionRef.current) cancelSpeech();
    }
  }, [routeName, stopListening, cancelSpeech]);

  useEffect(() => () => {
    shouldListenRef.current = false;
    recognitionGenerationRef.current += 1;
    if (recognitionRetryTimerRef.current) window.clearTimeout(recognitionRetryTimerRef.current);
    try { recognitionRef.current?.abort(); } catch { /* ignore */ }
    speechGenerationRef.current += 1;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  const startSession = async ({ id, terms = [], planned = null, roleName = "", initialMode = "voice" }) => {
    if (!id) return { ok: false, error: "The interview session is missing. Go back and try again." };
    stopListening("Starting your interview…", "processing");
    cancelSpeech();
    setError("");
    setBusy(true);
    setBusyKind("starting");
    const startedMode = initialMode === "text" ? "text" : "voice";
    try {
      const data = await api.startInterview(id);
      technicalTermsRef.current = [...new Set((terms || []).map(String).filter(Boolean))];
      setInterviewId(id);
      interviewIdRef.current = id;
      setRole(roleName || role || "");
      setPlannedCount(planned || null);
      setAnswer("");
      answerRef.current = "";
      recognitionBaseRef.current = "";
      setQuestionExplanation("");
      setClarifying(false);
      setTranscript([]);
      setReport(null);
      setReportError("");
      setError("");
      setMode(startedMode);
      modeRef.current = startedMode;
      try {
        window.localStorage.setItem("adaptive_interview_mode", startedMode);
        window.localStorage.setItem("adaptive_interview_planned", planned ? String(planned) : "");
      } catch { /* ignore */ }
      setQuestion(data.question || null);
      const nextStatus = data.status || "in_progress";
      setStatus(nextStatus);
      statusRef.current = nextStatus;
      previousStatusRef.current = nextStatus;
      try { window.localStorage.setItem(SAVED_KEY, id); } catch { /* ignore */ }
      if (data.question) {
        const intro = welcomeMessage(roleName || role);
        setTranscript([
          { speaker: "Interviewer", text: intro, id: makeId() },
          { speaker: "Interviewer", text: data.question.question_text, id: makeId() },
        ]);
        if (startedMode === "voice" && settingsRef.current.speechEnabled !== false) {
          setVoiceStatus("Preparing to read the question…");
          speakQuestion(`${intro} ${data.question.question_text}`);
        } else {
          setVoiceState("idle");
          setVoiceStatus(startedMode === "voice" ? "Question ready — click the microphone when you are ready." : VOICE_TEXT_MODE_TEXT);
        }
      } else {
        setVoiceState("idle");
        setVoiceStatus("Interview completed.");
      }
      return { ok: true, data };
    } catch (err) {
      const message = err.message || "Could not start the interview.";
      setError(message);
      setVoiceState("idle");
      notifySafe(message, "error");
      return { ok: false, error: message };
    } finally {
      setBusy(false);
      setBusyKind("");
    }
  };

  const explainQuestion = async () => {
    if (!interviewId || clarifying || busy) return;
    const requestedQuestionId = question?.id;
    setClarifying(true);
    setQuestionExplanation("");
    setError("");
    try {
      const data = await api.clarifyQuestion(interviewId);
      if (questionRef.current?.id === requestedQuestionId) {
        setQuestionExplanation(data.explanation || "Please focus on the main concept being asked in the question.");
      }
    } catch (err) {
      const message = err.message || "Could not explain this question.";
      setError(message);
      notifySafe(message, "error");
    } finally {
      setClarifying(false);
    }
  };

  const submitAnswer = async () => {
    if (!answer.trim() || busy || requestLockRef.current) return;
    requestLockRef.current = true;
    busyRef.current = true;
    setBusy(true);
    setBusyKind("evaluating");
    setError("");
    const submitted = canonicalizeTechnicalTerms(answer.trim());
    stopListening("Evaluating your answer…", "processing");
    cancelSpeech();
    try {
      const data = await api.submitAnswer(interviewId, {
        answer_text: submitted,
        request_id: makeId(),
        source: modeRef.current === "voice" ? "voice" : "text",
      });
      // Keep the submitted text visible while the server evaluates; clear it
      // only after the next question (or completion) arrives.
      setAnswer("");
      answerRef.current = "";
      recognitionBaseRef.current = "";
      setQuestionExplanation("");
      setQuestion(data.question || null);
      const nextStatus = data.status || "in_progress";
      setStatus(nextStatus);
      statusRef.current = nextStatus;
      setVoiceState("idle");
      if (data.question) {
        pushTranscript("Interviewer", data.question.question_text);
        if (modeRef.current === "voice" && settingsRef.current.speechEnabled !== false) {
          speakQuestion(data.question.question_text);
        } else {
          setVoiceStatus(modeRef.current === "voice"
            ? "Question ready — click the microphone when you are ready."
            : VOICE_TEXT_MODE_TEXT);
        }
      } else {
        setVoiceStatus("Interview completed.");
        await loadReportForActive(interviewId, { notifyOnError: true });
        notifySafe("Interview complete. Your report is ready.", "success");
        loadInterviewHistory({ silent: true });
        navigate(`/report/${interviewId}`);
      }
    } catch (err) {
      setAnswer(submitted);
      answerRef.current = submitted;
      recognitionBaseRef.current = submitted;
      setError(err.message || "Answer submission failed.");
      setVoiceStatus("Answer was not submitted — review and try again.");
      setVoiceState("idle");
      notifySafe(err.message || "Answer submission failed.", "error");
    } finally {
      requestLockRef.current = false;
      busyRef.current = false;
      setBusy(false);
      setBusyKind("");
    }
  };

  const skipQuestion = async () => {
    if (!interviewId || busy || requestLockRef.current) return;
    requestLockRef.current = true;
    busyRef.current = true;
    setBusy(true);
    setBusyKind("skipping");
    setError("");
    stopListening("Moving to the next question…", "processing");
    cancelSpeech();
    try {
      const data = await api.skipQuestion(interviewId);
      setAnswer("");
      answerRef.current = "";
      recognitionBaseRef.current = "";
      setQuestionExplanation("");
      setQuestion(data.question || null);
      const nextStatus = data.status || "in_progress";
      setStatus(nextStatus);
      statusRef.current = nextStatus;
      setVoiceState("idle");
      if (data.question) {
        pushTranscript("Interviewer", data.question.question_text);
        if (modeRef.current === "voice" && settingsRef.current.speechEnabled !== false) {
          speakQuestion(data.question.question_text);
        } else {
          setVoiceStatus(modeRef.current === "voice"
            ? "Question ready — click the microphone when you are ready."
            : VOICE_TEXT_MODE_TEXT);
        }
      } else {
        setVoiceStatus("Interview completed.");
        await loadReportForActive(interviewId, { notifyOnError: true });
        notifySafe("Interview complete. Your report is ready.", "success");
        loadInterviewHistory({ silent: true });
        navigate(`/report/${interviewId}`);
      }
    } catch (err) {
      const message = err.message || "Could not skip this question.";
      setError(message);
      setVoiceState("idle");
      setVoiceStatus("Could not skip — try again.");
      notifySafe(message, "error");
    } finally {
      requestLockRef.current = false;
      busyRef.current = false;
      setBusy(false);
      setBusyKind("");
    }
  };

  const endInterview = async () => {
    if (!interviewId || requestLockRef.current) return;
    requestLockRef.current = true;
    busyRef.current = true;
    setBusy(true);
    setBusyKind("ending");
    setError("");
    stopListening("Ending interview…", "processing");
    cancelSpeech();
    try {
      await api.endInterview(interviewId);
      setStatus("completed");
      statusRef.current = "completed";
      setQuestion(null);
      setQuestionExplanation("");
      setVoiceStatus("Interview ended.");
      setVoiceState("idle");
      await loadReportForActive(interviewId, { notifyOnError: true });
      loadInterviewHistory({ silent: true });
      notifySafe("Interview ended. Your report is ready.", "success");
      navigate(`/report/${interviewId}`);
    } catch (err) {
      const message = err.message || "Could not end the interview.";
      setError(message);
      setVoiceState("idle");
      notifySafe(message, "error");
    } finally {
      requestLockRef.current = false;
      busyRef.current = false;
      setBusy(false);
      setBusyKind("");
    }
  };

  const discardActiveSession = useCallback(() => {
    stopListening("Microphone stopped.");
    cancelSpeech();
    try {
      window.localStorage.removeItem(SAVED_KEY);
      window.localStorage.removeItem("adaptive_interview_mode");
      window.localStorage.removeItem("adaptive_interview_planned");
    } catch { /* ignore */ }
    setInterviewId("");
    interviewIdRef.current = "";
    setQuestion(null);
    questionRef.current = null;
    setAnswer("");
    answerRef.current = "";
    recognitionBaseRef.current = "";
    setTranscript([]);
    setInterimText("");
    setStatus("idle");
    statusRef.current = "idle";
    previousStatusRef.current = "idle";
    setReport(null);
    setReportError("");
    setReportLoading(false);
    setPlannedCount(null);
    setQuestionExplanation("");
    setClarifying(false);
    technicalTermsRef.current = [];
    requestLockRef.current = false;
    busyRef.current = false;
    setBusy(false);
    setBusyKind("");
    setError("");
    setVoiceState("idle");
    setVoiceStatus(settingsRef.current.preferText ? VOICE_TEXT_MODE_TEXT : VOICE_IDLE_TEXT);
    setMode(settingsRef.current.preferText ? "text" : "voice");
    modeRef.current = settingsRef.current.preferText ? "text" : "voice";
  }, [stopListening, cancelSpeech]);

  const clearError = useCallback(() => setError(""), []);
  const dismissReportError = useCallback(() => setReportError(""), []);
  const refreshHistory = useCallback(() => loadInterviewHistory({ silent: false }), [loadInterviewHistory]);
  const loadHistorySilent = useCallback(() => loadInterviewHistory({ silent: true }), [loadInterviewHistory]);

  return {
    // session state
    interviewId,
    role,
    question,
    answer,
    setAnswer,
    transcript,
    status,
    error,
    clearError,
    busy,
    busyKind,
    listening,
    mode,
    plannedCount,
    voiceStatus,
    voiceState,
    interimText,
    micSupported: Boolean(SpeechRecognition),
    report,
    reportLoading,
    reportError,
    dismissReportError,
    history: interviewHistory,
    historyLoading,
    historyLoaded,
    historyError,
    questionExplanation,
    clarifying,
    restoring,
    // actions
    startListening,
    stopListening,
    toggleMic,
    switchMode,
    stopAudio,
    explainQuestion,
    submitAnswer,
    skipQuestion,
    endInterview,
    startSession,
    openReport,
    fetchReportById,
    refreshHistory,
    loadHistorySilent,
    discardActiveSession,
    shareSpeak: speakQuestion,
  };
}
