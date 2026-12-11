import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Download, FileUp, ImageUp, RefreshCw, RotateCcw, Trash2, UserPlus } from "lucide-react";
import { useRef, useState } from "react";
import { campaignKey, useCampaign, useCampaignMutations, useHistory, useImageUrl, useUpload } from "@/app/data";
import { useSession } from "@/app/session";
import { CharacterAvatar } from "@/components/campaign";
import { EditorialHeader } from "@/components/editorial";
import { friendlyMemberError } from "@/domain/authErrors";
import { CharacterChoices, JoinLinkPanel, useMembers } from "../me/CharacterPicker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { ErrorState, LoadingBlock } from "@/components/ui/states";
import { MapDef, type CampaignData, type CollectionKey, type Role } from "@/domain/schema";
import type { SeedPlan } from "@/domain/seedMerge";
import { makeExport, previewImport, type ImportPreview } from "@/domain/transfer";
import { readImageSize } from "@/lib/image";
import { slugify } from "@/lib/utils";
import { PageFrame } from "../journal/JournalPage";
import { CC_BY_URL, SRD_ATTRIBUTION, SRD_URL } from "@/data/srd";

function Section({ title, description, children }: { title: string; description?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-panel p-5 sm:p-6">
      <h2 className="font-serif text-3xl font-semibold">{title}</h2>
      {description && <div className="mt-0.5 mb-4 text-ui text-ink-soft">{description}</div>}
      {children}
    </section>
  );
}

