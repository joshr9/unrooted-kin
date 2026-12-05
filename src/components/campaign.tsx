// Small campaign-specific building blocks shared across screens.
import { BookOpen, Eye, HelpCircle, Lock, MessageCircle, Sparkles } from "lucide-react";
import { Link } from "react-router";
import { useImageUrl } from "@/app/data";
import type { Certainty, Character, Episode, SourceRef } from "@/domain/schema";
import { cn } from "@/lib/utils";
import { Badge } from "./ui/badge";
import { epName } from "@/domain/labels";

const AVATAR_TONES = ["#e6ede4", "#f5ecd6", "#e3eaf0", "#ece4ef", "#f6e5dc", "#ece7dc"];

/** Which of the six avatar tones (green, gold, sky, plum, rust, stone) a character wears. Stable per id. */
export function characterTone(id: string): number {
  return [...id].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_TONES.length;
}

export function initials(name: string) {
  return name
    .replace(/\(.*?\)/g, "")
    .split(/\s+/)
    .filter((w) => /^[A-Za-z]/.test(w) && !/^(the|of|sir|dr\.?|captain|mayor|magistrate)$/i.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/** Portrait if uploaded; otherwise a neutral initials placeholder (no generated art). */
export function CharacterAvatar({ character, size = 32, className }: { character: Pick<Character, "id" | "name" | "portraitPath">; size?: number; className?: string }) {
  const img = useImageUrl(character.portraitPath);
  const tone = AVATAR_TONES[characterTone(character.id)];
  return (
    <span
      title={character.name}
      className={cn("inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-panel font-serif font-semibold text-ink-soft", className)}
      style={{ width: size, height: size, background: tone, fontSize: size * 0.4 }}
    >
      {img.data ? <img src={img.data} alt="" className="h-full w-full object-cover" /> : initials(character.name) || "?"}
    </span>
  );
}

export function AvatarStack({ characters, max = 4 }: { characters: Character[]; max?: number }) {
  const shown = characters.slice(0, max);
  return (
    <div className="flex -space-x-2">
      {shown.map((c) => (
        <Link key={c.id} to={`/characters/${c.id}`} onClick={(e) => e.stopPropagation()}>
          <CharacterAvatar character={c} size={30} />
        </Link>
      ))}
      {characters.length > max && (
        <span className="inline-flex size-[30px] items-center justify-center rounded-full border-2 border-panel bg-parchment text-[11px] font-medium text-ink-soft">
          +{characters.length - max}
        </span>
      )}
    </div>
  );
}

const CERTAINTY: Record<Certainty, { tone: "forest" | "gold" | "sky" | "plum"; label: string; icon: React.ReactNode; hint: string }> = {
  fact: { tone: "forest", label: "Fact", icon: <BookOpen />, hint: "Happened at the table" },
  rumor: { tone: "gold", label: "Rumor", icon: <MessageCircle />, hint: "Someone told the Kin" },
  theory: { tone: "sky", label: "Theory", icon: <HelpCircle />, hint: "The Kin's own guess" },
  vision: { tone: "plum", label: "Vision", icon: <Eye />, hint: "Dream, nightmare, or memory magic — not confirmed" },
};

export function CertaintyBadge({ certainty }: { certainty: Certainty }) {
  const c = CERTAINTY[certainty];
  return (
    <Badge tone={c.tone} title={c.hint}>
      {c.icon}
      {c.label}
    </Badge>
  );
}

export function EpisodeTag({ episode, className }: { episode: Episode | undefined; className?: string }) {
  if (!episode) return <span className={cn("eyebrow", className)}>Undated</span>;
  return (
    <span className={cn("eyebrow", className)} title={[`Original label: ${episode.label}`, ...episode.flags].join("\n")}>
      {epName(episode)}
      {episode.flags.length > 0 && <span className="ml-1 tracking-normal text-gold">⚑</span>}
    </span>
  );
}

/** Link to the original passage in the Journal. */
export function SourceLink({ source, children }: { source: SourceRef | undefined; children?: React.ReactNode }) {
  if (!source?.episodeId) return null;
  const hash = source.line ? `#L${source.line}` : "";
  return (
    <Link
      to={`/journal/${source.episodeId}${hash}`}
      className="inline-flex items-center gap-1 text-[12.5px] font-medium text-forest hover:underline"
      onClick={(e) => e.stopPropagation()}
    >
      <BookOpen className="size-3.5" />
      {children ?? "Read the original"}
    </Link>
  );
}

/** Badge for player-added notes: a "Memory", or a "Private" note only its author sees. */
export function UserNoteMark({ private: isPrivate }: { private?: boolean } = {}) {
  return isPrivate ? (
    <Badge tone="plum" title="Only you can see this note">
      <Lock /> Private
    </Badge>
  ) : (
    <Badge tone="gold" title="Added by a player, not imported from the notes">
      <Sparkles /> Memory
    </Badge>
  );
}
