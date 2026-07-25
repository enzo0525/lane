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
const OUTSIDE_MARGIN = 10;
const OUTSIDE_COL_STEP = 12;

const CHECKIN_COLS = 5;
const CHECKIN_Y_OFFSET = 22;
const CHECKIN_ROW_STEP = 12;

const WAITING_COLS = 8;
const WAITING_Y_OFFSET = 28;
const WAITING_ROW_STEP = 20;

export function makeFloorPlan(
  x: number,
  y: number,
  w: number,
  h: number,
  counters: number,
): FloorPlan {
  const buildingLeft = x + 60;
  const spread = counters > 1 ? Math.max(0, (h - 48) / (counters - 1)) : 0;

  // Each region only has room for so many rows/columns before slots start
  // overlapping. Derive that capacity from the rectangle and wrap the growing
  // axis with it, instead of letting the index march the point off-canvas.
  const outsideCols = Math.max(
    1,
    Math.floor((buildingLeft - x - OUTSIDE_MARGIN) / OUTSIDE_COL_STEP) + 1,
  );
  const checkinRows = Math.max(1, Math.floor((h / 2 + CHECKIN_Y_OFFSET) / CHECKIN_ROW_STEP) + 1);
  const waitingRows = Math.max(1, Math.floor((h - WAITING_Y_OFFSET) / WAITING_ROW_STEP) + 1);

  return {
    bounds: { x, y, w, h },
    buildingLeft,
    door: { x: buildingLeft, y: y + h / 2 },
    exit: { x: x - 24, y: y + h + 20 },
    outsideSlot: (i) => ({
      x:
        buildingLeft -
        OUTSIDE_MARGIN -
        (Math.floor(i / OUTSIDE_ROWS) % outsideCols) * OUTSIDE_COL_STEP,
      y: y + 20 + (i % OUTSIDE_ROWS) * ((h - 40) / (OUTSIDE_ROWS - 1)),
    }),
    checkinSlot: (i) => ({
      x: buildingLeft + 42 + (i % CHECKIN_COLS) * 11,
      y:
        y +
        h / 2 -
        CHECKIN_Y_OFFSET +
        (Math.floor(i / CHECKIN_COLS) % checkinRows) * CHECKIN_ROW_STEP,
    }),
    waitingSlot: (i) => ({
      x: buildingLeft + 96 + (i % WAITING_COLS) * 16,
      y: y + WAITING_Y_OFFSET + (Math.floor(i / WAITING_COLS) % waitingRows) * WAITING_ROW_STEP,
    }),
    // Clamped directly into bounds rather than trusting `spread` alone — stays correct
    // even when h is too short for the base offset to fit, not just when spread goes negative.
    counterSlot: (id) => ({ x: x + w - 40, y: Math.max(y, Math.min(y + h, y + 24 + id * spread)) }),
  };
}
