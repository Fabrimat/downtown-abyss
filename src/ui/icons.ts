/** Hand-drawn line icons on a 24 pixel grid. */
import type { Category } from '../sim/archetypes';
import type { Area } from '../sim/plan/face';
import type { Season } from '../sim/seasons';

export const svg = (body: string): string => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;

/** Signs that the map also draws on its canvas, so each of them is one single path. */
export const DISTRICT_PATH: Record<Area, string> = {
  suburbs: 'M4 12l8-7 8 7M6.500 10.500V20h11v-9.500M10.500 20v-5h3v5',
  oldtown: 'M7 20V9l5-6 5 6v11zM12 3v3M10.500 20v-4a1.500 1.500 0 0 1 3 0v4M10.500 11h3',
  park: 'M12 21v-8M12 14a5 5 0 0 1-4.600-7A4.800 4.800 0 0 1 12 3a4.800 4.800 0 0 1 4.600 4A5 5 0 0 1 12 14zM7 21h10',
  downtown: 'M4 21V10h6v11M10 21V3h8v18M13 7h2M13 11h2M13 15h2M3 21h18',
  harbour: 'M12 8v13M12 3a2.500 2.500 0 0 1 0 5a2.500 2.500 0 0 1 0-5M8 11.500h8M4 14c.500 4.500 4 7 8 7s7.500-2.500 8-7',
  industrial: 'M3 20V11l5 3v-3l5 3v-3l3 2V4h4v16zM7 17h2M12 17h2',
  mountain: 'M2 20L9 6l4 8 2.500-4L22 20zM6.500 11l2.500 1.500 2.300-1.700',
  village: 'M2 20v-7l5-4 5 4v7zM12 20V9l5-6 5 6v11zM17 3v4M5.500 20v-4h3v4M15.500 20v-4h3v4',
  fields: 'M2 20c4-9 4-9 5-14M9 20c1-8 1-9 2-14M15 20c0-8 0-9-1-14M22 20c-3-9-4-10-5-14M3 6h18',
  meadow: 'M12 21v-9M12 12a3 3 0 0 1 0-6a3 3 0 0 1 0 6M12 18c-3 0-5-2-5-4M12 18c3 0 5-2 5-4M4 21h16',
  forest: 'M8 21v-4M8 17H3l3-5H4l4-7 4 7h-2l3 5zM17 21v-3M17 18h-3.500M17 18h4l-2.500-4H20l-3-6-2.500 5',
  beach: 'M12 4v16M3 12c1-5 5-8 9-8s8 3 9 8zM8 12c0-4 2-7 4-8M16 12c0-4-2-7-4-8M4 20h16',
  fishing: 'M3 12c3-5 9-6 14-1l4-3v8l-4-3c-5 5-11 4-14-1M7.500 11h.010M11 9c1 2 1 4 0 6',
  shore: 'M3 18c2-2 4-2 6 0s4 2 6 0 4-2 6 0M12 14V6M12 6c-4 0-6 2-7 5h14c-1-3-3-5-7-5',
  food: 'M6 3v6a2 2 0 0 0 4 0V3M8 3v18M17 21v-7M17 14c-3 0-3-11 0-11z',
  camping: 'M12 5L3 20h18zM12 12l-4 8h8zM12 5l1.500-2.500M12 5l-1.500-2.500',
  power: 'M3 21c3-4 3-7 2-11h9c-1 4-1 7 2 11zM7 7c-1-2 2-2 1-4M11 7c-1-2 2-2 1-4M16 21h5v-6a4 4 0 0 0-6-3',
  wind: 'M12 10v11M9 21h6M12 10V2M12 10l7 4M12 10l-7 4',
  solar: 'M6 10h12l3 8H3zM4.500 14h15M12 10v8M12 18v3M12 2v4M6 4l2 2.500M18 4l-2 2.500',
  landfill: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10.500 10.500v6M13.500 10.500v6',
  site: 'M7 21V4M3 7h18M7 4l10 3M18 7v5M16 12h4v3h-4zM4 21h7',
  hospital: 'M4 21V5h16v16zM12 8v7M8.500 11.500h7M10 21v-3h4v3',
  precinct: 'M12 3l7 3v6c0 5-3 7.500-7 9-4-1.500-7-4-7-9V6zM9 11.500l2.200 2.200 4-4.200',
  firestation: 'M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 2.500-7 1.500 1 2 2 2 3 1-2 1.500-4 1.500-7z',
  prison: 'M4 4h16v16H4zM8 4v16M12 4v16M16 4v16',
  school: 'M2 10l10-5 10 5-10 5zM6 12.500V17c3 2.500 9 2.500 12 0v-4.500M21 10.500V16',
  sports: 'M12 3a9 9 0 0 1 0 18a9 9 0 0 1 0-18M12 8l3.800 2.800-1.500 4.400H9.700l-1.500-4.400zM12 8V3M15.800 10.800l4.700-1.500M14.300 15.200l2.900 4M9.700 15.200l-2.900 4M8.200 10.800L3.500 9.300',
  cemetery: 'M6 20V10a6 6 0 0 1 12 0v10zM12 8v6M9.500 10.500h5M3 20h18',
  airfield: 'M12 3c1.500 0 1.500 3 1.500 5.500L21 13v2l-7.500-2-.500 5 2.500 2v1.500l-3.500-1-3.500 1V20l2.500-2-.500-5L3 15v-2l7.500-4.500C10.500 6 10.500 3 12 3z',
  walled: 'M4 21V6h3v3h3V6h4v3h3V6h3v15zM9.500 21v-5a2.500 2.500 0 0 1 5 0v5',
  alpine: 'M2 12l10-7 10 7M5 10v10h14V10M5 15h14M10 20v-5M14 20v-5',
  yule: 'M12 5l4 5h-2l4 5h-2.500l3 4h-13l3-4H6l4-5H8zM12 19v3M12 5V2M10.500 3.500h3',
  dam: 'M3 5h18M6 5v14h12V5M10 5v8M14 5v8M3 9h3M2 22c2-2 4-2 6 0s4 2 6 0 4-2 6 0',
  funfair: 'M12 3a7 7 0 0 1 0 14a7 7 0 0 1 0-14M12 3v14M5 10h14M7 5l10 10M17 5L7 15M12 10l-5 11M12 10l5 11M5 21h14',
  launch: 'M12 2c3 3 4 6 4 10v4H8v-4c0-4 1-7 4-10M8 12l-3 4v3l3-2M16 12l3 4v3l-3-2M10 19v3M14 19v3M12 7v2',
  mall: 'M4 8h16l-1.500 13h-13zM8 11V7a4 4 0 0 1 8 0v4M9 18l6-4M9.500 14.200v.1M14.500 17.800v.1',
  bureau: 'M9 21V4h6v17M9 10H3v11h18V10h-6M12 4V1.500M12 7.500v.1M12 11v.1M12 14.500v.1M6 13.500v.1M6 17v.1M18 13.500v.1M18 17v.1',
  branch: 'M10 3h4a1.500 1.500 0 0 1 1.500 1.500c0 2-1.500 3-1.500 5.500h-4c0-2.500-1.500-3.500-1.500-5.500A1.500 1.500 0 0 1 10 3zM5 10h14v5H5zM4 19h16M7 15v4M17 15v4',
  stadium: 'M12 6c5 0 9 2 9 5s-4 5-9 5-9-2-9-5 4-5 9-5M3 11v5c0 3 4 5 9 5s9-2 9-5v-5M12 9.500a4 1.600 0 0 1 0 3.200a4 1.600 0 0 1 0-3.200M5 7V2M19 7V2M3.500 2h3M17.500 2h3',
  zoo: 'M12 11c3 0 5 3 5 5.500c0 3-2.500 3.500-5 3.500s-5-.500-5-3.500c0-2.500 2-5.500 5-5.500M5 8a1.700 2 0 0 1 0 4a1.700 2 0 0 1 0-4M9.500 3.500a1.700 2.200 0 0 1 0 4.400a1.700 2.200 0 0 1 0-4.400M14.500 3.500a1.700 2.200 0 0 1 0 4.400a1.700 2.200 0 0 1 0-4.400M19 8a1.700 2 0 0 1 0 4a1.700 2 0 0 1 0-4',
  water: 'M3 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0',
};

