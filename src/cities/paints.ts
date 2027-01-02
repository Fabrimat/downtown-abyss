/**
 * Colours that a map gives to single houses that stand wall to wall, where it knows them. The converter writes the
 * place in this list into the number of the house, after those of the styles, so only ever add at the end. `modern`
 * has long balconies, `tiles` a tiled roof.
 */
export const PAINTED: readonly { name: string; colour: number; modern?: boolean; tiles?: boolean }[] = [
  { name: 'rose', colour: 0xe0b0a8, modern: true },
  { name: 'cream', colour: 0xeedcb0, tiles: true },
  { name: 'brick', colour: 0xa05e50 },
  { name: 'ivory', colour: 0xeadfc0 },
  { name: 'pink', colour: 0xe8c4b8 },
  { name: 'grey', colour: 0xc4c4c0, modern: true },
  { name: 'sand', colour: 0xe6d2a8, modern: true },
];
