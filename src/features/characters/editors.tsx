// Character and fact editors, shared by the Characters pages and Lore (facts → beats).
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { useCampaign, useCampaignMutations } from "@/app/data";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Character as CharacterSchema, type Character, type Fact } from "@/domain/schema";
import { uniqueId } from "@/lib/utils";
import { EpisodeSelect } from "../location/editors";

export const KIND_LABEL: Record<Character["kind"], string> = { party: "The Kin", npc: "People", deity: "Gods & powers", creature: "Creatures & companions" };

/** Appends a dated fact. Existing facts are never overwritten, preserving history. */
export function FactDialog({ open, onOpenChange, onSave }: { open: boolean; onOpenChange: (o: boolean) => void; onSave: (f: Fact) => Promise<void> }) {
  const [text, setText] = useState("");
  const [episodeId, setEpisodeId] = useState<string | null>(null);
  const [certainty, setCertainty] = useState<Fact["certainty"]>("fact");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Add a fact" description="Added to the history — earlier facts stay as they were.">
        <form
          className="space-y-4"
          onSubmit={async (e: FormEvent) => {
            e.preventDefault();
            await onSave({ id: `fact-user-${Date.now().toString(36)}`, text: text.trim(), episodeId, certainty, locationId: null, characterIds: [], loreIds: [], sourceRefs: [] });
            onOpenChange(false);
          }}
        >
          <Field label="Fact"><Textarea value={text} onChange={(e) => setText(e.target.value)} required autoFocus /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="As of"><EpisodeSelect value={episodeId} onChange={setEpisodeId} noneLabel="Undated" /></Field>
            <Field label="How sure">
              <Select value={certainty} onChange={(e) => setCertainty(e.target.value as Fact["certainty"])}>
                <option value="fact">Fact — happened at the table</option>
                <option value="rumor">Rumor — someone told us</option>
                <option value="theory">Theory — our guess</option>
                <option value="vision">Vision — dream or nightmare</option>
              </Select>
            </Field>
          </div>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" variant="primary" disabled={!text.trim()}>Add</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CharacterEditor({ open, onOpenChange, character }: { open: boolean; onOpenChange: (o: boolean) => void; character?: Character }) {
  const data = useCampaign();
  const m = useCampaignMutations();
  const navigate = useNavigate();
  const [name, setName] = useState(character?.name ?? "");
  const [aliases, setAliases] = useState(character?.aliases.join(", ") ?? "");
  const [kind, setKind] = useState<Character["kind"]>(character?.kind ?? "npc");
  const [description, setDescription] = useState(character?.description ?? "");
  const [notes, setNotes] = useState(character?.notes ?? "");
  const [identityFlag, setIdentityFlag] = useState(character?.identityFlag ?? "");
  const [affiliations, setAffiliations] = useState<string[]>(character?.affiliations ?? []);
  const [companion, setCompanion] = useState(character?.companion ?? false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const id = character?.id ?? uniqueId(name, new Set(data.characters.map((c) => c.id)));
    await m.upsert("characters", [
      CharacterSchema.parse({
        ...(character ?? { origin: "user" }),
        id,
        name: name.trim(),
        aliases: aliases.split(",").map((s) => s.trim()).filter(Boolean),
        kind,
        description,
        notes,
        identityFlag,
        affiliations,
        companion: kind !== "party" && companion,
        editedByUser: character ? character.origin === "source" || character.editedByUser : false,
      }),
    ], "Saving character…");
    onOpenChange(false);
    if (!character) navigate(`/characters/${id}`);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={character ? `Edit ${character.name}` : "New character"}>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-[1fr_160px] gap-3">
            <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus /></Field>
            <Field label="Kind">
              <Select value={kind} onChange={(e) => setKind(e.target.value as Character["kind"])}>
                {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
          </div>
          {kind !== "party" && (
            <label className="flex items-start gap-2.5 text-[13.5px]">
              <input type="checkbox" checked={companion} onChange={(e) => setCompanion(e.target.checked)} className="mt-0.5 accent-[var(--color-forest)]" />
              <span>
                <span className="font-medium">Rides with the Kin</span>
                <span className="block text-[12.5px] text-ink-faint">A companion, like Meep or Fenrir: shown with The Kin on the Characters page.</span>
              </span>
            </label>
          )}
          <Field label="Aliases & spellings" hint="Comma-separated"><Input value={aliases} onChange={(e) => setAliases(e.target.value)} /></Field>
          <Field label="Description"><Textarea value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
          <Field label="Affiliations" hint="Hold ⌘/Ctrl to pick several">
            <select multiple value={affiliations} onChange={(e) => setAffiliations([...e.target.selectedOptions].map((o) => o.value))} className="h-28 w-full rounded-lg border border-line bg-card p-1 text-sm">
              {data.lore.filter((l) => l.kind === "faction").map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
            </select>
          </Field>
          <Field label="Identity question" hint="Leave empty if this person's identity is settled"><Input value={identityFlag} onChange={(e) => setIdentityFlag(e.target.value)} /></Field>
          <Field label="Notes"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          <div className="flex justify-between gap-2">
            {character ? (
              <Button variant="ghost" size="sm" onClick={async () => { await m.remove("characters", [character.id]); onOpenChange(false); navigate("/characters"); }}>Delete</Button>
            ) : <span />}
            <div className="flex gap-2"><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" variant="primary" disabled={!name.trim()}>Save</Button></div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