export function SettingsPage() {
  const { mode, canEdit } = useSession();
  return (
    <PageFrame>
      <EditorialHeader title="Campaign settings" />
      <div className="mt-4 space-y-5">
        {mode === "demo" && (
          <div className="flex gap-3 rounded-2xl border border-gold/50 bg-gold-wash/60 p-4 text-ui text-gold-ink">
            <AlertTriangle className="size-5 shrink-0" />
            <div>
              <strong>Demo mode.</strong> Everything you change is saved in this browser only — it isn't shared with the party and won't appear on other devices.
              Configure Supabase (see README) to share the atlas.
            </div>
          </div>
        )}
        {!canEdit && <p className="text-ui text-ink-soft">You're a <strong>player</strong> here: you can read and export everything, and add, edit and delete your own memories.</p>}
        <Section title="My character" description="Who you play. Your memories carry their name and portrait.">
          <CharacterChoices />
        </Section>
        <HistorySection />
        <MapsSection />
        <TransferSection />
        <SourceSection />
        {mode === "supabase" && <MembersSection />}
        {mode === "demo" && <DemoResetSection />}
        <Section title="Credits" description="Rules text used in the DM screen and the bestiary.">
          <p className="text-ui text-ink-soft">
            {SRD_ATTRIBUTION}{" "}
            <a href={SRD_URL} target="_blank" rel="noreferrer" className="underline hover:text-forest">SRD 5.2</a> ·{" "}
            <a href={CC_BY_URL} target="_blank" rel="noreferrer" className="underline hover:text-forest">CC-BY 4.0</a>
          </p>
        </Section>
      </div>
    </PageFrame>
  );
}

function HistorySection() {
  const history = useHistory();
  const m = useCampaignMutations();
  const { canEdit } = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const items = history.data ?? [];
  const shown = showAll ? items : items.slice(0, 8);
  return (
    <Section
      title="Change history"
      description="Every change, newest first. Restoring puts the records back the way they were before that change (and is itself recorded, so it can be undone too)."
    >
      {history.isLoading && <LoadingBlock />}
      {items.length === 0 && !history.isLoading && <p className="text-ui text-ink-faint">No changes yet.</p>}
      <ul className="divide-y divide-line">
        {shown.map((a) => (
          <li key={a.id} className="flex items-center gap-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-ui text-ink">{a.label}</p>
              <p className="text-xs text-ink-faint">
                {a.actor} · {new Date(a.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} · {a.changes.length} record{a.changes.length === 1 ? "" : "s"}
              </p>
            </div>
            {canEdit && !a.undoes && (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy !== null}
                onClick={async () => {
                  setBusy(a.id);
                  try {
                    await m.undo(a);
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                <RotateCcw /> {busy === a.id ? "Restoring…" : "Restore"}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {items.length > 8 && (
        <button className="mt-2 text-sm font-medium text-forest" onClick={() => setShowAll((x) => !x)}>
          {showAll ? "Show fewer" : `Show all ${items.length}`}
        </button>
      )}
    </Section>
  );
}

function MapsSection() {
  const data = useCampaign();
  const { canEdit } = useSession();
  return (
    <Section
      title="Maps"
      description="Upload the world map and any city or dungeon maps. Pin positions are stored relative to the image, so replacing a map with a clean export of the same artwork keeps every pin in place."
    >
      <ul className="space-y-3">
        {data.maps.map((m) => <MapRow key={m.id} map={m} canEdit={canEdit} />)}
      </ul>
    </Section>
  );
}

function MapRow({ map, canEdit }: { map: CampaignData["maps"][number]; canEdit: boolean }) {
  const data = useCampaign();
  const m = useCampaignMutations();
  const upload = useUpload();
  const img = useImageUrl(map.imagePath);
  const ref = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const parent = data.locations.find((l) => l.id === map.parentLocationId);
  const placed = data.locations.filter((l) => l.mapId === map.id && l.position).length;

  async function replace(file: File) {
    setError(null);
    try {
      const size = await readImageSize(file);
      const oldRatio = map.width / map.height;
      const newRatio = size.width / size.height;
      if (placed > 0 && Math.abs(oldRatio - newRatio) / oldRatio > 0.02) {
        if (!confirm(`The new image has a different shape (${size.width}×${size.height}) from the old one. ${placed} placed pins will keep their relative positions, which may no longer line up. Continue?`)) return;
      }
      const path = await upload.mutateAsync({ kind: "maps", file });
      await m.upsert("maps", [MapDef.parse({ ...map, imagePath: path, ...size, editedByUser: map.origin === "source" || map.editedByUser })], "Saving map…");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-card/60 p-3">
      <div className="flex h-20 w-28 items-center justify-center overflow-hidden rounded-lg border border-line bg-parchment">
        {img.data ? <img src={img.data} alt="" className="h-full w-full object-cover" /> : <span className="text-xs text-ink-faint">No image</span>}
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-book text-xl font-semibold">{map.name} <span className="text-sm font-normal text-ink-faint">· {map.kind === "world" ? "world map" : `local map of ${parent?.name}`}</span></p>
        <p className="text-sm text-ink-faint">{map.width}×{map.height}px · {placed} pins placed</p>
        {map.hasBakedInPins && (
          <p className="mt-1 text-sm text-gold-ink">Screenshot with printed pins. They can't be removed from the picture — upload a clean export to replace it.</p>
        )}
        {error && <p className="text-sm text-rust">{error}</p>}
      </div>
      {canEdit && (
        <div className="flex flex-col gap-1.5">
          <Button size="sm" onClick={() => ref.current?.click()} disabled={upload.isPending}><ImageUp /> {map.imagePath ? "Replace image" : "Upload image"}</Button>
          {map.imagePath && map.hasBakedInPins && (
            <button className="text-xs text-ink-faint hover:text-ink" onClick={() => m.upsert("maps", [MapDef.parse({ ...map, hasBakedInPins: false, editedByUser: true })])}>
              This one is clean (no printed pins)
            </button>
          )}
          <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && replace(e.target.files[0])} />
        </div>
      )}
    </li>
  );
}

function TransferSection() {
  const data = useCampaign();
  const { canEdit } = useSession();
  const m = useCampaignMutations();
  const ref = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [done, setDone] = useState<string | null>(null);

  function download() {
    const bundle = makeExport(data);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${slugify(data.campaign.name)}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function pick(file: File) {
    setDone(null);
    setConfirmText("");
    setPreview(previewImport(await file.text(), data));
  }

  async function apply() {
    if (!preview?.ok) return;
    await m.replaceAll(preview.bundle.data);
    setPreview(null);
    setDone("Campaign data replaced.");
  }

  const refs = makeExport(data).imageReferences.length;
  return (
    <Section
      title="Export & import"
      description={
        <>
          A versioned JSON file with every record and relationship. <strong>Images are not included</strong> — the file lists the {refs} image path{refs === 1 ? "" : "s"} it refers to, which only resolve within this campaign's storage.
        </>
      }
    >
      <div className="flex flex-wrap gap-2">
        <Button onClick={download}><Download /> Export JSON</Button>
        {canEdit && <Button onClick={() => ref.current?.click()}><FileUp /> Import JSON…</Button>}
        <input ref={ref} type="file" accept="application/json,.json" hidden onChange={(e) => { if (e.target.files?.[0]) pick(e.target.files[0]); e.target.value = ""; }} />
      </div>
      {done && <p className="mt-3 text-sm text-forest">{done}</p>}
      {preview && (
        <Dialog open onOpenChange={(o) => !o && setPreview(null)}>
          <DialogContent title="Preview import" description="Nothing has changed yet.">
            {!preview.ok ? (
              <div className="space-y-2">
                <p className="text-ui font-medium text-rust">This file can't be imported:</p>
                <ul className="list-disc space-y-1 pl-5 text-sm text-ink-soft">{preview.errors.map((e) => <li key={e}>{e}</li>)}</ul>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-ink-soft">
                  “{preview.bundle.data.campaign.name}”, exported {new Date(preview.bundle.exportedAt).toLocaleString()}. Images included: <strong>no</strong>.
                </p>
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-ink-faint"><th className="font-normal">Collection</th><th className="font-normal">New</th><th className="font-normal">Changed</th><th className="font-normal">Removed</th></tr></thead>
                  <tbody>
                    {(Object.entries(preview.diff) as [CollectionKey, { added: number; changed: number; removed: number }][]).map(([k, d]) => (
                      <tr key={k} className="border-t border-line">
                        <td className="py-1">{k}</td><td className={d.added ? "text-forest" : "text-ink-faint"}>{d.added}</td><td className={d.changed ? "text-gold-ink" : "text-ink-faint"}>{d.changed}</td><td className={d.removed ? "text-rust" : "text-ink-faint"}>{d.removed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {preview.integrity.length > 0 && (
                  <div className="rounded-lg bg-rust-wash p-3 text-sm text-rust">
                    {preview.integrity.length} broken reference{preview.integrity.length === 1 ? "" : "s"}, e.g. {preview.integrity.slice(0, 3).map((i) => `${i.collection}/${i.id}.${i.field} → ${i.missing}`).join("; ")}. Fix the file before importing.
                  </div>
                )}
                <div className="rounded-lg border border-rust/30 p-3">
                  <p className="text-sm">Importing <strong>replaces all campaign data</strong>{" "}with this file. Export first if you might want the current state back.</p>
                  <Field label='Type "replace" to confirm'>
                    <Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
                  </Field>
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => setPreview(null)}>Cancel</Button>
                  <Button variant="danger" disabled={confirmText.trim().toLowerCase() !== "replace" || preview.integrity.length > 0} onClick={apply}>Replace campaign data</Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      )}
    </Section>
  );
}

function SourceSection() {
  const data = useCampaign();
  const { canEdit } = useSession();
  const m = useCampaignMutations();
  const [plan, setPlan] = useState<SeedPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const source = data.episodes.filter((e) => e.origin === "source").length;
  return (
    <Section
      title="Source notes"
      description="The atlas was built from campaign-notes-part1.txt (Episodes 1–49) and campaign-notes-part2.md (Episodes 50–54). Re-importing adds anything missing and refreshes untouched records; anything a player edited or deleted is left alone, and nothing is duplicated."
    >
      <p className="mb-3 text-sm text-ink-soft">{source} source episodes · {data.events.filter((e) => e.origin === "source").length} imported events</p>
      {canEdit && (
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              setPlan(await m.importSourceNotes());
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <RefreshCw className={busy ? "animate-spin" : ""} /> {source ? "Re-import source notes" : "Import source notes"}
        </Button>
      )}
      {plan && (
        <p className="mt-3 text-sm text-ink-soft">
          Done: {plan.inserted} added, {plan.updated} refreshed, {plan.unchanged} unchanged, {plan.removed} withdrawn, {plan.skippedUserEdited} kept because players changed them.
        </p>
      )}
      {error && <p className="mt-2 text-sm text-rust">{error}</p>}
    </Section>
  );
}

const ROLE_OPTIONS: { value: Role; label: string }[] = [
  { value: "viewer", label: "Player" },
  { value: "editor", label: "Note taker" },
  { value: "owner", label: "DM" },
];

function MembersSection() {
  const { supabaseRepo, campaignId, role, isAdmin, user } = useSession();
  const data = useCampaign();
  const qc = useQueryClient();
  const members = useMembers();
  const [email, setEmail] = useState("");
  const [newRole, setNewRole] = useState<Role>("viewer");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const isOwner = role === "owner";
  // App admins (an allowlist kept in the database) may change roles even while playing as a player.
  const canSetRoles = isOwner || isAdmin;
  const party = data.characters.filter((c) => c.kind === "party").sort((a, b) => a.name.localeCompare(b.name));
  const act = async (fn: () => Promise<void>, ok?: string) => {
    setError(null);
    setNotice(null);
    try {
      await fn();
      if (ok) setNotice(ok);
    } catch (e) {
      setError(friendlyMemberError((e as Error).message, email.trim()));
    } finally {
      await qc.invalidateQueries({ queryKey: ["members", campaignId] });
      await qc.invalidateQueries({ queryKey: ["membership"] });
    }
  };

  return (
    <Section
      title="Party members"
      description={
        <>
          <strong>Players</strong> read everything and add, edit and delete their own memories. The <strong>note taker</strong> also edits
          episodes, places, characters and lore. The <strong>DM</strong> can do all of that and manages members. The database enforces this,
          not just this screen.
        </>
      }
    >
      {isOwner && <JoinLinkPanel />}
      {members.isLoading && <LoadingBlock />}
      {members.error && <ErrorState error={members.error} />}
      <ul className="divide-y divide-line">
        {members.data?.map((mbr) => {
          const ch = mbr.character_id ? data.characters.find((c) => c.id === mbr.character_id) : undefined;
          const canLink = isOwner || mbr.user_id === user?.id;
          return (
            <li key={mbr.user_id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
              <span className="flex min-w-[180px] flex-1 items-center gap-2 truncate text-ui">
                {ch ? <CharacterAvatar character={ch} size={28} /> : <span className="inline-block size-7 rounded-full border border-dashed border-line" />}
                <span className="min-w-0 truncate">
                  {mbr.email ?? mbr.user_id}
                  {mbr.user_id === user?.id && <span className="text-ink-faint"> (you)</span>}
                </span>
              </span>
              {canLink ? (
                <Select
                  aria-label={`Character for ${mbr.email ?? "member"}`}
                  value={mbr.character_id ?? ""}
                  onChange={(e) => act(() => supabaseRepo!.setMemberCharacter(campaignId!, mbr.user_id, e.target.value || null))}
                  className="h-8 w-auto max-w-[180px] text-sm"
                >
                  <option value="">No character</option>
                  {party.map((c) => {
                    const takenBy = members.data?.find((o) => o.character_id === c.id && o.user_id !== mbr.user_id);
                    return <option key={c.id} value={c.id} disabled={!!takenBy}>{c.name}{takenBy ? " (taken)" : ""}</option>;
                  })}
                </Select>
              ) : (
                <span className="text-sm text-ink-soft">{ch?.name ?? "—"}</span>
              )}
              {canSetRoles ? (
                <Select aria-label={`Role for ${mbr.email ?? "member"}`} value={mbr.role} onChange={(e) => act(() => supabaseRepo!.setMemberRole(campaignId!, mbr.user_id, e.target.value as Role))} className="h-8 w-auto text-sm">
                  {ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </Select>
              ) : <Badge>{ROLE_OPTIONS.find((r) => r.value === mbr.role)?.label ?? mbr.role}</Badge>}
              {(isOwner || mbr.user_id === user?.id) && (
                <button aria-label={mbr.user_id === user?.id ? "Leave campaign" : `Remove ${mbr.email ?? "member"}`} className="rounded p-1 text-ink-faint hover:text-rust" onClick={() => act(() => supabaseRepo!.removeMember(campaignId!, mbr.user_id))}>
                  <Trash2 className="size-4" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {isOwner && (
        <form
          className="mt-4 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const who = email.trim();
            act(async () => {
              await supabaseRepo!.addMember(campaignId!, who, newRole);
              setEmail("");
            }, `Added ${who}. They'll see the campaign next time they open the atlas.`);
          }}
        >
          <div className="min-w-[220px] flex-1">
            <Field label="Or add by email" hint="For someone who has already signed in, e.g. to make them the note taker.">
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </Field>
          </div>
          <Select aria-label="Role" value={newRole} onChange={(e) => setNewRole(e.target.value as Role)} className="mb-5 w-auto">
            {ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </Select>
          <Button type="submit" variant="primary" className="mb-5"><UserPlus /> Add</Button>
        </form>
      )}
      {notice && <p role="status" className="text-sm text-forest-deep">{notice}</p>}
      {error && <p role="alert" className="rounded-lg bg-rust-wash px-3 py-2 text-sm text-rust">{error}</p>}
    </Section>
  );
}

function DemoResetSection() {
  const { demoRepo, campaignId } = useSession();
  const qc = useQueryClient();
  const [sure, setSure] = useState(false);
  return (
    <Section title="Reset demo data" description="Throws away every change made in this browser and reloads the atlas from the source notes. Export first if you want to keep anything.">
      {sure ? (
        <div className="flex gap-2">
          <Button variant="danger" onClick={async () => { await demoRepo!.reset(campaignId!); await qc.invalidateQueries({ queryKey: campaignKey(campaignId) }); setSure(false); }}>Yes, discard my local changes</Button>
          <Button variant="ghost" onClick={() => setSure(false)}>Cancel</Button>
        </div>
      ) : (
        <Button onClick={() => setSure(true)}><Trash2 /> Reset demo data…</Button>
      )}
    </Section>
  );
}