/** Something that nobody has seen yet. */
export const UNKNOWN_PATH = 'M8 8.500a4 4 0 1 1 5.800 3.600c-1.200.6-1.800 1.400-1.800 2.900M12 19.500h.01';

export const MAP_PATH = {
  // As on the permit for it
  cork: 'M8 3h8l-1 8H9zM4 21c0-4 3-6.500 8-6.500s8 2.500 8 6.500M12 5.500v.500M10.500 8v.500M13.500 8v.500',
  station: 'M7 4h10l1 3v8l-2 2H8l-2-2V7zM6 11h12M9 21l1.500-4M15 21l-1.500-4',
  event: 'M12 3l2.600 5.800 6.200.600-4.700 4.200 1.400 6.200L12 16.500l-5.500 3.300 1.400-6.200-4.700-4.200 6.200-.600z',
  meal: 'M8 3v5a3 3 0 0 1-6 0V3M5 3v18M19 21v-8h-4c0-5 1-9 4-10z',
  mixer: 'M3 16V9h4v7M3 16h18M9 13l2-6 9 2v5zM7 19.500a1.500 1.500 0 0 1 0-3a1.500 1.500 0 0 1 0 3M17 19.500a1.500 1.500 0 0 1 0-3a1.500 1.500 0 0 1 0 3',
  crawler: 'M4 15h16v2a2.500 2.500 0 0 1-2.500 2.500h-11A2.500 2.500 0 0 1 4 17zM6 15V9h6v6M12 12h6v3M14 12V5M17 12V6',
  tender: 'M3 14h18l-3 5H6zM7 14V9h5v5M16 14V4M16 5l3 5M19 10v1',
  // A briefcase
  inspector: 'M3 8h18v11H3zM9 8V5h6v3M3 13h18M12 12v2.500',
  lookout: 'M12 3a6 6 0 0 1 6 6c0 3-3 5-4 7h-4c-1-2-4-4-4-7a6 6 0 0 1 6-6M10 18h4v3h-4z',
  // No entry
  quiet: 'M12 3a9 9 0 0 1 0 18a9 9 0 0 1 0-18M7 12h10',
  ferry: 'M2 14h20l-3 5H5zM5 14V9h13v5M9 9V5h4v4M9 11.500h1M13 11.500h1',
  fire: 'M12 3c1 4 5.500 6 5.500 11a5.500 5.500 0 0 1-11 0c0-2.500 1.500-4 2.500-5 .500 1.500 1 2 2 2.500C11 8.500 10.500 6 12 3',
  heli: 'M5 5h14M12 5v4M8 9h6a5 5 0 0 1 5 5v1h-9a4 4 0 0 1-4-4L3 9.500M9 19h10M12 15v4M16 15v4',
} as const;

