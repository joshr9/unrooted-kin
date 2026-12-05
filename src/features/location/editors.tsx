import { Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useCampaign, useCampaignMutations } from "@/app/data";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import {
  Event as EventSchema,
  Location as LocationSchema,
  LocationType,
  type CampaignEvent,
  type Location,
  type NormPoint,
} from "@/domain/schema";
import { uniqueId } from "@/lib/utils";
import { epName } from "@/domain/labels";

const splitList = (s: string) =>
  s.split(",").map((x) => x.trim()).filter(Boolean);

export function EpisodeSelect({ value, onChange, allowNone = true, noneLabel = "No particular episode", id }: { value: string | null; onChange: (v: string | null) => void; allowNone?: boolean; noneLabel?: string; id?: string }) {
  const data = useCampaign();
  const eps = [...data.episodes].sort((a, b) => a.order - b.order);
  return (
    <Select id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
      {/* Without a placeholder the browser would show Episode 1 while nothing is chosen. */}
      {allowNone ? <option value="">{noneLabel}</option> : !value && <option value="" disabled>Pick an episode…</option>}
      {eps.map((e) => (
        <option key={e.id} value={e.id}>
          {epName(e)} — {e.title}
        </option>
      ))}
    </Select>
  );
}
EpisodeSelect.fieldControl = true;

