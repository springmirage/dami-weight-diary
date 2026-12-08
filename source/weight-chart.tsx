"use client";

import { useEffect, useRef, useState } from "react";
import { dayMs, dayTime, kilos, shortDay, type WeighIn } from "./weight-diary";

export function WeightChart({ rows, start, end }: { rows: WeighIn[]; start?: number; end?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const height = 214;
  const left = 45;
  const right = Math.max(left + 1, width - 17);
  const top = 13;
  const bottom = 180;
  const first = start ?? dayTime(rows[0]?.day);
  const last = end ?? dayTime(rows.at(-1)?.day ?? rows[0]?.day);
  const startTime = first === last ? first - 3 * dayMs : first;
  const endTime = first === last ? last + 3 * dayMs : last;
  const allWeights = rows.map(({ weightMg }) => weightMg / 1_000_000);
  const min = Math.min(...allWeights);
  const max = Math.max(...allWeights);
  const step = (max - min) > 1.2 ? 0.5 : (max - min) > 0.53 ? 0.25 : (max - min) > 0.23 ? 0.15 : 0.05;
  const low = Math.floor((min - step * 0.2) / step) * step;
  const high = Math.max(low + step * 3, Math.ceil((max + step * 0.22) / step) * step);
  const points = rows.map((row) => ({
    x: left + (dayTime(row.day) - startTime) / (endTime - startTime) * (right - left),
    y: bottom - (row.weightMg / 1_000_000 - low) / (high - low) * (bottom - top),
  }));

  useEffect(() => {
    if (!frame.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx || !rows.length || !width) return;
    const density = window.devicePixelRatio || 1;
    element.width = Math.round(width * density);
    element.height = Math.round(height * density);
    ctx.scale(density, density);
    ctx.font = "12px system-ui, sans-serif";
    ctx.textBaseline = "middle";

    for (let line = 0; line <= 4; line += 1) {
      const y = top + (bottom - top) * line / 4;
      ctx.strokeStyle = "#e9e1da";
      ctx.setLineDash(line === 4 ? [] : [3, 4]);
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
      ctx.fillStyle = "#776761";
      ctx.textAlign = "right";
      ctx.fillText((high - (high - low) * line / 4).toFixed(2), left - 9, y);
    }
    ctx.setLineDash([]);
    const ticks = width < 500 ? 4 : 6;
    for (let tick = 0; tick < ticks; tick += 1) {
      const fraction = tick / (ticks - 1);
      const time = startTime + (endTime - startTime) * fraction;
      const date = new Date(time).toISOString().slice(0, 10);
      ctx.textAlign = tick === 0 ? "left" : tick === ticks - 1 ? "right" : "center";
      ctx.fillText(shortDay(date), left + (right - left) * fraction, bottom + 21);
    }

    const gradient = ctx.createLinearGradient(0, top, 0, bottom);
    gradient.addColorStop(0, "#f5c7afab");
    gradient.addColorStop(1, "#f9eee600");
    const strokePoints = () => points.forEach(({ x, y }, index) => {
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    if (points.length > 1) {
      ctx.beginPath();
      strokePoints();
      ctx.lineTo(points.at(-1)!.x, bottom);
      ctx.lineTo(points[0].x, bottom);
      ctx.closePath();
      ctx.fillStyle = gradient;
      ctx.fill();
      ctx.beginPath();
      strokePoints();
      ctx.strokeStyle = "#aa5141";
      ctx.lineWidth = 2.25;
      ctx.lineJoin = "round";
      ctx.stroke();
    }
    if (active !== null && points[active]) {
      ctx.beginPath();
      ctx.moveTo(points[active].x, top);
      ctx.lineTo(points[active].x, bottom);
      ctx.lineWidth = 1;
      ctx.strokeStyle = "#bd8e80";
      ctx.setLineDash([3, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    points.forEach(({ x, y }, index) => {
      const emphasized = index === active || index === points.length - 1;
      ctx.beginPath();
      ctx.arc(x, y, emphasized ? 4.7 : 2.4, 0, Math.PI * 2);
      ctx.fillStyle = emphasized ? "#aa5141" : "#fffaf7";
      ctx.strokeStyle = emphasized ? "#fffaf7" : "#aa5141";
      ctx.lineWidth = emphasized ? 1.75 : 1;
      ctx.fill();
      ctx.stroke();
    });
  });

  const selected = active === null ? null : rows[active];
  return (
    <div ref={frame} className="chart-frame">
      {rows.length ? <>
        <canvas
          ref={canvas}
          style={{ width: "100%", height }}
          tabIndex={0}
          aria-label={selected
            ? `${selected.day}，${kilos(selected.weightMg)} 公斤。按左右方向键切换称重。`
            : `体重趋势，${rows.length} 次称重。按左右方向键查看每次称重。`}
          onPointerMove={(event) => {
            const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
            const closest = points.reduce((best, point, index) =>
              Math.abs(point.x - x) < Math.abs(points[best].x - x) ? index : best, 0);
            setActive(x >= left - 12 && x <= right + 12 ? closest : null);
          }}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            const direction = event.key === "ArrowLeft" ? -1 : 1;
            setActive((current) => current === null ? (direction < 0 ? rows.length - 1 : 0) :
              Math.max(0, Math.min(rows.length - 1, current + direction)));
          }}
        />
        {selected && active !== null && points[active] && <div className="chart-tooltip" style={{
          left: Math.max(65, Math.min(width - 65, points[active].x)),
          top: Math.max(2, points[active].y - 54),
        }} role="status">
          <span>{selected.day}</span>
          <strong>{kilos(selected.weightMg)} kg</strong>
        </div>}
      </> : <div className="chart-empty">这段时间还没有称重记录。</div>}
    </div>
  );
}