export const CATEGORY_ICON: Record<Category, string> = {
  street: svg('<path d="M9 21V10a3 3 0 0 1 6 0v11M6 21h12M6.5 13.5h11M10 7V4h4v3"/>'),
  people: svg('<circle cx="12" cy="5.5" r="2.7"/><path d="M12 9.5v6M7 12.5l5-2.5 5 2.5M8.5 21l3.5-5.5 3.5 5.5"/>'),
  animals: svg('<path d="M12 20c-4 0-5.500-2-5-4.500C7.500 13 9.500 12 12 12s4.500 1 5 3.500c.5 2.500-1 4.500-5 4.500z"/><circle cx="5.500" cy="10.500" r="1.600"/><circle cx="9.500" cy="6" r="1.800"/><circle cx="14.500" cy="6" r="1.800"/><circle cx="18.500" cy="10.500" r="1.600"/>'),
  nature: svg('<path d="M12 21v-7M12 14a5 5 0 0 1-4.6-7A4.8 4.8 0 0 1 12 3a4.8 4.8 0 0 1 4.6 4A5 5 0 0 1 12 14zM12 18l3-2"/>'),
  vehicles: svg('<path d="M3 16v-4l3-1 2-4h8l2 4 3 1v4z"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.500" cy="17" r="2"/>'),
  rail: svg('<path d="M7 3h10l1 4v8l-2 2H8l-2-2V7zM6 11h12M9 21l1.500-4M15 21l-1.500-4"/>'),
  buildings: svg('<path d="M4 21V9l6-4v16M10 21V3h10v18zM13.500 7h3M13.500 11h3M13.500 15h3"/>'),
  civic: svg('<path d="M12 3L4 20h16zM8 14h8M10 9.500h4"/>'),
};

