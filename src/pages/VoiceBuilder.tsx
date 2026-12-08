import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Mic,
  MicOff,
  Pause,
  Play,
  RefreshCw,
  Sparkles,
  Square,
  Wand2,
} from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { SectionCard } from "@/components/app/SectionCard";
import { Reveal } from "@/components/app/Reveal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useAuth } from "@/components/auth/auth-context";
import {
  buildResumeText,
  emptyVoiceResume,
  extractVoiceResume,
  mergeVoiceResume,
  type VoiceResume,
} from "@/lib/voice-resume";

type Status = "idle" | "listening" | "paused";

const STATUS_LABEL: Record<Status, string> = {
  idle: "Ready — tap the mic and speak",
  listening: "Listening… speak naturally",
  paused: "Paused — resume when you're ready",
};

const linesToArray = (value: string) =>
  value.split("\n").map((s) => s.trim()).filter(Boolean);

const arrayToLines = (items: string[]) => items.join("\n");

const filledCount = (r: VoiceResume) =>
  (Object.values(r) as (string | string[])[]).filter((v) =>
    Array.isArray(v) ? v.length > 0 : v.trim().length > 0,
  ).length;

export default function VoiceBuilder() {
  usePageTitle("Voice Builder · ResumeIQ");
  const { user } = useAuth();
  const draftKey = `resumeiq-voice-draft:${user?.email ?? "local"}`;

  const [status, setStatus] = useState<Status>("idle");
  const [supported, setSupported] = useState(true);
  const [transcript, setTranscript] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [fields, setFields] = useState<VoiceResume>(emptyVoiceResume);
  const [generating, setGenerating] = useState(false);
  const [resume, setResume] = useState("");
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);

  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const statusRef = useRef<Status>("idle");
  statusRef.current = status;

  // --- Restore the saved draft (transcript + extracted fields) ---
  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const saved = JSON.parse(raw) as { transcript?: string; fields?: VoiceResume };
        if (saved.transcript) setTranscript(saved.transcript);
        if (saved.fields) setFields({ ...emptyVoiceResume(), ...saved.fields });
        setRestored(true);
      }
    } catch {
      // A corrupt draft must never block the page.
    }
    // Load once per user; the key already scopes the draft to this account.
  }, [draftKey]);

  // --- Autosave the draft so a refresh never loses spoken or edited work ---
  useEffect(() => {
    if (!restored && !transcript && filledCount(fields) === 0) return;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(draftKey, JSON.stringify({ transcript, fields }));
        setDraftSavedAt(new Date().toLocaleTimeString());
      } catch {
        // Storage full or blocked — the in-memory draft still works.
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [transcript, fields, draftKey, restored]);

  // --- Web Speech API setup (Chrome / Edge). No audio leaves the device
  // beyond what the browser's own recognition service already does. ---
  useEffect(() => {
    const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      setSupported(false);
      return undefined;
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.onresult = (event) => {
      let finalText = "";
      let interimText = "";
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const spokenText = event.results[index][0].transcript;
        if (event.results[index].isFinal) finalText += `${spokenText} `;
        else interimText += spokenText;
      }
      if (finalText) {
        setTranscript((previous) => `${previous} ${finalText}`.replace(/\s+/g, " ").trim());
      }
      setInterimTranscript(interimText);
    };

    recognition.onerror = (event) => {
      setStatus("idle");
      const blocked = event.error === "not-allowed" || event.error === "service-not-allowed";
      toast({
        title: blocked ? "Microphone permission blocked" : "Voice input stopped",
        description: blocked
          ? "Allow microphone access in your browser, or type your career story in the box."
          : `Speech recognition reported: ${event.error}`,
      });
    };

    // Chrome ends recognition after a pause; restart while still listening.
    // Paused state intentionally does NOT restart.
    recognition.onend = () => {
      if (statusRef.current === "listening") {
        try {
          recognition.start();
        } catch {
          setStatus("idle");
        }
      }
    };

    recognitionRef.current = recognition;
    return () => {
      try {
        recognition.stop();
      } catch {
        // The browser can throw when recognition is already stopped.
      }
    };
  }, []);

  const startListening = async () => {
    if (!supported || !recognitionRef.current) {
      toast({
        title: "Voice input is not supported here",
        description: "Use Chrome or Edge, or type your story below.",
      });
      return;
    }
    try {
      // Explicit permission check first, so a denial shows our own message.
      await navigator.mediaDevices.getUserMedia({ audio: true });
      setStatus("listening");
      recognitionRef.current.start();
      toast({ title: "Listening", description: "Tell ResumeIQ your role, wins, skills, and target job." });
    } catch {
      toast({
        title: "Microphone permission required",
        description: "Allow microphone access, or type your career story in the box.",
      });
    }
  };

  const pauseListening = () => {
    // The Web Speech API has no true pause; stopping and restarting on
    // resume is the supported equivalent, and the transcript is kept.
    setStatus("paused");
    try {
      recognitionRef.current?.stop();
    } catch {
      // Already stopped.
    }
  };

  const stopListening = () => {
    setStatus("idle");
    setInterimTranscript("");
    try {
      recognitionRef.current?.stop();
    } catch {
      // Already stopped.
    }
  };

  const extract = () => {
    if (!transcript.trim()) {
      toast({ title: "Add your career story first", description: "Speak or type your experience before extracting." });
      return;
    }
    const extracted = extractVoiceResume(transcript, fields);
    const merged = mergeVoiceResume(fields, extracted);
    const added = filledCount(merged) - filledCount(fields);
    setFields(merged);
    toast({
      title: added > 0 ? "Extracted into resume sections" : "Nothing new found — review the fields",
      description:
        added > 0
          ? `${added} section${added === 1 ? "" : "s"} filled from your words. Edit anything before generating.`
          : "Check the transcript for typos, then try again — nothing is guessed.",
    });
  };

  const generate = () => {
    if (filledCount(fields) === 0) {
      toast({ title: "Nothing to generate yet", description: "Speak or type your story, then tap Extract to resume." });
      return;
    }
    setGenerating(true);
    window.setTimeout(() => {
      setResume(buildResumeText(fields));
      setGenerating(false);
    }, 600);
  };

  const clearAll = () => {
    setTranscript("");
    setInterimTranscript("");
    setFields(emptyVoiceResume());
    setResume("");
    try {
      localStorage.removeItem(draftKey);
    } catch {
      // Nothing to clear.
    }
    toast({ title: "Cleared", description: "Transcript, extracted fields, and the saved draft are cleared." });
  };

  const downloadText = () => {
    if (!resume) return;
    const blob = new Blob([resume], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "resumeiq-voice-resume.txt";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const copyResume = async () => {
    if (!resume) return;
    try {
      await navigator.clipboard.writeText(resume);
      toast({ title: "Copied", description: "Resume text copied to the clipboard." });
    } catch {
      toast({ title: "Copy failed", description: "Select the text and copy it manually." });
    }
  };

  const setField = <K extends keyof VoiceResume>(key: K, value: VoiceResume[K]) =>
    setFields((prev) => ({ ...prev, [key]: value }));

  const wordCount = transcript.split(/\s+/).filter(Boolean).length;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <main className="mx-auto max-w-7xl space-y-6 px-4 pt-8 pb-28 md:py-8">
        <Reveal>
          <PageHeader
            eyebrow="No typing required"
            title="Voice Resume Builder"
            description="Speak naturally about your work. ResumeIQ sorts what you say into the right resume sections — nothing is invented, and you edit everything before generating."
          />
        </Reveal>

        {!supported && (
          <Reveal>
            <SectionCard>
              <p className="text-sm text-neon-amber">
                Voice input is not supported in this browser. Type your career story below and generate normally.
              </p>
            </SectionCard>
          </Reveal>
        )}

        <Reveal>
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Speak */}
            <SectionCard glow className="flex flex-col">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display flex items-center gap-2 text-xl font-semibold">
                  <Mic className="h-5 w-5 text-neon-pink" />
                  Speak your story
                </h3>
                <span className="font-mono text-xs text-muted-foreground">{wordCount} words</span>
              </div>

              <p
                role="status"
                className={`flex items-center gap-2 text-sm ${
                  status === "listening" ? "text-neon-lime" : status === "paused" ? "text-neon-amber" : "text-muted-foreground"
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${status === "listening" ? "animate-pulse bg-neon-lime" : status === "paused" ? "bg-neon-amber" : "bg-muted-foreground"}`} />
                {STATUS_LABEL[status]}
                {draftSavedAt && <span className="ml-auto text-xs text-muted-foreground">Draft saved {draftSavedAt}</span>}
              </p>

              <div className="my-6 flex justify-center">
                <motion.button
                  whileTap={{ scale: 0.92 }}
                  onClick={status === "listening" ? pauseListening : startListening}
                  aria-label={status === "listening" ? "Pause recording" : status === "paused" ? "Resume recording" : "Start recording"}
                  className={`relative flex h-28 w-28 items-center justify-center rounded-full shadow-elevated transition-colors ${
                    status === "listening" ? "animate-aurora bg-gradient-aurora text-background" : "glass text-foreground"
                  }`}
                  type="button"
                >
                  {status === "listening" ? (
                    <Pause className="h-10 w-10" />
                  ) : status === "paused" ? (
                    <Play className="h-10 w-10" />
                  ) : (
                    <Mic className="h-10 w-10" />
                  )}
                  {status === "listening" && (
                    <>
                      <span className="absolute inset-0 animate-ping rounded-full bg-neon-violet/30" />
                      <span className="absolute -inset-2 animate-pulse rounded-full border border-neon-cyan/40" />
                    </>
                  )}
                </motion.button>
              </div>

              <div className="mb-4 flex gap-2">
                {status === "listening" && (
                  <Button variant="outline" className="glass flex-1 border-border" onClick={pauseListening}>
                    <Pause className="mr-2 h-4 w-4" /> Pause
                  </Button>
                )}
                {status === "paused" && (
                  <Button variant="outline" className="glass flex-1 border-border" onClick={startListening}>
                    <Play className="mr-2 h-4 w-4" /> Resume
                  </Button>
                )}
                {status !== "idle" && (
                  <Button variant="outline" className="glass flex-1 border-border" onClick={stopListening}>
                    <Square className="mr-2 h-4 w-4" /> Stop
                  </Button>
                )}
                {status === "idle" && (
                  <Button variant="outline" className="glass flex-1 border-border" onClick={startListening} disabled={!supported}>
                    <Mic className="mr-2 h-4 w-4" /> Start recording
                  </Button>
                )}
              </div>

              <Textarea
                className="min-h-[190px] resize-none border-border bg-secondary/40"
                onChange={(event) => setTranscript(event.target.value)}
                placeholder="Example: My name is Dhruv Seth. I am a frontend developer. I worked at Acme as a product intern and built a resume analyzer app with React and TypeScript. I am doing BTech in Computer Science."
                value={transcript}
                aria-label="Career story transcript — editable"
              />
              {interimTranscript && <p className="mt-2 text-xs italic text-muted-foreground">{interimTranscript}</p>}
              {!supported && (
                <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <MicOff className="h-3.5 w-3.5" /> No microphone here — typing works the same way.
                </p>
              )}

              <div className="mt-4 flex gap-2">
                <Button variant="outline" className="glass border-border" onClick={clearAll}>
                  <RefreshCw className="mr-2 h-4 w-4" />
                  Clear
                </Button>
                <Button onClick={extract} className="animate-aurora flex-1 bg-gradient-aurora text-background">
                  <Wand2 className="mr-2 h-4 w-4" />
                  Extract to resume
                </Button>
              </div>

              <div className="mt-5 rounded-xl border border-border bg-secondary/40 p-4 text-sm leading-relaxed text-muted-foreground">
                <p className="font-display font-semibold text-foreground">What to say</p>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  <li>Your name, role, and where you are based.</li>
                  <li>Where you worked, your title, and one result with a number.</li>
                  <li>Projects you built, and the tools you used.</li>
                  <li>Education, certifications, and languages.</li>
                </ul>
                <p className="mt-2 text-xs">Pauses are fine — tap Pause, think, then Resume. Fix any misheard words in the box above before extracting.</p>
              </div>
            </SectionCard>

            {/* Review & edit extracted fields */}
            <SectionCard className="flex flex-col">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display flex items-center gap-2 text-xl font-semibold">
                  <FileText className="h-5 w-5 text-neon-cyan" />
                  Review your resume
                </h3>
                {filledCount(fields) > 0 && (
                  <span className="flex items-center gap-1 text-xs text-neon-lime">
                    <CheckCircle2 className="h-3.5 w-3.5" /> {filledCount(fields)} sections filled
                  </span>
                )}
              </div>
              <p className="mb-4 text-sm text-muted-foreground">
                Everything here came from your words — edit any field. Empty sections stay out of the generated resume.
              </p>

              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="vb-name">Full name</Label>
                    <Input id="vb-name" value={fields.fullName} onChange={(e) => setField("fullName", e.target.value)} placeholder="Your name" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="vb-headline">Headline / role</Label>
                    <Input id="vb-headline" value={fields.headline} onChange={(e) => setField("headline", e.target.value)} placeholder="e.g. Frontend Developer" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="vb-summary">Professional summary</Label>
                  <Textarea id="vb-summary" className="min-h-[72px] resize-none" value={fields.summary} onChange={(e) => setField("summary", e.target.value)} placeholder="One or two lines about what you do best." />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="vb-email">Email</Label>
                    <Input id="vb-email" type="email" value={fields.email} onChange={(e) => setField("email", e.target.value)} placeholder="you@example.com" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="vb-phone">Phone</Label>
                    <Input id="vb-phone" value={fields.phone} onChange={(e) => setField("phone", e.target.value)} placeholder="Phone number" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="vb-linkedin">LinkedIn</Label>
                    <Input id="vb-linkedin" value={fields.linkedin} onChange={(e) => setField("linkedin", e.target.value)} placeholder="linkedin.com/in/you" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="vb-location">Location</Label>
                    <Input id="vb-location" value={fields.location} onChange={(e) => setField("location", e.target.value)} placeholder="City" />
                  </div>
                </div>

                {(
                  [
                    ["skills", "Skills", "Comma-separated — React, TypeScript, Figma", true],
                    ["experience", "Work experience", "One per line — Role at Company", false],
                    ["projects", "Projects", "One per line — what you built", false],
                    ["education", "Education", "One per line — Degree — School", false],
                    ["certifications", "Certifications", "One per line", false],
                    ["achievements", "Achievements", "One per line — keep the numbers", false],
                    ["languages", "Languages", "One per line — English, Hindi", false],
                  ] as const
                ).map(([key, label, placeholder, comma]) => (
                  <div key={key} className="space-y-1.5">
                    <Label htmlFor={`vb-${key}`}>{label}</Label>
                    {comma ? (
                      <Input
                        id={`vb-${key}`}
                        value={(fields[key] as string[]).join(", ")}
                        onChange={(e) => setField(key, linesToArray(e.target.value.replace(/,/g, "\n")))}
                        placeholder={placeholder}
                      />
                    ) : (
                      <Textarea
                        id={`vb-${key}`}
                        className="min-h-[64px] resize-none"
                        value={arrayToLines(fields[key] as string[])}
                        onChange={(e) => setField(key, linesToArray(e.target.value))}
                        placeholder={placeholder}
                      />
                    )}
                  </div>
                ))}
              </div>

              <div className="mt-5 flex gap-2">
                <Button onClick={generate} disabled={generating} className="animate-aurora flex-1 bg-gradient-aurora text-background">
                  {generating ? (
                    <>
                      <Sparkles className="mr-2 h-4 w-4 animate-pulse" />
                      Generating
                    </>
                  ) : (
                    <>
                      <Wand2 className="mr-2 h-4 w-4" />
                      Generate resume
                    </>
                  )}
                </Button>
              </div>
            </SectionCard>
          </div>
        </Reveal>

        {/* Generated resume */}
        <Reveal>
          <SectionCard className="flex flex-col">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display flex items-center gap-2 text-xl font-semibold">
                <FileText className="h-5 w-5 text-neon-cyan" />
                Generated resume
              </h3>
              {resume && (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" className="glass border-border" onClick={copyResume}>
                    <Copy className="mr-1.5 h-4 w-4" />
                    Copy
                  </Button>
                  <Button size="sm" variant="outline" className="glass border-border" onClick={downloadText}>
                    <Download className="mr-1.5 h-4 w-4" />
                    TXT
                  </Button>
                </div>
              )}
            </div>
            <div className="min-h-[240px] flex-1 overflow-auto rounded-xl border border-border bg-background/60 p-5 font-mono text-xs leading-relaxed">
              <AnimatePresence mode="wait">
                {resume ? (
                  <motion.pre key="resume" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="whitespace-pre-wrap">
                    {resume}
                  </motion.pre>
                ) : (
                  <div className="flex h-full min-h-[200px] items-center justify-center text-center italic text-muted-foreground">
                    Your generated resume will appear here.
                    <br />
                    Speak or type first, extract, review, then generate.
                  </div>
                )}
              </AnimatePresence>
            </div>
          </SectionCard>
        </Reveal>
      </main>
    </div>
  );
}
