import type { Counter } from "../engine/model.js";

export type Box = { x: number; y: number; w: number; h: number };
export type Series = { values: readonly number[]; color: string };

export function drawLineChart(
  g: CanvasRenderingContext2D,
  box: Box,
  series: readonly Series[],
  title: string,
): void {
  g.font = "10px ui-sans-serif, system-ui";
  g.fillStyle = "#5d6c7e";
  g.fillText(title, box.x, box.y - 6);

  const max = Math.max(20, ...series.flatMap((s) => [...s.values]));
  const count = Math.max(1, ...series.map((s) => s.values.length));
  for (const s of series) {
    g.strokeStyle = s.color;
    g.lineWidth = 2;
    g.beginPath();
    s.values.forEach((v, i) => {
      const px = box.x + (i / count) * box.w;
      const py = box.y + box.h - (v / max) * box.h;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    });
    g.stroke();
  }
  g.fillStyle = "#41505f";
  g.fillText(`${Math.round(max)}m`, box.x + box.w + 6, box.y + 8);
  g.fillText("0", box.x + box.w + 6, box.y + box.h);
}

export function drawUtilBars(
  g: CanvasRenderingContext2D,
  box: Box,
  counters: readonly Counter[],
  color: string,
): void {
  const bw = box.w / Math.max(1, counters.length);
  counters.forEach((c, i) => {
    g.fillStyle = c.visitId === null ? "#222c37" : color;
    g.fillRect(box.x + i * bw, box.y, Math.max(2, bw - 5), box.h);
  });
}
