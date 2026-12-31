import { useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Check,
  CheckCircle2,
  FileText,
  Keyboard,
  Mic,
  Play,
  Upload,
  User,
  X,
} from "lucide-react";
import { Badge, Button, InlineError, ProgressBar, Spinner } from "../components/ui";
import * as api from "../lib/api";
import { deriveCandidateName, domainLabel } from "../lib/format";

const STEPS = [
  { id: 1, label: "Resume" },
  { id: 2, label: "Job description" },
  { id: 3, label: "Review" },
  { id: 4, label: "Settings" },
  { id: 5, label: "Start" },
];

const MAX_RESUME_BYTES = 5 * 1024 * 1024;

function validateResumeFile(file) {
  if (!file) return "Choose a resume file.";
  if (!/\.(pdf|docx)$/i.test(file.name)) return "Only PDF and DOCX resumes are supported.";
  if (file.size === 0) return "This file is empty. Choose a different resume.";
  if (file.size > MAX_RESUME_BYTES) return "This file is larger than 5 MB. Choose a smaller resume.";
  return "";
}

function formatFileSize(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatExperienceEntry(entry) {
  if (entry === null || entry === undefined) return "";
  if (typeof entry === "string") return entry;
  if (typeof entry !== "object") return String(entry);
  const primary = [entry.title || entry.role || entry.position, entry.company || entry.organization, entry.duration || entry.dates || entry.period]
    .filter(Boolean)
    .join(" · ");
  if (primary) return primary;
  return Object.values(entry).filter((value) => typeof value === "string" && value.trim()).slice(0, 3).join(" · ");
}

function projectParts(project) {
  if (typeof project === "string") {
    const [first, ...rest] = project.split("\n").map((line) => line.trim()).filter(Boolean);
    return { title: first || "Project", details: rest.join("\n") };
  }
  if (project && typeof project === "object") {
    const title = project.name || project.title || project.project_name || "Project";
    const details = [project.description, project.details, project.summary].filter(Boolean).join("\n");
    return { title: String(title), details: String(details) };
  }
  return { title: String(project || "Project"), details: "" };
}

export default function SetupFlow({ engine, navigate, settings, notify }) {
  const [step, setStep] = useState(1);
  const [resumeFile, setResumeFile] = useState(null);
  const [fileError, setFileError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [role, setRole] = useState("");
  const [jd, setJd] = useState("");
  const [jdFileName, setJdFileName] = useState("");
  const [roleError, setRoleError] = useState("");
  const [jdError, setJdError] = useState("");
  const [draft, setDraft] = useState(null);
  const [signature, setSignature] = useState("");
  const [preparing, setPreparing] = useState(false);
  const [prepStage, setPrepStage] = useState({ label: "", progress: 0 });
  const [prepError, setPrepError] = useState("");
  const [modeChoice, setModeChoice] = useState(settings?.preferText ? "text" : "voice");
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");

  const resumeInputRef = useRef(null);
  const jdInputRef = useRef(null);

  const hasActiveInterview = engine.status === "in_progress" && Boolean(engine.question);

  const goTo = (nextStep) => {
    setStep(nextStep);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const pickResume = (file) => {
    if (!file) return;
    const message = validateResumeFile(file);
    if (message) {
      setFileError(message);
      setResumeFile(null);
      notify(message, "error");
      return;
    }
    setFileError("");
    setResumeFile(file);
  };

  const removeResume = () => {
    setResumeFile(null);
    setFileError("");
    if (resumeInputRef.current) resumeInputRef.current.value = "";
  };

  const handleJdFile = async (file) => {
    if (!file) return;
    const isText = file.type.startsWith("text/") || /\.(txt|md|markdown)$/i.test(file.name);
    if (!isText) {
      notify("Upload a plain text (.txt) or Markdown (.md) job description, or paste it instead.", "error");
      return;
    }
    try {
      const text = await file.text();
      if (!text.trim()) {
        notify("That file is empty.", "error");
        return;
      }
      setJd(text.slice(0, 20000));
      setJdFileName(file.name);
      setJdError("");
      notify(`Loaded job description from ${file.name}.`, "success");
    } catch {
      notify("Could not read that file. Paste the job description instead.", "error");
    }
  };

  const validateStepTwo = () => {
    let ok = true;
    if (role.trim().length < 2) {
      setRoleError("Enter the role you are interviewing for (at least 2 characters).");
      ok = false;
    }
    if (jd.trim().length < 10) {
      setJdError("Add a job description with at least 10 characters. Paste it or upload a .txt file.");
      ok = false;
    }
    return ok;
  };

  const prepareDraft = async () => {
    if (preparing) return;
    setPrepError("");
    if (!validateStepTwo()) return;
    if (!resumeFile) {
      setFileError("Upload your resume before you continue.");
      goTo(1);
      return;
    }
    const nextSignature = `${role.trim()}::${jd.trim()}::${resumeFile.name}:${resumeFile.size}:${resumeFile.lastModified}`;
    if (draft && signature === nextSignature) {
      goTo(3);
      return;
    }
    setPreparing(true);
    setPrepStage({ label: "Creating your interview session…", progress: 8 });
    try {
      const created = await api.createInterview(role.trim(), jd.trim());
      const id = created.id;
      if (!id) throw new Error("The server created a session but did not return an interview ID.");
      setPrepStage({ label: "Uploading your resume…", progress: 15 });
      await api.uploadResume(id, resumeFile, (percent) => {
        setPrepStage({
          label: percent >= 100 ? "Reading your resume…" : "Uploading your resume…",
          progress: Math.min(50, 15 + Math.round(percent * 0.35)),
        });
      });
      setPrepStage({ label: "Extracting your skills, projects and experience…", progress: 58 });
      const profile = await api.getProfile(id);
      setPrepStage({ label: "Analyzing the job description and building your question plan…", progress: 74 });
      const plan = await api.generatePlan(id);
      setPrepStage({ label: "Your interview plan is ready.", progress: 100 });
      setDraft({ id, profile, plan, filename: resumeFile.name });
      setSignature(nextSignature);
      notify("Interview plan ready. Review the details.", "success");
      goTo(3);
    } catch (err) {
      const message = err.message || "Could not prepare your interview.";
      setPrepError(message);
      notify(message, "error");
    } finally {
      setPreparing(false);
    }
  };

  const handleStart = async () => {
    if (!draft || starting) return;
    setStartError("");
    setStarting(true);
    const profile = draft.profile || {};
    const plan = draft.plan || {};
    const terms = [
      ...(profile.technologies || []),
      ...(profile.skills || []),
      ...(profile.projects || []),
    ];
    const planned = Number(plan.primary_questions_planned) || (plan.planned_questions || []).length || null;
    const result = await engine.startSession({
      id: draft.id,
      terms,
      planned,
      roleName: role.trim(),
      initialMode: modeChoice,
    });
    setStarting(false);
    if (result.ok) {
      if (result.data?.question) navigate("/interview");
      else navigate(`/report/${draft.id}`);
    } else {
      setStartError(result.error || "Could not start the interview.");
    }
  };

  const beginStart = () => {
    setStartError("");
    goTo(5);
    handleStart();
  };

  const profile = draft?.profile || {};
  const plan = draft?.plan || {};
  const plannedQuestions = plan.planned_questions || [];
  const requiredDomains = plan.required_domains || [];
  const candidateTopics = plan.candidate_topics || [];
  const candidateMatch = plan.candidate_match || {};
  const skills = profile.skills || [];
  const technologies = profile.technologies || [];
  const projects = profile.projects || [];
  const experience = profile.experience || [];
  const achievements = profile.achievements || [];
  const warnings = profile.warnings || [];
  const candidateName = draft ? deriveCandidateName({ resume_filename: draft.filename }) : "Candidate";
  const plannedTotal = Number(plan.primary_questions_planned) || plannedQuestions.length;
  const assessGroups = (() => {
    const groups = new Map();
    plannedQuestions.forEach((item) => {
      const key = item.domain || "general";
      if (!groups.has(key)) groups.set(key, { domain: key, label: domainLabel(key), topics: [] });
      const group = groups.get(key);
      const topic = String(item.topic || "").trim();
      if (topic && !group.topics.includes(topic)) group.topics.push(topic);
    });
    return [...groups.values()].slice(0, 5);
  })();
  const hasSkillMatch = [
    "matched_skills",
    "missing_skills",
    "preferred_matched",
    "preferred_missing",
  ].some((key) => (candidateMatch[key]?.length || 0) > 0);

  return (
    <div className="page setup-page">
      <div className="page-head">
        <div>
          <p className="eyebrow">New interview</p>
          <h1>Set up your interview</h1>
          <p className="page-sub">A few quick steps. Most of the setup is automatic.</p>
        </div>
      </div>

      {hasActiveInterview && (
        <div className="notice notice-accent">
          <span className="active-session-dot" aria-hidden="true" />
          <div className="notice-text">
            <strong>You have an interview in progress{engine.role ? ` — ${engine.role}` : ""}.</strong>
            <span>Starting a new interview will replace it on this device.</span>
          </div>
          <Button variant="secondary" size="sm" onClick={() => navigate("/interview")}>Resume interview</Button>
        </div>
      )}

      <ol className="stepper" aria-label="Setup progress">
        {STEPS.map((item) => {
          const state = item.id < step ? "done" : item.id === step ? "current" : "todo";
          return (
            <li key={item.id} className={`stepper-item is-${state}`} aria-current={item.id === step ? "step" : undefined}>
              <span className="stepper-dot">{item.id < step ? <Check size={14} aria-hidden="true" /> : item.id}</span>
              <span className="stepper-label">{item.label}</span>
            </li>
          );
        })}
      </ol>
      <div className="stepper-mobile">
        <div className="stepper-mobile-head">
          <span>Step {step} of {STEPS.length}</span>
          <strong>{STEPS[step - 1].label}</strong>
        </div>
        <ProgressBar value={(step / STEPS.length) * 100} label="Setup progress" />
      </div>

      <section className="wizard-card">
        {step === 1 && (
          <div className="wizard-step fade-in" key="step-1">
            <div className="wizard-head">
              <h2>Upload your resume</h2>
              <p>We use your resume to ask about your real skills, projects and experience. PDF or DOCX, up to 5 MB.</p>
            </div>

            <div
              className={`dropzone${dragging ? " is-dragging" : ""}${resumeFile ? " has-file" : ""}`}
              onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => { event.preventDefault(); setDragging(false); pickResume(event.dataTransfer?.files?.[0]); }}
            >
              <input
                ref={resumeInputRef}
                id="resumeFile"
                type="file"
                className="sr-only"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={(event) => { pickResume(event.target.files?.[0]); event.target.value = ""; }}
              />
              {!resumeFile ? (
                <>
                  <div className="dropzone-icon" aria-hidden="true"><FileText size={24} /></div>
                  <strong>Drop your resume here</strong>
                  <span>or choose a file from your computer</span>
                  <Button variant="secondary" icon={<Upload size={15} />} onClick={() => resumeInputRef.current?.click()}>
                    Choose file
                  </Button>
                  <small>PDF or DOCX · up to 5 MB</small>
                </>
              ) : (
                <div className="file-card">
                  <div className="file-icon" aria-hidden="true"><FileText size={20} /></div>
                  <div className="file-info">
                    <strong>{resumeFile.name}</strong>
                    <span>{formatFileSize(resumeFile.size)} · {/\.pdf$/i.test(resumeFile.name) ? "PDF" : "DOCX"} · Ready to upload</span>
                  </div>
                  <div className="file-actions">
                    <Button variant="ghost" size="sm" onClick={() => resumeInputRef.current?.click()}>Replace</Button>
                    <Button variant="ghost" size="sm" icon={<X size={14} />} onClick={removeResume}>Remove</Button>
                  </div>
                </div>
              )}
            </div>
            {fileError && <InlineError>{fileError}</InlineError>}

            <div className="wizard-footer">
              <span />
              <Button onClick={() => goTo(2)} disabled={!resumeFile} iconRight={<ArrowRight size={16} />}>
                Continue
              </Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="wizard-step fade-in" key="step-2">
            <div className="wizard-head">
              <h2>Add the job description</h2>
              <p>Paste the role and its description. We extract the skills and domains to assess.</p>
            </div>

            <div className="field">
              <label htmlFor="role">Role you are interviewing for</label>
              <input
                id="role"
                type="text"
                value={role}
                onChange={(event) => { setRole(event.target.value); if (roleError) setRoleError(""); }}
                placeholder="e.g. Cashier Manager or Backend Engineer"
                maxLength={200}
                disabled={preparing}
                aria-invalid={roleError ? "true" : undefined}
                aria-describedby={roleError ? "role-error" : undefined}
              />
              {roleError && <p className="field-error" id="role-error" role="alert"><AlertCircle size={14} aria-hidden="true" />{roleError}</p>}
            </div>

            <div className="field">
              <div className="field-label-row">
                <label htmlFor="jobDescription">Job description</label>
                <input
                  ref={jdInputRef}
                  type="file"
                  className="sr-only"
                  accept=".txt,.md,.markdown,text/plain,text/markdown"
                  onChange={(event) => { handleJdFile(event.target.files?.[0]); event.target.value = ""; }}
                />
                <Button variant="ghost" size="sm" icon={<Upload size={14} />} onClick={() => jdInputRef.current?.click()} disabled={preparing}>
                  Upload .txt or .md
                </Button>
              </div>
              {jdFileName && <p className="field-hint">Loaded from {jdFileName}</p>}
              <textarea
                id="jobDescription"
                value={jd}
                onChange={(event) => { setJd(event.target.value); if (jdError) setJdError(""); }}
                placeholder="Paste the job description here. Include the duties, tools and skills it asks for, such as billing, SQL, Excel or customer service."
                rows={9}
                maxLength={20000}
                disabled={preparing}
                aria-invalid={jdError ? "true" : undefined}
                aria-describedby={jdError ? "jd-error" : undefined}
              />
              {jdError && <p className="field-error" id="jd-error" role="alert"><AlertCircle size={14} aria-hidden="true" />{jdError}</p>}
              <p className="field-hint">At least 10 characters. More detail gives a better question plan.</p>
            </div>

            {preparing && (
              <div className="prepare-card" role="status" aria-live="polite">
                <div className="prepare-head">
                  <Spinner size={16} />
                  <span className="prepare-label">{prepStage.label}</span>
                  <strong>{prepStage.progress}%</strong>
                </div>
                <ProgressBar value={prepStage.progress} label="Preparing interview" />
                <small>Keep this tab open while we read your resume and build your plan.</small>
              </div>
            )}
            {prepError && (
              <>
                <InlineError>{prepError}</InlineError>
                <p className="field-hint">
                  Tip: include the role's duties, tools and skills in the job description so the question plan matches the role.
                </p>
              </>
            )}

            <div className="wizard-footer">
              <Button variant="secondary" icon={<ArrowLeft size={16} />} onClick={() => goTo(1)} disabled={preparing}>
                Back
              </Button>
              <Button onClick={prepareDraft} loading={preparing} iconRight={<ArrowRight size={16} />}>
                {preparing ? "Preparing…" : "Continue"}
              </Button>
            </div>
          </div>
        )}

        {step === 3 && draft && (
          <div className="wizard-step fade-in" key="step-3">
            <div className="wizard-head">
              <h2>Review what we found</h2>
              <p>Check the extracted candidate profile and interview plan. Go back to change the resume or job description.</p>
            </div>

            <div className="review-grid">
              <section className="review-column" aria-label="Candidate information">
                <div className="review-title">
                  <User size={17} aria-hidden="true" />
                  <h3>Candidate</h3>
                  <Badge tone="neutral">{draft.filename}</Badge>
                </div>
                <dl className="meta-list">
                  <div><dt>Name</dt><dd>{candidateName}</dd></div>
                  <div><dt>Role</dt><dd>{role.trim()}</dd></div>
                </dl>

                {profile.summary && (
                  <div className="review-block">
                    <h4>Summary</h4>
                    <p className="review-summary">{profile.summary}</p>
                  </div>
                )}

                <div className="review-block">
                  <h4>Skills <small>{skills.length}</small></h4>
                  {skills.length ? (
                    <div className="chips">{skills.map((skill) => <span className="chip" key={`skill-${skill}`}>{skill}</span>)}</div>
                  ) : <p className="muted">No skills were extracted from the resume.</p>}
                </div>

                {technologies.length > 0 && (
                  <div className="review-block">
                    <h4>Technologies <small>{technologies.length}</small></h4>
                    <div className="chips">{technologies.map((tech) => <span className="chip" key={`tech-${tech}`}>{tech}</span>)}</div>
                  </div>
                )}

                <div className="review-block">
                  <h4>Projects <small>{projects.length}</small></h4>
                  {projects.length ? (
                    <ul className="project-list">
                      {projects.map((project, index) => {
                        const { title, details } = projectParts(project);
                        return (
                          <li key={`project-${index}`}>
                            {details ? (
                              <details>
                                <summary>{title}</summary>
                                <p>{details}</p>
                              </details>
                            ) : (
                              <span>{title}</span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  ) : <p className="muted">No projects were extracted from the resume.</p>}
                </div>

                {experience.length > 0 && (
                  <div className="review-block">
                    <h4>Experience <small>{experience.length}</small></h4>
                    <ul className="simple-list">
                      {experience.map((entry, index) => {
                        const text = formatExperienceEntry(entry);
                        return text ? <li key={`exp-${index}`}>{text}</li> : null;
                      })}
                    </ul>
                  </div>
                )}

                {achievements.length > 0 && (
                  <div className="review-block">
                    <h4>Achievements <small>{achievements.length}</small></h4>
                    <ul className="simple-list">
                      {achievements.slice(0, 6).map((item, index) => <li key={`ach-${index}`}>{String(item)}</li>)}
                    </ul>
                  </div>
                )}

                {warnings.length > 0 && (
                  <div className="notice notice-warning">
                    <AlertCircle size={16} aria-hidden="true" />
                    <div className="notice-text">
                      <strong>Resume notes</strong>
                      <span>{warnings.slice(0, 3).join(" ")}</span>
                    </div>
                  </div>
                )}
              </section>

              <section className="review-column" aria-label="Job and interview plan">
                <div className="review-title">
                  <Briefcase size={17} aria-hidden="true" />
                  <h3>Job and interview plan</h3>
                </div>
                <dl className="meta-list">
                  <div><dt>Role</dt><dd>{role.trim()}</dd></div>
                  <div><dt>Planned questions</dt><dd>{plannedTotal} questions, plus a possible follow-up</dd></div>
                </dl>

                <div className="review-block">
                  <h4>Domains covered</h4>
                  {requiredDomains.length ? (
                    <div className="chips">
                      {requiredDomains.map((domain) => <span className="chip chip-accent" key={domain}>{domainLabel(domain)}</span>)}
                    </div>
                  ) : <p className="muted">No domains were extracted.</p>}
                </div>

                {candidateTopics.length > 0 && (
                  <div className="review-block">
                    <h4>Focus topics</h4>
                    <div className="chips">
                      {candidateTopics.map((topic, index) => <span className="chip" key={`${topic}-${index}`}>{topic}</span>)}
                    </div>
                  </div>
                )}

                <div className="review-block">
                  <h4>Job skills vs. resume</h4>
                  {hasSkillMatch ? (
                    <>
                      {candidateMatch.matched_skills?.length > 0 && (
                        <div className="match-row">
                          <span className="match-label">Found in resume</span>
                          <div className="chips">
                            {candidateMatch.matched_skills.map((skill) => <span className="chip chip-success" key={`m-${skill}`}>{skill}</span>)}
                          </div>
                        </div>
                      )}
                      {candidateMatch.missing_skills?.length > 0 && (
                        <div className="match-row">
                          <span className="match-label">Not seen in resume</span>
                          <div className="chips">
                            {candidateMatch.missing_skills.map((skill) => <span className="chip chip-warning" key={`x-${skill}`}>{skill}</span>)}
                          </div>
                        </div>
                      )}
                      {candidateMatch.preferred_matched?.length > 0 && (
                        <div className="match-row">
                          <span className="match-label">Nice-to-have, found in resume</span>
                          <div className="chips">
                            {candidateMatch.preferred_matched.map((skill) => <span className="chip chip-success" key={`pm-${skill}`}>{skill}</span>)}
                          </div>
                        </div>
                      )}
                      {candidateMatch.preferred_missing?.length > 0 && (
                        <div className="match-row">
                          <span className="match-label">Nice-to-have, not seen in resume</span>
                          <div className="chips">
                            {candidateMatch.preferred_missing.map((skill) => <span className="chip" key={`px-${skill}`}>{skill}</span>)}
                          </div>
                        </div>
                      )}
                      <p className="field-hint">Compares the skills taken from the job description with the profile read from your resume.</p>
                    </>
                  ) : (
                    <p className="muted">No job skills were found in the job description to compare.</p>
                  )}
                </div>

                {plannedQuestions.length > 0 && (
                  <div className="review-block">
                    <h4>Question plan</h4>
                    <ol className="plan-list">
                      {plannedQuestions.map((item, index) => (
                        <li key={`plan-${index}`}>
                          <span className="plan-num" aria-hidden="true">{item.sequence || index + 1}</span>
                          <div className="plan-text">
                            <strong>{item.topic || domainLabel(item.domain)}</strong>
                            <small>{domainLabel(item.domain)}{item.difficulty ? ` · ${item.difficulty}` : ""}</small>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                <div className="review-block">
                  <h4>Job description</h4>
                  <details className="jd-details">
                    <summary>View the job description you provided</summary>
                    <p>{jd.trim()}</p>
                  </details>
                </div>
              </section>
            </div>

            <div className="wizard-footer">
              <Button variant="secondary" icon={<ArrowLeft size={16} />} onClick={() => goTo(2)}>
                Back
              </Button>
              <Button onClick={() => goTo(4)} iconRight={<ArrowRight size={16} />}>
                Continue
              </Button>
            </div>
          </div>
        )}

        {step === 4 && draft && (
          <div className="wizard-step fade-in" key="step-4">
            <div className="wizard-head">
              <h2>Confirm interview settings</h2>
              <p>One last look before the interview begins.</p>
            </div>

            <div className="confirm-grid">
              <section className="preview-card" aria-label="Interview preview">
                <h3>Interview preview</h3>
                <dl className="preview-list">
                  <div><dt>Role</dt><dd>{role.trim()}</dd></div>
                  <div><dt>Candidate</dt><dd>{candidateName}</dd></div>
                  <div><dt>Resume</dt><dd>{draft.filename}</dd></div>
                  <div><dt>Domains</dt><dd>{requiredDomains.length ? requiredDomains.map(domainLabel).join(", ") : "General"}</dd></div>
                  <div><dt>Questions</dt><dd>{plannedTotal} planned, plus a possible follow-up</dd></div>
                  <div><dt>Time</dt><dd>Up to 15 minutes</dd></div>
                </dl>
              </section>

              <section className="assess-card" aria-label="What the interview assesses">
                <h3>What the interview assesses</h3>
                <ul className="assess-list">
                  {assessGroups.length > 0 ? assessGroups.map((group) => (
                    <li key={`assess-${group.domain}`}>
                      <strong>{group.label}</strong>
                      <span>{group.topics.slice(0, 3).join(", ")}</span>
                    </li>
                  )) : (
                    <li><strong>Role-specific skills</strong><span>Topics taken from the job description.</span></li>
                  )}
                </ul>
                <p className="muted">Questions adapt to your answers. One follow-up may be asked when it adds useful signal.</p>
              </section>
            </div>

            <div className="mode-choice">
              <h3>How do you want to answer?</h3>
              <div className="segmented" role="group" aria-label="Answer mode">
                <button type="button" className={modeChoice === "voice" ? "is-active" : ""} aria-pressed={modeChoice === "voice"} onClick={() => setModeChoice("voice")}>
                  <Mic size={15} aria-hidden="true" /> Voice + text
                </button>
                <button type="button" className={modeChoice === "text" ? "is-active" : ""} aria-pressed={modeChoice === "text"} onClick={() => setModeChoice("text")}>
                  <Keyboard size={15} aria-hidden="true" /> Text only
                </button>
              </div>
              <p className="muted">You can switch between voice and text at any time in the interview room.</p>
            </div>

            <div className="wizard-footer">
              <Button variant="secondary" icon={<ArrowLeft size={16} />} onClick={() => goTo(3)}>
                Back
              </Button>
              <Button size="lg" icon={<Play size={16} />} onClick={beginStart}>
                Start interview
              </Button>
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="wizard-step fade-in start-panel" key="step-5">
            <div className="start-icon" aria-hidden="true">
              {startError ? <AlertCircle size={26} /> : <Spinner size={26} />}
            </div>
            <h2>{startError ? "The interview could not start" : "Starting your interview…"}</h2>
            <p>
              {startError
                ? "Your session and plan are saved. Try again, or go back to adjust the settings."
                : "We are preparing your first question. Your microphone will not start until you click it."}
            </p>
            {!startError && (
              <div className="start-progress" role="status" aria-live="polite">
                <span className="start-row is-done"><CheckCircle2 size={16} aria-hidden="true" /> Session and plan ready</span>
                <span className="start-row"><Spinner size={14} /> Loading question 1 and your interview settings</span>
              </div>
            )}
            {startError && (
              <>
                <InlineError>{startError}</InlineError>
                <div className="wizard-footer center">
                  <Button variant="secondary" onClick={() => goTo(4)} disabled={starting}>Back to settings</Button>
                  <Button onClick={handleStart} loading={starting} iconRight={<ArrowRight size={16} />}>Try again</Button>
                </div>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
