import { Children, cloneElement, isValidElement, useId, type ComponentProps, type ReactElement } from "react";
import { cn } from "@/lib/utils";

const field =
  "w-full rounded-lg border border-line-field bg-card px-3 text-sm text-ink max-md:text-base placeholder:text-ink-faint focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/15 disabled:opacity-60";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(field, "h-9 max-md:h-11", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(field, "min-h-24 py-2 leading-relaxed", className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn(field, "h-9 pr-8 max-md:h-11", className)} {...props} />;
}

export function Label({ className, ...props }: ComponentProps<"label">) {
  return <label className={cn("mb-1.5 block text-[12.5px] font-medium text-ink-soft", className)} {...props} />;
}

const CONTROLS: unknown[] = [Input, Textarea, Select, "input", "textarea", "select"];
/** Wrapper components that forward `id` to their control opt in with a static `fieldControl = true`. */
const isControl = (type: unknown) => CONTROLS.includes(type) || (typeof type === "function" && "fieldControl" in type);

/** A labelled control: the label and hint are tied to the first Input/Textarea/Select child. */
export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  const auto = useId();
  let controlId: string | undefined;
  const hintId = hint ? `${auto}-hint` : undefined;
  const items = Children.map(children, (child) => {
    if (controlId || !isValidElement(child) || !isControl(child.type)) return child;
    const el = child as ReactElement<{ id?: string; "aria-describedby"?: string }>;
    controlId = el.props.id ?? auto;
    const describedBy = [el.props["aria-describedby"], hintId].filter(Boolean).join(" ") || undefined;
    return cloneElement(el, { id: controlId, "aria-describedby": describedBy });
  });
  return (
    <div>
      <Label htmlFor={controlId}>{label}</Label>
      {items}
      {hint && <p id={hintId} className="mt-1 text-xs text-ink-faint">{hint}</p>}
    </div>
  );
}

/** Pick several from a list by tapping: works with touch, unlike `<select multiple>`. */
export function PickMany({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: { id: string; label: string }[];
  value: string[];
  onChange: (v: string[]) => void;
  className?: string;
}) {
  const on = new Set(value);
  return (
    <div role="group" aria-label={label} className={cn("flex max-h-40 flex-wrap content-start gap-1.5 overflow-y-auto overscroll-contain rounded-lg border border-line-field bg-card p-1.5", className)}>
      {options.length === 0 && <p className="px-1.5 py-1 text-[13px] text-ink-faint">Nothing to pick yet.</p>}
      {options.map((o) => {
        const picked = on.has(o.id);
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={picked}
            onClick={() => onChange(picked ? value.filter((v) => v !== o.id) : [...value, o.id])}
            className={cn(
              "rounded-full border px-2.5 py-1 text-[13px] leading-tight max-md:min-h-9 max-md:px-3 max-md:text-[14px]",
              picked ? "border-forest bg-forest-wash font-medium text-forest" : "border-line text-ink-soft hover:border-ink-faint hover:text-ink",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
