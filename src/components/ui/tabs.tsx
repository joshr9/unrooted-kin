import { Tabs as T } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const Tabs = T.Root;

export function TabsList({ className, ...props }: ComponentProps<typeof T.List>) {
  return <T.List className={cn("flex border-b border-line", className)} {...props} />;
}

export function TabsTrigger({ className, ...props }: ComponentProps<typeof T.Trigger>) {
  return (
    <T.Trigger
      className={cn(
        "relative flex-1 px-2 pt-2 pb-2.5 font-book text-[17px] text-ink-soft transition-colors hover:text-ink data-[state=active]:text-ink",
        "after:absolute after:inset-x-3 after:-bottom-px after:h-[2.5px] after:rounded-full after:bg-transparent data-[state=active]:after:bg-forest",
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({ className, ...props }: ComponentProps<typeof T.Content>) {
  return <T.Content className={cn("focus-visible:outline-none", className)} {...props} />;
}
