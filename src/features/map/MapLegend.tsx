import { Castle, Flag, Home, Landmark, Layers, MapPin, Maximize, Pencil, Skull, Tent, TreePalm, Trees, Waves, X } from "lucide-react";

const Mark = ({ tone, children, small }: { tone: "visited" | "named" | "map"; children: React.ReactNode; small?: boolean }) => (
  <span
    className="inline-grid shrink-0 place-items-center rounded-full border-2 shadow-sm [&_svg]:size-3"
    style={{
      width: small ? 18 : 22,
      height: small ? 18 : 22,
      background: tone === "visited" ? "#2f8a5a" : tone === "named" ? "#f6efdc" : "rgb(246 239 220 / .86)",
      color: tone === "visited" ? "#fbf9f4" : tone === "named" ? "#2e4536" : "#6b6455",
      borderColor: tone === "named" ? "#3e5a47" : "#fbf9f4",
    }}
  >
    {children}
  </span>
);

/** What the marks, colours and lines on the map mean, and what each tool does. */
export function MapLegend({ onClose }: { onClose: () => void }) {
  return (
    <div className="w-[min(320px,calc(var(--vw)*100-24px))] rounded-2xl border border-line bg-panel p-4 shadow-float" role="dialog" aria-label="Map legend">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-serif text-[18px] font-semibold">Reading the map</h2>
        <button onClick={onClose} aria-label="Close legend" className="rounded p-1 text-ink-faint hover:bg-black/5"><X className="size-4" /></button>
      </div>
      <ul className="space-y-2 text-[13.5px]">
        <li className="flex items-center gap-2.5"><Mark tone="visited"><Castle /></Mark> Somewhere the Kin have been</li>
        <li className="flex items-center gap-2.5"><Mark tone="named"><Castle /></Mark> Named in the notes, not visited yet</li>
        <li className="flex items-center gap-2.5"><Mark tone="map" small><Home /></Mark> On the map only (not in the notes yet)</li>
        <li className="flex items-center gap-2.5">
          <span className="inline-grid size-[22px] shrink-0 place-items-center rounded-full bg-[#2f8a5a] text-[10px] font-semibold text-white shadow-[0_0_0_3px_#eac76c]">2</span>
          A stop in the selected episode (gold numbers = order)
        </li>
        <li className="flex items-center gap-2.5">
          <svg width="22" height="8" aria-hidden><line x1="1" y1="4" x2="21" y2="4" stroke="#14221c" strokeWidth="5" strokeLinecap="round" opacity=".45" /><line x1="1" y1="4" x2="21" y2="4" stroke="#eac76c" strokeWidth="3" strokeDasharray="1 4" strokeLinecap="round" /></svg>
          Journey: the next recorded stop, not a road or sea route
        </li>
        <li className="flex items-center gap-2.5">
          <span className="shrink-0 rounded-full bg-[#2a2925] px-2 py-0.5 font-serif text-[10px] font-semibold tracking-wider text-[#f6e7bf] shadow-[0_0_0_2px_#eac76c]">THE KIN</span>
          Where the party is in the selected episode
        </li>
      </ul>
      <p className="eyebrow mt-4 mb-1.5">Icons</p>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[13px] text-ink-soft">
        {[
          [Castle, "City"],
          [Home, "Town or village"],
          [Waves, "Sea, bay or strait"],
          [Skull, "Dungeon or mine"],
          [Trees, "Wilds or forest"],
          [Flag, "Landmark"],
          [Landmark, "Building"],
          [TreePalm, "Island"],
          [Tent, "Camp"],
        ].map(([Icon, label]) => {
          const I = Icon as typeof Castle;
          return (
            <span key={label as string} className="flex items-center gap-2"><I className="size-3.5 text-ink-faint" /> {label as string}</span>
          );
        })}
      </div>
      <p className="eyebrow mt-4 mb-1.5">Tools</p>
      <ul className="space-y-1 text-[13px] text-ink-soft">
        <li className="flex items-center gap-2"><MapPin className="size-3.5" /> Show or hide all place icons</li>
        <li className="flex items-center gap-2"><Layers className="size-3.5" /> Every place, or only where the Kin have been</li>
        <li className="flex items-center gap-2"><Pencil className="size-3.5" /> Edit: drag pins, add or place locations</li>
        <li className="flex items-center gap-2"><Maximize className="size-3.5" /> Show the whole map</li>
      </ul>
      <p className="mt-3 text-[12px] text-ink-faint">Hover a place for its name and story; click it for everything that happened there.</p>
    </div>
  );
}
