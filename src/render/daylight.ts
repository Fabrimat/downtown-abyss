/** The light over the city along a day. The museum lights its things with the noon of it, so that a colour looks the same in both. */
export interface SkyKey {
  t: number;
  sky: number;
  sun: number;
  sunPower: number;
  up: number;
  down: number;
  fill: number;
}

export const NOON: SkyKey = { t: 0.36, sky: 0xc6e3e6, sun: 0xfff0d2, sunPower: 2.6, up: 0xe6f3ff, down: 0xcab290, fill: 1.5 };

/** Dawn, noon, dusk and night, blended along the day. */
export const SKY: readonly SkyKey[] = [
  { t: 0, sky: 0xf6cfc0, sun: 0xffc59a, sunPower: 2.1, up: 0xffe3dc, down: 0xb98f8a, fill: 1.35 },
  { t: 0.12, sky: 0xcfe6e4, sun: 0xffe9c4, sunPower: 2.5, up: 0xe9f5ff, down: 0xc7ac8c, fill: 1.45 },
  NOON,
  { t: 0.5, sky: 0xf7c79a, sun: 0xffc27e, sunPower: 2.6, up: 0xf6e6da, down: 0xb09080, fill: 1.25 },
  { t: 0.6, sky: 0xc994a8, sun: 0xffbd94, sunPower: 1.45, up: 0xc3cdf2, down: 0x77708f, fill: 1.5 },
  { t: 0.68, sky: 0x39406f, sun: 0x9db4ff, sunPower: 1.0, up: 0x8f9ee0, down: 0x565082, fill: 1.4 },
  { t: 0.92, sky: 0x323a68, sun: 0x9db4ff, sunPower: 1.0, up: 0x8896da, down: 0x524c7c, fill: 1.35 },
  { t: 1, sky: 0xf6cfc0, sun: 0xffc59a, sunPower: 2.1, up: 0xffe3dc, down: 0xb98f8a, fill: 1.35 },
];
