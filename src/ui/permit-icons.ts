/** The drawing on the stamp of every permit, on the same 24 pixel grid as the other icons. */
import { svg } from './icons';

const path = (d: string): string => svg(`<path d="${d}"/>`);

export const PERMIT_ICON: Readonly<Record<string, string>> = {
  // A hole as it was drawn, and a tick
  pure: svg('<ellipse cx="12" cy="8" rx="8.500" ry="4.500"/><path d="M7.500 17l3.500 3.500 6-6"/>'),
  // A hole with arrows pulling it wider
  size: svg('<ellipse cx="12" cy="12" rx="4.500" ry="3"/><path d="M5 12H2M4 10l-2 2 2 2M19 12h3M20 10l2 2-2 2M12 6V3M12 18v3"/>'),
  level: path('M3 20h5v-4h4v-4h4V8h5M15 4h6v6'),
  days: svg('<path d="M4 6h16v14H4zM4 10.500h16M8 3.500V7M16 3.500V7"/><path d="M9 15.500l2 2 4-4"/>'),
  hours: svg('<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2.500"/>'),
  score: path('M4 20h16M6 17v-4M10 17V9M14 17v-6M18 17V4'),
  // A hole wider than the page, a hundred days, and a heap of coins
  giant: svg('<ellipse cx="12" cy="12" rx="10" ry="6"/><ellipse cx="12" cy="12" rx="5.500" ry="3"/><path d="M12 6V2.500M12 21.500V18"/>'),
  century: path('M4 6h16v14H4zM4 10.500h16M8 3.500V7M16 3.500V7M7.500 13.500v4M10.500 13.500h2.500v4h-2.500zM15.500 13.500H18v4h-2.500z'),
  fortune: svg('<ellipse cx="8" cy="7" rx="5" ry="2.200"/><path d="M3 7v11c0 3 10 3 10 0V7M3 12.500c0 3 10 3 10 0"/><ellipse cx="17" cy="14" rx="4" ry="1.800"/><path d="M13 14v5c0 2.400 8 2.400 8 0v-5"/>'),
  // A house with its door nailed shut, and a tower with a line through it
  offices: path('M4 20V9l8-5 8 5v11zM9 20v-7h6v7M8 12.500l8 6M16 12.500l-8 6'),
  closed: path('M8 21V4h8v17M8 11H4v10h16V11h-4M11 7.500h2M11 11h2M11 14.500h2M3 22L21 3'),
  // A knife and a fork
  first: path('M8 3v18M5 3v5a3 3 0 0 0 6 0V3M16.500 21V3c-2.500 2-3 6-2.500 10h2.500'),
  people: svg('<circle cx="8" cy="7" r="2.400"/><circle cx="16.500" cy="8" r="2"/><path d="M3.500 20c0-5 1.500-8 4.500-8s4.500 3 4.500 8M14 13c3-1.500 6.500.500 6.500 7"/>'),
  // The letter that stands for parking
  vehicles: path('M4 4h16v16H4zM10 17V7.500h3a2.700 2.700 0 0 1 0 5.500h-3'),
  // A house with a crack
  buildings: path('M4 20V10l8-6 8 6v10zM12 4l-2 5 4 3-3 3 2 5'),
  // A cow, from the front
  animals: svg('<path d="M7 8c-2 0-4-1-4-3 2 0 4 0 5 2h8c1-2 3-2 5-2 0 2-2 3-4 3v5c0 5-2 8-5 8s-5-3-5-8z"/><path d="M9.500 17h5M9.800 11.500v.500M14.200 11.500v.500"/>'),
  trees: path('M12 21v-6M12 15H5.500l4-5H7l5-7 5 7h-2.500l4 5zM8 21h8'),
  train: path('M5 4h10l4 5v7H5zM9 4v5h10M4 20h16M8 16v4M15 16v4'),
  bus: svg('<path d="M4 5h16v12H4zM4 11h16M9.300 5v6M14.700 5v6"/><circle cx="8" cy="18.500" r="1.500"/><circle cx="16" cy="18.500" r="1.500"/>'),
  boats: path('M11 3v11M11 4c4 2 6 5 7 9h-7M8.500 6.500C6 9 5 11 4.500 13H8.500zM3 16h18l-3 4.500H6z'),
  ship: path('M2.500 15h19l-3 5.500H5.500zM5 15v-5h4v5M10.500 15v-3h7v3M10.500 12V9h7v3M7 10V6'),
  cranes: path('M3 21h9M5 21V6h5v15M5 13h5M2 6h20M10 3l9 3M10 3L4 6M17 6v5M14.500 11h5v4h-5z'),
  campers: path('M3 17V7h12l4 5h2v5zM3 12h12M15 7v5h4M6 9.500h3M7.500 19.500a2 2 0 0 1 0-4a2 2 0 0 1 0 4M17 19.500a2 2 0 0 1 0-4a2 2 0 0 1 0 4'),
  catch: path('M3 9h18l-2 11H5zM3 9l4-5M21 9l-4-5M8 9l1.500 11M12 9v11M16 9l-1.500 11M4 13h16M4.500 17h15'),
  // A wall with a gap in it, and what comes through
  dam: path('M3 5h5v10H3zM16 5h5v10h-5zM8 8c4 0 3 5 4 11M16 8c-3 0-2 5-2 11M3 20c2-1.500 4-1.500 6 0s4 1.500 6 0 4-1.500 6 0'),
  // A big wheel on its way, and one that did not get far
  wheels: path('M14 4a7 7 0 0 1 0 14a7 7 0 0 1 0-14M14 4v14M7 11h14M9 6l10 10M19 6L9 16M2 21h20M2 8h3M1 11h3M2 14h3'),
  caught: path('M12 3a5 5 0 0 1 0 10a5 5 0 0 1 0-10M12 3v10M7 8h10M3 16c3 6 15 6 18 0M3 16h3M18 16h3'),
  // A rocket that flies, one that lies there, and one with a hole below it
  launches: path('M12 2c3 3 4 5 4 9v3H8v-3c0-4 1-6 4-9M8 11l-3 3v3l3-2M16 11l3 3v3l-3-2M12 17v5M9 18v2M15 18v2'),
  toppled: path('M3 15c3-3 5-4 9-4h3v8h-3c-4 0-6-1-9-4M12 11l3-3h3l-2 3M12 19l3 3h3l-2-3M18 13l3-1M18 17l3 1M2 5l4 3M9 3l1 4'),
  thrust: path('M12 1c2 2 3 4 3 7v2H9V8c0-3 1-5 3-7M12 12v3M9 12l-1 2M15 12l1 2M3 18c3 5 15 5 18 0c-3-3-15-3-18 0M1 14l3 1M23 14l-3 1'),
  // A stone with its tail, and one right above the hole
  meteors: path('M4 16a5 5 0 1 1 5 5a5 5 0 0 1-5-5M9 11L18 2M13 13l8-7M7 15.500v.1M10.500 17.500v.1'),
  bullseye: path('M8.500 8a3.500 3.500 0 1 1 7 0a3.500 3.500 0 0 1-7 0M12 1v1.500M8 2l.700 1.200M16 2l-.700 1.200M3 18c3 5 15 5 18 0c-3-4-15-4-18 0M12 14v3M10.500 15.500L12 17l1.500-1.500'),
  // Bars on a wagon
  goldtrain: path('M2 14h20v3H2zM5 14l1-4h5l1 4M12 14l1-4h5l1 4M8.500 10l1-4h5l1 4M5 19a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0M16 19a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0'),
  // Lightning that ends in the hole
  bolts: path('M14 1L7 11h4l-2 7 8-10h-4l3-7zM3 18c3 5 15 5 18 0'),
  // A bag with a crack in it, and a price tag
  malls: path('M4 8h16l-1.500 13h-13zM8 11V7a4 4 0 0 1 8 0v4M13 8l-2 4 3 2-2 3 1 4'),
  bargain: path('M3 4h8l10 10-7 7L4 11zM7.500 7.500a1 1 0 0 1 0 2a1 1 0 0 1 0-2M11 16l5-3M11.500 12.500v.1M15.500 16.500v.1'),
  // A ball above a hole, and a row of seats
  matches: path('M12 2a5 5 0 0 1 0 10a5 5 0 0 1 0-10M12 5l2 1.500-1 2.500h-2l-1-2.500zM3 18c3 5 15 5 18 0c-3-3-15-3-18 0M4 13l2 2M20 13l-2 2'),
  sector: path('M2 21h20V6h-5v5h-5v5H7v5M4.500 12v5M9.500 8v5M14.500 3v5M4.500 9a1 1 0 0 1 0 2a1 1 0 0 1 0-2M9.500 5a1 1 0 0 1 0 2a1 1 0 0 1 0-2'),
  // A fence with a gap in it, and somebody on the way out. A bird above an open roof
  pens: path('M3 8v12M8 8v12M3 11h5M3 16h5M21 8v12M17 11h4M17 16h4M10 20v-5h5v5M15 15l2-3M12.500 5v5M10 7.500l2.500-2.500 2.500 2.500'),
  aviary: path('M3 21v-8l5-3M21 21v-8l-5-3M3 21h18M8 21v-6M16 21v-6M5 5c3-2 5-1 7 2c2-3 4-4 7-2M12 7v2'),
  lighthouse: path('M9 21l1-12h4l1 12zM9.500 9V5h5v4M9.500 5L12 2.500 14.500 5M8.500 9h7M9.500 14.500h5M6.500 6L2.500 4.500M6.500 8l-4 1.500M17.500 6l4-1.500M17.500 8l4 1.500'),
  menu: path('M6 3v6a2 2 0 0 0 4 0V3M8 3v18M17 21v-7M17 14c-3 0-3-11 0-11z'),
  towels: path('M12 4v13M4 11c.500-4.500 4-7 8-7s7.500 2.500 8 7zM12 4c-2 2-3 4-3 7M12 4c2 2 3 4 3 7M3 20h18M5 17h6'),
  ferry: path('M2.500 14h19l-2.500 5H5zM6 14v-4h12v4M8.500 10V6.500h7V10M9 12h.500M12 12h.500M15 12h.500M3 22c2-1.300 4-1.300 6 0s4 1.300 6 0 4-1.300 6 0'),
  // A traffic cone
  civic: path('M4 20h16M7 20L11 4h2l4 16M9 12.500h6M8 16.500h8'),
  // A sheet with a pin
  areas: svg('<path d="M9 5H4v16h16V11"/><path d="M15.500 13c-3-3.500-4-5-4-7a4 4 0 0 1 8 0c0 2-1 3.500-4 7z"/><path d="M7.500 12h2M7.500 16h7"/>'),
  summit: path('M2 20L10 7l4 6 2-2.500L22 20zM10 7V2.500l4 1.500-4 1.500'),
  sea: svg('<circle cx="12" cy="8" r="3.500"/><path d="M12 11.500V14M3 16c2-1.800 4-1.800 6 0s4 1.800 6 0 4-1.800 6 0M3 20.500c2-1.800 4-1.800 6 0s4 1.800 6 0 4-1.800 6 0"/>'),
  farm: path('M12 21V7M12 7c-2-1-2-3 0-5 2 2 2 4 0 5M12 12c-3 0-4.500-1.500-4.500-4M12 12c3 0 4.500-1.500 4.500-4M12 17c-3 0-4.500-1.500-4.500-4M12 17c3 0 4.500-1.500 4.500-4'),
  camp: path('M3 20L11 6l8 14zM8.500 20L11 15l2.500 5M9.800 4L11 6l1.200-2M18 3a3.200 3.200 0 1 0 3.500 4.500A3 3 0 0 1 18 3'),
  // A suitcase
  far: path('M3 8h18v12H3zM8.500 8V4.500h7V8M3 13h18M12 11.500v3'),
  meal: svg('<path d="M4 4h16v16H4z"/><circle cx="12" cy="12" r="4.500"/><circle cx="12" cy="12" r="1.500"/>'),
  chain: path('M10 14a3.700 3.700 0 0 1 0-5.200l3-3a3.700 3.700 0 0 1 5.200 5.200l-1.500 1.500M14 10a3.700 3.700 0 0 1 0 5.200l-3 3a3.700 3.700 0 0 1-5.200-5.200l1.500-1.500'),
  variety: svg('<path d="M3 3h11v11H3zM18 9h3v12H9v-3"/><path d="M8.500 6v5M6 8.500h5"/>'),
  // A closed mouth
  nogulp: path('M4 13c5-3 11-3 16 0M12 11v0M8 14.500l-.500 2M12 14.500V17M16 14.500l.500 2M7 7v1.500M17 7v1.500'),
  // The last letter
  starving: path('M3 6h18v13H3zM3 7l9 7 9-7M12 1.500v1'),
  hungry: svg('<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="5"/><path d="M8.500 15.500l7-7"/>'),
  return: path('M20 18v-5a4 4 0 0 0-4-4H4M8.500 4.500L4 9l4.500 4.500'),
  dodge: svg('<ellipse cx="7.500" cy="17" rx="4.500" ry="2.800"/><path d="M13.500 14.500h8v3h-8zM17.500 11V3M15 8.500l2.500 2.500L20 8.500"/>'),
  file: path('M3 6h6l2 2.500h10V20H3zM7 13h10M7 16.500h6'),
  lid: path('M12 2.500V9M4 13c0-2.500 3.500-4 8-4s8 1.500 8 4zM4 13v2.500h16V13M9 19.500l3 2.500 3-2.500'),
  helicopter: path('M4 5h13M10.500 5v3M7 8h6a5 5 0 0 1 5 5v1H9.500A4.500 4.500 0 0 1 5 9.500L2.500 8.500M9 18h9M11 14v4M15.500 14v4'),
  cork: path('M8 3h8l-1 8H9zM9 11v0M4 21c0-4 3-6.500 8-6.500s8 2.500 8 6.500M12 5.500v.500M10.500 8v.500M13.500 8v.500'),
  // A star of life, or nearly
  trio: path('M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9M9.500 3h5M9.500 21h5'),
  // Two stakes and the tape between them, cut
  stakes: path('M5 5v16M19 5v16M3.500 5h3M17.500 5h3M5 10l5 1.500-1 2 1 1.500L5 14M19 10l-5 1.500 1 2-1 1.500 5-1'),
  // A briefcase, crossed out
  inspector: path('M3.500 8h17v11.500h-17zM9 8V5h6v3M8 11l8 5.500M16 11l-8 5.500'),
  // What a sink has
  plug: svg('<path d="M5 14h14v2.500H5zM7 16.500l1 4h8l1-4"/><circle cx="12" cy="11.500" r="2.500"/><path d="M12 9V7M12 5V3"/>'),
  fires: path('M12 3c1 4 5.500 6 5.500 11a5.500 5.500 0 0 1-11 0c0-2.500 1.500-4 2.500-5 .500 1.500 1 2 2 2.500C11 8.500 10.500 6 12 3M9 21.500h6'),
  // A sheet of a calendar
  seasons: path('M4 5.500h16V20H4zM4 9.500h16M8 3v4M16 3v4M12 9.500V20M4 14.700h16'),
  // A skate
  skate: path('M6 3v9.500h11.500a2.500 2.500 0 0 1 2.500 2.500v1H5V3zM7.500 16v3M16.500 16v3M3 17c0 2 1 2.500 2.500 2.500H21'),
  // What is left of one
  snowmen: svg('<circle cx="12" cy="14.500" r="6"/><path d="M8 8.500h8M9.500 8.500V3h5v5.500M10 13v.500M14 13v.500M12 15l4.500 1.500"/>'),
  // An eye, shut
  witness: path('M3 10c5 6 13 6 18 0M6 13.500L4.500 16M10 15.500L9.500 18.500M14 15.500l.500 3M18 13.500l1.500 2.500'),
  // A stamp struck through
  clean: svg('<circle cx="12" cy="12" r="8.500"/><path d="M6 18L18 6M9 9.500h2M13 14.500h2"/>'),
  mutant: svg('<circle cx="8" cy="9" r="2.500"/><circle cx="16.500" cy="7" r="1.800"/><circle cx="14" cy="14.500" r="3"/><path d="M4 20c-2-4-2-9 1-13S15 1.500 19 5s3 10 0 14-11 4-15 1z"/>'),
  maxed: path('M12 21V4M6 10l6-6 6 6M5 14h4M15 14h4M5 18h4M15 18h4'),
  collector: path('M8 3h12v13H8zM8 6H4.500v15H16v-5M11 7h6M11 10h6M11 13h3'),
  nightonly: path('M19.500 14.500A8.500 8.500 0 1 1 10 4a7 7 0 0 0 9.500 10.500zM17 3v4M15 5h4'),
  // A carrot
  vegetarian: path('M14 8c3 3 1.500 5-1 7L4 20l5-9c2-2.500 3-6 5-3zM14.500 8.500c-1-3 0-5 1.500-6M15.500 9.500c3 1 5 0 6-1.500M15 9l5-5'),
  lights: path('M8 21V6a4 4 0 0 1 8 0v1.500M13 7.500h6l-1 3h-4zM5.500 21h5M14 14l-1 2M16 14v2.500M18 14l1 2'),
  peckish: svg('<circle cx="10" cy="14" r="6.500"/><path d="M10 7.500c0-2 1-3.500 3-4.500M19.500 7l2-1M20 11h2M18 4l1-2"/>'),
  convoy: svg('<path d="M2 15V9h3v6M2 15h8M4 9l5-3v9M13 15V9h3v6M13 15h8M15 9l5-3v9"/><circle cx="4.500" cy="18" r="1.300"/><circle cx="8.500" cy="18" r="1.300"/><circle cx="15.500" cy="18" r="1.300"/><circle cx="19.500" cy="18" r="1.300"/>'),
  buffers: svg('<path d="M4 9h16v4H4zM7 13l-2 8M17 13l2 8M3 21h18"/><circle cx="7.500" cy="6.500" r="1.800"/><circle cx="16.500" cy="6.500" r="1.800"/>'),
};

/** A folder with a seal: nobody may know what is in it. */
export const SEALED_ICON = svg('<path d="M3 6h6l2 2.500h10V20H3z"/><circle cx="12" cy="14" r="2.500"/>');
