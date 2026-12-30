import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneOff, Volume2, Keyboard, Radio, AlertCircle, SkipForward, Share2, Copy, History } from "lucide-react";

const API = import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000";
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const INTERVIEW_WELCOME = "Welcome to your technical interview. I will ask about your problem-solving skills, computer-science fundamentals, relevant experience and projects. Please think aloud when useful, and let me know if you need a question repeated.";
const INTERVIEW_CLOSING = "That brings us to the end of the interview. Thank you for your time and for sharing your experience. Your assessment report is ready. Have a great day!";

function makeRequestId() {
  return crypto.randomUUID();
}

export default function App() {
  const [interviewId, setInterviewId] = useState("");
  const [role, setRole] = useState("Software Engineer");
  const [jobDescription, setJobDescription] = useState("");
  const [resumeFile, setResumeFile] = useState(null);
  const [setupStep, setSetupStep] = useState("");
  const [question, setQuestion] = useState(null);
  const [answer, setAnswer] = useState("");
  const [transcript, setTranscript] = useState([]);
  const [status, setStatus] = useState("idle");
  const [voiceStatus, setVoiceStatus] = useState("Voice ready — click Voice to speak");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState("voice");
  const [listening, setListening] = useState(false);
  const [report, setReport] = useState(null);
  const [interviewHistory, setInterviewHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [shareMessage, setShareMessage] = useState("");
  const [questionExplanation, setQuestionExplanation] = useState("");
  const [clarifying, setClarifying] = useState(false);
  const [technicalTerms, setTechnicalTerms] = useState([]);
  const recognitionRef = useRef(null);
  const shouldListenRef = useRef(false);
  const answerRef = useRef("");
  const recognitionBaseRef = useRef("");
  const modeRef = useRef("voice");
  const busyRef = useRef(false);
  const recognitionGenerationRef = useRef(0);
  const speechGenerationRef = useRef(0);
  const requestLockRef = useRef(false);
  const questionRef = useRef(null);
  const recognitionRetryTimerRef = useRef(null);
  const recognitionRetryCountRef = useRef(0);
  const previousStatusRef = useRef("idle");

  useEffect(() => { answerRef.current = answer; }, [answer]);
  useEffect(() => { modeRef.current = mode; }, [mode]);
  useEffect(() => { busyRef.current = busy; }, [busy]);
  useEffect(() => {
    if (previousStatusRef.current === "in_progress" && status === "completed") {
      pushTranscript("Interviewer", INTERVIEW_CLOSING);
      speakQuestion(INTERVIEW_CLOSING);
    }
    previousStatusRef.current = status;
  }, [status]);
  useEffect(() => {
    questionRef.current = question;
    setQuestionExplanation("");
    setClarifying(false);
  }, [question?.id]);

  // Restore the existing server-side interview instead of creating a new one
  // whenever the candidate refreshes or reopens the tab.
  useEffect(() => {
    const savedId = window.localStorage.getItem("adaptive_interview_id");
    if (!savedId) return;
    let cancelled = false;
    const restore = async () => {
      try {
        const response = await fetch(`${API}/api/interviews/${savedId}/state`);
        if (!response.ok) throw new Error("Saved interview could not be restored.");
        const data = await response.json();
        if (cancelled) return;
        setInterviewId(savedId);
        setRole(data.role || "Software Engineer");
        setQuestion(data.question || null);
        setTranscript((data.transcript || []).map((item) => ({
          speaker: item.speaker === "candidate" ? "You" : item.speaker === "interviewer" ? "Interviewer" : "System",
          text: item.text,
          id: item.id || crypto.randomUUID(),
        })));
        setStatus(data.status || "idle");
        setMode("voice");
        setVoiceStatus(data.status === "in_progress"
          ? "Interview restored — click the microphone when you're ready"
          : "Previous interview restored");
        if (data.status === "completed") {
          const reportResponse = await fetch(`${API}/api/interviews/${savedId}/report`);
          if (reportResponse.ok && !cancelled) setReport(await reportResponse.json());
        } else if (data.status !== "in_progress") {
          window.localStorage.removeItem("adaptive_interview_id");
          setInterviewId("");
          setQuestion(null);
          setStatus("idle");
        }
      } catch (restoreError) {
        console.warn("Could not restore saved interview", restoreError);
        if (!cancelled) {
          window.localStorage.removeItem("adaptive_interview_id");
          setVoiceStatus("No active interview to restore");
        }
      }
    };
    restore();
    return () => { cancelled = true; };
  }, []);

  const canonicalizeTechnicalTerms = (text) => {
    const aliases = [
      [/\breliance chain\b/gi, "LangChain"],
      [/\breliant chain\b/gi, "LangChain"],
      [/\blang chain\b/gi, "LangChain"],
      [/\blang graph\b/gi, "LangGraph"],
      [/\bfast api\b/gi, "FastAPI"],
      [/\bpie torch\b/gi, "PyTorch"],
    ];
    const glossary = new Set(technicalTerms.map((term) => term.toLowerCase()));
    return aliases.reduce((value, [pattern, canonical]) =>
      glossary.has(canonical.toLowerCase()) ? value.replace(pattern, canonical) : value, text);
  };

  const loadInterviewHistory = async () => {
    setHistoryLoading(true);
    try {
      const response = await fetch(`${API}/api/interviews/history?limit=20`);
      if (!response.ok) throw new Error("Could not load interview history.");
      const data = await response.json();
      setInterviewHistory(data.items || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setHistoryLoading(false);
    }
  };

  const openHistoricalReport = async (id) => {
    try {
      const response = await fetch(`${API}/api/interviews/${id}/report`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Could not open this report.");
      stopListening();
      cancelSpeech();
      setInterviewId(id);
      window.localStorage.setItem("adaptive_interview_id", id);
      setReport(data);
      setRole(data.role || "Software Engineer");
      setStatus("completed");
      setAnswer("");
      setQuestion(null);
      setError("");
      setShareMessage("");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err.message);
    }
  };

  const buildShareSummary = () => {
    if (!report) return "";
    const domains = (report.domain_performance || [])
      .map((item) => `${item.domain}: ${Number(item.average_score).toFixed(1)}/5`)
      .join("; ");
    return [
      "Adaptive AI Interviewer — Assessment Summary",
      `Role: ${report.role || role}`,
      `Date: ${report.created_at ? new Date(report.created_at).toLocaleDateString() : "N/A"}`,
      `Overall score: ${Number(report.overall_score || 0).toFixed(2)}/5`,
      `Coverage: ${report.coverage_percent ?? 0}%`,
      domains ? `Domain performance: ${domains}` : "",
      "AI-generated practice assessment; not a standalone hiring decision.",
    ].filter(Boolean).join("\n");
  };

  const shareReport = async () => {
    const text = buildShareSummary();
    if (!text) return;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Interview assessment summary", text });
        setShareMessage("Share sheet opened.");
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setShareMessage("Assessment summary copied. You can paste it into a message or email.");
      } else {
        setShareMessage("Sharing is not supported in this browser. Download the PDF and attach it manually.");
      }
    } catch (err) {
      if (err.name !== "AbortError") setShareMessage("Could not open sharing. Download the PDF and share it manually.");
    }
  };

  const downloadReport = () => {
    if (!report) return;
    // Use the browser's native print-to-PDF flow so no third-party PDF library is needed.
    // The print stylesheet formats only the report and hides app controls.
    window.print();
  };

  const loadReport = async () => {
    try {
      const response = await fetch(`${API}/api/interviews/${interviewId}/report`);
      if (response.ok) setReport(await response.json());
    } catch (err) {
      console.error("Could not load interview report", err);
    }
  };

  useEffect(() => {
    if (status === "completed") loadInterviewHistory();
  }, [status]);

  const pushTranscript = (speaker, text) =>
    setTranscript((items) => [...items, { speaker, text, id: crypto.randomUUID() }]);

  const cancelSpeech = () => {
    speechGenerationRef.current += 1;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  };

  const speakQuestion = (text) => {
    if (!("speechSynthesis" in window)) {
      setVoiceStatus("Speech playback is not supported — use Text mode");
      return;
    }
    cancelSpeech();
    const generation = speechGenerationRef.current;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.95;
    utterance.onstart = () => {
      if (generation === speechGenerationRef.current) setVoiceStatus("Interviewer is speaking…");
    };
    utterance.onend = () => {
      if (generation !== speechGenerationRef.current) return;
      if (modeRef.current === "voice") {
        setVoiceStatus("Question read aloud — click the microphone when you're ready");
      }
    };
    utterance.onerror = () => {
      if (generation === speechGenerationRef.current) setVoiceStatus("Speech playback unavailable");
    };
    window.speechSynthesis.speak(utterance);
  };

  const stopListening = (message = "Microphone stopped") => {
    shouldListenRef.current = false;
    recognitionGenerationRef.current += 1;
    if (recognitionRetryTimerRef.current) {
      window.clearTimeout(recognitionRetryTimerRef.current);
      recognitionRetryTimerRef.current = null;
    }
    recognitionRetryCountRef.current = 0;
    setListening(false);
    const activeRecognition = recognitionRef.current;
    recognitionRef.current = null;
    try { activeRecognition?.abort(); } catch {}
    setVoiceStatus(message);
  };

  const startListening = () => {
    if (!SpeechRecognition) {
      setError("Speech recognition is not supported in this browser. Please use Google Chrome or Microsoft Edge, or switch to Text mode.");
      setVoiceStatus("Voice recognition unsupported");
      return;
    }
    if (recognitionRef.current) return;
    setError("");
    const recognition = new SpeechRecognition();
    const generation = ++recognitionGenerationRef.current;
    recognition.lang = "en-IN";
    recognition.continuous = true;
    recognition.interimResults = true;
    shouldListenRef.current = true;
    recognitionBaseRef.current = answerRef.current;
    recognitionRef.current = recognition;

    recognition.onstart = () => {
      if (generation !== recognitionGenerationRef.current || recognitionRef.current !== recognition) return;
      recognitionRetryCountRef.current = 0;
      setListening(true);
      setVoiceStatus("Listening — speak your answer");
    };
    recognition.onresult = (event) => {
      // A stopped recognition session can still emit a late result in Chrome.
      // Ignore it so the previous answer cannot leak into the next question.
      if (generation !== recognitionGenerationRef.current || recognitionRef.current !== recognition || busyRef.current) return;
      let finalText = "";
      let interimText = "";
      let newlyFinal = "";
      for (let i = 0; i < event.results.length; i++) {
        const segment = event.results[i][0]?.transcript || "";
        if (event.results[i].isFinal) {
          finalText += `${segment} `;
          if (i >= event.resultIndex) newlyFinal += `${segment} `;
        } else {
          interimText += `${segment} `;
        }
      }
      const stable = [recognitionBaseRef.current, finalText.trim()].filter(Boolean).join(" ").trim();
      const visible = [stable, interimText.trim()].filter(Boolean).join(" ");
      const correctedVisible = canonicalizeTechnicalTerms(visible);
      const correctedStable = canonicalizeTechnicalTerms(stable);
      setAnswer(correctedVisible);
      answerRef.current = correctedStable;
      if (newlyFinal.trim()) pushTranscript("You", canonicalizeTechnicalTerms(newlyFinal.trim()));
      if (interimText.trim()) setVoiceStatus(`Hearing: ${interimText.trim()}`);
      else setVoiceStatus("Listening — speak your answer");
    };
    recognition.onerror = (event) => {
      if (generation !== recognitionGenerationRef.current || recognitionRef.current !== recognition) return;
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        shouldListenRef.current = false;
        setListening(false);
        setVoiceStatus("Microphone permission denied");
        setError("Allow microphone access for this site in your browser settings, then click Voice again.");
      } else if (event.error === "no-speech") {
        setVoiceStatus("Didn't catch speech — keep talking or try again");
      } else if (event.error !== "aborted") {
        setVoiceStatus(`Microphone issue (${event.error}) — reconnecting…`);
        setError(`Speech recognition encountered a temporary issue: ${event.error}. Keep the tab active and try the microphone again if it does not recover.`);
      }
    };
    recognition.onend = () => {
      if (generation !== recognitionGenerationRef.current || recognitionRef.current !== recognition) return;
      recognitionRef.current = null;
      recognitionBaseRef.current = answerRef.current;
      setListening(false);
      if (shouldListenRef.current && modeRef.current === "voice" && !busyRef.current) {
        setVoiceStatus("Microphone paused — reconnecting…");
        if (recognitionRetryTimerRef.current) window.clearTimeout(recognitionRetryTimerRef.current);
        recognitionRetryTimerRef.current = window.setTimeout(() => {
          recognitionRetryTimerRef.current = null;
          if (!shouldListenRef.current || recognitionRef.current || busyRef.current) return;
          if (recognitionRetryCountRef.current >= 5) {
            shouldListenRef.current = false;
            setListening(false);
            setVoiceStatus("Microphone stopped — click the microphone to reconnect");
            return;
          }
          recognitionRetryCountRef.current += 1;
          startListening();
        }, 650);
      }
    };
    try { recognition.start(); }
    catch (err) {
      recognitionRef.current = null;
      shouldListenRef.current = false;
      setListening(false);
      setVoiceStatus("Could not start microphone — click to retry");
      setError(err.message || "Could not start speech recognition.");
    }
  };

  const startInterview = async () => {
    if (!role.trim()) return setError("Enter the role you're interviewing for.");
    if (jobDescription.trim().length < 10) return setError("Add a job description with at least 10 characters.");
    if (!resumeFile) return setError("Upload your resume (PDF or DOCX).");
    if (!/\.(pdf|docx)$/i.test(resumeFile.name)) return setError("Only PDF and DOCX resumes are supported.");

    setError("");
    setBusy(true);
    setQuestion(null);
    setTranscript([]);
    setAnswer("");
    setQuestionExplanation("");
    setReport(null);
    try {
      const request = async (url, options = {}, fallback = "Request failed") => {
        const response = await fetch(url, options);
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          const detail = typeof data.detail === "string" ? data.detail : fallback;
          throw new Error(detail || fallback);
        }
        return data;
      };

      setSetupStep("Creating your interview…");
      const created = await request(`${API}/api/interviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: role.trim(), job_description: jobDescription.trim() }),
      }, "Could not create interview.");
      const id = created.id;
      if (!id) throw new Error("The backend created a session but did not return an interview ID.");
      setInterviewId(id);

      setSetupStep("Reading your resume…");
      const form = new FormData();
      form.append("file", resumeFile);
      await request(`${API}/api/interviews/${id}/resume`, { method: "POST", body: form }, "Resume upload failed.");

      setSetupStep("Building your interview plan…");
      await request(`${API}/api/interviews/${id}/plan`, { method: "POST" }, "Could not generate interview plan.");

      const profile = await request(`${API}/api/interviews/${id}/profile`);
      const values = [
        ...(profile.technologies || []),
        ...(profile.skills || []),
        ...(profile.projects || []),
      ];
      setTechnicalTerms([...new Set(values.map(String).filter(Boolean))]);

      setSetupStep("Starting your interview…");
      const data = await request(`${API}/api/interviews/${id}/start`, { method: "POST" }, "Could not start interview.");
      window.localStorage.setItem("adaptive_interview_id", id);
      setAnswer("");
      answerRef.current = "";
      recognitionBaseRef.current = "";
      setQuestionExplanation("");
      setQuestion(data.question);
      setStatus(data.status);
      previousStatusRef.current = data.status;
      if (data.question) {
        pushTranscript("Interviewer", INTERVIEW_WELCOME);
        pushTranscript("Interviewer", data.question.question_text);
        speakQuestion(`${INTERVIEW_WELCOME} ${data.question.question_text}`);
      }
      setSetupStep("");
    } catch (err) {
      setError(err.message);
      setSetupStep("");
    } finally {
      setBusy(false);
    }
  };

  const explainQuestion = async () => {
    if (!interviewId || clarifying || busy) return;
    const requestedQuestionId = question?.id;
    setClarifying(true);
    setQuestionExplanation("");
    setError("");
    try {
      const response = await fetch(`${API}/api/interviews/${interviewId}/clarify`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Could not explain this question.");
      if (questionRef.current?.id === requestedQuestionId) {
        setQuestionExplanation(data.explanation || "Please focus on the main concept being asked in the question.");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setClarifying(false);
    }
  };

  const blockClipboard = (event) => event.preventDefault();
  const blockClipboardKeys = (event) => {
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && ["c", "v", "x"].includes(key)) event.preventDefault();
    if (event.shiftKey && key === "insert") event.preventDefault();
  };

  const submitAnswer = async () => {
    if (!answer.trim() || busy) return;
    if (requestLockRef.current) return;
    requestLockRef.current = true;
    busyRef.current = true;
    setBusy(true);
    setError("");
    const submitted = canonicalizeTechnicalTerms(answer.trim());
    stopListening("Evaluating your answer…");
    cancelSpeech();
    try {
      const response = await fetch(`${API}/api/interviews/${interviewId}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answer_text: submitted, request_id: makeRequestId(), source: mode === "voice" ? "voice" : "text" }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Answer submission failed.");
      // Apply the next turn as one transition. Keep the submitted text visible
      // while the server evaluates; clear it only after the next question arrives.
      setAnswer("");
      answerRef.current = "";
      recognitionBaseRef.current = "";
      setQuestionExplanation("");
      setQuestion(data.question);
      setStatus(data.status);
      if (data.question) {
        pushTranscript("Interviewer", data.question.question_text);
        if (modeRef.current === "voice") speakQuestion(data.question.question_text);
      } else {
        setVoiceStatus("Interview completed");
        window.speechSynthesis?.cancel();
        await loadReport();
      }
    } catch (err) {
      setAnswer(submitted);
      answerRef.current = submitted;
      recognitionBaseRef.current = submitted;
      setError(err.message);
      setVoiceStatus("Answer was not submitted — review and try again");
    } finally {
      requestLockRef.current = false;
      busyRef.current = false;
      setBusy(false);
    }
  };

  const skipQuestion = async () => {
    if (!interviewId.trim() || busy) return;
    if (requestLockRef.current) return;
    requestLockRef.current = true;
    busyRef.current = true;
    setBusy(true);
    setError("");
    stopListening("Moving to the next question…");
    cancelSpeech();
    try {
      const response = await fetch(`${API}/api/interviews/${interviewId}/skip`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Could not skip question.");
      setAnswer("");
      answerRef.current = "";
      recognitionBaseRef.current = "";
      setQuestionExplanation("");
      setQuestion(data.question);
      setStatus(data.status);
      if (data.question) {
        pushTranscript("Interviewer", data.question.question_text);
        if (modeRef.current === "voice") speakQuestion(data.question.question_text);
      } else {
        setVoiceStatus("Interview completed");
        await loadReport();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      requestLockRef.current = false;
      busyRef.current = false;
      setBusy(false);
    }
  };

  const resetForNewInterview = () => {
    stopListening();
    cancelSpeech();
    window.localStorage.removeItem("adaptive_interview_id");
    setInterviewId("");
    setQuestion(null);
    setAnswer("");
    setTranscript([]);
    setStatus("idle");
    setReport(null);
    setTechnicalTerms([]);
    setError("");
    setResumeFile(null);
    setJobDescription("");
    setSetupStep("");
  };

  const endInterview = async () => {
    if (!interviewId.trim() || requestLockRef.current) return;
    requestLockRef.current = true;
    busyRef.current = true;
    setBusy(true);
    stopListening("Ending interview…");
    cancelSpeech();
    try {
      const response = await fetch(`${API}/api/interviews/${interviewId}/end`, { method: "POST" });
      if (!response.ok) throw new Error("Could not end the interview.");
      setStatus("completed");
      setQuestion(null);
      await loadReport();
      stopListening();
      window.speechSynthesis?.cancel();
      setVoiceStatus("Interview ended");
    } catch (err) {
      setError(err.message);
    } finally {
      requestLockRef.current = false;
      busyRef.current = false;
      setBusy(false);
    }
  };

  useEffect(() => () => {
    shouldListenRef.current = false;
    recognitionGenerationRef.current += 1;
    if (recognitionRetryTimerRef.current) window.clearTimeout(recognitionRetryTimerRef.current);
    try { recognitionRef.current?.abort(); } catch {}
    cancelSpeech();
  }, []);

  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand"><div className="brand-mark">A</div><div><strong>Adaptive</strong><span>AI INTERVIEWER</span></div></div>
        <div className="live-pill"><span className={status === "in_progress" ? "dot active" : "dot"} />{status === "in_progress" ? "INTERVIEW LIVE" : "READY"}</div>
      </header>

      <section className="hero">
        <div className="eyebrow">TECHNICAL INTERVIEW PLATFORM</div>
        <h1>Think clearly.<br /><em>Speak confidently.</em></h1>
        <p>A structured technical interview that adapts to your skills, projects and answers.</p>
      </section>

      {!question && status !== "completed" && (
        <section className="setup panel">
          <div className="setup-intro">
            <span className="eyebrow">LET'S GET YOU READY</span>
            <h2>Set up your interview</h2>
            <p>Share the role, job description and resume. We'll build a tailored interview automatically.</p>
          </div>
          <label htmlFor="role">TARGET ROLE</label>
          <input id="role" value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Software Engineer" disabled={busy}/>
          <label htmlFor="jobDescription">JOB DESCRIPTION</label>
          <textarea id="jobDescription" className="setup-textarea" value={jobDescription} onChange={(e) => setJobDescription(e.target.value)} placeholder="Paste the job description here. Include required skills such as Python, SQL, React, DSA, etc." rows={5} disabled={busy}/>
          <label htmlFor="resumeFile">YOUR RESUME (PDF OR DOCX)</label>
          <input id="resumeFile" className="file-input" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => setResumeFile(e.target.files?.[0] || null)} disabled={busy}/>
          {resumeFile && <div className="selected-file"><span>{resumeFile.name}</span><small>{(resumeFile.size / 1024).toFixed(0)} KB</small></div>}
          <button className="primary setup-submit" disabled={busy} onClick={startInterview}>{busy ? (setupStep || "Preparing…") : "Create & start interview"} <span>→</span></button>
          <small className="setup-note">We'll create the session, process your resume, generate a question plan and start the interview. No Swagger steps or manual session ID required.</small>
        </section>
      )}

      {question && status === "in_progress" && (
        <section className={busy ? "interview-grid is-transitioning" : "interview-grid"} aria-busy={busy}>
          <div className="panel question-panel">
            <div className="panel-heading"><span className="eyebrow">CURRENT QUESTION</span><span className="sequence">QUESTION {question.sequence_number}</span></div>
            <h2>{question.question_text}</h2>
            <div className="question-meta"><span>{question.domain}</span><span>{question.question_type}</span></div>
            {question.rationale && <p className="question-rationale"><b>Competency focus:</b> {question.rationale}</p>}
            <button className="mode" disabled={busy || clarifying} onClick={explainQuestion}>{clarifying ? "Explaining…" : "Explain question"}</button>
            {questionExplanation && <div className="question-explanation"><b>In simpler words</b><p>{questionExplanation}</p></div>}
            <div className="voice-center">
              <button className={listening ? "orb listening" : "orb"} onClick={() => listening ? stopListening() : startListening()} aria-label={listening ? "Stop microphone" : "Start microphone"}>
                <div className="orb-core">{listening ? <MicOff size={27} /> : <Mic size={27} />}</div>
              </button>
              <strong>{mode === "voice" ? voiceStatus : "Text answer mode"}</strong>
              <span>{mode === "voice" ? "Click the microphone, then speak. Review your transcript before submitting." : "Type your answer in the box."}</span>
            </div>
            <div className="mode-row">
              <button className={mode === "voice" ? "mode active" : "mode"} onClick={() => { setMode("voice"); if (!listening) startListening(); }}><Radio size={16}/> Voice</button>
              <button className={mode === "text" ? "mode active" : "mode"} onClick={() => { setMode("text"); stopListening(); }}><Keyboard size={16}/> Text</button>
              <button className="mode interrupt" onClick={() => { window.speechSynthesis?.cancel(); setVoiceStatus(listening ? "Listening — speak your answer" : "Speech stopped"); }}><Volume2 size={16}/> Stop audio</button>
            </div>
          </div>
          <div className="panel answer-panel">
            <div className="panel-heading"><span className="eyebrow">YOUR ANSWER</span><span className="sequence">LIVE TRANSCRIPT</span></div>
            <div className="transcript">
              {transcript.length === 0 ? <div className="empty">Your conversation will appear here.</div> : transcript.map((item) => <div className="line" key={item.id}><b>{item.speaker}</b><p>{item.text}</p></div>)}
            </div>
            <textarea value={answer} onChange={(e) => setAnswer(e.target.value)} onPaste={blockClipboard} onCopy={blockClipboard} onCut={blockClipboard} onContextMenu={blockClipboard} onKeyDown={blockClipboardKeys} onDrop={blockClipboard} placeholder={busy ? "Evaluating your answer…" : "Your spoken answer appears here. You can also type or edit it…"} rows={5} disabled={busy} autoComplete="off" />
            <div className="answer-actions">
              <span>{answer.length} / 8000</span>
              <div className="answer-buttons">
                <button className="mode" disabled={busy} onClick={skipQuestion}><SkipForward size={16}/> Skip question</button>
                <button className="primary" disabled={busy || !answer.trim()} onClick={submitAnswer}>{busy ? "Evaluating…" : "Submit answer"} <span>→</span></button>
              </div>
            </div>
            <button className="end-button" disabled={busy} onClick={endInterview}><PhoneOff size={15}/> End interview</button>
          </div>
        </section>
      )}

      {status === "completed" && (
        <section className="panel completed report-panel">
          <div className="check">✓</div>
          <h2>Interview completed</h2>
          <p>Your responses have been submitted and evaluated.</p>
          {report ? (
            <>
              <div className="report-toolbar"><div><b>{report.role || role}</b><small>{report.created_at ? new Date(report.created_at).toLocaleString() : "Interview assessment"}{report.resume_filename ? ` · ${report.resume_filename}` : ""}</small></div><button className="primary download-report-button" onClick={downloadReport}>Download report (PDF) ↓</button></div>
              {report.candidate_summary && <p className="candidate-summary">{report.candidate_summary}</p>}
              <div className="overall-score"><strong>{Number(report.overall_score || 0).toFixed(2)} / 5</strong><span>OVERALL SCORE · {report.answered_primary_questions || 0} ANSWERED OF {report.planned_primary_questions || 0} PLANNED</span><small>Answered-question average: {(report.answered_average_score ?? 0).toFixed(2)} / 5 · Skipped: {report.skipped_primary_questions || 0} · Coverage: {report.coverage_percent ?? 0}%</small></div>
              <div className="report-stats"><span>Answered <b>{report.answered_primary_questions || 0}/{report.planned_primary_questions || 0}</b></span><span>Skipped <b>{report.skipped_primary_questions || 0}</b></span><span>Unasked <b>{report.unasked_primary_questions || 0}</b></span><span>Coverage <b>{report.coverage_percent ?? 0}%</b></span></div>
              {!report.assessment_reliable && <p className="evaluation-feedback">Insufficient interview coverage for a reliable assessment. Answer more questions to receive a meaningful overall evaluation.</p>}
              {report.domain_performance?.length > 0 && (
                <section className="report-section">
                  <h3>Domain-wise performance</h3>
                  <div className="domain-performance-grid">
                    {report.domain_performance.map((item) => (
                      <article className="domain-performance-card" key={item.domain}>
                        <span>{item.domain.replaceAll("_", " ")}</span>
                        <strong>{Number(item.average_score).toFixed(1)}<small>/5</small></strong>
                        <div className="domain-score-track"><i style={{ width: `${Math.max(0, Math.min(100, Number(item.average_score) * 20))}%` }} /></div>
                        <small>{item.evaluated_questions} evaluated answer(s)</small>
                      </article>
                    ))}
                  </div>
                </section>
              )}
              <section className="report-section">
                <h3>Improvement roadmap</h3>
                {report.improvement_roadmap?.length ? (
                  <div className="roadmap-list">
                    {report.improvement_roadmap.map((item, index) => (
                      <article className="roadmap-item" key={`${item.domain}-${index}`}>
                        <div className="roadmap-heading"><b>{item.domain.replaceAll("_", " ")}</b><span>{item.priority} priority</span></div>
                        <p>{item.suggestion}</p>
                        {item.focus_topics?.length > 0 && <small>Focus topics: {item.focus_topics.join(", ")}</small>}
                        <small>Interview score: {Number(item.current_score).toFixed(1)}/5</small>
                      </article>
                    ))}
                  </div>
                ) : <p className="muted-note">No clearly weak assessed domain was identified. Keep practising and review the question-level feedback below.</p>}
              </section>
              <section className="report-section history-section">
                <div className="history-heading"><h3><History size={16}/> Previous interviews</h3><button className="mode" onClick={loadInterviewHistory} disabled={historyLoading}>{historyLoading ? "Loading…" : "Refresh history"}</button></div>
                {interviewHistory.length ? interviewHistory.map((item) => (
                  <button className={`history-row ${item.interview_id === report.interview_id ? "selected" : ""}`} key={item.interview_id} onClick={() => openHistoricalReport(item.interview_id)}>
                    <span><b>{item.role}</b><small>{item.created_at ? new Date(item.created_at).toLocaleString() : "Date unavailable"} · {item.answered_primary_questions}/{item.planned_primary_questions} answered</small></span>
                    <strong>{Number(item.overall_score).toFixed(2)}/5</strong>
                  </button>
                )) : <p className="muted-note">{historyLoading ? "Loading previous interviews…" : "No previous completed interviews found. Refresh history to check again."}</p>}
              </section>
              {report.evaluations.map((item) => (
                <article className="evaluation-card" key={item.sequence_number}>
                  <div className="evaluation-heading"><b>Question {item.sequence_number}</b><strong>{Number(item.average_score).toFixed(2)} / 5</strong></div>
                  <p>{item.question}</p>
                  <details className="answer-evidence"><summary>Candidate answer and scoring evidence</summary><p className="candidate-answer">{item.answer || "No answer recorded."}</p>{item.evidence?.length > 0 ? <ul>{item.evidence.map((entry, index) => <li key={index}><q>{entry.quote}</q><small>{entry.supports}</small></li>)}</ul> : <small>No exact supporting quote was retained for this evaluation.</small>}</details>
                  <div className="score-grid">
                    {Object.entries(item.scores || {}).map(([name, value]) => <span key={name}>{name.replaceAll("_", " ")} <b>{value}/5</b></span>)}
                  </div>
                  <p className="evaluation-feedback">{item.feedback}</p>
                  {item.demonstrated_concepts?.length > 0 && <small>Demonstrated: {item.demonstrated_concepts.join(", ")}</small>}
                  {item.unclear_concepts?.length > 0 && <small>Needs work: {item.unclear_concepts.join(", ")}</small>}
                </article>
              ))}
            </>
          ) : <p>Loading your evaluation report…</p>}
          <p className="report-disclaimer">This report is an AI-generated interview aid, not a standalone hiring decision.</p>
          <div className="report-actions"><button className="mode" onClick={downloadReport} disabled={!report}>Download / Save as PDF</button><button className="mode" onClick={shareReport} disabled={!report}><Share2 size={15}/> Share summary</button><button className="primary new-interview-button" onClick={resetForNewInterview}>Start another interview <span>→</span></button></div>
          {shareMessage && <p className="share-message" role="status">{shareMessage}</p>}
        </section>
      )}
      {error && <div className="error"><AlertCircle size={17}/>{error}<button onClick={() => setError("")}>Dismiss</button></div>}
      <footer><span>ADAPTIVE AI INTERVIEWER</span><span>Browser speech · Gemini · FastAPI · LangGraph</span></footer>
    </main>
  );
}
