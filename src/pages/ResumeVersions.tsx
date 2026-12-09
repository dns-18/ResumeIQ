import { useCallback, useEffect, useState } from "react";
import { Plus, Copy, Trash2, Star, FileText, Target, TrendingUp } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { SectionCard } from "@/components/app/SectionCard";
import { Reveal } from "@/components/app/Reveal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useAuth } from "@/components/auth/auth-context";
import { useNavigate } from "react-router-dom";
import { TARGET_ROLES } from "@/lib/ats-analyzer";
import { canAccess, useSubscription, versionLimitFor } from "@/lib/subscription";
import { UpgradePrompt } from "@/components/subscription/UpgradePrompt";
import {
  ResumeStoreError,
  deleteResume,
  detectStoreStatus,
  duplicateResume,
  listUserResumes,
  type ResumeWithLatest,
  type StoreStatus,
} from "@/lib/resume-store";

function roleLabel(targetRole: string | null): string {
  if (!targetRole) return "No target role";
  return TARGET_ROLES.find((r) => r.id === targetRole)?.label ?? targetRole;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default function ResumeVersions() {
  usePageTitle("Versions · ResumeIQ");
  const { user } = useAuth();
  const navigate = useNavigate();
  // Multi-version workflows are a Career Pro feature: Free keeps 1 version.
  // The cap is enforced by a database trigger on the save path; this page
  // blocks duplicate/new-version actions early with an upgrade prompt.
  const { sub } = useSubscription();
  const multiAllowed = canAccess("multi_version", sub);
  const limit = versionLimitFor(sub);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [versions, setVersions] = useState<ResumeWithLatest[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [storeStatus, setStoreStatus] = useState<StoreStatus>("not-configured");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const status = await detectStoreStatus();
      setStoreStatus(status);
      if (status !== "ready") {
        setVersions([]);
        return;
      }
      setVersions(await listUserResumes(user.id));
    } catch (e) {
      setError(
        e instanceof ResumeStoreError
          ? e.message
          : "Could not load your resumes. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const toggle = (id: string) => {
    setSelected((s) => s.includes(id) ? s.filter((x) => x !== id) : s.length < 3 ? [...s, id] : s);
  };

  const duplicate = async (v: ResumeWithLatest) => {
    if (!user) return;
    if (!multiAllowed) {
      setUpgradeOpen(true);
      return;
    }
    try {
      await duplicateResume(v.id, user.id);
      await refresh();
    } catch (e) {
      setError(e instanceof ResumeStoreError ? e.message : "Could not duplicate that resume.");
    }
  };

  const remove = async (id: string) => {
    if (!user) return;
    try {
      await deleteResume(id, user.id);
      setSelected((s) => s.filter((x) => x !== id));
      await refresh();
    } catch (e) {
      setError(e instanceof ResumeStoreError ? e.message : "Could not delete that resume.");
    }
  };

  const compared = versions.filter((v) => selected.includes(v.id));
  const bestScore = compared.length > 0
    ? Math.max(...compared.map((v) => v.latestAnalysis?.overall_score ?? 0))
    : 0;

  return (
    <div className="min-h-screen text-foreground">
      <main className="mx-auto max-w-7xl px-4 pt-8 pb-28 md:py-8 space-y-6">
        <Reveal>
          <PageHeader
            eyebrow="Resume vault"
            title="Multi-Version Manager"
            description="Every resume you upload, with its latest real ATS score. Tailor a resume per role and compare versions."
            actions={<Button onClick={() => navigate("/dashboard")}><Plus className="h-4 w-4 mr-2" />New version</Button>}
          />
        </Reveal>

        {loading ? (
          <SectionCard><p className="text-sm text-muted-foreground py-6 text-center">Loading your resumes…</p></SectionCard>
        ) : error ? (
          <SectionCard><p className="text-sm text-muted-foreground py-6 text-center">{error}</p></SectionCard>
        ) : storeStatus !== "ready" ? (
          <SectionCard>
            <p className="text-sm text-muted-foreground py-6 text-center">
              {storeStatus === "tables-missing"
                ? "Your resume history isn't saved yet — the database tables aren't set up. Upload a resume from the Dashboard and it will appear here once the tables exist."
                : "Your resume history isn't available right now."}
            </p>
          </SectionCard>
        ) : versions.length === 0 ? (
          <SectionCard>
            <div className="py-10 text-center">
              <FileText className="h-8 w-8 text-white/40 mx-auto mb-3" />
              <p className="font-semibold">No resumes yet</p>
              <p className="text-sm text-muted-foreground mt-1">Upload a resume from the Dashboard and it will show up here with its real ATS score.</p>
              <Button className="mt-4" onClick={() => navigate("/dashboard")}>Upload a resume</Button>
            </div>
          </SectionCard>
        ) : (
          <>
            <div className="grid lg:grid-cols-3 gap-4">
              {versions.map((v, i) => {
                const isSelected = selected.includes(v.id);
                const score = v.latestAnalysis?.overall_score;
                const isBest = score !== undefined && score === bestScore && bestScore > 0 && compared.length > 1;
                return (
                  <Reveal key={v.id} delay={i * 0.05}>
                    <SectionCard interactive className={`h-full transition-all cursor-pointer ${isSelected ? "ring-2 ring-white/30" : ""}`}>
                      <div className="flex items-start justify-between mb-3" onClick={() => toggle(v.id)}>
                        <div>
                          <div className="flex items-center gap-2">
                            <FileText className="h-4 w-4 text-white" />
                            <span className="font-semibold">{v.filename}</span>
                            {isBest && <Badge className="text-[10px]"><Star className="h-3 w-3 mr-1" />Top</Badge>}
                          </div>
                          <div className="text-xs text-muted-foreground mt-1">{roleLabel(v.latestAnalysis?.target_role ?? null)}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-3xl font-bold text-white">{score ?? "—"}</div>
                          <div className="text-[10px] uppercase tracking-widest text-muted-foreground">ATS</div>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center mb-3">
                        <div className="rounded-lg bg-white/5 p-2">
                          <div className="text-sm font-semibold">{v.analysisCount}</div>
                          <div className="text-[10px] text-muted-foreground">Analyses</div>
                        </div>
                        <div className="rounded-lg bg-white/5 p-2">
                          <div className="text-sm font-semibold text-white">{v.latestAnalysis ? formatDate(v.latestAnalysis.created_at) : "—"}</div>
                          <div className="text-[10px] text-muted-foreground">Last analyzed</div>
                        </div>
                        <div className="rounded-lg bg-white/5 p-2">
                          <div className="text-sm font-semibold">{v.file_type.toUpperCase()}</div>
                          <div className="text-[10px] text-muted-foreground">Format</div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">Uploaded {formatDate(v.created_at)}</span>
                        <div className="flex gap-1">
                          <Button size="sm" variant="ghost" className="h-10 w-10" aria-label="Duplicate version" onClick={(e) => { e.stopPropagation(); void duplicate(v); }}><Copy className="h-3.5 w-3.5" /></Button>
                          <Button size="sm" variant="ghost" className="h-10 w-10" aria-label="Delete version" onClick={(e) => { e.stopPropagation(); void remove(v.id); }}><Trash2 className="h-3.5 w-3.5" /></Button>
                        </div>
                      </div>
                    </SectionCard>
                  </Reveal>
                );
              })}
            </div>

            <Reveal>
            <SectionCard>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-xl font-semibold flex items-center gap-2"><Target className="h-5 w-5 text-white" />Comparison Dashboard</h3>
                <span className="text-xs text-muted-foreground">Select up to 3 versions · {compared.length} selected</span>
              </div>
              {compared.length < 2 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">Select at least 2 versions above to compare.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-sm">
                    <thead>
                      <tr className="text-left text-xs uppercase tracking-widest text-muted-foreground border-b border-white/10">
                        <th className="py-2 pr-4">Metric</th>
                        {compared.map((v) => <th key={v.id} className="py-2 pr-4">{v.filename}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        { label: "ATS score", value: (v: ResumeWithLatest) => v.latestAnalysis?.overall_score ?? 0 },
                        { label: "Analyses", value: (v: ResumeWithLatest) => v.analysisCount },
                        { label: "Keyword score", value: (v: ResumeWithLatest) => v.latestAnalysis?.category_scores?.keywords ?? 0 },
                      ].map((row) => {
                        const best = Math.max(...compared.map(row.value));
                        return (
                          <tr key={row.label} className="border-b border-white/10">
                            <td className="py-2.5 pr-4 text-muted-foreground">{row.label}</td>
                            {compared.map((v) => (
                              <td key={v.id} className={`py-2.5 pr-4 font-mono ${row.value(v) === best && best > 0 ? "text-white font-semibold" : ""}`}>
                                {row.value(v)}
                                {row.value(v) === best && best > 0 && <Star className="inline h-3 w-3 ml-1.5 text-white" />}
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                      <tr>
                        <td className="py-2.5 pr-4 text-muted-foreground">Target role</td>
                        {compared.map((v) => <td key={v.id} className="py-2.5 pr-4 text-xs">{roleLabel(v.latestAnalysis?.target_role ?? null)}</td>)}
                      </tr>
                    </tbody>
                  </table>
                  <div className="liquid-glass relative mt-4 p-3 rounded-xl text-sm flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-white" />
                    Highest ATS score: <span className="text-white font-semibold">{compared.filter((v) => (v.latestAnalysis?.overall_score ?? 0) === bestScore)[0]?.filename}</span>
                    {bestScore > 0 ? ` at ${bestScore}.` : "."}
                  </div>
                </div>
              )}
            </SectionCard>
            </Reveal>
          </>
        )}
        {versions.length > 0 && (
          <Reveal>
            <SectionCard>
              <p className="text-sm text-muted-foreground">
                {Number.isFinite(limit)
                  ? `Using ${versions.length} of ${limit} resume version${limit === 1 ? "" : "s"} on your current plan.`
                  : `Using ${versions.length} resume version${versions.length === 1 ? "" : "s"} — unlimited on your current plan.`}
                {!multiAllowed && (
                  <>
                    {" "}
                    <button
                      type="button"
                      className="font-medium text-white underline underline-offset-2"
                      onClick={() => setUpgradeOpen(true)}
                    >
                      Upgrade to Career Pro
                    </button>{" "}
                    for unlimited versions.
                  </>
                )}
              </p>
            </SectionCard>
          </Reveal>
        )}
      </main>
      <UpgradePrompt feature="multi_version" open={upgradeOpen} onClose={() => setUpgradeOpen(false)} />
    </div>
  );
}
