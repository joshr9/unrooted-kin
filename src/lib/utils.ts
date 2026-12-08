import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** tailwind-merge, taught the app's type scale (index.css) so `text-ui` is a size, not a colour. */
const twMerge = extendTailwindMerge({
  extend: { theme: { text: ["xs", "sm", "ui", "base", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl"] } },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function slugify(text: string) {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function uniqueId(base: string, taken: ReadonlySet<string>) {
  const root = slugify(base) || "item";
  if (!taken.has(root)) return root;
  for (let i = 2; ; i++) if (!taken.has(`${root}-${i}`)) return `${root}-${i}`;
}

/** Case/diacritic-insensitive match over several fields. */
export function matches(query: string, ...fields: (string | undefined | null)[]) {
  const q = query.trim().toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
  if (!q) return true;
  return fields.some((f) => f?.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").includes(q));
}
