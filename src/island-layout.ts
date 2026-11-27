// World coordinates are shared by terrain, scenery, weather and exploration.
export const islands = [
  { id: 'alpine', name: '高山岛', x: -2200, z: -2950, radius: 1250 },
  { id: 'resort', name: '度假岛', x: 2600, z: 2200, radius: 1050 },
  { id: 'industry', name: '工业岛', x: 2550, z: -1750, radius: 1100 },
] as const;
export type IslandStop = { id: string; name: string; island: number; x: number; z: number; lift: number };
export const islandStops: IslandStop[] = [
  { id: 'resort', name: '度假岛 · 蓝湾酒店', island: 1, x: 230, z: 130, lift: 55 },
  { id: 'industry', name: '工业岛 · 深水集装箱港', island: 2, x: 880, z: -230, lift: 85 },
  { id: 'reservoir', name: '高山岛 · 翡翠水库与大坝', island: 0, x: 220, z: 60, lift: 45 },
  { id: 'village', name: '高山岛 · 溪谷村', island: 0, x: -100, z: 700, lift: 50 },
  { id: 'marina', name: '度假岛 · 海岬游艇港', island: 1, x: 850, z: 180, lift: 35 },
  { id: 'cape', name: '度假岛 · 礁石灯塔', island: 1, x: 510, z: -710, lift: 65 },
  { id: 'shipyard', name: '工业岛 · 修船船坞', island: 2, x: 780, z: 520, lift: 65 },
  { id: 'rail-yard', name: '工业岛 · 铁路与储运', island: 2, x: -460, z: -90, lift: 50 },
];
