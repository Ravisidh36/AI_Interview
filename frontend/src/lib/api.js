// Thin wrapper around the existing FastAPI endpoints.
// Backend paths and payloads are unchanged from the original frontend.

export const API = (import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000").replace(/\/$/, "");

function errorFromPayload(data, fallback) {
  const detail = data && data.detail;
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length) {
    return detail.map((item) => item?.msg || String(item)).join(", ");
  }
  return fallback;
}
// changes done here.

async function request(path, { method = "GET", body, fallback = "Request failed." } = {}) {
  let response;
  try {
    response = await fetch(`${API}${path}`, {
      method,
      headers: {
        "ngrok-skip-browser-warning": "true",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("The request did not complete. Check your connection and try again.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(errorFromPayload(data, fallback));
  return data;
}

export function createInterview(role, jobDescription) {
  return request("/api/interviews", {
    method: "POST",
    body: { role, job_description: jobDescription },
    fallback: "Could not create the interview.",
  });
}

// Uses XMLHttpRequest so the UI can show real upload progress.
export function uploadResume(interviewId, file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API}/api/interviews/${interviewId}/resume`);
    xhr.setRequestHeader("ngrok-skip-browser-warning", "true");
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* keep empty */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new Error(errorFromPayload(data, "Resume upload failed.")));
    };
    xhr.onerror = () => reject(new Error("Resume upload failed. Check your connection and try again."));
    xhr.onabort = () => reject(new Error("Resume upload was cancelled."));
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}

export function generatePlan(interviewId) {
  return request(`/api/interviews/${interviewId}/plan`, {
    method: "POST",
    fallback: "Could not generate the interview plan. Check the job description and try again.",
  });
}

export function getProfile(interviewId) {
  return request(`/api/interviews/${interviewId}/profile`, {
    fallback: "Could not read your candidate profile.",
  });
}

export function startInterview(interviewId) {
  return request(`/api/interviews/${interviewId}/start`, {
    method: "POST",
    fallback: "Could not start the interview.",
  });
}

export function getState(interviewId) {
  return request(`/api/interviews/${interviewId}/state`, {
    fallback: "Saved interview could not be restored.",
  });
}

export function getReport(interviewId) {
  return request(`/api/interviews/${interviewId}/report`, {
    fallback: "Could not open this report.",
  });
}

export function getHistory(limit = 20) {
  return request(`/api/interviews/history?limit=${encodeURIComponent(limit)}`, {
    fallback: "Could not load interview history.",
  });
}

export function clarifyQuestion(interviewId) {
  return request(`/api/interviews/${interviewId}/clarify`, {
    method: "POST",
    fallback: "Could not explain this question.",
  });
}

export function submitAnswer(interviewId, payload) {
  return request(`/api/interviews/${interviewId}/answer`, {
    method: "POST",
    body: payload,
    fallback: "Answer submission failed.",
  });
}

export function skipQuestion(interviewId) {
  return request(`/api/interviews/${interviewId}/skip`, {
    method: "POST",
    fallback: "Could not skip this question.",
  });
}

export function endInterview(interviewId) {
  return request(`/api/interviews/${interviewId}/end`, {
    method: "POST",
    fallback: "Could not end the interview.",
  });
}
