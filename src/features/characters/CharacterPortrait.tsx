import { useImageUrl } from "@/app/data";
import { AVATAR_TONES, characterTone } from "@/components/campaign";
import { initials, portraitCrop, type CastEntry } from "@/domain/characters";
import { cn } from "@/lib/utils";
import "./characters.css";

export type PortraitSize = "kin" | "tile" | "thumb" | "hero" | "rel" | "mini";

/** Atlas zoom and initials size per use. Thumbs are fixed boxes; the rest fill their column at 3:4. */
const SPEC: Record<PortraitSize, { zoom: number; font: number; box: string }> = {
  kin: { zoom: 8, font: 44, box: "w-full aspect-[3/4] rounded-[6px]" },
  tile: { zoom: 8, font: 30, box: "w-full aspect-[3/4] rounded-[6px]" },
  hero: { zoom: 5, font: 80, box: "w-full aspect-[3/4] rounded-[6px]" },
  thumb: { zoom: 8, font: 13, box: "h-[52px] w-[40px] shrink-0 rounded-[4px]" },
  rel: { zoom: 9, font: 12, box: "h-[46px] w-[36px] shrink-0 rounded-[4px]" },
  /** Faction member faces on a Lore lane. */
  mini: { zoom: 8, font: 7, box: "h-[21px] w-[16px] shrink-0 rounded-[3px]" },
};

/**
 * A character's portrait: the uploaded image if there is one; otherwise a crop of the atlas
 * around where they were first met with their initials; otherwise initials on their tone.
 */
export function CharacterPortrait({
  entry,
  size,
  flag,
  className,
}: {
  entry: Pick<CastEntry, "character" | "metPos">;
  size: PortraitSize;
  /** Show the small "?" for an uncertain identity. */
  flag?: boolean;
  className?: string;
}) {
  const { character: c, metPos } = entry;
  const img = useImageUrl(c.portraitPath);
  const spec = SPEC[size];
  const atlas = !img.data && metPos;
  return (
    <span
      className={cn("ch-img relative block overflow-hidden", spec.box, className)}
      style={{ background: AVATAR_TONES[characterTone(c.id)] }}
    >
      {img.data ? (
        <img src={img.data} alt="" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <>
          {atlas && (
            <>
              <span aria-hidden className="ch-atlas absolute inset-0" style={portraitCrop(c.id, metPos, spec.zoom)} />
              <span aria-hidden className="ch-scrim absolute inset-0" />
            </>
          )}
          <span
            aria-hidden
            className={cn("absolute inset-0 grid place-items-center font-serif font-semibold tracking-[0.06em]", atlas ? "ch-ini-atlas" : "ch-ini-plain")}
            style={{ fontSize: spec.font }}
          >
            {initials(c.name) || "?"}
          </span>
        </>
      )}
      {flag && c.identityFlag && (
        <span
          title="Uncertain identity"
          className="absolute top-2 right-2 flex h-5 items-center rounded-[10px] bg-[#fbf9f4]/90 px-[7px] font-sans text-[11px] text-[#7a5d1f]"
        >
          ?<span className="sr-only">Uncertain identity</span>
        </span>
      )}
    </span>
  );
}
