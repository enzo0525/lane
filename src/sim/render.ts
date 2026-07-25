import type { DayState } from "../engine/day.js";
import { TX_COLORS } from "../engine/model.js";
import type { Policy } from "../engine/policy.js";
import type { FloorPlan } from "./layout.js";

export type Dot = { x: number; y: number; tx: number; ty: number; color: string };

/** Point every live visit at where it should be standing right now. */
export function syncDots(dots: Map<string, Dot>, state: DayState, plan: FloorPlan): void {
  const seen = new Set<string>();
  const place = (id: string, x: number, y: number): void => {
    seen.add(id);
    const v = state.visits.get(id);
    const existing = dots.get(id);
    if (existing) {
      existing.tx = x;
      existing.ty = y;
      return;
    }
    dots.set(id, {
      x: plan.bounds.x - 10,
      y: plan.door.y,
      tx: x,
      ty: y,
      color: v ? TX_COLORS[v.txType] : "#8b9bb0",
    });
  };

  state.outsideLine.forEach((id, i) => {
    const p = plan.outsideSlot(i);
    place(id, p.x, p.y);
  });
  state.checkinLine.forEach((id, i) => {
    const p = plan.checkinSlot(i);
    place(id, p.x, p.y);
  });
  state.waiting.forEach((id, i) => {
    const p = plan.waitingSlot(i);
    place(id, p.x, p.y);
  });
  for (const c of state.counters) {
    if (c.visitId === null) continue;
    const p = plan.counterSlot(c.id);
    place(c.visitId, p.x - 14, p.y);
  }

  for (const [id, dot] of dots) {
    if (seen.has(id)) continue;
    dot.tx = plan.exit.x;
    dot.ty = plan.exit.y;
    if (dot.x <= plan.exit.x + 2) dots.delete(id);
  }
}

export function stepDots(dots: Map<string, Dot>, speed: number): void {
  for (const d of dots.values()) {
    const dx = d.tx - d.x;
    const dy = d.ty - d.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) continue;
    const step = Math.min(speed, dist);
    d.x += (dx / dist) * step;
    d.y += (dy / dist) * step;
  }
}

export function drawOffice(
  g: CanvasRenderingContext2D,
  plan: FloorPlan,
  state: DayState,
  dots: Map<string, Dot>,
  policy: Policy,
  label: string,
  good: boolean,
): void {
  const { x, y, w, h } = plan.bounds;
  g.fillStyle = "#161c25";
  g.strokeStyle = good ? "#2c4a39" : "#3d2a31";
  g.lineWidth = 1.5;
  g.beginPath();
  g.roundRect(plan.buildingLeft, y, x + w - plan.buildingLeft, h, 8);
  g.fill();
  g.stroke();

  g.strokeStyle = "#4a5a6e";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(plan.door.x, plan.door.y - 13);
  g.lineTo(plan.door.x, plan.door.y + 13);
  g.stroke();

  g.font = "9px ui-sans-serif, system-ui";
  g.fillStyle = "#5d6c7e";
  if (policy.checkinMode === "staff_paper" && !policy.triageAtBooking) {
    g.fillText("OUTSIDE LINE", x - 4, y + 11);
  }
  if (policy.checkinMode === "staff_paper") {
    g.fillText("CHECK-IN", plan.buildingLeft + 34, plan.door.y + 30);
  }
  g.fillText("WAITING", plan.buildingLeft + 96, y + 16);
  g.fillText("COUNTERS", x + w - 54, y + 12);

  for (const c of state.counters) {
    const p = plan.counterSlot(c.id);
    g.fillStyle = c.visitId === null ? "#212b36" : "#2e4256";
    g.fillRect(p.x - 2, p.y - 7, 20, 14);
  }

  for (const d of dots.values()) {
    g.fillStyle = d.color;
    g.beginPath();
    g.arc(d.x, d.y, 3.3, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "rgba(255,255,255,.5)";
    g.beginPath();
    g.arc(d.x, d.y - 1.1, 1.3, 0, Math.PI * 2);
    g.fill();
  }

  g.font = "600 12px ui-sans-serif, system-ui";
  g.fillStyle = good ? "#7ee081" : "#ff8fa3";
  g.fillText(label, x, y - 14);
  g.font = "11px ui-monospace, monospace";
  g.fillStyle = "#8b9bb0";
  // Dots overlap once a region is past capacity, so these counts are the only
  // exact reading of queue size the renderer gives.
  g.fillText(
    `${state.outsideLine.length} outside   ${state.checkinLine.length} checking in   ${state.waiting.length} waiting`,
    x,
    y + h + 18,
  );
}