export const SEASON_ICON: Record<Season, string> = {
  spring: svg('<circle cx="12" cy="12" r="2.2"/><path d="M12 9.800C9 7 10 3.500 12 3.500S15 7 12 9.800M14.100 11.300c1.700-3.700 5.300-3.600 5.900-1.700s-2.200 4.200-5.900 1.700M13.300 13.800c4 .500 5.100 3.900 3.500 5.100s-4.700-1.100-3.500-5.100M10.700 13.800c1.200 4-1.900 6.300-3.500 5.100s-.500-4.600 3.500-5.100M9.900 11.300C6.200 13.800 3.400 11.500 4 9.600s4.200-2 5.900 1.700"/>'),
  summer: svg('<circle cx="12" cy="12" r="4.300"/><path d="M12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300L7 7M17 17l1.700 1.700M5.300 18.700L7 17M17 7l1.700-1.700"/>'),
  autumn: svg('<path d="M5 19.500C4 11 9 4.500 19.500 4.500 20 15 13.500 20 6.500 17.500M4 21c2-5 5.500-8.500 10-11M10 13V8.800M8 16h4.500"/>'),
  winter: svg('<path d="M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9M9.700 4.500L12 6.800l2.300-2.300M9.700 19.500l2.300-2.300 2.300 2.300M4.300 11l3.100-.900L6.600 7M19.700 13l-3.100.900.800 3.100M17.400 7l-.800 3.100 3.100.900M6.600 17l.800-3.100-3.100-.900"/>'),
};

