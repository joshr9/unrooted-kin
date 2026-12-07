import { Dialog as D } from "radix-ui";
import { X } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useVisibleViewport, viewportVars } from "@/lib/useVisibleViewport";

export const Dialog = D.Root;

type Props = ComponentProps<typeof D.Content> & { title: string; description?: ReactNode };

/**
 * Phones: a full-screen sheet sized to the part of the screen the keyboard leaves visible, with the
 * title and Close pinned at the top and the body scrolling beneath. Wider screens: a centred card.
 */
export function DialogContent(props: Props) {
  // The portal mounts its children only while open, so the viewport listener lives just as long.
  return (
    <D.Portal>
      <Sheet {...props} />
    </D.Portal>
  );
}

function Sheet({ title, description, children, className, style, ...props }: Props) {
  const vv = useVisibleViewport(true);
  return (
    <>
      <D.Overlay className="fixed inset-0 z-[1000] bg-ink/30 backdrop-blur-[2px] max-md:bg-panel max-md:backdrop-blur-none" />
      <D.Content
        style={{ ...viewportVars(vv), ...style }}
        className={cn(
          "fixed z-[1001] flex flex-col overflow-hidden bg-panel focus:outline-none",
          "max-md:inset-x-0 max-md:top-[var(--vv-top,0px)] max-md:h-[var(--vv-h,100dvh)] max-md:pt-[env(safe-area-inset-top)]",
          "md:top-1/2 md:left-1/2 md:max-h-[calc(var(--dvh)*88)] md:w-[min(560px,calc(var(--vw)*100-24px))] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:border md:border-line md:shadow-float",
          className,
        )}
        {...(description ? {} : { "aria-describedby": undefined })}
        {...props}
      >
        <div className="flex shrink-0 items-start gap-3 max-md:border-b max-md:border-line max-md:px-4 max-md:py-3 md:px-6 md:pt-6">
          <div className="min-w-0 flex-1">
            <D.Title className="font-serif text-2xl font-semibold max-md:truncate max-md:text-xl">{title}</D.Title>
            {description && <D.Description className="mt-1 text-sm text-ink-soft max-md:text-[13px]">{description}</D.Description>}
          </div>
          <D.Close className="-mr-1.5 flex size-9 shrink-0 items-center justify-center rounded-md text-ink-faint hover:bg-black/5 hover:text-ink md:-mt-2 md:size-8" aria-label="Close">
            <X className="size-5 md:size-4" />
          </D.Close>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:px-6 md:pt-5 md:pb-6">
          {children}
        </div>
      </D.Content>
    </>
  );
}
