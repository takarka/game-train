import type { AnimalId } from './animals';
import type { PropId } from './models';
import type { Fill } from './train';

export type RouteId = 'farm' | 'forest' | 'jungle' | 'north' | 'sea';
export interface Route {
  animals: AnimalId[];
  color: string; icon: string;           // кнопка на карте (viewBox 0 0 48 48)
  fill: Fill;
  sky: number; ground: number; bed: number; water: number; roofs: [number, number];
  hills: number[]; woods: number[]; peaks: number; peakH: number; // холмы, лес на них, острота и высота гор
  grass: [number, number];               // цвет кончиков и высота
  trees: PropId[]; treeZ: [number, number]; treeStep: number;
  small: { id: PropId; tints?: number[]; size?: number; count: number }[]; // вдоль дороги
  low: PropId[];                         // невысокое позади поезда
  music: number;                         // высота мелодии
}

export const ROUTES: Record<RouteId, Route> = {
  farm: {
    animals: ['cow', 'pig', 'sheep', 'dog', 'rooster'],
    color: '#ffd35c', icon: '<path fill="#e2452f" d="M6 22 24 8l18 14v20H6z"/><path fill="#fff" d="M17 26h14v16H17z"/><path stroke="#e2452f" stroke-width="3" d="m18 27 12 14m0-14L18 41"/>',
    fill: { color: 0xffd65c, straw: 0xffe99a },
    sky: 0xa9e2fa, ground: 0x7dbf52, bed: 0xd9c39a, water: 0x6cc5ec, roofs: [0xe2452f, 0x3b8fd9],
    hills: [0x72b64e, 0x88c763, 0x64a94a], woods: [0x3f9a45, 0x56ad4a, 0x2f8a4a, 0xe88bab], peaks: 0.45, peakH: 14, grass: [0xe0e98a, 0.62],
    trees: ['tree', 'treeLight', 'tree', 'treePink', 'treeLight'], treeZ: [-34, -11], treeStep: 3.6,
    small: [{ id: 'flower', tints: [0xff8fab, 0xffe066, 0xffffff, 0xc79bf2, 0xffa66b], size: 1.3, count: 380 }], low: ['bush', 'bush', 'hayroll'], music: 1,
  },
  forest: {
    animals: ['bear', 'fox', 'hare', 'hedgehog', 'owl'],
    color: '#8fd07a', icon: '<path fill="#7a5138" d="M21 36h6v8h-6z"/><path fill="#1f7d4c" d="m24 3 11 15h-6l9 11h-6l8 9H8l8-9h-6l9-11h-6z"/>',
    fill: { color: 0xf2a23c, straw: 0xffd25e },
    sky: 0xbfe8e4, ground: 0x6bb356, bed: 0xc9ae84, water: 0x5fb8d8, roofs: [0x2f8f5a, 0xf09a3a],
    hills: [0x4f9e58, 0x5fae5c, 0x438f55], woods: [0x1f6f4a, 0x2a8052, 0x185f44, 0xd98a35], peaks: 0.7, peakH: 17, grass: [0xb9e07a, 0.7],
    trees: ['fir', 'fir', 'tree', 'treeAutumn', 'fir'], treeZ: [-34, -10], treeStep: 2.6,
    small: [{ id: 'mushroom', size: 1, count: 110 }, { id: 'fern', size: 0.6, count: 90 }, { id: 'flower', tints: [0xffffff, 0xb9c8ff], size: 1.2, count: 130 }], low: ['stump', 'bush', 'rock', 'fern'], music: 0.89,
  },
  jungle: {
    animals: ['lion', 'elephant', 'monkey', 'parrot', 'frog'],
    color: '#ffb35c', icon: '<path fill="none" stroke="#94643a" stroke-width="5" stroke-linecap="round" d="M22 43c0-10 1-17 4-24"/><path fill="none" stroke="#2f9a48" stroke-width="5" stroke-linecap="round" d="M26 18C20 9 12 9 7 15m19 3c-8-2-14 2-15 9m15-9c4-10 11-11 16-7m-16 7c8-1 14 3 15 11"/>',
    fill: { color: 0x8fdc5e, straw: 0xd2f27a },
    sky: 0xffe9b8, ground: 0x8ebb48, bed: 0xe0b77e, water: 0x4cc7c0, roofs: [0xf2902a, 0x9a63c9],
    hills: [0x5fae4a, 0x7cbf4c, 0x4c9f52], woods: [0x2f8f45, 0x55a83c, 0x23784a], peaks: 0.15, peakH: 14, grass: [0xe9e67c, 0.8],
    trees: ['palm', 'palm', 'treeLight', 'palm', 'tree'], treeZ: [-32, -10], treeStep: 2.9,
    small: [{ id: 'fern', size: 0.75, count: 170 }, { id: 'flower', tints: [0xff5f8f, 0xffa62b, 0xff7fd0], size: 1.4, count: 190 }], low: ['fern', 'bush', 'fern', 'rock'], music: 1.06,
  },
  north: {
    animals: ['penguin', 'polarbear', 'walrus', 'wolf', 'reindeer'],
    color: '#a9d8ff', icon: '<g fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"><path d="M24 5v38M7.500 14.500l33 19m0-19-33 19"/><path d="m18 9 6 5 6-5M18 39l6-5 6 5M8 22l7-3-1-8m26 15-7 3 1 8M8 26l7 3-1 8m26-15-7-3 1-8"/></g>',
    fill: { color: 0xffffff },
    sky: 0xcfe3fb, ground: 0xdce8f6, bed: 0xa9b9cc, water: 0x8fd0f2, roofs: [0x3b6fb5, 0xe2452f],
    hills: [0xc3d5ea, 0xd6e4f4, 0xb4c9e2], woods: [0x9fc3cc, 0x86b0bd], peaks: 1, peakH: 18.5, grass: [0xffffff, 0],
    trees: ['firSnow'], treeZ: [-34, -10], treeStep: 3.6,
    small: [{ id: 'rock', tints: [0xeaf4ff, 0xd5e8ff], size: 0.4, count: 120 }], low: ['rock', 'snowman', 'rock'], music: 1.19,
  },
  sea: {
    animals: ['dolphin', 'whale', 'octopus', 'crab', 'seagull'],
    color: '#5cc4f0', icon: '<path fill="#fff" d="M23 6v24H8zm4 5 14 19H27z"/><path fill="#e2452f" d="M6 33h36l-6 9H12z"/>',
    fill: { color: 0x7fdcff },
    sky: 0x9fe0ff, ground: 0xf7dd9a, bed: 0xe3bd7c, water: 0x3fb8e8, roofs: [0x23a8a0, 0xff7a5c],
    hills: [0x6cc06a, 0x82cc74], woods: [0x2f9a55, 0x4bb05a], peaks: 0, peakH: 0, grass: [0xe2d3a4, 0.6],
    trees: ['palm'], treeZ: [-14, -8.5], treeStep: 8,
    small: [{ id: 'starfish', tints: [0xffffff, 0xffd0e0, 0xffe0a0], size: 0.9, count: 100 }, { id: 'shell', size: 1.1, count: 110 }], low: ['umbrella', 'castle', 'rock', 'umbrella'], music: 0.94,
  },
};
export const ROUTE_IDS = Object.keys(ROUTES) as RouteId[];
