// Conditions as the players see them: chips that open the rule in place, one at a time, so
// "what does Restrained do?" is answered at the table without asking the DM.
import { X } from "lucide-react";
import { useState } from "react";
import { CONDITIONS, RULES_SOURCE } from "@/domain/conditions";
import { cn } from "@/lib/utils";

export type ConditionLike = { name: string; level?: number; rounds?: number | null };

export function ConditionChips({ conditions, className }: { conditions: ConditionLike[]; className?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!conditions.length) return null;
  const rule = open ? CONDITIONS.find((c) => c.name === open) : undefined;
  const shown = conditions.find((k) => k.name === open);
  return (
    <div className={className}>
      <div className="flex flex-wrap gap-1">
        {conditions.map((k) => {
          const entry = CONDITIONS.find((c) => c.name === k.name);
          const label = `${k.name}${k.level ? ` ${k.level}` : ""}${k.rounds ? ` · ${k.rounds}r` : ""}`;
          const cls = "rounded-full border px-2 py-0.5 text-[11.5px]";
          if (!entry) return <span key={k.name} className={cn(cls, "border-gold/50 bg-gold-wash text-gold-ink")}>{label}</span>;
          const on = open === k.name;
          return (
            <button
              key={k.name}
              type="button"
              aria-expanded={on}
              title={entry.gist}
              onClick={() => setOpen(on ? null : k.name)}
              className={cn(cls, on ? "border-gold-ink bg-gold-wash text-ink" : "border-gold/50 bg-gold-wash text-gold-ink hover:border-gold-ink")}
            >
              {label}
            </button>
          );
        })}
      </div>
      {rule && (
        <div className="mt-1.5 rounded-lg border border-gold/50 bg-gold-wash/40 p-2.5">
          <div className="flex items-start gap-2">
            <p className="min-w-0 flex-1 font-book text-[14px] font-semibold">
              {rule.name}
              {shown?.level ? <span className="font-sans text-[12.5px] font-normal text-ink-soft"> · level {shown.level}</span> : null}
            </p>
            <button type="button" aria-label={`Close ${rule.name}`} onClick={() => setOpen(null)} className="-m-1 rounded p-1 text-ink-soft hover:text-ink">
              <X className="size-3.5" />
            </button>
          </div>
          <ul className="mt-1 list-disc space-y-1 pl-4 text-[13px] leading-snug">
            {rule.points.map((p) => <li key={p}>{p}</li>)}
          </ul>
          <p className="mt-1.5 text-[10.5px] text-ink-faint">{RULES_SOURCE}</p>
        </div>
      )}
    </div>
  );
}
