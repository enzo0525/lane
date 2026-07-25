export type Point = { x: number; y: number };

export type FloorPlan = {
  bounds: { x: number; y: number; w: number; h: number };
  buildingLeft: number;
  door: Point;
  exit: Point;
  outsideSlot: (i: number) => Point;
  checkinSlot: (i: number) => Point;
  waitingSlot: (i: number) => Point;
  counterSlot: (id: number) => Point;
};

const OUTSIDE_ROWS = 7;
const WAITING_COLS = 8;

export function makeFloorPlan(
  x: number,
  y: number,
  w: number,
  h: number,
  counters: number,
): FloorPlan {
  const buildingLeft = x + 60;
  const spread = counters > 1 ? (h - 48) / (counters - 1) : 0;
  return {
    bounds: { x, y, w, h },
    buildingLeft,
    door: { x: buildingLeft, y: y + h / 2 },
    exit: { x: x - 24, y: y + h + 20 },
    outsideSlot: (i) => ({
      x: buildingLeft - 10 - Math.floor(i / OUTSIDE_ROWS) * 12,
      y: y + 20 + (i % OUTSIDE_ROWS) * ((h - 40) / (OUTSIDE_ROWS - 1)),
    }),
    checkinSlot: (i) => ({
      x: buildingLeft + 42 + (i % 5) * 11,
      y: y + h / 2 - 22 + Math.floor(i / 5) * 12,
    }),
    waitingSlot: (i) => ({
      x: buildingLeft + 96 + (i % WAITING_COLS) * 16,
      y: y + 28 + Math.floor(i / WAITING_COLS) * 20,
    }),
    counterSlot: (id) => ({ x: x + w - 40, y: y + 24 + id * spread }),
  };
}
