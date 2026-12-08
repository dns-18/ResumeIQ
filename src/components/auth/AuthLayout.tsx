import { Link } from "react-router-dom";
import { ArrowLeft, Gauge, MessagesSquare, Mic } from "lucide-react";
import { Logo } from "@/components/Logo";
import { Reveal } from "@/components/app/Reveal";
import { SectionCard } from "@/components/app/SectionCard";
import type { ReactNode } from "react";

const FEATURES = [
  {
    icon: Mic,
    title: "Voice-built drafts",
    text: "Speak your story and get a polished resume draft back.",
  },
  {
    icon: Gauge,
    title: "ATS clarity scoring",
    text: "Structure and keywords tuned so hiring systems read you cleanly.",
  },
  {
    icon: MessagesSquare,
    title: "Recruiter-style feedback",
    text: "Simulated recruiter reads and benchmarks before you apply.",
  },
];

type AuthLayoutProps = {
  /** Eyebrow label above the form heading (Landing section-header style). */
  eyebrow: string;
  title: string;
  subtitle: string;
  children: ReactNode;
};

/**
 * Landing-style split layout for the auth pages (NOT inside AppShell).
 * Desktop: the Landing hero's dark gradient on the left, liquid-glass
 * form card on the right — the same surfaces, radii, and type as the
 * landing page. Mobile: the panel stacks above the form, compact.
 */
export const AuthLayout = ({ eyebrow, title, subtitle, children }: AuthLayoutProps) => (
  <div className="flex min-h-screen flex-col lg:flex-row">
    {/* Left panel — Landing hero background, no color gradient. */}
    <div className="relative overflow-hidden bg-[linear-gradient(180deg,hsl(220,24%,9%)_0%,hsl(220,18%,5%)_55%,#000000_100%)] px-6 py-8 sm:px-10 lg:flex lg:w-[46%] lg:flex-col lg:justify-between lg:px-12 lg:py-12">
      <div className="absolute inset-x-0 top-0 h-56 bg-gradient-to-b from-black/85 to-transparent" aria-hidden="true" />
      <div className="absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-black/85 to-transparent" aria-hidden="true" />
      <div className="relative">
        <Link to="/" aria-label="Back to home">
          <Logo className="[&_.text-white\/45]:text-white/70" />
        </Link>
        <h1
          className="mt-8 text-4xl tracking-tight text-white sm:text-5xl lg:mt-0 lg:text-5xl"
          style={{ fontFamily: "'Instrument Serif', serif" }}
        >
          Your resume,
          <br />
          speaking clearly.
        </h1>
        <p className="mt-4 max-w-md text-base leading-relaxed text-white/65">
          Sign in to pick up your drafts, scores, and recruiter feedback where
          you left off.
        </p>
      </div>
      <ul className="relative mt-8 space-y-5 lg:mt-0">
        {FEATURES.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex items-start gap-3">
            <span className="liquid-glass relative grid h-10 w-10 shrink-0 place-items-center rounded-full">
              <Icon className="h-5 w-5 text-white" />
            </span>
            <span>
              <span className="block text-base font-semibold text-white">
                {title}
              </span>
              <span className="block text-sm leading-relaxed text-white/65">
                {text}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>

    {/* Right form side */}
    <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6 lg:py-12">
      <div className="w-full max-w-md">
        <Reveal>
          <Link
            to="/"
            className="mb-6 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-white/60 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to home
          </Link>
          <SectionCard className="rounded-[32px] p-6 sm:p-8">
            <p className="text-xs uppercase tracking-[0.28em] text-white/45">
              {eyebrow}
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight">
              {title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-white/65">
              {subtitle}
            </p>
            <div className="mt-6">{children}</div>
          </SectionCard>
        </Reveal>
      </div>
    </div>
  </div>
);
