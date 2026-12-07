import { AlertTriangle, Compass, X } from "lucide-react";
import { useState } from "react";
import type { Atlas, AtlasLocation } from "@/app/atlas";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { matches } from "@/lib/utils";

export function UnplacedPanel({
  items,
  canEdit,
  onSelect,
  onPlace,
  onClose,
  atlas,
}: {
  items: AtlasLocation[];
  canEdit: boolean;
  onSelect: (id: string) => void;
  onPlace: (id: string) => void;
  onClose: () => void;
  atlas: Atlas;
}) {
  const [q, setQ] = useState("");
  const shown = items
    .filter((l) => matches(q, l.name, ...l.location.aliases))
    .sort((a, b) => Number(b.status.visited) - Number(a.status.visited) || a.name.localeCompare(b.name));
  const offMap = (l: AtlasLocation) => l.location.mapId === null && !l.location.parentLocationId;

  return (
    <div className="w-[min(340px,calc(var(--vw)*100-24px))] rounded-2xl border border-line bg-panel shadow-float">
      <div className="flex items-start justify-between gap-2 border-b border-line px-4 py-3">
        <div>
          <h2 className="font-book text-[20px] font-semibold">Unplaced locations</h2>
          <p className="text-[12px] text-ink-soft">
            The notes don't establish where these are{canEdit ? ". Place them by hand." : "."}
          </p>
        </div>
        <button onClick={onClose} aria-label="Close" className="rounded p-1 text-ink-faint hover:bg-black/5"><X className="size-4" /></button>
      </div>
      <div className="px-3 pt-3">
        <Input placeholder="Filter…" value={q} onChange={(e) => setQ(e.target.value)} className="h-8" />
      </div>
      <ul className="max-h-[calc(var(--dvh)*46)] space-y-0.5 overflow-y-auto p-2">
        {shown.length === 0 && <li className="p-3 text-[13px] text-ink-faint">Everything in view is placed.</li>}
        {shown.map((l) => (
          <li key={l.location.id} className="group flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-black/[0.03]">
            <button className="min-w-0 flex-1 text-left" onClick={() => onSelect(l.location.id)}>
              <span className="flex items-center gap-1.5">
                <span className="truncate font-book text-[16px] font-semibold">{l.name}</span>
                {l.positionNeeded && <AlertTriangle className="size-3.5 shrink-0 text-rust" aria-label="Updated position needed" />}
              </span>
              <span className="block truncate text-[11.5px] text-ink-faint">
                {l.positionNeeded ? "Updated position needed · " : ""}
                {l.status.visited ? `${l.status.visitCount} visit${l.status.visitCount === 1 ? "" : "s"}` : "named only"}
                {l.location.positionNote ? ` · ${l.location.positionNote}` : ""}
              </span>
            </button>
            {offMap(l) ? (
              <Badge tone="outline" title={l.location.positionNote}>off-map</Badge>
            ) : (
              canEdit && (
                <button
                  onClick={() => onPlace(l.location.id)}
                  className="inline-flex items-center gap-1 rounded-md border border-line bg-card px-2 py-1 text-[12px] font-medium text-forest hover:border-forest"
                >
                  <Compass className="size-3.5" /> Place
                </button>
              )
            )}
          </li>
        ))}
      </ul>
      <p className="border-t border-line px-4 py-2 text-[11.5px] text-ink-faint">{atlas.data.locations.length} places in the atlas</p>
    </div>
  );
}