export const ICON = {
  full: svg('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>'),
  up: svg('<path d="M12 20V5M5.500 11.500L12 5l6.500 6.500"/>'),
  again: svg('<path d="M19.500 9A8 8 0 0 0 5 8M4.500 3.500V8.500h5M4.500 15A8 8 0 0 0 19 16M19.500 20.500V15.500h-5"/>'),
  pause: svg('<path d="M8.500 5v14M15.500 5v14"/>'),
  gulp: svg('<path d="M4 8c2 5 5 7 8 7s6-2 8-7M7 11l1 3M12 12.500V16M17 11l-1 3M9 4l3 3 3-3"/>'),
  back: svg('<path d="M14.500 5L7.500 12l7 7"/>'),
  /** The menus of the browsers on Android, and a phone that gets something new. */
  menuDots: svg('<path d="M11 5h2M11 12h2M11 19h2"/>'),
  menuLines: svg('<path d="M4 6h16M4 12h16M4 18h16"/>'),
  toHome: svg('<path d="M7 2.500h10v19H7zM10.500 19h3M12 7v7M8.800 10.500h6.400"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  /** Round the year, to whatever comes next. */
  next: svg('<path d="M19.500 12a7.500 7.500 0 1 1-2.400-5.500M17.500 2.500v4.300h-4.300"/>'),
  minus: svg('<path d="M5 12h14"/>'),
  search: svg('<circle cx="10.500" cy="10.500" r="6"/><path d="M15 15l5.500 5.500"/>'),
  /** A folded sheet. */
  map: svg('<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>'),
  legend: svg('<path d="M4 6h2M4 12h2M4 18h2M10 6h10M10 12h10M10 18h10"/>'),
  /** The hole itself, in cross hairs. */
  home: svg('<circle cx="12" cy="12" r="5"/><path d="M12 2.500v4M12 17.500v4M2.500 12h4M17.500 12h4"/>'),
  /** A building with a way around it. */
  sight: svg('<path d="M8.500 14.500V8L12 4l3.500 4v6.500M12 4V2M7 14.500h10M11 14.500v-3h2v3M6 12.500c-2 .700-3.500 1.800-3.500 3.200C2.500 18 6.500 19.500 12 19.500M18 12.500c2 .700 3.500 1.800 3.500 3.200 0 1.600-2 2.800-5 3.400M18.500 16.500l-2.500 2.600 3 1.900"/>'),
  course: svg('<path d="M4 12h15M13 5.500l6.500 6.500-6.500 6.500"/>'),
  flag: svg('<path d="M7 21V4l11 4-11 4"/>'),
  /** Three sliders: a cog would look like the sun of the summer. */
  settings: svg('<path d="M4 6.500h8M17 6.500h3M4 12h2M11 12h9M4 17.500h9M18 17.500h2"/><circle cx="14.500" cy="6.500" r="2.300"/><circle cx="8.500" cy="12" r="2.300"/><circle cx="15.500" cy="17.500" r="2.300"/>'),
  cards: svg('<path d="M4 6l9-2.500 4 14.500-9 2.500zM16.500 7.500H21V21H12"/>'),
  city: svg('<path d="M12 21c-5-6-7-8.500-7-12a7 7 0 0 1 14 0c0 3.500-2 6-7 12z"/><circle cx="12" cy="9" r="2.500"/>'),
  looks: svg('<ellipse cx="12" cy="12" rx="9.500" ry="6.500"/><path d="M9 11.300v1.500M15 11.300v1.500"/>'),
  /** Columns below a gable. */
  museum: svg('<path d="M3 9.500L12 4l9 5.500zM5.500 9.500V17M10 9.500V17M14 9.500V17M18.500 9.500V17M3.500 17h17M2.500 20.500h19"/>'),
  records: svg('<path d="M7 4h10v6a5 5 0 0 1-10 0zM7 6H3.500c0 3 1 5 4 5M17 6h3.500c0 3-1 5-4 5M12 15v4M8 20h8"/>'),
  police: svg('<path d="M3 17v-4l3-1 2-3.500h8L18 12l3 1v4zM10 5.500h4M12 2.500v1M7.500 4l.700.800M16.500 4l-.700.800"/><circle cx="7.500" cy="17.500" r="2"/><circle cx="16.500" cy="17.500" r="2"/>'),
  /** Knife and fork: how full the hole is. */
  eat: svg('<path d="M8 3v18M5 3v4a3 3 0 0 0 6 0V3M18 21V3c-3 1-4 5-4 10h4"/>'),
  /** A cup between two meals. */
  cup: svg('<path d="M4 9h12v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM16 10.500h2a2.300 2.300 0 0 1 0 4.600h-2M8 3v2.500M12 3v2.500"/>'),
  /** What to do in the tutorial: drag, tap, move the mouse, or only look. */
  drag: svg('<circle cx="12" cy="12" r="3.500"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M10 4l2-2 2 2M10 20l2 2 2-2M4 10l-2 2 2 2M20 10l2 2-2 2"/>'),
  tap: svg('<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8.500"/>'),
  mouse: svg('<path d="M12 3a6 6 0 0 1 6 6v6a6 6 0 0 1-12 0V9a6 6 0 0 1 6-6zM12 3v7M6 10h12"/>'),
  /** Past all that is left of it, as on a player for films. */
  skip: svg('<path d="M4 5l7 7-7 7zM12 5l7 7-7 7zM21 5v14"/>'),
  look: svg('<path d="M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7z"/><circle cx="12" cy="12" r="3"/>'),
  /** The same eye, closed: a lid with its lashes. */
  unseen: svg('<path d="M2.500 10c3 4 6 5.500 9.500 5.500s6.500-1.500 9.500-5.500M12 15.500V19M6.800 14.200L5 17.200M17.200 14.200l1.800 3"/>'),
  /** A letter from the Department, and what is called out in the street. */
  letter: svg('<path d="M3 6h18v12H3zM3.500 6.500L12 13l8.500-6.500"/>'),
  news: svg('<path d="M4 10v4h3l8 5V5l-8 5zM18.500 9a4 4 0 0 1 0 6"/>'),
  minister: svg('<path d="M7 16V5h10v11M3 16h18v2.500H3zM7 12.500h10"/>'),
  lock: svg('<path d="M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3"/>'),
};
