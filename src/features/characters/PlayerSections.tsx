// The parts of a Kin character page their player writes: "In their own words" and the goals
// they're chasing. Editors can edit these too. Empty sections show only to someone who can fill them.
import { X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import type { Goal } from "@/domain/schema";
import { cn } from "@/lib/utils";

const prompt = "rounded-md text-left font-hand text-[28px] leading-tight text-ink-faint hover:text-forest";
const textAction = "font-sans text-[14px] text-forest underline-offset-4 hover:underline";

export function OwnWords({ name, text, editable, onSave }: { name: string; text: string; editable: boolean; onSave: (text: string) => Promise<void> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!text && !editable) return null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (draft === null) return;
    setBusy(true);
    try {
      await onSave(draft.trim());
      setDraft(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mb-14" aria-labelledby="own-words">
      <div className="mb-3 flex items-baseline gap-4">
        <h2 id="own-words" className="font-serif text-[26px] font-semibold">In their own words</h2>
        {editable && text && draft === null && <button type="button" className={textAction} onClick={() => setDraft(text)}>Edit</button>}
      </div>
      {draft !== null ? (
        <form onSubmit={submit} className="space-y-3">
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={7}
            maxLength={20000}
            autoFocus
            placeholder={`Who ${name} is, where they come from, what they believe, what they fear…`}
            className="font-book text-[17px] leading-relaxed"
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDraft(null)} disabled={busy}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
          </div>
        </form>
      ) : text ? (
        <p className="font-book text-[19px] leading-relaxed whitespace-pre-wrap text-ink">{text}</p>
      ) : (
        <button type="button" className={prompt} onClick={() => setDraft("")}>Tell us who {name} is…</button>
      )}
    </section>
  );
}

const newGoalId = () => `goal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export function Goals({
  name,
  goals,
  editable,
  onSave,
  headingClass,
}: {
  name: string;
  goals: Goal[];
  editable: boolean;
  onSave: (goals: Goal[], message: string) => Promise<void>;
  headingClass: string;
}) {
  const [text, setText] = useState("");
  if (!goals.length && !editable) return null;
  // Open goals first; resolved ones stay below, crossed out.
  const shown = [...goals.filter((g) => !g.done), ...goals.filter((g) => g.done)];

  async function add(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText("");
    await onSave([...goals, { id: newGoalId(), text: t.slice(0, 500), done: false }], "Adding goal…");
  }

  return (
    <section aria-label={`What ${name} is chasing`}>
      <h3 className={headingClass}>Chasing</h3>
      {shown.length > 0 && (
        <ul className="mb-2">
          {shown.map((g) => (
            <li key={g.id} className="group flex items-start gap-2.5 border-b border-line py-[7px]">
              {editable ? (
                <input
                  type="checkbox"
                  checked={g.done}
                  aria-label={g.done ? `Reopen: ${g.text}` : `Resolved: ${g.text}`}
                  onChange={() => onSave(goals.map((x) => (x.id === g.id ? { ...x, done: !x.done } : x)), g.done ? "Reopening goal…" : "Resolving goal…")}
                  className="mt-[7px] shrink-0 accent-[var(--color-forest)]"
                />
              ) : (
                <span aria-hidden className={cn("mt-[11px] size-1.5 shrink-0 rounded-full", g.done ? "bg-line-strong" : "bg-forest")} />
              )}
              <span className={cn("min-w-0 flex-1 font-book text-[17px] leading-snug", g.done && "text-ink-faint line-through")}>{g.text}</span>
              {editable && (
                <button
                  type="button"
                  aria-label={`Remove: ${g.text}`}
                  onClick={() => onSave(goals.filter((x) => x.id !== g.id), "Removing goal…")}
                  className="mt-1 shrink-0 rounded text-ink-faint hover:text-rust focus-visible:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100"
                >
                  <X className="size-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && (
        <form onSubmit={add}>
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={500}
            placeholder={goals.length ? "Add a goal…" : `What is ${name} after?`}
            aria-label="Add a goal"
            className="font-book text-[16px]"
          />
        </form>
      )}
    </section>
  );
}
