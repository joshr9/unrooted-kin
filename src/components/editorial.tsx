// Shared editorial pieces for the Characters, Lore and Journal redesigns:
// EditorialHeader, FilterPills and MyCharacterLens (docs/lore-redesign/shared-patterns.md).
import type { ReactNode } from "react";
import type { Character } from "@/domain/schema";
import { shortName } from "@/domain/characters";
import { cn } from "@/lib/utils";
import { CharacterAvatar } from "./campaign";
import "./atlas.css";

/**
 * The one page header every page uses: a Cinzel title, a short italic line built from live
 * counts, and the page's action on the right. One compact row (two on phones) so content starts
 * high on short screens; the shell's breadcrumb already names the section, so there is no eyebrow.
 */
export function EditorialHeader({
  title,
  intro,
  action,
  as: Tag = "h1",
}: {
  title: ReactNode;
  intro?: ReactNode;
  action?: ReactNode;
  /** h2 when the page already has an h1 (the Journal's list beside a reader). */
  as?: "h1" | "h2";
}) {
  return (
    <header className="page-head flex items-start gap-3">
      <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <Tag className="font-serif text-[24px] leading-tight font-semibold sm:text-[28px]">{title}</Tag>
        {intro && <p className="min-w-0 font-book text-[15px] leading-snug text-ink-soft italic max-sm:line-clamp-1 sm:text-[16px]">{intro}</p>}
      </div>
      {action && <div className="ml-auto flex shrink-0 items-center gap-2">{action}</div>}
    </header>
  );
}

export type Pill<K extends string> = { key: K; label: string; count?: number };

/** Filter pills with counts; the selected one is filled ink with light text. */
/**
 * Wraps the pills (and anything that belongs with them): one row swiped sideways on phones,
 * part of the surrounding wrapping toolbar from `sm` up. `bleed` is the page's side padding,
 * so the row runs to the screen edges.
 */
export function PillRow({ children, bleed }: { children: ReactNode; bleed: number }) {
  return (
    <div
      className="pill-row flex w-[calc(100%+var(--bleed)*2)] items-center gap-1.5 overflow-x-auto px-[var(--bleed)] max-sm:mx-[calc(var(--bleed)*-1)] sm:contents"
      style={{ ["--bleed" as string]: `${bleed}px` }}
    >
      {children}
    </div>
  );
}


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
          className="fp-pill h-[34px] shrink-0 rounded-[17px] px-3.5 font-sans text-[14px] whitespace-nowrap"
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
