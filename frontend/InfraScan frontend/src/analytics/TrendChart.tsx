import { useMemo, useState } from "react";
import type { DailyTrendPoint } from "./types.ts";

type Granularity = "daily" | "weekly";

const CHART_HEIGHT = 135;
const CHART_TOP_PAD = 14;
const BAR_WIDTH = 12;

function isoWeekStart(dateStr: string): string {
  const date = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return dateStr;
  const day = date.getUTCDay();
  const offsetDays = day === 0 ? -6 : 1 - day;
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

function aggregateWeekly(points: DailyTrendPoint[]): DailyTrendPoint[] {
  const byWeek = new Map<string, DailyTrendPoint>();
  for (const point of points) {
    const key = isoWeekStart(point.date);
    const current = byWeek.get(key) ?? {
      date: key,
      issues_discovered: 0,
      issues_resolved: 0,
      detections: 0,
    };
    current.issues_discovered += point.issues_discovered;
    current.issues_resolved += point.issues_resolved;
    current.detections += point.detections;
    byWeek.set(key, current);
  }
  return Array.from(byWeek.values()).sort((a, b) => a.date.localeCompare(b.date));
}

function TrendBarsSvg({
  points,
  hoveredDate,
  onHover,
}: {
  points: DailyTrendPoint[];
  hoveredDate: string | null;
  onHover: (point: DailyTrendPoint | null) => void;
}) {
  const maxVal = Math.max(
    1,
    ...points.map((point) => Math.max(point.issues_discovered, point.issues_resolved)),
  );
  const svgWidth = Math.max(460, points.length * 48);
  const slotWidth = svgWidth / points.length;

  return (
    <svg
      className="trend-svg"
      viewBox={`0 0 ${svgWidth} 185`}
      role="img"
      aria-label="Issue discovery and resolution trend"
      onMouseLeave={() => onHover(null)}
    >
      {[0, 0.5, 1].map((ratio) => {
        const y = CHART_TOP_PAD + CHART_HEIGHT * (1 - ratio);
        return (
          <line
            key={ratio}
            className="trend-grid-line"
            x1={0}
            x2={svgWidth}
            y1={y}
            y2={y}
            strokeDasharray={ratio > 0 ? "4 4" : undefined}
          />
        );
      })}
      {points.map((point, idx) => {
        const groupX = idx * slotWidth + 12;
        const discoveredHeight = (point.issues_discovered / maxVal) * CHART_HEIGHT;
        const resolvedHeight = (point.issues_resolved / maxVal) * CHART_HEIGHT;
        const isHovered = hoveredDate === point.date;

        return (
          <g
            key={point.date}
            className="trend-group"
            onMouseEnter={() => onHover(point)}
          >
            <rect
              x={idx * slotWidth + 2}
              y={CHART_TOP_PAD}
              width={Math.max(slotWidth - 4, 28)}
              height={CHART_HEIGHT + 24}
              rx={6}
              className={isHovered ? "trend-hover-band active" : "trend-hover-band"}
            />
            <rect
              className="trend-bar-discovered"
              x={groupX}
              y={CHART_TOP_PAD + CHART_HEIGHT - discoveredHeight}
              width={BAR_WIDTH}
              height={Math.max(discoveredHeight, point.issues_discovered > 0 ? 3 : 0)}
              rx={3}
            />
            <rect
              className="trend-bar-resolved"
              x={groupX + BAR_WIDTH + 3}
              y={CHART_TOP_PAD + CHART_HEIGHT - resolvedHeight}
              width={BAR_WIDTH}
              height={Math.max(resolvedHeight, point.issues_resolved > 0 ? 3 : 0)}
              rx={3}
            />
            <text
              className="trend-axis-label"
              x={groupX + BAR_WIDTH}
              y={CHART_TOP_PAD + CHART_HEIGHT + 18}
              textAnchor="middle"
              fontSize="10"
            >
              {point.date.slice(5)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function TrendChart({ points }: { points: DailyTrendPoint[] }) {
  const [granularity, setGranularity] = useState<Granularity>("daily");
  const [hovered, setHovered] = useState<DailyTrendPoint | null>(null);

  const visible = useMemo(() => {
    const grouped = granularity === "weekly" ? aggregateWeekly(points) : points;
    return grouped.slice(-14);
  }, [points, granularity]);

  return (
    <section className="panel analytics-panel">
      <div className="analytics-panel-head">
        <div>
          <p className="eyebrow">SURVEY ACTIVITY</p>
          <h2>
            {granularity === "daily"
              ? "Daily issue discovery & resolution (last 14 active days)"
              : "Weekly issue discovery & resolution"}
          </h2>
        </div>

        <div className="trend-controls">
          <div className="matrix-legend">
            <span className="legend-item">
              <span className="legend-dot discovered" />
              Discovered
            </span>
            <span className="legend-item">
              <span className="legend-dot resolved" />
              Resolved
            </span>
          </div>
          <div className="preset-group" role="group" aria-label="Trend granularity">
            <button
              type="button"
              className="preset-btn"
              aria-pressed={granularity === "daily"}
              onClick={() => setGranularity("daily")}
            >
              Daily
            </button>
            <button
              type="button"
              className="preset-btn"
              aria-pressed={granularity === "weekly"}
              onClick={() => setGranularity("weekly")}
            >
              Weekly
            </button>
          </div>
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="empty-state">No survey activity matching the active filters.</p>
      ) : (
        <div className="trend-chart-shell">
          {hovered && (
            <div className="trend-tooltip" role="status">
              <strong>{granularity === "weekly" ? `Week of ${hovered.date}` : hovered.date}</strong>
              <span>{hovered.issues_discovered} discovered</span>
              <span>{hovered.issues_resolved} resolved</span>
              <span>{hovered.detections} detections</span>
            </div>
          )}
          <div className="trend-chart-wrap">
            <TrendBarsSvg
              points={visible}
              hoveredDate={hovered?.date ?? null}
              onHover={setHovered}
            />
          </div>
        </div>
      )}
    </section>
  );
}
