/** Who works in the cork foundry, area by area. Small scenes first: they get the places they were made for. */
import type { Crew } from './posts';

export const CORKWORKERS: readonly Crew[] = [
  // The loading bay: crates from the trucks to the stacks, and one who counts them.
  { area: 'loading', kit: 'guard', job: 'type', n: 1, at: ['desk'] },
  { area: 'loading', kit: 'worker', job: 'carry', n: 4, at: ['truck', 'crate', 'pallet'] },
  { area: 'loading', kit: 'worker', job: 'push', n: 2, at: ['pallet', 'truck'] },
  { area: 'loading', kit: 'worker', job: 'look', n: 3, at: ['spill'] },
  { area: 'loading', kit: 'clerk', job: 'list', n: 1 },
  { area: 'loading', kit: 'worker', job: 'chat', n: 3 },
  // The store: asleep on the bales while the others carry.
  { area: 'store', kit: 'worker', job: 'sleep', n: 2, at: ['bale'] },
  { area: 'store', kit: 'worker', job: 'carry', n: 4, at: ['rack', 'bale', 'crate'] },
  { area: 'store', kit: 'worker', job: 'push', n: 1, at: ['rack', 'bale'] },
  { area: 'store', kit: 'clerk', job: 'list', n: 1 },
  { area: 'store', kit: 'cleaner', job: 'mop', n: 1 },
  // Packing.
  { area: 'packing', kit: 'worker', job: 'press', n: 6, at: ['belt'] },
  { area: 'packing', kit: 'worker', job: 'hammer', n: 4, at: ['workbench'] },
  { area: 'packing', kit: 'worker', job: 'carry', n: 4, at: ['pallet', 'boxes', 'stock'] },
  { area: 'packing', kit: 'worker', job: 'push', n: 1, at: ['pallet', 'stock'] },
  // The production hall: one at every press, and some around the one that does not work.
  { area: 'production', kit: 'worker', job: 'look', n: 2, at: ['wreck'] },
  { area: 'production', kit: 'worker', job: 'queue', n: 3, at: ['vending'] },
  { area: 'production', kit: 'worker', job: 'press', n: 7, at: ['press'] },
  { area: 'production', kit: 'worker', job: 'press', n: 3, at: ['belt'] },
  { area: 'production', kit: 'worker', job: 'carry', n: 4, at: ['crate', 'bale', 'barrel', 'pallet'] },
  { area: 'production', kit: 'worker', job: 'push', n: 2, at: ['crate', 'press'] },
  { area: 'production', kit: 'cleaner', job: 'mop', n: 1 },
  { area: 'production', kit: 'clerk', job: 'list', n: 1 },
  // The furnaces, and the corner to cool down in.
  { area: 'furnaces', kit: 'smith', job: 'rest', n: 2 },
  { area: 'furnaces', kit: 'smith', job: 'stoke', n: 6, at: ['furnace'] },
  { area: 'furnaces', kit: 'smith', job: 'carry', n: 2, at: ['bale', 'barrel', 'crate'] },
  { area: 'furnaces', kit: 'smith', job: 'push', n: 1, at: ['bale', 'furnace'] },
  { area: 'furnaces', kit: 'smith', job: 'chat', n: 2 },
  // The workshop.
  { area: 'workshop', kit: 'clerk', job: 'type', n: 1, at: ['desk'] },
  { area: 'workshop', kit: 'worker', job: 'hammer', n: 7, at: ['workbench', 'wreck', 'stamp'] },
  { area: 'workshop', kit: 'worker', job: 'look', n: 2, at: ['wreck'] },
  { area: 'workshop', kit: 'worker', job: 'carry', n: 2, at: ['crate', 'barrel', 'stock'] },
  // The painters.
  { area: 'painting', kit: 'painter', job: 'paint', n: 3, at: ['stock', 'workbench'] },
  { area: 'painting', kit: 'painter', job: 'press', n: 2, at: ['stamp'] },
  { area: 'painting', kit: 'painter', job: 'carry', n: 1, at: ['barrel', 'crate', 'boxes'] },
  { area: 'painting', kit: 'painter', job: 'chat', n: 2 },
  // The laboratory.
  { area: 'lab', kit: 'lab', job: 'look', n: 3, at: ['testbed'] },
  { area: 'lab', kit: 'lab', job: 'type', n: 4, at: ['labbench', 'console'] },
  { area: 'lab', kit: 'lab', job: 'test', n: 3, at: ['rig', 'labbench'] },
  { area: 'lab', kit: 'lab', job: 'list', n: 1 },
  { area: 'lab', kit: 'lab', job: 'carry', n: 1, at: ['cabinet', 'rig', 'crate'] },
  // The canteen: a birthday, the queue at the counter and everybody else at the tables.
  { area: 'canteen', kit: 'worker', job: 'dance', n: 2, near: [7.5, 33.5] },
  { area: 'canteen', kit: 'worker', job: 'eat', n: 7, at: ['table'], near: [15.4, 28] },
  { area: 'canteen', kit: 'cook', job: 'serve', n: 2, at: ['stove'] },
  { area: 'canteen', kit: 'worker', job: 'queue', n: 4, at: ['counter'] },
  { area: 'canteen', kit: 'worker', job: 'eat', n: 9, at: ['table'] },
  { area: 'canteen', kit: 'clerk', job: 'eat', n: 2, at: ['table'] },
  { area: 'canteen', kit: 'cleaner', job: 'mop', n: 1 },
  // The changing room.
  { area: 'changing', kit: 'worker', job: 'rest', n: 5 },
  { area: 'changing', kit: 'worker', job: 'look', n: 3, at: ['locker'] },
  { area: 'changing', kit: 'visitor', job: 'look', n: 1, at: ['basin'] },
  { area: 'changing', kit: 'worker', job: 'chat', n: 4 },
  // The control room.
  { area: 'control', kit: 'clerk', job: 'type', n: 7, at: ['console', 'desk'] },
  { area: 'control', kit: 'clerk', job: 'coffee', n: 1, at: ['coffee', 'copier', 'cabinet'] },
  { area: 'control', kit: 'worker', job: 'look', n: 1, at: ['cabinet', 'plan'] },
  // The offices.
  { area: 'office', kit: 'clerk', job: 'queue', n: 3, at: ['coffee'] },
  { area: 'office', kit: 'clerk', job: 'type', n: 10, at: ['desk', 'workdesk'] },
  { area: 'office', kit: 'clerk', job: 'look', n: 2, at: ['copier'] },
  { area: 'office', kit: 'clerk', job: 'rest', n: 2 },
  { area: 'office', kit: 'clerk', job: 'carry', n: 2, at: ['copier', 'cabinet', 'pigeon'] },
  { area: 'office', kit: 'cleaner', job: 'mop', n: 1 },
  // The meeting, and those who still wait to show their plans.
  { area: 'meeting', kit: 'clerk', job: 'meet', n: 7, at: ['meeting'] },
  { area: 'meeting', kit: 'visitor', job: 'chat', n: 2 },
  { area: 'meeting', kit: 'clerk', job: 'look', n: 2, at: ['plan'] },
  { area: 'meeting', kit: 'visitor', job: 'rest', n: 3 },
  // The archive.
  { area: 'archive', kit: 'clerk', job: 'sleep', n: 1, at: ['sofa'] },
  { area: 'archive', kit: 'clerk', job: 'meet', n: 5, at: ['meeting', 'table'] },
  { area: 'archive', kit: 'clerk', job: 'type', n: 1, at: ['desk'] },
  { area: 'archive', kit: 'clerk', job: 'carry', n: 4, at: ['shelf', 'cabinet', 'heap'] },
  { area: 'archive', kit: 'clerk', job: 'look', n: 4, at: ['shelf', 'heap'] },
  // Before the office of the boss one waits, and in it nobody else says anything.
  { area: 'anteroom', kit: 'clerk', job: 'type', n: 1, at: ['desk'] },
  { area: 'anteroom', kit: 'guard', job: 'guard', n: 2, near: [0, -39] },
  { area: 'anteroom', kit: 'visitor', job: 'rest', n: 4 },
  { area: 'anteroom', kit: 'visitor', job: 'chat', n: 3 },
  { area: 'anteroom', kit: 'visitor', job: 'call', n: 1 },
  { area: 'boss', kit: 'boss', job: 'boss', n: 1, at: ['boss'], near: [0, -57] },
  { area: 'boss', kit: 'clerk', job: 'list', n: 1, near: [-3.5, -52] },
  { area: 'boss', kit: 'guard', job: 'guard', n: 2, near: [0, -44] },
  // The main way: guards at the door, and visitors around what the works are proud of.
  { area: 'way', kit: 'guard', job: 'guard', n: 1, near: [-4, 56] },
  { area: 'way', kit: 'worker', job: 'carry', n: 1, at: ['crate', 'boxes', 'barrel'] },
  { area: 'way', kit: 'visitor', job: 'look', n: 2, at: ['giant'] },
  { area: 'way', kit: 'visitor', job: 'look', n: 2, at: ['greatcork'] },
  { area: 'way', kit: 'worker', job: 'chat', n: 6 },
  { area: 'way', kit: 'cleaner', job: 'mop', n: 1 },
];
