import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const tones = {
  neutral: "bg-black/[0.045] text-ink-soft",
  forest: "bg-forest-wash text-forest-deep",
  gold: "bg-gold-wash text-gold-ink",
  rust: "bg-rust-wash text-rust",
  sky: "bg-sky-wash text-sky",
  plum: "bg-plum-wash text-plum",
  outline: "border border-line text-ink-soft",
} as const;

export type BadgeTone = keyof typeof tones;

export function Badge({ tone = "neutral", className, ...props }: ComponentProps<"span"> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap [&_svg]:size-3",
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}
