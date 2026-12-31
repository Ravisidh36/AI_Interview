import { useCallback, useEffect, useState } from "react";

const ROUTES = {
  "": "dashboard",
  new: "new",
  interview: "interview",
  history: "history",
  performance: "performance",
  settings: "settings",
  report: "report",
};

export function parseHash(hash) {
  const raw = String(hash || "").replace(/^#\/?/, "");
  const clean = raw.split("?")[0];
  const segments = clean.split("/").filter(Boolean).map((part) => {
    try { return decodeURIComponent(part); } catch { return part; }
  });
  const first = segments[0] || "";
  const name = ROUTES[first] || "dashboard";
  if (name === "report") {
    return { name, param: segments[1] || null };
  }
  return { name, param: null };
}

export function useHashRoute() {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHash(window.location.hash));
      window.scrollTo({ top: 0, behavior: "auto" });
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const navigate = useCallback((path) => {
    const clean = String(path || "/");
    const target = `#${clean.startsWith("/") ? clean : `/${clean}`}`;
    if (window.location.hash === target) {
      setRoute(parseHash(target));
      window.scrollTo({ top: 0, behavior: "auto" });
    } else {
      window.location.hash = target;
    }
  }, []);

  return { route, navigate };
}
