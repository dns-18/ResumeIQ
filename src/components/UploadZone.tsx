import { useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { UploadCloud, FileText, Loader2, CheckCircle2, AlertTriangle } from "lucide-react";
import { readResumeFile, parseResumeBytes, ResumeTextError } from "@/lib/resume-text";
import { analyzeResume, type AtsAnalysis } from "@/lib/ats-analyzer";

/** Everything the Dashboard needs to display — and optionally save — one upload. */
export interface ResumeUploadResult {
  analysis: AtsAnalysis;
  extractedText: string;
  filename: string;
  fileType: string;
  fileSize: number;
  jobDescription: string;
  targetRole: string | null;
}

type Stage = "idle" | "reading" | "extracting" | "analyzing" | "done" | "error";
const labels: Record<Stage, string> = {
  idle: "Drop your resume here",
  reading: "Reading file…",
  extracting: "Extracting text…",
  analyzing: "Analyzing content…",
  done: "Analysis complete",
  error: "Could not analyze this file",
};

const progress: Record<Stage, string> = {
  idle: "5%",
  reading: "30%",
  extracting: "60%",
  analyzing: "85%",
  done: "100%",
  error: "60%",
};

export const UploadZone = ({
  onComplete,
  jobDescription,
  targetRole,
}: {
  onComplete?: (result: ResumeUploadResult) => void;
  jobDescription?: string;
  targetRole?: string;
}) => {
  const [stage, setStage] = useState<Stage>("idle");
  const [filename, setFilename] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [drag, setDrag] = useState(false);

  const start = useCallback(async (file: File) => {
    setFilename(file.name);
    setError("");
    setStage("reading");
    try {
      // Stage 1 — read the file's actual bytes (validates size and type).
      const bytes = await readResumeFile(file);
      // Stage 2 — parse those bytes into the resume's real text.
      setStage("extracting");
      const text = await parseResumeBytes(bytes);
      // Stage 3 — score the extracted text with the on-device analyzer.
      setStage("analyzing");
      // Let the analyzing stage paint before the (fast, synchronous) analysis.
      await new Promise((r) => setTimeout(r, 350));
      const outcome = analyzeResume(text, {
        filename: file.name,
        jobDescription,
        targetRole,
      });
      if (!outcome.ok) {
        throw new ResumeTextError(outcome.reason, "empty");
      }
      setStage("done");
      onComplete?.({
        analysis: outcome.analysis,
        extractedText: text,
        filename: file.name,
        fileType: bytes.ext,
        fileSize: file.size,
        jobDescription: jobDescription ?? "",
        targetRole: targetRole ?? null,
      });
    } catch (e) {
      setError(
        e instanceof ResumeTextError
          ? e.message
          : "Something went wrong while reading that file. Please try again.",
      );
      setStage("error");
    }
  }, [onComplete, jobDescription, targetRole]);

  const reset = useCallback(() => {
    setStage("idle");
    setFilename("");
    setError("");
  }, []);

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault(); setDrag(false);
        const f = e.dataTransfer.files?.[0]; if (f) void start(f);
      }}
      className={`relative rounded-2xl border-2 border-dashed transition-all p-6 sm:p-10 text-center ${
        drag ? "border-white/40 bg-white/5" : "border-white/10"
      }`}
    >
      {stage === "idle" && (
        <label className="cursor-pointer block">
          <input
            type="file"
            className="hidden"
            accept=".pdf,.doc,.docx,.txt"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) { void start(f); e.target.value = ""; } }}
          />
          <motion.div
            animate={{ y: [0, -6, 0] }}
            transition={{ duration: 3, repeat: Infinity }}
            className="liquid-glass relative mx-auto flex h-16 w-16 items-center justify-center rounded-full mb-4"
          >
            <UploadCloud className="h-8 w-8 text-white" />
          </motion.div>
          <div className="font-semibold text-lg">{labels.idle}</div>
          <div className="text-sm text-muted-foreground mt-1">PDF, DOCX or TXT · up to 10MB</div>
          <div className="mt-4 inline-flex text-xs text-muted-foreground glass px-3 py-1 rounded-full">
            or click to browse
          </div>
        </label>
      )}

      <AnimatePresence>
        {stage !== "idle" && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="space-y-4"
          >
            <div className="flex items-center justify-center gap-3">
              <div className="h-12 w-12 rounded-xl bg-white/5 flex items-center justify-center">
                {stage === "done" ? <CheckCircle2 className="h-6 w-6 text-white" />
                  : stage === "error" ? <AlertTriangle className="h-6 w-6 text-white" />
                  : <FileText className="h-6 w-6 text-white" />}
              </div>
              <div className="text-left">
                <div className="font-medium">{filename}</div>
                <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                  {stage !== "done" && stage !== "error" && <Loader2 className="h-3 w-3 animate-spin" />}
                  {stage === "error" ? error : labels[stage]}
                </div>
              </div>
            </div>

            {stage !== "error" && (
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden max-w-md mx-auto">
                <motion.div
                  initial={{ width: "5%" }}
                  animate={{ width: progress[stage] }}
                  transition={{ duration: 0.6 }}
                  className="h-full bg-white"
                />
              </div>
            )}

            {stage === "error" && (
              <button
                type="button"
                onClick={reset}
                className="inline-flex items-center gap-2 text-sm font-medium text-white hover:underline"
              >
                Try another file
              </button>
            )}

            {stage !== "done" && stage !== "error" && (
              <div className="flex justify-center gap-1.5">
                {[0,1,2].map(i => (
                  <motion.span
                    key={i}
                    animate={{ opacity: [0.3, 1, 0.3], scale: [0.8, 1, 0.8] }}
                    transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.15 }}
                    className="h-1.5 w-1.5 rounded-full bg-white/60"
                  />
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};