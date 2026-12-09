// Empty state shared by the derived pages (Recruiter Sim, Resume DNA,
// Benchmark). Shown when the user has no saved analysis yet — the page
// still renders its layout with 0 values, and this card explains why and
// where to upload a resume.

import { Link } from "react-router-dom";
import { Upload } from "lucide-react";
import { SectionCard } from "@/components/app/SectionCard";
import { Button } from "@/components/ui/button";

export function EmptyAnalysisState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <SectionCard className="text-center py-10">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-white/5">
        <Upload className="h-6 w-6 text-white" />
      </div>
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{description}</p>
      <Button asChild className="mt-5">
        <Link to="/dashboard">Upload a resume</Link>
      </Button>
    </SectionCard>
  );
}
