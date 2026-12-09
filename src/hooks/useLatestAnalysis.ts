// Shared data hook for the derived pages (Recruiter Sim, Resume DNA,
// Benchmark). Each of these pages shows the user's LATEST saved analysis —
// never a constant and never another user's data — and reports an honest
// empty state until a real resume has been uploaded and scored.

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import {
  detectStoreStatus,
  loadLatestAnalysis,
  ResumeStoreError,
  type LatestAnalysisResult,
} from "@/lib/resume-store";

export type LatestAnalysisState =
  | { status: "loading" }
  | { status: "ready"; result: LatestAnalysisResult }
  | { status: "empty" }
  | { status: "unavailable"; reason: string };

export function useLatestAnalysis(): LatestAnalysisState {
  const { user } = useAuth();
  const [state, setState] = useState<LatestAnalysisState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!user) {
        setState({ status: "unavailable", reason: "Sign in to see your analysis." });
        return;
      }
      const status = await detectStoreStatus();
      if (cancelled) return;
      if (status !== "ready") {
        setState({
          status: "unavailable",
          reason:
            status === "tables-missing"
              ? "The database tables for resumes are not set up yet, so past analyses cannot be loaded."
              : "Your saved analyses could not be loaded right now.",
        });
        return;
      }
      try {
        const latest = await loadLatestAnalysis(user.id);
        if (cancelled) return;
        setState(latest ? { status: "ready", result: latest } : { status: "empty" });
      } catch (e) {
        if (cancelled) return;
        if (e instanceof ResumeStoreError && e.kind === "tables-missing") {
          setState({
            status: "unavailable",
            reason: "The database tables for resumes are not set up yet, so past analyses cannot be loaded.",
          });
        } else {
          setState({ status: "unavailable", reason: "Your saved analyses could not be loaded right now." });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  return state;
}
