import { Sparkles } from "lucide-react";

export const Logo = ({ className = "" }: { className?: string }) => (
  <div className={`flex items-center gap-2 ${className}`}>
    <div className="liquid-glass relative grid h-9 w-9 place-items-center rounded-full">
      <Sparkles className="h-5 w-5 text-white" strokeWidth={2.5} />
    </div>
    <div className="flex flex-col leading-none">
      <span className="text-lg font-semibold tracking-tight">ResumeIQ</span>
      <span className="text-[10px] uppercase tracking-[0.2em] text-white/45">Intelligent Analysis</span>
    </div>
  </div>
);