// ── Location ──────────────────────────────────────────────────────────────
export function LocationEditor({
  open,
  onOpenChange,
  location,
  draftPosition,
  mapId,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  location?: Location;
  draftPosition?: NormPoint | null;
  mapId?: string | null;
  onSaved?: (id: string) => void;
}) {
  const data = useCampaign();
  const m = useCampaignMutations();
  const [name, setName] = useState(location?.name ?? "");
  const [aliases, setAliases] = useState(location?.aliases.join(", ") ?? "");
  const [type, setType] = useState<Location["type"]>(location?.type ?? "town");
  const [description, setDescription] = useState(location?.description ?? "");
  const [parent, setParent] = useState(location?.parentLocationId ?? "");
  const [first, setFirst] = useState<string | null>(location?.firstEpisodeId ?? null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const id = location?.id ?? uniqueId(name, new Set(data.locations.map((l) => l.id)));
      const record = LocationSchema.parse({
        ...(location ?? { origin: "user", mapId: mapId ?? null, position: draftPosition ?? null }),
        id,
        name: name.trim(),
        aliases: splitList(aliases),
        type,
        description,
        parentLocationId: parent || null,
        firstEpisodeId: first,
        editedByUser: location ? location.origin === "source" || location.editedByUser : false,
      });
      await m.upsert("locations", [record], location ? "Saving location…" : "Adding location…");
      onSaved?.(id);
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!location) return;
    const dependants = {
      visits: data.visits.filter((v) => v.locationId === location.id).map((v) => v.id),
      changes: data.locationChanges.filter((c) => c.locationId === location.id).map((c) => c.id),
    };
    await m.group(`Deleted place “${location.name}”`, async () => {
      await m.remove("visits", dependants.visits);
      await m.remove("locationChanges", dependants.changes);
      await m.remove("locations", [location.id], "Deleting location…");
    });
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={location ? `Edit ${location.name}` : "New location"}
        description={
          draftPosition
            ? "Placed where you clicked. You can drag it later in edit mode."
            : location?.origin === "source"
              ? "Imported from the notes. Your edits are kept if the notes are re-imported."
              : undefined
        }
      >
        <form onSubmit={submit} className="space-y-4">
          <Field label="Name">
            <Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <Select value={type} onChange={(e) => setType(e.target.value as Location["type"])}>
                {LocationType.options.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </Select>
            </Field>
            <Field label="Inside">
              <Select value={parent} onChange={(e) => setParent(e.target.value)}>
                <option value="">— (top level)</option>
                {data.locations
                  .filter((l) => l.id !== location?.id && !l.parentLocationId)
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
              </Select>
            </Field>
          </div>
          <Field label="Other names" hint="Comma-separated spellings or former names">
            <Input value={aliases} onChange={(e) => setAliases(e.target.value)} />
          </Field>
          <Field label="First appears" hint="Hides this place when viewing earlier episodes">
            <EpisodeSelect value={first} onChange={setFirst} noneLabel="Undated" />
          </Field>
          <Field label="Description">
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <div className="flex items-center justify-between gap-2 pt-2">
            {location ? (
              confirmDelete ? (
                <Button variant="danger" size="sm" onClick={remove}>
                  Delete place, its visits and history
                </Button>
              ) : (
                <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)}>
                  <Trash2 /> Delete
                </Button>
              )
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button variant="primary" type="submit" disabled={busy || !name.trim()}>
                {location ? "Save" : "Add location"}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// Memories live in features/memories; re-exported for existing imports.
export { MemoryDialog } from "../memories/memories";

// ── Event ─────────────────────────────────────────────────────────────────
export function EventEditor({
  open,
  onOpenChange,
  event,
  defaults,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  event?: CampaignEvent;
  defaults?: { locationId?: string | null; episodeId?: string | null };
}) {
  const data = useCampaign();
  const m = useCampaignMutations();
  const [title, setTitle] = useState(event?.title ?? "");
  const [summary, setSummary] = useState(event?.summary ?? "");
  const [kind, setKind] = useState<CampaignEvent["kind"]>(event?.kind ?? "event");
  const [episodeId, setEpisodeId] = useState<string | null>(event?.episodeId ?? defaults?.episodeId ?? null);
  const [locationId, setLocationId] = useState<string>(event?.locationId ?? defaults?.locationId ?? "");
  const [chars, setChars] = useState<string[]>(event?.characterIds ?? []);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!episodeId) return;
    setBusy(true);
    try {
      const record = EventSchema.parse({
        ...(event ?? { origin: "user", loreIds: [], sourceRefs: [] }),
        id: event?.id ?? uniqueId(`evt-user-${title}`, new Set(data.events.map((x) => x.id))),
        title: title.trim(),
        summary,
        kind,
        episodeId,
        locationId: locationId || null,
        characterIds: chars,
        sequence: event?.sequence ?? 9000 + data.events.length,
        editedByUser: event ? event.origin === "source" || event.editedByUser : false,
      });
      await m.upsert("events", [record], "Saving event…");
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={event ? "Edit event" : "New event"} description="Events must belong to an episode so the timeline can place them.">
        <form onSubmit={submit} className="space-y-4">
          <Field label="Title">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Episode">
              <EpisodeSelect value={episodeId} onChange={setEpisodeId} allowNone={false} />
            </Field>
            <Field label="Kind">
              <Select value={kind} onChange={(e) => setKind(e.target.value as CampaignEvent["kind"])}>
                {(["event", "encounter", "discovery", "battle", "departure"] as const).map((k) => (
                  <option key={k} value={k}>{k}</option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Where">
            <Select value={locationId} onChange={(e) => setLocationId(e.target.value)}>
              <option value="">— none</option>
              {[...data.locations].sort((a, b) => a.name.localeCompare(b.name)).map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Summary">
            <Textarea value={summary} onChange={(e) => setSummary(e.target.value)} />
          </Field>
          <Field label="Characters" hint="Hold ⌘/Ctrl to pick several">
            <select
              multiple
              className="h-32 w-full rounded-lg border border-line bg-card p-1 text-sm"
              value={chars}
              onChange={(e) => setChars([...e.target.selectedOptions].map((o) => o.value))}
            >
              {[...data.characters].sort((a, b) => a.name.localeCompare(b.name)).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </Field>
          <div className="flex justify-between gap-2 pt-1">
            {event ? (
              <Button variant="ghost" size="sm" onClick={async () => { await m.remove("events", [event.id]); onOpenChange(false); }}>
                <Trash2 /> Delete
              </Button>
            ) : <span />}
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button variant="primary" type="submit" disabled={busy || !title.trim() || !episodeId}>Save</Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
