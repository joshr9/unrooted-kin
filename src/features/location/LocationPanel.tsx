import { ChevronDown,
  AlertTriangle,
  Check,
  Compass,
  ImagePlus,
  Map as MapIcon,
  MapPinOff,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import type { Atlas } from "@/app/atlas";
import { useCampaignMutations, useImageUrl, useUpload } from "@/app/data";
import { useSession } from "@/app/session";
import { AvatarStack, CertaintyBadge, CharacterAvatar, EpisodeTag, SourceLink, UserNoteMark } from "@/components/campaign";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Location as LocationSchema, MapDef, Visit, type Episode, type Note } from "@/domain/schema";
import { describeFilter } from "@/domain/timeline";
import { readImageSize } from "@/lib/image";
import { cn } from "@/lib/utils";
import { locationContent } from "./content";
import { EpisodeSelect, EventEditor, LocationEditor, MemoryDialog } from "./editors";
import { epName } from "@/domain/labels";

export function LocationPanel({
  atlas,
  locationId,
  onClose,
  onFocusEpisode,
  onOpenMap,
  onStartPlacing,
  compact,
}: {
  atlas: Atlas;
  locationId: string;
  onClose: () => void;
  onFocusEpisode: (episodeId: string) => void;
  onOpenMap: (mapId: string) => void;
  onStartPlacing: (locationId: string) => void;
  compact?: boolean;
}) {
  const { canEdit } = useSession();
  const m = useCampaignMutations();
  const upload = useUpload();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const mapFileRef = useRef<HTMLInputElement>(null);
  const loc = atlas.locations.get(locationId);
  const content = useMemo(() => (loc ? locationContent(atlas, locationId) : null), [atlas, locationId, loc]);
  const img = useImageUrl(loc?.location.imagePath);
  const [editing, setEditing] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [eventOpen, setEventOpen] = useState(false);
  const [editEvent, setEditEvent] = useState<string | null>(null);
  const [addingVisit, setAddingVisit] = useState(false);
  const [visitEp, setVisitEp] = useState<string | null>(null);
  const [visitsOpen, setVisitsOpen] = useState(false);

  if (!loc || !content) {
    return <EmptyState title="Location not found" className="m-4" />;
  }
  const { location, status } = loc;
  const parent = location.parentLocationId ? atlas.lookup(location.parentLocationId) : undefined;
  const currentEp = atlas.filter.mode === "all" ? undefined : atlas.data.episodes.find((e) => e.order === (atlas.filter as { order: number }).order);
  const unplaced = !loc.position && !loc.anchoredToLocationId;

  async function uploadImage(file: File) {
    const path = await upload.mutateAsync({ kind: "locations", file });
    await m.upsert("locations", [LocationSchema.parse({ ...location, imagePath: path, editedByUser: location.origin === "source" || location.editedByUser })], "Saving image…");
  }
  async function uploadLocalMap(file: File) {
    const size = await readImageSize(file);
    const path = await upload.mutateAsync({ kind: "maps", file });
    const id = `map-${location.id}`;
    await m.upsert("maps", [MapDef.parse({ id, origin: "user", name: location.name, kind: "local", parentLocationId: location.id, imagePath: path, ...size })], "Saving local map…");
    onOpenMap(id);
  }
  async function addVisit() {
    if (!visitEp) return;
    const sameEp = atlas.data.visits.filter((v) => v.episodeId === visitEp);
    await m.upsert("visits", [Visit.parse({ id: `visit-user-${Date.now().toString(36)}`, origin: "user", locationId: location.id, episodeId: visitEp, sequence: Math.max(0, ...sameEp.map((v) => v.sequence)) + 1 })], "Recording visit…");
    setAddingVisit(false);
    setVisitEp(null);
  }

  const memory = (n: Note) => (
    <li key={n.id} className={cn("rounded-xl border p-3.5", n.private ? "border-plum/40 bg-plum-wash/50" : "border-gold/40 bg-gold-wash/40")}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <UserNoteMark private={n.private} />
        <span className="text-[11.5px] text-ink-faint">
          {n.authorName || "A player"} · {n.episodeId ? epName(atlas.episodesById.get(n.episodeId)) : "no episode"}
        </span>
      </div>
      <p className="font-hand text-[20px] leading-snug whitespace-pre-wrap text-ink">{n.body}</p>
      {canEdit && (
        <button className="mt-1 text-[12px] text-ink-faint hover:text-rust" onClick={() => m.remove("notes", [n.id])}>
          Remove
        </button>
      )}
    </li>
  );

  return (
    <div className="flex h-full flex-col">
      <div className={cn("shrink-0 px-5", compact ? "pt-1 pb-2" : "pt-4 pb-3")}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="eyebrow">
              {location.type}
              {parent && (
                <>
                  {" · in "}
                  <Link to={`?loc=${parent.id}`} className="hover:text-forest" onClick={(e) => { e.preventDefault(); navigate({ search: mergeSearch({ loc: parent.id }) }); }}>
                    {parent.name}
                  </Link>
                </>
              )}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
              <h2 className={cn("font-serif leading-tight font-semibold", compact ? "text-[26px]" : "text-[30px]")}>{loc.name}</h2>
              {status.visited ? (
                <Badge tone="forest" className="text-[12.5px]"><Check /> Visited</Badge>
              ) : (
                <Badge tone="outline" className="text-[12.5px]">Not visited</Badge>
              )}
            </div>
            {loc.formerNames.length > 0 && <p className="text-[13px] text-ink-soft italic">formerly {loc.formerNames.join(", ")}</p>}
            {content.visitsInView.length > 0 ? (
              <p className="mt-0.5 font-book text-[17px] text-ink-soft italic">
                {visitSpan(content.visitsInView.map((v) => atlas.episodesById.get(v.episodeId)))}
              </p>
            ) : null}
          </div>
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close location">
            <X />
          </Button>
        </div>

        <div className="mt-2 flex flex-wrap gap-1.5">
          {loc.state && <Badge tone="sky">{loc.state}</Badge>}
          {loc.positionNeeded && (
            <Badge tone="rust" title="This place changed position; its new location isn't recorded"><AlertTriangle /> Updated position needed</Badge>
          )}
          {loc.anchoredToLocationId && <Badge tone="neutral">Above {atlas.lookup(loc.anchoredToLocationId)?.name}</Badge>}
          {unplaced && !loc.positionNeeded && <Badge tone="outline"><MapPinOff /> Not placed on a map</Badge>}
          {status.undated && <Badge tone="gold">{content.allVisits.length ? "Undated" : "On the map only"}</Badge>}
          {location.origin === "user" && <UserNoteMark />}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-28">
        {(img.data || canEdit) && (
          <div className="mb-4">
            {img.data ? (
              <img src={img.data} alt={location.name} className="aspect-[16/7] w-full rounded-xl border border-line object-cover" />
            ) : (
              <button onClick={() => fileRef.current?.click()} className="flex aspect-[16/5] w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line text-[13px] text-ink-faint hover:border-forest hover:text-forest">
                <ImagePlus className="size-5" /> Add an image of {location.name}
              </button>
            )}
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && uploadImage(e.target.files[0])} />
          </div>
        )}

        {location.description && <p className="mb-3 text-[13.5px] leading-relaxed text-ink-soft">{location.description}</p>}
        {(unplaced || loc.positionNeeded) && location.positionNote && (
          <p className="mb-3 rounded-lg bg-parchment/70 px-3 py-2 text-[12.5px] text-ink-soft"><Compass className="mr-1 inline size-3.5" />{location.positionNote}</p>
        )}

        <div className="mb-4 flex flex-wrap gap-2">
          {content.localMap ? (
            <Button size="sm" variant="subtle" onClick={() => onOpenMap(content.localMap!.id)}><MapIcon /> Open local map</Button>
          ) : (
            canEdit && content.children.length > 0 && (
              <>
                <Button size="sm" variant="secondary" onClick={() => mapFileRef.current?.click()} disabled={upload.isPending}>
                  <MapIcon /> Upload a map of {location.name}
                </Button>
                <input ref={mapFileRef} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && uploadLocalMap(e.target.files[0])} />
              </>
            )
          )}
          {canEdit && (unplaced || loc.positionNeeded) && location.mapId !== null && (
            <Button size="sm" variant="secondary" onClick={() => onStartPlacing(location.id)}><Compass /> Place on map</Button>
          )}
          {canEdit && <Button size="sm" variant="ghost" onClick={() => setEditing(true)}><Pencil /> Edit</Button>}
        </div>

        {/* Visits */}
        <section className="mb-4">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            {content.allVisits.length > 0 ? (
              <button
                onClick={() => setVisitsOpen((x) => !x)}
                aria-expanded={visitsOpen}
                className="flex min-w-0 items-center gap-1.5 text-left text-[13px] text-ink-soft hover:text-ink"
              >
                <span className="eyebrow shrink-0">Visits</span>
                <span className="truncate">{visitSpan(content.allVisits.map((v) => atlas.episodesById.get(v.episodeId)))}</span>
                <ChevronDown className={cn("size-3.5 shrink-0 transition-transform", visitsOpen && "rotate-180")} />
              </button>
            ) : (
              <h3 className="eyebrow">Visits</h3>
            )}
            {canEdit && !addingVisit && (
              <button className="shrink-0 text-[12px] font-medium text-forest" onClick={() => { setAddingVisit(true); setVisitsOpen(true); }}>+ Add visit</button>
            )}
          </div>
          {content.allVisits.length === 0 && !addingVisit && <p className="text-[13px] text-ink-faint">No visits recorded — named in the notes only.</p>}
          <div className={cn("flex flex-wrap gap-1.5", !visitsOpen && "hidden")}>
            {content.allVisits.map((v) => {
              const ep = atlas.episodesById.get(v.episodeId);
              const inView = content.visitsInView.includes(v);
              return (
                <span key={v.id} className="group inline-flex items-center">
                  <button
                    onClick={() => onFocusEpisode(v.episodeId)}
                    title={[ep?.title, v.note].filter(Boolean).join(" — ")}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[12px] transition-colors",
                      inView ? "border-forest/30 bg-forest-wash text-forest-deep" : "border-line text-ink-faint",
                    )}
                  >
                    {epName(ep, true)}
                    {v.sequence > 1 && <span className="text-ink-faint"> · stop {v.sequence}</span>}
                  </button>
                  {canEdit && (
                    <button aria-label="Remove visit" className="ml-0.5 hidden text-ink-faint group-hover:inline hover:text-rust" onClick={() => m.remove("visits", [v.id])}>
                      <Trash2 className="size-3" />
                    </button>
                  )}
                </span>
              );
            })}
          </div>
          {addingVisit && (
            <div className="mt-2 flex gap-2">
              <EpisodeSelect value={visitEp} onChange={setVisitEp} allowNone noneLabel="Choose episode…" />
              <Button size="sm" variant="primary" onClick={addVisit} disabled={!visitEp}>Add</Button>
              <Button size="sm" variant="ghost" onClick={() => setAddingVisit(false)}>Cancel</Button>
            </div>
          )}
        </section>

        {loc.appliedChanges.length > 0 && (
          <section className="mb-4">
            <h3 className="eyebrow mb-1.5">History</h3>
            <ol className="space-y-1.5 border-l border-line pl-3">
              {loc.appliedChanges.map((c) => (
                <li key={c.id} className="text-[13px]">
                  <span className="font-medium text-ink">{epName(atlas.episodesById.get(c.episodeId))}:</span>{" "}
                  <span className="text-ink-soft">{[c.name && `renamed ${c.name}`, c.state].filter(Boolean).join(" — ")}</span>
                  {c.positionUnknown && !c.position && <span className="text-rust"> (position not recorded)</span>}
                  <div><SourceLink source={c.sourceRefs[0]} /></div>
                </li>
              ))}
            </ol>
          </section>
        )}

        <Tabs defaultValue="events">
          {/* Tabs stay reachable while scrolling a long history. */}
          <TabsList className="sticky top-0 z-10 -mx-5 bg-panel px-5">
            <TabsTrigger value="events">Events</TabsTrigger>
            <TabsTrigger value="people">People</TabsTrigger>
            <TabsTrigger value="lore">Lore</TabsTrigger>
          </TabsList>

          <TabsContent value="events" className="pt-4">
            <div className="mb-3 flex items-baseline justify-between">
              <h3 className="font-serif text-[24px] font-semibold">What happened here</h3>
              {canEdit && <button className="text-[12px] font-medium text-forest" onClick={() => setEventOpen(true)}>+ Event</button>}
            </div>
            <p className="mb-3 text-[12px] text-ink-faint">{describeFilter(atlas.filter, atlas.data.episodes)}</p>
            {content.events.length === 0 && content.notes.dated.length === 0 ? (
              <EmptyState title="Nothing recorded here in this view" className="py-6">
                Try “All history” on the timeline.
              </EmptyState>
            ) : (
              <ol className="relative space-y-3 before:absolute before:top-3 before:bottom-3 before:left-[5px] before:w-px before:bg-line">
                {content.events.map((e) => {
                  const ep = atlas.episodesById.get(e.episodeId);
                  const chars = e.characterIds.map((id) => atlas.charactersById.get(id)!).filter(Boolean);
                  const sub = e.locationId !== location.id ? atlas.lookup(e.locationId!) : null;
                  return (
                    <li key={e.id} className="relative pl-6">
                      <span className="absolute top-5 left-0 size-[11px] rounded-full border-2 border-panel bg-forest" />
                      <article className="rounded-xl border border-line bg-card/70 p-3.5 shadow-soft">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <EpisodeTag episode={ep} />
                            <h4 className="mt-0.5 font-book text-[19px] leading-snug font-semibold">{e.title}</h4>
                            {sub && <p className="text-[12px] text-ink-faint">at {sub.name}</p>}
                          </div>
                          {chars.length > 0 && <AvatarStack characters={chars} max={3} />}
                        </div>
                        <p className="mt-1 text-[13.5px] leading-relaxed text-ink-soft">{e.summary}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                          {e.loreIds.map((id) => atlas.loreById.get(id)).filter(Boolean).map((l) => (
                            <Link key={l!.id} to={`/lore/${l!.id}`} className="text-[12px] text-ink-faint hover:text-forest">#{l!.title}</Link>
                          ))}
                          <span className="flex-1" />
                          <SourceLink source={e.sourceRefs[0]} />
                          {e.origin === "user" && <UserNoteMark />}
                          {canEdit && <button className="text-[12px] text-ink-faint hover:text-ink" onClick={() => setEditEvent(e.id)}>Edit</button>}
                        </div>
                      </article>
                    </li>
                  );
                })}
              </ol>
            )}
            {(content.notes.dated.length > 0 || content.notes.undated.length > 0) && (
              <div className="mt-5">
                <h3 className="eyebrow mb-2">Memories</h3>
                <ul className="space-y-2">{content.notes.dated.map(memory)}</ul>
                {content.notes.undated.length > 0 && (
                  <>
                    <p className="mt-3 mb-1.5 text-[12px] text-ink-faint">Not tied to an episode</p>
                    <ul className="space-y-2">{content.notes.undated.map(memory)}</ul>
                  </>
                )}
              </div>
            )}
          </TabsContent>

          <TabsContent value="people" className="pt-4">
            {content.people.length === 0 ? (
              <EmptyState title="No one recorded here in this view" className="py-6" />
            ) : (
              <ul className="space-y-2">
                {content.people.map(({ character, last, count }) => (
                  <li key={character.id}>
                    <Link to={`/characters/${character.id}`} className="flex gap-3 rounded-xl border border-line bg-card/60 p-3 hover:border-line-strong">
                      <CharacterAvatar character={character} size={40} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-book text-[18px] leading-tight font-semibold">{character.name}</p>
                          {character.kind === "party" && <Badge tone="forest">Kin</Badge>}
                          {character.identityFlag && <Badge tone="gold" title={character.identityFlag}>?</Badge>}
                        </div>
                        <p className="line-clamp-2 text-[13px] text-ink-soft">{character.description}</p>
                        <p className="mt-1 text-[12px] text-ink-faint">
                          Last here: {epName(atlas.episodesById.get(last.episodeId))} — {last.title}
                          {count > 1 && ` · ${count} appearances`}
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>

          <TabsContent value="lore" className="pt-4">
            {content.lore.length === 0 ? (
              <EmptyState title="No lore tied to this place in this view" className="py-6" />
            ) : (
              <ul className="space-y-2.5">
                {content.lore.map(({ lore, beats }) => (
                  <li key={lore.id} className="rounded-xl border border-line bg-card/60 p-3.5">
                    <Link to={`/lore/${lore.id}`} className="group">
                      <p className="eyebrow">{lore.kind === "thread" ? "story thread" : lore.kind}</p>
                      <p className="font-book text-[18px] font-semibold group-hover:text-forest">{lore.title}</p>
                    </Link>
                    <p className="text-[13px] text-ink-soft">{lore.summary}</p>
                    {beats.length > 0 && (
                      <ul className="mt-2 space-y-1.5">
                        {beats.map((b) => (
                          <li key={b.id} className="flex items-start gap-2 text-[13px]">
                            <CertaintyBadge certainty={b.certainty} />
                            <span className="text-ink-soft">{b.text}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>
        </Tabs>
      </div>

      {!compact && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-panel via-panel to-transparent px-5 pt-6 pb-4">
          <Button variant="primary" size="lg" className="pointer-events-auto w-full" onClick={() => setMemoryOpen(true)}>
            <Plus /> Add a memory
          </Button>
        </div>
      )}

      {editing && <LocationEditor open onOpenChange={setEditing} location={location} />}
      {memoryOpen && (
        <MemoryDialog open onOpenChange={setMemoryOpen} target={{ locationId: location.id, label: loc.name }} defaultEpisodeId={currentEp?.id ?? null} />
      )}
      {eventOpen && <EventEditor open onOpenChange={setEventOpen} defaults={{ locationId: location.id, episodeId: currentEp?.id ?? null }} />}
      {editEvent && (
        <EventEditor open onOpenChange={(o) => !o && setEditEvent(null)} event={atlas.data.events.find((e) => e.id === editEvent)} />
      )}
    </div>
  );
}

function visitSpan(episodes: (Episode | undefined)[]) {
  const nums = [...new Set(episodes.map((e) => epName(e).replace("Episode ", "")))];
  if (nums.length === 1) return `Episode ${nums[0]}${episodes.length > 1 ? ` · ${episodes.length} stops` : ""}`;
  return nums.length <= 4
    ? `Episodes ${nums.join(", ")}`
    : `Episodes ${nums[0]}–${nums[nums.length - 1]} · ${episodes.length} visits`;
}

function mergeSearch(patch: Record<string, string>) {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) p.set(k, v);
  return `?${p.toString()}`;
}
