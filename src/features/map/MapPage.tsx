import {
  ChevronRight,
  HelpCircle,
  Info,
  Layers,
  MapPin,
  MapPinOff,
  Map as MapIcon,
  Maximize,
  Minus,
  MousePointerClick,
  Pencil,
  Plus,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useAtlas, useTimeline, type AtlasLocation } from "@/app/atlas";
import { useCampaignMutations, useImageUrl } from "@/app/data";
import { useSession } from "@/app/session";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { LocationChange, Location as LocationSchema, type NormPoint } from "@/domain/schema";
import { journeySegments } from "@/domain/routes";
import { place } from "@/domain/timeline";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { cn } from "@/lib/utils";
import { LocationEditor } from "../location/editors";
import { LocationPanel } from "../location/LocationPanel";
import { TimelineBar } from "../timeline/TimelineBar";
import { BottomSheet } from "./BottomSheet";
import { MapCanvas, type CanvasPin } from "./MapCanvas";
import { MapLegend } from "./MapLegend";
import { UnplacedPanel } from "./UnplacedPanel";

export function MapPage() {
  const { canEdit } = useSession();
  const { filter } = useTimeline();
  const atlas = useAtlas(filter);
  const m = useCampaignMutations();
  const [params, setParams] = useSearchParams();
  const isDesktop = useMediaQuery("(min-width: 1024px)");

  const worldMap = atlas.data.maps.find((x) => x.kind === "world") ?? atlas.data.maps[0];
  const mapDef = atlas.data.maps.find((x) => x.id === params.get("map")) ?? worldMap;
  const selectedId = params.get("loc");
  const image = useImageUrl(mapDef?.imagePath);
  // MapLibre only asks for the artwork once its style and workers are up. Request it now so it
  // downloads meanwhile; MapLibre's own request then comes from the browser cache.
  useEffect(() => {
    if (image.data) fetch(image.data).catch(() => undefined);
  }, [image.data]);

  // Travel routes are shown only while "Our journey" is switched on (kept in the URL).
  const journeyOn = params.get("journey") === "1";
  const setJourneyOn = (on: boolean) => setParam({ journey: on ? "1" : null });
  const [editMode, setEditMode] = useState(false);
  const [placing, setPlacing] = useState<string | "new" | null>(null);
  const [draft, setDraft] = useState<NormPoint | null>(null);
  const [unplacedOpen, setUnplacedOpen] = useState(false);
  const [fitSignal, setFitSignal] = useState(0);
  const [showAllPlaces, setShowAllPlaces] = useState(true);
  const [legendOpen, setLegendOpen] = useState(false);
  // Show/hide all place icons (remembered per browser). The selected place always keeps its pin.
  const [showMarkers, setShowMarkersState] = useState(() => localStorage.getItem("unrooted-kin:markers") !== "off");
  const setShowMarkers = (on: boolean) => {
    setShowMarkersState(on);
    localStorage.setItem("unrooted-kin:markers", on ? "on" : "off");
  };

  const setParam = useCallback(
    (patch: Record<string, string | null>) =>
      setParams((p) => {
        const n = new URLSearchParams(p);
        for (const [k, v] of Object.entries(patch)) (v === null ? n.delete(k) : n.set(k, v));
        return n;
      }),
    [setParams],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPlacing(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Which locations belong on this map, and where they are under the current filter.
  const onThisMap = useCallback((l: AtlasLocation) => !!mapDef && l.mapId === mapDef.id, [mapDef]);

  // Stops made in the selected episode itself (highlighted in both "through" and "only" modes).
  const episodeStops = useMemo(() => {
    if (filter.mode === "all") return new Map<string, number[]>();
    const out = new Map<string, number[]>();
    for (const v of atlas.data.visits) {
      if (atlas.index.get(v.episodeId) !== filter.order) continue;
      out.set(v.locationId, [...(out.get(v.locationId) ?? []), v.sequence]);
    }
    return out;
  }, [atlas, filter]);

  // Hover-card details: visits in view and the latest thing that happened (incl. places inside).
  const hoverInfo = useMemo(() => {
    const info = new Map<string, { meta: string; latest?: string }>();
    const parentOf = new Map(atlas.data.locations.map((l) => [l.id, l.parentLocationId]));
    const top = (id: string) => {
      let cur = id;
      for (let i = 0; i < 5 && parentOf.get(cur); i++) cur = parentOf.get(cur)!;
      return cur;
    };
    const latestEvent = new Map<string, { order: number; seq: number; title: string }>();
    for (const e of atlas.data.events) {
      if (!e.locationId || place(e.episodeId, filter, atlas.index) !== "in") continue;
      const o = atlas.index.get(e.episodeId) ?? 0;
      for (const id of new Set([e.locationId, top(e.locationId)])) {
        const prev = latestEvent.get(id);
        if (!prev || o > prev.order || (o === prev.order && e.sequence > prev.seq)) latestEvent.set(id, { order: o, seq: e.sequence, title: e.title });
      }
    }
    for (const l of atlas.locations.values()) {
      const vs = atlas.data.visits
        .filter((v) => v.locationId === l.location.id && place(v.episodeId, filter, atlas.index) === "in")
        .map((v) => atlas.episodesById.get(v.episodeId)?.number ?? 0)
        .sort((a, b) => a - b);
      const uniq = [...new Set(vs)];
      const meta = !uniq.length
        ? l.status.visited ? "" : "Not visited yet"
        : uniq.length === 1
          ? `Episode ${uniq[0]}`
          : `Episodes ${uniq[0]}–${uniq[uniq.length - 1]} · ${vs.length} visits`;
      info.set(l.location.id, { meta, latest: latestEvent.get(l.location.id)?.title });
    }
    return info;
  }, [atlas, filter]);

  // The Kin token stands at the latest placed stop in view.
  const party = useMemo(() => {
    const vs = atlas.data.visits
      .filter((v) => place(v.episodeId, filter, atlas.index) === "in")
      .sort((a, b) => (atlas.index.get(b.episodeId)! - atlas.index.get(a.episodeId)!) || b.sequence - a.sequence);
    for (const v of vs) {
      const l = atlas.locations.get(v.locationId);
      if (l?.position && onThisMap(l)) {
        const ep = atlas.episodesById.get(v.episodeId);
        return { position: l.position, label: `The Kin · ${l.name}${ep ? ` · Ep. ${ep.number}` : ""}` };
      }
    }
    return null;
  }, [atlas, filter, onThisMap]);

  const pins: CanvasPin[] = useMemo(() => {
    const out: CanvasPin[] = [];
    for (const l of atlas.locations.values()) {
      if (!l.position || !onThisMap(l) || !l.status.known) continue;
      out.push({
        id: l.location.id,
        name: l.name,
        position: l.position,
        visited: l.status.visited,
        namedOnly: !l.status.visited,
        mapOnly: !l.status.visited && l.status.undated,
        type: l.location.type,
        active: episodeStops.has(l.location.id),
        meta: hoverInfo.get(l.location.id)?.meta,
        latest: hoverInfo.get(l.location.id)?.latest,
        draggable: l.positionTarget !== null,
        stopNumbers: episodeStops.get(l.location.id),
      });
    }
    return out;
  }, [atlas, onThisMap, episodeStops, hoverInfo]);

  const { segments } = useMemo(() => {
    let visits = atlas.data.visits.filter((v) => place(v.episodeId, filter, atlas.index) === "in");
    if (filter.mode === "episode") {
      // Include the stop the Kin set out from, so the arrival leg is visible.
      const before = atlas.data.visits
        .filter((v) => (atlas.index.get(v.episodeId) ?? 0) < filter.order)
        .sort((a, b) => (atlas.index.get(b.episodeId)! - atlas.index.get(a.episodeId)!) || b.sequence - a.sequence)[0];
      if (before) visits = [before, ...visits];
    }
    return journeySegments(
      visits,
      (locationId) => {
        const l = atlas.locations.get(locationId);
        return {
          position: l?.position ?? null,
          onThisMap: !!l && onThisMap(l),
          positionNeeded: !!l?.positionNeeded,
        };
      },
      atlas.index,
    );
  }, [atlas, filter, onThisMap]);

  const unplaced = useMemo(
    () =>
      [...atlas.locations.values()].filter((l) => {
        if (!l.status.known || l.position || l.anchoredToLocationId) return false;
        if (mapDef?.kind === "local") return l.location.parentLocationId === mapDef.parentLocationId;
        return !l.location.parentLocationId;
      }),
    [atlas, mapDef],
  );

  async function savePosition(locationId: string, p: NormPoint) {
    const l = atlas.locations.get(locationId);
    if (!l || !mapDef) return;
    const target = l.positionTarget ?? { kind: "location" as const, id: locationId };
    if (target.kind === "change") {
      const change = atlas.data.locationChanges.find((c) => c.id === target.id)!;
      await m.upsert("locationChanges", [LocationChange.parse({ ...change, position: p, positionUnknown: false, editedByUser: true })], "Saving new position…");
    } else {
      await m.upsert(
        "locations",
        [LocationSchema.parse({ ...l.location, mapId: mapDef.id, position: p, editedByUser: l.location.origin === "source" || l.location.editedByUser })],
        "Saving position…",
      );
    }
  }

  async function handlePlace(p: NormPoint) {
    if (placing === "new") {
      setDraft(p);
    } else if (placing) {
      await savePosition(placing, p);
      setParam({ loc: placing });
    }
    setPlacing(null);
  }

  const select = (id: string) => setParam({ loc: id });
  const focusEpisode = (episodeId: string) =>
    setParams((p) => {
      const n = new URLSearchParams(p);
      n.set("t", "episode");
      n.set("ep", episodeId);
      return n;
    });
  const openMap = (id: string) => setParam({ map: id === worldMap?.id ? null : id, loc: null });

  const parentOfMap = mapDef?.parentLocationId ? atlas.lookup(mapDef.parentLocationId) : null;
  const selectedOnOtherMap = selectedId && atlas.locations.get(selectedId) && !atlas.locations.get(selectedId)!.position;

  const panel = (compact: boolean) => selectedId ? (
    <LocationPanel
      key={selectedId}
      atlas={atlas}
      locationId={selectedId}
      onClose={() => setParam({ loc: null })}
      onFocusEpisode={focusEpisode}
      onOpenMap={openMap}
      onStartPlacing={(id) => {
        setEditMode(true);
        setPlacing(id);
      }}
      compact={compact}
    />
  ) : null;

  if (!mapDef) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <EmptyState icon={<MapIcon />} title="This campaign is empty">
          {canEdit ? (
            <>Open <Link to="/settings" className="font-medium text-forest underline">Settings → Source notes</Link> to import Episodes 1–54, then upload the world map.</>
          ) : (
            "Ask an owner or editor to import the campaign notes."
          )}
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="relative flex h-full min-h-0">
      <div className="relative min-w-0 flex-1">
        <MapCanvas
          mapKey={mapDef.id}
          size={{ width: mapDef.width, height: mapDef.height }}
          imageUrl={image.data ?? null}
          pins={pins}
          segments={segments}
          showJourney={journeyOn}
          party={party}
          animateOrder={filter.mode === "all" ? null : filter.order}
          showAllPlaces={showAllPlaces || editMode}
          showMarkers={showMarkers}
          selectedId={selectedId}
          editMode={editMode}
          placing={placing !== null}
          onSelect={select}
          onMove={savePosition}
          onPlace={handlePlace}
          fitSignal={fitSignal}
        />

        {/* Top-left: map switcher */}
        <div className="pointer-events-none absolute top-3 left-3 z-[500] flex max-w-[calc(100%-24px)] flex-wrap items-center gap-2">
          <nav aria-label="Maps" className="pointer-events-auto flex items-center rounded-xl border border-line bg-panel/95 p-1 shadow-soft">
            <button
              onClick={() => openMap(worldMap!.id)}
              className={cn("rounded-lg px-3 py-1.5 font-book text-[16px] font-semibold", mapDef.kind === "world" ? "bg-forest text-on-accent" : "text-ink-soft hover:text-ink")}
            >
              {worldMap?.name ?? "World"}
            </button>
            {parentOfMap && (
              <>
                <ChevronRight className="mx-0.5 size-4 text-ink-faint" />
                <span className="rounded-lg bg-forest px-3 py-1.5 font-book text-[16px] font-semibold text-on-accent">{parentOfMap.name}</span>
              </>
            )}
          </nav>
          {mapDef.hasBakedInPins && image.data && (
            <span
              tabIndex={0}
              className="group pointer-events-auto relative inline-flex size-8 items-center justify-center rounded-lg border border-line bg-panel/90 text-ink-faint shadow-soft hover:text-ink focus:text-ink"
              aria-label="About the map artwork"
            >
              <Info className="size-4" />
              <span className="invisible absolute top-10 left-0 w-64 rounded-lg border border-line bg-panel p-2.5 text-[12px] leading-snug text-ink-soft opacity-0 shadow-float transition-opacity group-hover:visible group-hover:opacity-100 group-focus:visible group-focus:opacity-100">
                The icons printed on this screenshot aren't interactive. Green pins are. A clean export (pins hidden in LegendKeeper) can replace it in Settings → Maps.
              </span>
            </span>
          )}
        </div>

        {/* Top-right: what's shown, and editing */}
        <div className="absolute top-3 right-3 z-[500] flex flex-col items-end gap-2">
          <div className="flex gap-1 rounded-xl border border-line bg-panel/95 p-1 shadow-soft">
            <ToolButton label="What the map shows" pressed={legendOpen} onClick={() => setLegendOpen((x) => !x)}>
              <HelpCircle />
            </ToolButton>
            <ToolButton label={showMarkers ? "Hide place icons" : "Show place icons"} pressed={showMarkers} onClick={() => setShowMarkers(!showMarkers)}>
              {showMarkers ? <MapPin /> : <MapPinOff />}
            </ToolButton>
            {showMarkers && (
              <ToolButton label={showAllPlaces ? "Show only places the Kin have visited" : "Show every place on the map"} pressed={showAllPlaces} onClick={() => setShowAllPlaces((x) => !x)}>
                <Layers />
              </ToolButton>
            )}
            {canEdit && (
              <ToolButton label={editMode ? "Leave edit mode" : "Edit pins"} pressed={editMode} onClick={() => { setEditMode((x) => !x); setPlacing(null); }}>
                <Pencil />
              </ToolButton>
            )}
          </div>
          {editMode && canEdit && (
            <div className="flex flex-col items-end gap-2">
              <Button size="sm" variant="primary" className="shadow-soft" onClick={() => setPlacing("new")}>
                <Plus /> Add location
              </Button>
              <Button size="sm" variant="secondary" className="shadow-soft" onClick={() => setUnplacedOpen((x) => !x)} aria-expanded={unplacedOpen}>
                Unplaced <Badge tone={unplaced.length ? "gold" : "neutral"}>{unplaced.length}</Badge>
              </Button>
            </div>
          )}
          {!editMode && unplaced.length > 0 && (
            <button className="rounded-full bg-panel/85 px-2.5 py-1 text-[11.5px] text-ink-soft shadow-soft hover:text-ink" onClick={() => setUnplacedOpen((x) => !x)} aria-expanded={unplacedOpen}>
              {unplaced.length} places not on the map
            </button>
          )}
          {legendOpen && <MapLegend onClose={() => setLegendOpen(false)} />}
          {unplacedOpen && (
            <UnplacedPanel
              items={unplaced}
              canEdit={canEdit}
              onSelect={(id) => select(id)}
              onPlace={(id) => { setEditMode(true); setPlacing(id); setUnplacedOpen(false); }}
              onClose={() => setUnplacedOpen(false)}
              atlas={atlas}
            />
          )}
        </div>

        {placing && (
          <div className="absolute top-16 left-1/2 z-[600] flex -translate-x-1/2 items-center gap-2 rounded-xl bg-ink px-3.5 py-2 text-[13px] text-ivory shadow-float">
            <MousePointerClick className="size-4" />
            {placing === "new" ? "Click the map where the new location is" : `Click the map to place ${atlas.locations.get(placing)?.name}`}
            <button className="ml-1 rounded p-0.5 hover:bg-card/15" onClick={() => setPlacing(null)} aria-label="Cancel placing">
              <X className="size-4" />
            </button>
          </div>
        )}
        {selectedOnOtherMap && !placing && (
          <div className="absolute top-16 left-1/2 z-[500] -translate-x-1/2 rounded-lg border border-line bg-panel/95 px-3 py-1.5 text-[12.5px] text-ink-soft shadow-soft">
            {atlas.locations.get(selectedId!)!.name} isn't placed on this map yet
          </div>
        )}

        {/* Bottom: timeline. On phones it sits above the sheet's peek. */}
        <div
          className={cn(
            "pointer-events-none absolute inset-x-3 z-[500] flex justify-center",
            isDesktop ? "bottom-4" : selectedId ? "bottom-[124px]" : "bottom-3",
          )}
        >
          <TimelineBar className="w-full max-w-[860px]" journeyOn={journeyOn} onJourneyChange={setJourneyOn} />
        </div>

        {/* Camera: fit and zoom */}
        <div className={cn("absolute right-3 z-[500] flex flex-col gap-2", isDesktop ? "bottom-4" : "top-1/3")}>
          <div className="flex flex-col overflow-hidden rounded-xl border border-line bg-panel/95 shadow-soft">
            <CamButton label="Show the whole map" onClick={() => setFitSignal((x) => x + 1)}>
              <Maximize className="size-4" />
            </CamButton>
          </div>
          <div className="hidden flex-col overflow-hidden rounded-xl border border-line bg-panel/95 shadow-soft lg:flex">
            <ZoomButtons />
          </div>
        </div>
      </div>

      {isDesktop ? (
        selectedId && (
          <aside className="parchment relative w-[440px] shrink-0 border-l border-line bg-panel xl:w-[470px]" aria-label="Location details">
            {panel(false)}
          </aside>
        )
      ) : (
        <BottomSheet open={!!selectedId} onClose={() => setParam({ loc: null })}>
          {(expanded) => panel(!expanded)}
        </BottomSheet>
      )}

      {draft && (
        <LocationEditor
          open
          onOpenChange={(o) => !o && setDraft(null)}
          draftPosition={draft}
          mapId={mapDef.id}
          onSaved={(id) => setParam({ loc: id })}
        />
      )}
    </div>
  );
}

function ToolButton({ label, pressed, onClick, children }: { label: string; pressed?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "group relative inline-flex size-9 items-center justify-center rounded-lg transition-colors [&_svg]:size-[18px]",
        pressed ? "bg-forest-wash text-forest-deep" : "text-ink-soft hover:bg-black/5 hover:text-ink",
      )}
    >
      {children}
      {/* A real label on hover/focus, not just the browser's slow tooltip. */}
      <span
        aria-hidden
        className="pointer-events-none absolute top-full right-0 z-10 mt-1.5 rounded-md bg-ink px-2 py-1 text-[12px] whitespace-nowrap text-panel opacity-0 shadow-soft transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        {label}
      </span>
    </button>
  );
}

function CamButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button aria-label={label} title={label} onClick={onClick} className="flex size-9 items-center justify-center border-b border-line text-ink-soft last:border-0 hover:bg-black/5 hover:text-ink">
      {children}
    </button>
  );
}

/** Zoom buttons outside the map talk to it through a window event handled in MapCanvas. */
function ZoomButtons() {
  const zoom = (d: number) => window.dispatchEvent(new CustomEvent("atlas-zoom", { detail: d }));
  return (
    <>
      <button aria-label="Zoom in" className="p-2.5 text-ink-soft hover:bg-black/5 hover:text-ink" onClick={() => zoom(1)}>
        <Plus className="size-4" />
      </button>
      <span className="h-px bg-line" />
      <button aria-label="Zoom out" className="p-2.5 text-ink-soft hover:bg-black/5 hover:text-ink" onClick={() => zoom(-1)}>
        <Minus className="size-4" />
      </button>
    </>
  );
}
