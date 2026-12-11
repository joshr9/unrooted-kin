// Editing an episode's key moments in place: fix a headline, rewrite a summary, change the kind or
// the place, reorder, add a moment the sort missed, or drop one it got wrong. One save, one undo.
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useCampaign, useCampaignMutations } from "@/app/data";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Event as EventSchema, EventKind, type CampaignEvent } from "@/domain/schema";
import { uniqueId } from "@/lib/utils";

type Row = CampaignEvent & { isNew?: boolean };

export function MomentsEditor({ episodeId, events, label, onDone }: { episodeId: string; events: CampaignEvent[]; label: string; onDone: () => void }) {
  const data = useCampaign();
  const m = useCampaignMutations();
  const [rows, setRows] = useState<Row[]>(() => events.map((e) => ({ ...e })));
  const [busy, setBusy] = useState(false);
  const places = [...data.locations].sort((a, b) => a.name.localeCompare(b.name));

  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const move = (i: number, by: -1 | 1) =>
    setRows((rs) => {
      const j = i + by;
      if (j < 0 || j >= rs.length) return rs;
      const next = [...rs];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
  const add = () => {
    const taken = new Set([...data.events.map((e) => e.id), ...rows.map((r) => r.id)]);
    const id = uniqueId(`evt-${episodeId}-${Date.now().toString(36)}`, taken);
    setRows((rs) => [...rs, { ...EventSchema.parse({ id, origin: "user", episodeId, title: "", locationId: rs.at(-1)?.locationId ?? null }), isNew: true }]);
  };

  const kept = rows.filter((r) => r.title.trim());
  const removed = events.filter((e) => !kept.some((r) => r.id === e.id));

  async function save() {
    setBusy(true);
    const records = kept.map(({ isNew: _new, ...r }, i) =>
      EventSchema.parse({
        ...r,
        title: r.title.trim(),
        summary: r.summary.trim(),
        sequence: i + 1,
        // An edited source record survives the next import of the notes.
        editedByUser: r.origin === "source" || r.editedByUser,
      }),
    );
    try {
      await m.group(`Edited the key moments of ${label}`, async () => {
        if (removed.length) await m.remove("events", removed.map((e) => e.id), "Removing moments…");
        if (records.length) await m.upsert("events", records, "Saving moments…");
      });
      onDone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-8">
      <ol className="space-y-3">
        {rows.map((r, i) => (
          <li key={r.id} className="rounded-xl border border-(--j-line) bg-(--j-raised) p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Select aria-label="Kind" value={r.kind} onChange={(e) => set(i, { kind: e.target.value as Row["kind"] })} className="h-8 w-[130px] text-sm">
                {EventKind.options.map((k) => <option key={k} value={k}>{k}</option>)}
              </Select>
              <Select aria-label="Place" value={r.locationId ?? ""} onChange={(e) => set(i, { locationId: e.target.value || null })} className="h-8 min-w-0 flex-1 text-sm">
                <option value="">No place</option>
                {places.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </Select>
              <span className="flex gap-0.5">
                <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="rounded p-1 text-(--j-soft) hover:text-(--j-body) disabled:opacity-30"><ArrowUp className="size-4" /></button>
                <button type="button" aria-label="Move down" disabled={i === rows.length - 1} onClick={() => move(i, 1)} className="rounded p-1 text-(--j-soft) hover:text-(--j-body) disabled:opacity-30"><ArrowDown className="size-4" /></button>
                <button type="button" aria-label={`Remove ${r.title || "this moment"}`} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} className="rounded p-1 text-(--j-soft) hover:text-rust"><Trash2 className="size-4" /></button>
              </span>
            </div>
            <Input aria-label="Headline" value={r.title} onChange={(e) => set(i, { title: e.target.value })} placeholder="Headline, e.g. The fake villains of New Dark" className="mt-2 font-semibold" autoFocus={r.isNew} />
            <Textarea aria-label="What happened" value={r.summary} onChange={(e) => set(i, { summary: e.target.value })} placeholder="What happened, in a sentence or two" rows={2} className="mt-2" />
          </li>
        ))}
      </ol>
      <Button variant="ghost" size="sm" className="mt-2" onClick={add}><Plus /> Add a moment</Button>
      <div className="mt-3 flex items-center justify-end gap-2">
        {rows.length !== kept.length && <span className="mr-auto text-sm text-(--j-faint)">Moments without a headline aren't saved.</span>}
        <Button variant="ghost" onClick={onDone} disabled={busy}>Cancel</Button>
        <Button variant="primary" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save moments"}</Button>
      </div>
    </div>
  );
}
