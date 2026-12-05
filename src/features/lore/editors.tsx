// The existing lore editor (new entry / edit), unchanged from the old Lore page.
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { useCampaign, useCampaignMutations } from "@/app/data";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Lore as LoreSchema, LoreKind, type Lore } from "@/domain/schema";
import { uniqueId } from "@/lib/utils";

const KIND_LABEL: Record<Lore["kind"], string> = {
  thread: "Story threads",
  mystery: "Mysteries",
  faction: "Factions",
  artifact: "Artifacts",
  discovery: "Discoveries",
  deity: "Gods & powers",
  "place-lore": "Places",
};

export function LoreEditor({ open, onOpenChange, entry }: { open: boolean; onOpenChange: (o: boolean) => void; entry?: Lore }) {
  const data = useCampaign();
  const m = useCampaignMutations();
  const navigate = useNavigate();
  const [title, setTitle] = useState(entry?.title ?? "");
  const [kind, setKind] = useState<Lore["kind"]>(entry?.kind ?? "mystery");
  const [summary, setSummary] = useState(entry?.summary ?? "");
  const [aliases, setAliases] = useState(entry?.aliases.join(", ") ?? "");
  const [chars, setChars] = useState<string[]>(entry?.characterIds ?? []);
  const [places, setPlaces] = useState<string[]>(entry?.locationIds ?? []);
  const [related, setRelated] = useState<string[]>(entry?.relatedLoreIds ?? []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const id = entry?.id ?? uniqueId(title, new Set(data.lore.map((x) => x.id)));
    await m.upsert("lore", [LoreSchema.parse({
      ...(entry ?? { origin: "user" }), id, title: title.trim(), kind, summary,
      aliases: aliases.split(",").map((s) => s.trim()).filter(Boolean),
      characterIds: chars, locationIds: places, relatedLoreIds: related,
      editedByUser: entry ? entry.origin === "source" || entry.editedByUser : false,
    })], "Saving lore…");
    onOpenChange(false);
    if (!entry) navigate(`/lore/${id}`);
  }
  const multi = (value: string[], set: (v: string[]) => void, opts: { id: string; label: string }[]) => (
    <select multiple value={value} onChange={(e) => set([...e.target.selectedOptions].map((o) => o.value))} className="h-24 w-full rounded-lg border border-line bg-card p-1 text-sm">
      {opts.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
    </select>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={entry ? `Edit ${entry.title}` : "New lore entry"}>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-[1fr_170px] gap-3">
            <Field label="Title"><Input value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus /></Field>
            <Field label="Kind"><Select value={kind} onChange={(e) => setKind(e.target.value as Lore["kind"])}>{LoreKind.options.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</Select></Field>
          </div>
          <Field label="Summary"><Textarea value={summary} onChange={(e) => setSummary(e.target.value)} /></Field>
          <Field label="Other names" hint="Comma-separated"><Input value={aliases} onChange={(e) => setAliases(e.target.value)} /></Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="People">{multi(chars, setChars, [...data.characters].sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ id: c.id, label: c.name })))}</Field>
            <Field label="Places">{multi(places, setPlaces, [...data.locations].sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ id: c.id, label: c.name })))}</Field>
            <Field label="Connected">{multi(related, setRelated, data.lore.filter((x) => x.id !== entry?.id).map((c) => ({ id: c.id, label: c.title })))}</Field>
          </div>
          <div className="flex justify-between gap-2">
            {entry ? <Button variant="ghost" size="sm" onClick={async () => { await m.remove("lore", [entry.id]); onOpenChange(false); navigate("/lore"); }}>Delete</Button> : <span />}
            <div className="flex gap-2"><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" variant="primary" disabled={!title.trim()}>Save</Button></div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
