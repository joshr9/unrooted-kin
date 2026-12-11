// Icons lucide doesn't have, drawn on its 24px grid with its stroke so they sit with the rest.
import { createLucideIcon } from "lucide-react";

/** A d20: the table, where the game is played. Hexagon outline, the front face, and its three edges out to the rim. */
export const D20 = createLucideIcon("d20", [
  ["path", { d: "M12 2.5 20.25 7.25v9.5L12 21.5l-8.25-4.75v-9.5Z", key: "rim" }],
  ["path", { d: "M12 8.25 16.5 16h-9Z", key: "face" }],
  ["path", { d: "M12 2.5v5.75M16.5 16l3.75.75M7.5 16l-3.75.75M3.75 7.25 12 8.25l8.25-1M7.5 16l4.5 5.5 4.5-5.5", key: "edges" }],
]);
