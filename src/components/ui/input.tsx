import { Children, cloneElement, isValidElement, useId, type ComponentProps, type ReactElement } from "react";
import { cn } from "@/lib/utils";

const field =
  "w-full rounded-lg border border-line bg-card px-3 text-sm text-ink placeholder:text-ink-faint focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/15 disabled:opacity-60";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(field, "h-9", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(field, "min-h-24 py-2 leading-relaxed", className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn(field, "h-9 pr-8", className)} {...props} />;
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
