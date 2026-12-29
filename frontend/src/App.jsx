import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneOff, Volume2, Keyboard, Radio, AlertCircle } from "lucide-react";

const API = import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000";

function makeRequestId() {
  return crypto.randomUUID();
}

function pcm16ToFloat32(buffer) {
  const input = new Int16Array(buffer);
  const output = new Float32Array(input.length);
  for (let i = 0; i < input.length; i++) output[i] = input[i] / 32768;
  return output;
}

function resampleFloat32(input, fromRate, toRate) {
  if (fromRate === toRate) return input;
  const ratio = fromRate / toRate;
  const outputLength = Math.max(1, Math.round(input.length / ratio));
  const output = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const position = i * ratio;
    const left = Math.floor(position);
    const right = Math.min(left + 1, input.length - 1);
    const fraction = position - left;
    output[i] = input[left] * (1 - fraction) + input[right] * fraction;
  }
  return output;
}

function floatToPcm16(float32) {
  const output = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const sample = Math.max(-1, Math.min(1, float32[i]));
    output[i] = sample < 0 ? sample * 32768 : sample * 32767;
  }
  return output.buffer;
}

export default function App() {
  const [interviewId, setInterviewId] = useState("");
  const [question, setQuestion] = useState(null);
  const [answer, setAnswer] = useState("");
  const [transcript, setTranscript] = useState([]);
  const [status, setStatus] = useState("idle");
  const [voiceStatus, setVoiceStatus] = useState("Disconnected");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState("voice");
  const wsRef = useRef(null);
  const micRef = useRef(null);
  const audioContextRef = useRef(null);
  const processorRef = useRef(null);
  const sourceRef = useRef(null);
  const playbackContextRef = useRef(null);
  const playbackQueueRef = useRef([]);
  const playingRef = useRef(false);
  const currentPlayRef = useRef(null);

  const pushTranscript = (speaker, text) =>
    setTranscript((items) => [...items, { speaker, text, id: crypto.randomUUID() }]);

  const speakQuestion = (text) => {
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "speak", text }));
    }
  };

  const playNext = async () => {
    const ctx = playbackContextRef.current;
    if (!ctx || playingRef.current || playbackQueueRef.current.length === 0) return;
    playingRef.current = true;
    const bytes = playbackQueueRef.current.shift();
    const samples = pcm16ToFloat32(bytes);
    const audioBuffer = ctx.createBuffer(1, samples.length, 24000);
    audioBuffer.copyToChannel(samples, 0);
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);
    currentPlayRef.current = source;
    source.onended = () => {
      playingRef.current = false;
      currentPlayRef.current = null;
      playNext();
    };
    source.start();
  };

  const stopPlayback = () => {
    playbackQueueRef.current = [];
    if (currentPlayRef.current) {
      try { currentPlayRef.current.stop(); } catch {}
      currentPlayRef.current = null;
    }
    playingRef.current = false;
  };

  const stopMic = () => {
    if (processorRef.current) processorRef.current.disconnect();
    if (sourceRef.current) sourceRef.current.disconnect();
    if (micRef.current) micRef.current.getTracks().forEach((track) => track.stop());
    processorRef.current = null;
    sourceRef.current = null;
    micRef.current = null;
    if (audioContextRef.current) audioContextRef.current.close().catch(() => {});
    audioContextRef.current = null;
  };

  const startMic = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Microphone access requires localhost or HTTPS.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      micRef.current = stream;
      const context = new AudioContext({ sampleRate: 16000 });
      audioContextRef.current = context;
      const source = context.createMediaStreamSource(stream);
      const processor = context.createScriptProcessor(4096, 1, 1);
      sourceRef.current = source;
      processorRef.current = processor;
      processor.onaudioprocess = (event) => {
        const ws = wsRef.current;
        if (ws?.readyState !== WebSocket.OPEN) return;
        const samples16k = resampleFloat32(
          event.inputBuffer.getChannelData(0),
          context.sampleRate,
          16000
        );
        const pcm = floatToPcm16(samples16k);
        ws.send(pcm);
      };
      source.connect(processor);
      processor.connect(context.destination);
      setVoiceStatus("Microphone active");
    } catch (err) {
      setError(err.message || "Could not access microphone.");
    }
  };

  const connectVoice = async (id, initialQuestion) => {
    const scheme = window.location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${scheme}://${window.location.hostname}:8000/api/voice/${id}`);
    ws.binaryType = "arraybuffer";
    wsRef.current = ws;
    ws.onopen = () => setVoiceStatus("Connecting to Gemini Live…");
    ws.onmessage = async (event) => {
      if (typeof event.data !== "string") {
        playbackQueueRef.current.push(event.data);
        playNext();
        return;
      }
      const message = JSON.parse(event.data);
      if (message.type === "ready") {
        setVoiceStatus("Gemini Live connected");
        playbackContextRef.current = new AudioContext({ sampleRate: 24000 });
        await startMic();
        if (initialQuestion?.question_text) speakQuestion(initialQuestion.question_text);
      } else if (message.type === "transcript" && message.final && message.text?.trim()) {
        const spoken = message.text.trim();
        setAnswer((current) => current ? `${current} ${spoken}` : spoken);
        pushTranscript("You", spoken);
      } else if (message.type === "interrupted") {
        stopPlayback();
      } else if (message.type === "error") {
        setError(message.message || "Voice connection failed.");
        setVoiceStatus("Voice unavailable — text mode is available");
        stopMic();
        setMode("text");
      }
    };
    ws.onerror = () => {
      setError("Voice connection failed. You can continue in text mode.");
      setMode("text");
    };
    ws.onclose = () => {
      setVoiceStatus("Disconnected");
      stopMic();
    };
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
        await connectVoice(interviewId.trim(), data.question);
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
    setAnswer("");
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
        wsRef.current?.close();
      }
    } catch (err) {
      setAnswer(submitted);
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
      wsRef.current?.send(JSON.stringify({ type: "stop" }));
      wsRef.current?.close();
      stopMic();
      stopPlayback();
      setVoiceStatus("Interview ended");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => () => {
    stopMic();
    stopPlayback();
    wsRef.current?.close();
    if (playbackContextRef.current) playbackContextRef.current.close().catch(() => {});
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
              <div className={mode === "voice" ? "orb listening" : "orb"}><div className="orb-core"><Mic size={27} /></div></div>
              <strong>{mode === "voice" ? voiceStatus : "Text answer mode"}</strong>
              <span>{mode === "voice" ? "Speak naturally. Your answer will appear below." : "Type your answer in the box."}</span>
            </div>
            <div className="mode-row">
              <button className={mode === "voice" ? "mode active" : "mode"} onClick={async () => { setMode("voice"); if (!micRef.current && wsRef.current?.readyState === WebSocket.OPEN) await startMic(); }}><Radio size={16}/> Voice</button>
              <button className={mode === "text" ? "mode active" : "mode"} onClick={() => { setMode("text"); stopMic(); }}><Keyboard size={16}/> Text</button>
              <button className="mode interrupt" onClick={() => { stopPlayback(); wsRef.current?.send(JSON.stringify({ type: "interrupt" })); }}><Volume2 size={16}/> Interrupt audio</button>
            </div>
          </div>
          <div className="panel answer-panel">
            <div className="panel-heading"><span className="eyebrow">YOUR ANSWER</span><span className="sequence">LIVE TRANSCRIPT</span></div>
            <div className="transcript">
              {transcript.length === 0 ? <div className="empty">Your conversation will appear here.</div> : transcript.map((item) => <div className="line" key={item.id}><b>{item.speaker}</b><p>{item.text}</p></div>)}
            </div>
            <textarea value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Your spoken answer appears here. You can also type or edit it…" rows={5} />
            <div className="answer-actions"><span>{answer.length} / 8000</span><button className="primary" disabled={busy || !answer.trim()} onClick={submitAnswer}>{busy ? "Evaluating…" : "Submit answer"} <span>→</span></button></div>
            <button className="end-button" disabled={busy} onClick={endInterview}><PhoneOff size={15}/> End interview</button>
          </div>
        </section>
      )}

      {status === "completed" && <section className="panel completed"><div className="check">✓</div><h2>Interview completed</h2><p>Your responses have been submitted and evaluated.</p></section>}
      {error && <div className="error"><AlertCircle size={17}/>{error}<button onClick={() => setError("")}>Dismiss</button></div>}
      <footer><span>ADAPTIVE AI INTERVIEWER</span><span>Powered by Gemini Live · FastAPI · LangGraph</span></footer>
    </main>
  );
}
