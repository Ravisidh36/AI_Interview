import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneOff, Volume2, Keyboard, Radio, AlertCircle, SkipForward } from "lucide-react";

const API = import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000";
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

function makeRequestId() {
  return crypto.randomUUID();
}

export default function App() {
  const [interviewId, setInterviewId] = useState("");
  const [question, setQuestion] = useState(null);
  const [answer, setAnswer] = useState("");
  const [transcript, setTranscript] = useState([]);
  const [status, setStatus] = useState("idle");
  const [voiceStatus, setVoiceStatus] = useState("Voice ready — click Voice to speak");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState("voice");
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef(null);
  const shouldListenRef = useRef(false);
  const answerRef = useRef("");
  const recognitionBaseRef = useRef("");
  const modeRef = useRef("voice");
  const busyRef = useRef(false);

  useEffect(() => { answerRef.current = answer; }, [answer]);
  useEffect(() => { modeRef.current = mode; }, [mode]);
  useEffect(() => { busyRef.current = busy; }, [busy]);

  const pushTranscript = (speaker, text) =>
    setTranscript((items) => [...items, { speaker, text, id: crypto.randomUUID() }]);

  const speakQuestion = (text) => {
    if (!("speechSynthesis" in window)) {
      setVoiceStatus("Speech playback is not supported — use Text mode");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.95;
    utterance.onstart = () => setVoiceStatus("Interviewer is speaking…");
    utterance.onend = () => {
      if (modeRef.current === "voice" && status === "in_progress") {
        window.setTimeout(() => {
          if (modeRef.current === "voice" && !busyRef.current) startListening();
        }, 300);
      }
    };
    utterance.onerror = () => setVoiceStatus("Speech playback unavailable");
    window.speechSynthesis.speak(utterance);
  };

  const stopListening = () => {
    shouldListenRef.current = false;
    setListening(false);
    try { recognitionRef.current?.stop(); } catch {}
    recognitionRef.current = null;
    setVoiceStatus("Microphone stopped");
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
    recognition.lang = "en-IN";
    recognition.continuous = true;
    recognition.interimResults = true;
    shouldListenRef.current = true;
    recognitionBaseRef.current = answerRef.current;
    recognitionRef.current = recognition;

    recognition.onstart = () => {
      setListening(true);
      setVoiceStatus("Listening — speak your answer");
    };
    recognition.onresult = (event) => {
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
      setAnswer(visible);
      answerRef.current = stable;
      if (newlyFinal.trim()) pushTranscript("You", newlyFinal.trim());
      if (interimText.trim()) setVoiceStatus(`Hearing: ${interimText.trim()}`);
      else setVoiceStatus("Listening — speak your answer");
    };
    recognition.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        shouldListenRef.current = false;
        setListening(false);
        setVoiceStatus("Microphone permission denied");
        setError("Allow microphone access for this site in your browser settings, then click Voice again.");
      } else if (event.error !== "no-speech" && event.error !== "aborted") {
        setError(`Speech recognition error: ${event.error}`);
      }
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      recognitionBaseRef.current = answerRef.current;
      if (shouldListenRef.current && modeRef.current === "voice" && !busyRef.current) {
        window.setTimeout(() => {
          if (!shouldListenRef.current || recognitionRef.current) return;
          try { startListening(); } catch {}
        }, 350);
      } else {
        setListening(false);
      }
    };
    try { recognition.start(); }
    catch (err) {
      recognitionRef.current = null;
      shouldListenRef.current = false;
      setListening(false);
      setError(err.message || "Could not start speech recognition.");
    }
  };

  const startInterview = async () => {
    if (!interviewId.trim()) return setError("Enter your interview ID first.");
    setError("");
    setBusy(true);
    try {
      const response = await fetch(`${API}/api/interviews/${interviewId.trim()}/start`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Could not start interview.");
      setQuestion(data.question);
      setStatus(data.status);
      if (data.question) {
        pushTranscript("Interviewer", data.question.question_text);
        speakQuestion(data.question.question_text);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submitAnswer = async () => {
    if (!answer.trim() || busy) return;
    setBusy(true);
    setError("");
    const submitted = answer.trim();
    stopListening();
    window.speechSynthesis?.cancel();
    setAnswer("");
    answerRef.current = "";
    recognitionBaseRef.current = "";
    try {
      const response = await fetch(`${API}/api/interviews/${interviewId}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answer_text: submitted, request_id: makeRequestId(), source: mode === "voice" ? "voice" : "text" }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Answer submission failed.");
      setQuestion(data.question);
      setStatus(data.status);
      if (data.question) {
        pushTranscript("Interviewer", data.question.question_text);
        if (mode === "voice") speakQuestion(data.question.question_text);
      } else {
        setVoiceStatus("Interview completed");
        window.speechSynthesis?.cancel();
      }
    } catch (err) {
      setAnswer(submitted);
      answerRef.current = submitted;
      setError(err.message);
    } finally {
      setBusy(false);
      if (mode === "voice" && status !== "completed") {
        // The candidate can resume recognition with the Voice control after hearing the next question.
      }
    }
  };

  const skipQuestion = async () => {
    if (!interviewId.trim() || busy) return;
    setBusy(true);
    setError("");
    stopListening();
    window.speechSynthesis?.cancel();
    setAnswer("");
    answerRef.current = "";
    recognitionBaseRef.current = "";
    try {
      const response = await fetch(`${API}/api/interviews/${interviewId}/skip`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Could not skip question.");
      setQuestion(data.question);
      setStatus(data.status);
      if (data.question) {
        pushTranscript("Interviewer", data.question.question_text);
        if (modeRef.current === "voice") speakQuestion(data.question.question_text);
      } else {
        setVoiceStatus("Interview completed");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const endInterview = async () => {
    if (!interviewId.trim()) return;
    setBusy(true);
    try {
      await fetch(`${API}/api/interviews/${interviewId}/end`, { method: "POST" });
      setStatus("completed");
      setQuestion(null);
      stopListening();
      window.speechSynthesis?.cancel();
      setVoiceStatus("Interview ended");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => () => {
    shouldListenRef.current = false;
    try { recognitionRef.current?.abort(); } catch {}
    window.speechSynthesis?.cancel();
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
          <label htmlFor="interviewId">INTERVIEW SESSION ID</label>
          <input id="interviewId" value={interviewId} onChange={(e) => setInterviewId(e.target.value)} placeholder="Paste your interview ID" />
          <button className="primary" disabled={busy} onClick={startInterview}>{busy ? "Starting…" : "Start interview"} <span>→</span></button>
          <small>First create an interview, upload your resume and generate its plan using the existing API.</small>
        </section>
      )}

      {question && status === "in_progress" && (
        <section className="interview-grid">
          <div className="panel question-panel">
            <div className="panel-heading"><span className="eyebrow">CURRENT QUESTION</span><span className="sequence">QUESTION {question.sequence_number}</span></div>
            <h2>{question.question_text}</h2>
            <div className="question-meta"><span>{question.domain}</span><span>{question.question_type}</span></div>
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
            <textarea value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Your spoken answer appears here. You can also type or edit it…" rows={5} />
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

      {status === "completed" && <section className="panel completed"><div className="check">✓</div><h2>Interview completed</h2><p>Your responses have been submitted and evaluated.</p></section>}
      {error && <div className="error"><AlertCircle size={17}/>{error}<button onClick={() => setError("")}>Dismiss</button></div>}
      <footer><span>ADAPTIVE AI INTERVIEWER</span><span>Browser speech · Gemini · FastAPI · LangGraph</span></footer>
    </main>
  );
}
