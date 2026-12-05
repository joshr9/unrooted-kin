// Shared editorial pieces for the Characters, Lore and Journal redesigns:
// EditorialHeader, FilterPills and MyCharacterLens (docs/lore-redesign/shared-patterns.md).
import type { ReactNode } from "react";
import type { Character } from "@/domain/schema";
import { shortName } from "@/domain/characters";
import { cn } from "@/lib/utils";
import { CharacterAvatar } from "./campaign";
import "./atlas.css";

/** Cinzel eyebrow, a large Cinzel title and an italic line built from live counts. */
export function EditorialHeader({
  eyebrow,
  title,
  intro,
  action,
  size = "xl",
}: {
  eyebrow: string;
  title: string;
  intro?: ReactNode;
  action?: ReactNode;
  /** xl: 72px (Characters); lg: 56px (Lore). Both shrink on phones. sm: a one-line list header (the Journal). */
  size?: "xl" | "lg" | "sm";
}) {
  if (size === "sm")
    return (
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
        <div className="flex min-w-0 items-baseline gap-x-2.5">
          {eyebrow && <span className="sr-only">{eyebrow}: </span>}
          <h2 className="font-serif text-[20px] font-semibold">{title}</h2>
          {intro && <p className="font-book text-[15px] whitespace-nowrap text-ink-soft italic">{intro}</p>}
        </div>
        {action && <span className="ml-auto flex items-center gap-2">{action}</span>}
      </div>
    );
  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-serif text-[12px] tracking-[0.28em] text-ink-soft uppercase">{eyebrow}</p>
          <h1
            className={cn(
              "mt-2.5 font-serif leading-[1.02] font-semibold tracking-[-0.01em]",
              size === "xl" ? "text-[44px] leading-none sm:text-[72px]" : "text-[36px] sm:text-[56px]",
            )}
          >
            {title}
          </h1>
        </div>
        {action}
      </div>
      {intro && (
        <p className={cn("mt-4 font-book leading-snug text-ink-soft italic", size === "xl" ? "max-w-[640px] text-[19px] sm:text-[22px]" : "max-w-[760px] text-[18px] sm:text-[21px]")}>
          {intro}
        </p>
      )}
    </>
  );
}

export type Pill<K extends string> = { key: K; label: string; count?: number };

/** Filter pills with counts; the selected one is filled ink with light text. */
export function FilterPills<K extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: readonly Pill<K>[];
  value: K;
  onChange: (k: K) => void;
  label: string;
}) {
  return (
    <span role="group" aria-label={label} className="contents">
      {items.map((p) => (
        <button
          key={p.key}
          type="button"
          aria-pressed={value === p.key}
          onClick={() => onChange(p.key)}
          className="fp-pill h-[34px] rounded-[17px] px-3.5 font-sans text-[14px]"
        >
          {p.label}
          {p.count != null && <span className="fp-count ml-[5px] text-[12px]">{p.count}</span>}
        </button>
      ))}
    </span>
  );
}

/** "Dorian's lens": highlights what the signed-in player's character is part of. Hidden with no character. */
export function MyCharacterLens({
  character,
  on,
  onToggle,
  what = "entries",
  title,
  compact,
}: {
  character: Character | null;
  on: boolean;
  onToggle: () => void;
  what?: string;
  /** Overrides the tooltip built from `what`. */
  title?: string;
  /** The avatar alone, for tight headers. */
  compact?: boolean;
}) {
  if (!character) return null;
  const name = shortName(character.name);
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onToggle}
      title={title ?? `Highlight ${what} ${name} is part of`}
      aria-label={compact ? `${name}’s lens` : undefined}
      className={cn(
        "lens-toggle inline-flex h-[34px] items-center rounded-[17px] font-sans text-[14px]",
        compact ? "min-w-[34px] justify-center px-1" : "gap-1.5 pr-3 pl-1",
      )}
    >
      <CharacterAvatar character={character} size={26} />
      {!compact && `${name}’s lens`}
    </button>
  );
}
