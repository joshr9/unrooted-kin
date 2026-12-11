// Share a page of the atlas. Phones open the share sheet; computers copy the link, ready to
// paste into Discord (where it unfurls into a card, see src/server/linkPreview.ts).
import { Check, Share2 } from "lucide-react";
import { useEffect, useState } from "react";

/** The full link to a page of the app, e.g. "/journal/ep-45" or "/map?loc=fallcrest". */
export const shareUrl = (path: string) => new URL(path, window.location.origin).href;

export function useShareLink(path: string, title: string) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const share = async () => {
    const url = shareUrl(path);
    const phone = window.matchMedia("(pointer: coarse)").matches;
    if (phone && navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return; // closed the sheet
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      window.prompt("Copy this link:", url);
    }
  };
  return { share, copied };
}

/** A share control styled by the page: `variant="text"` for the underlined text actions. */
export function ShareButton({
  path,
  title,
  className,
  variant = "icon",
  label = "Share",
  labelClassName,
}: {
  path: string;
  title: string;
  className?: string;
  variant?: "icon" | "text";
  label?: string;
  labelClassName?: string;
}) {
  const { share, copied } = useShareLink(path, title);
  const Icon = copied ? Check : Share2;
  return (
    <button type="button" className={className} onClick={share} title="Share a link to this page" aria-live="polite">
      {variant === "icon" && <Icon className="size-3.5" aria-hidden />}
      {variant === "icon" ? <span className={labelClassName}>{copied ? "Link copied" : label}</span> : copied ? "Link copied" : label}
    </button>
  );
}
