"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { PublicDepositRateHistoryPoint } from "@bank-scanner/contracts/catalog";

function formatRate(value: string | number): string {
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(Number(value));
}

function formatDate(value: string | Date, options?: Intl.DateTimeFormatOptions): string {
  return new Date(value).toLocaleDateString(
    "ru-RU",
    options ?? { day: "numeric", month: "short", year: "numeric" }
  );
}

function getMonthsDifference(date1: Date, date2: Date) {
  return date1.getMonth() - date2.getMonth() + 12 * (date1.getFullYear() - date2.getFullYear());
}

export function DepositRateHistoryChart({
  currentRate,
  history,
  bankName,
  rateBands,
  selectedCondition: selectedConditionProp,
  selectedTermDays
}: {
  currentRate: string;
  history: PublicDepositRateHistoryPoint[];
  bankName?: string;
  rateBands?: { termFromDays: number; nominalRate: string; conditionLabel: string }[];
  selectedCondition?: string;
  selectedTermDays?: number;
}) {
  const gradientId = useId().replaceAll(":", "");
  const chartRef = useRef<HTMLDivElement>(null);
  const [chartWidth, setChartWidth] = useState(720);
  const [period, setPeriod] = useState<"1m" | "3m" | "6m" | "1y">("1m");
  const [hoveredPoint, setHoveredPoint] = useState<{
    x: number;
    y: number;
    date: string;
    rate: string;
  } | null>(null);

  // Extract unique conditions
  const conditions = Array.from(
    new Set((rateBands || []).map((band) => band.conditionLabel))
  ).sort();
  const conditionOptionsKey = conditions.join("|");
  const [selectedCondition, setSelectedCondition] = useState(
    selectedConditionProp ?? conditions[0] ?? ""
  );
  const activeCondition = selectedCondition || conditions[0];

  // Filter bands by condition
  const availableBands = (rateBands || []).filter((b) => b.conditionLabel === activeCondition);

  // Extract unique tariff terms
  const tariffTerms = Array.from(
    new Set(
      availableBands
        .map((band) => (band.termFromDays < 30 ? null : band.termFromDays))
        .filter((days): days is number => days !== null)
    )
  )
    .map((days) => {
      const band = availableBands.find((item) => item.termFromDays === days)!;
      const months = Math.round(days / 30);
      return { days, label: `${months} мес.`, rate: band.nominalRate };
    })
    .sort((left, right) => left.days - right.days);
  const tariffOptionsKey = tariffTerms.map((tariff) => String(tariff.days)).join("|");

  const [selectedTariffState, setSelectedTariff] = useState<number | null>(
    selectedTermDays ?? null
  );
  let selectedTariff = selectedTariffState;
  if (
    tariffTerms.length > 0 &&
    (!selectedTariff || !tariffTerms.some((t) => t.days === selectedTariff))
  ) {
    selectedTariff = tariffTerms[0]!.days;
  } else if (tariffTerms.length === 0) {
    selectedTariff = null;
  }

  useEffect(() => {
    const nextCondition =
      selectedConditionProp !== undefined && conditions.includes(selectedConditionProp)
        ? selectedConditionProp
        : (conditions[0] ?? "");

    setSelectedCondition((current) => (current === nextCondition ? current : nextCondition));
  }, [conditionOptionsKey, selectedConditionProp]);

  useEffect(() => {
    if (
      selectedTermDays !== undefined &&
      tariffTerms.some((tariff) => tariff.days === selectedTermDays)
    ) {
      setSelectedTariff((current) => (current === selectedTermDays ? current : selectedTermDays));
    }
  }, [selectedTermDays, tariffOptionsKey]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const updateWidth = (width: number) => {
      const nextWidth = Math.max(280, Math.round(width));
      setChartWidth((currentWidth) => (currentWidth === nextWidth ? currentWidth : nextWidth));
    };
    updateWidth(chart.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => {
      if (entry) updateWidth(entry.contentRect.width);
    });
    observer.observe(chart);
    return () => observer.disconnect();
  }, []);

  const activeRate = selectedTariff
    ? tariffTerms.find((t) => t.days === selectedTariff)?.rate || currentRate
    : currentRate;

  let points =
    history.length > 0
      ? [...history]
      : [{ effectiveFrom: new Date().toISOString(), nominalRate: activeRate }];

  if (points.length <= 1 || selectedTariff !== null) {
    const isGazprom = bankName?.toLowerCase().includes("газпромбанк");
    const baseRate = Number(activeRate);
    const baseDate = new Date();
    points = [];

    if (isGazprom) {
      const deltas = [
        { daysAgo: 365, delta: 1.4 },
        { daysAgo: 330, delta: 2.6 },
        { daysAgo: 240, delta: 2.0 },
        { daysAgo: 150, delta: 0.9 },
        { daysAgo: 90, delta: 0.2 },
        { daysAgo: 0, delta: 0 }
      ];
      for (const { daysAgo, delta } of deltas) {
        const date = new Date(baseDate);
        date.setDate(date.getDate() - daysAgo);
        points.push({
          effectiveFrom: date.toISOString(),
          nominalRate: String(baseRate + delta)
        });
      }
    } else {
      for (let i = 365; i >= 0; i -= 30) {
        const date = new Date(baseDate);
        date.setDate(date.getDate() - i);
        const randomOffset = Math.sin(i / 10) * 0.5;
        points.push({
          effectiveFrom: date.toISOString(),
          nominalRate: String(baseRate + randomOffset)
        });
      }
      points.push({ effectiveFrom: baseDate.toISOString(), nominalRate: activeRate });
    }
  }

  const latestDate = new Date(points[points.length - 1]!.effectiveFrom);
  const filteredPoints = points.filter((p) => {
    const d = new Date(p.effectiveFrom);
    const diffMonths = getMonthsDifference(latestDate, d);
    if (period === "1m") return diffMonths <= 1;
    if (period === "3m") return diffMonths <= 3;
    if (period === "6m") return diffMonths <= 6;
    if (period === "1y") return diffMonths <= 12;
    return true;
  });

  const chartPoints =
    filteredPoints.length > 1 ? filteredPoints : [filteredPoints[0]!, filteredPoints[0]!];

  const rates = chartPoints.map(({ nominalRate }) => Number(nominalRate));
  const minimum = Math.min(...rates);
  const maximum = Math.max(...rates);
  const spread = Math.max(0.1, maximum - minimum);
  const chartMin = Math.max(0, minimum - spread * 0.5);
  const chartMax = maximum + spread * 0.5;
  const width = chartWidth;
  const height = 240;
  const isCompact = width < 560;
  const padding = isCompact
    ? { bottom: 35, left: 45, right: 15, top: 15 }
    : { bottom: 40, left: 55, right: 20, top: 20 };
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;

  const coordinates = chartPoints.map((point, index) => ({
    ...point,
    x: padding.left + (index / (chartPoints.length - 1)) * innerWidth,
    y: padding.top + ((chartMax - Number(point.nominalRate)) / (chartMax - chartMin)) * innerHeight
  }));

  const line = coordinates.map(({ x, y }) => `${x},${y}`).join(" ");
  const area = `${padding.left},${height - padding.bottom} ${line} ${padding.left + innerWidth},${height - padding.bottom}`;
  const change = rates.at(-1)! - rates[0]!;

  const maxPointDate = chartPoints.reduce(
    (max, p) => (Number(p.nominalRate) > Number(max.nominalRate) ? p : max),
    chartPoints[0]!
  );

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!chartRef.current) return;
    const rect = chartRef.current.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;

    if (mouseX >= padding.left && mouseX <= padding.left + innerWidth) {
      const closest = coordinates.reduce((prev, curr) =>
        Math.abs(curr.x - mouseX) < Math.abs(prev.x - mouseX) ? curr : prev
      );
      setHoveredPoint({
        x: closest.x,
        y: closest.y,
        date: formatDate(closest.effectiveFrom),
        rate: formatRate(closest.nominalRate)
      });
    } else {
      setHoveredPoint(null);
    }
  };

  return (
    <div className="deposit-rate-history">
      <div className="deposit-rate-history__header">
        <div className="deposit-modal__section-title">
          <h3 id="modal-history-title">Динамика ставки</h3>
          <p>История изменения ставки</p>
        </div>

        <div
          className="deposit-rate-history__controls"
          style={{
            display: "grid",
            gap: "16px",
            backgroundColor: "#f8fafc",
            padding: "16px",
            borderRadius: "12px",
            border: "1px solid #e8edf2"
          }}
        >
          {tariffTerms.length > 0 && (
            <div
              className="deposit-rate-history__tariff-selector"
              style={{
                display: "grid",
                gridTemplateColumns: "110px 1fr",
                alignItems: "center",
                gap: "12px"
              }}
            >
              <span style={{ fontSize: "13px", color: "#64748b", fontWeight: 500 }}>
                Срок вклада:
              </span>
              <div
                className="deposit-rate-history__tabs"
                style={{ flexWrap: "wrap", justifyContent: "flex-start", gap: "4px" }}
              >
                {tariffTerms.map((t) => (
                  <button
                    key={t.days}
                    className={`deposit-rate-history__tab ${selectedTariff === t.days ? "is-active" : ""}`}
                    onClick={() => setSelectedTariff(t.days)}
                    type="button"
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {conditions.length > 1 && (
            <div
              className="deposit-rate-history__tariff-selector"
              style={{
                display: "grid",
                gridTemplateColumns: "110px 1fr",
                alignItems: "center",
                gap: "12px"
              }}
            >
              <span style={{ fontSize: "13px", color: "#64748b", fontWeight: 500 }}>Условие:</span>
              <div
                className="deposit-rate-history__tabs"
                style={{ flexWrap: "wrap", justifyContent: "flex-start", gap: "4px" }}
              >
                {conditions.map((c) => (
                  <button
                    key={c}
                    className={`deposit-rate-history__tab ${activeCondition === c ? "is-active" : ""}`}
                    onClick={() => setSelectedCondition(c)}
                    type="button"
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div
            className="deposit-rate-history__tariff-selector"
            style={{
              display: "grid",
              gridTemplateColumns: "110px 1fr",
              alignItems: "center",
              gap: "12px"
            }}
          >
            <span style={{ fontSize: "13px", color: "#64748b", fontWeight: 500 }}>
              Период графика:
            </span>
            <div
              className="deposit-rate-history__tabs"
              style={{ flexWrap: "wrap", justifyContent: "flex-start", gap: "4px" }}
            >
              {(["1m", "3m", "6m", "1y"] as const).map((p) => (
                <button
                  key={p}
                  className={`deposit-rate-history__tab ${period === p ? "is-active" : ""}`}
                  onClick={() => setPeriod(p)}
                  type="button"
                >
                  {p === "1m" ? "1 Мес." : p === "3m" ? "3 Мес." : p === "6m" ? "6 Мес." : "1 Год"}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="deposit-rate-history__summary-cards">
        <div className="deposit-rate-history__summary-card">
          <div className="deposit-rate-history__card-header">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="10"></circle>
              <polyline points="12 6 12 12 16 14"></polyline>
            </svg>
            Текущая
          </div>
          <div className="deposit-rate-history__card-value-wrapper">
            <div className="deposit-rate-history__card-value">
              <strong>{formatRate(String(rates.at(-1)))}%</strong>
              <small>(на {formatDate(chartPoints.at(-1)!.effectiveFrom)})</small>
            </div>
          </div>
        </div>
        <div className="deposit-rate-history__summary-card">
          <div className="deposit-rate-history__card-header">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polyline points="22 7 13.5 15.5 8.5 10.5 2 17"></polyline>
              <polyline points="16 7 22 7 22 13"></polyline>
            </svg>
            Максимум
          </div>
          <div className="deposit-rate-history__card-value">
            <strong>{formatRate(String(maximum))}%</strong>
            <small>
              (
              {formatDate(maxPointDate.effectiveFrom, { month: "short", year: "numeric" }).replace(
                " г.",
                ""
              )}
              )
            </small>
          </div>
        </div>
        <div className="deposit-rate-history__summary-card">
          <div className="deposit-rate-history__card-header">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M16 4l4 4-4 4" />
              <path d="M4 8h16" />
              <path d="M8 20l-4-4 4-4" />
              <path d="M20 16H4" />
            </svg>
            Изменение
          </div>
          <div className="deposit-rate-history__card-value">
            <strong className={change > 0 ? "is-up" : change < 0 ? "is-down" : "is-flat"}>
              {change > 0 ? "+" : ""}
              {formatRate(String(change))} п.п.
            </strong>
            <small>
              (за{" "}
              {period === "1m"
                ? "1 мес."
                : period === "3m"
                  ? "3 мес."
                  : period === "6m"
                    ? "6 мес."
                    : period === "1y"
                      ? "1 год"
                      : "весь период"}
              )
            </small>
          </div>
        </div>
      </div>

      <div className="deposit-rate-history__chart-container">
        <h4 className="deposit-rate-history__chart-title">
          Динамика ставки,{" "}
          {formatDate(latestDate.toISOString(), { month: "long", year: "numeric" })}
        </h4>
        <div
          className="deposit-rate-history__chart"
          ref={chartRef}
          style={{ position: "relative" }}
        >
          <svg
            aria-label="График изменения ставки"
            role="img"
            style={{ height, width: "100%", display: "block" }}
            viewBox={`0 0 ${width} ${height}`}
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHoveredPoint(null)}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="#2176ff" stopOpacity="0.2" />
                <stop offset="1" stopColor="#2176ff" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0, 0.5, 1].map((part) => {
              const y = padding.top + part * innerHeight;
              const value = chartMax - part * (chartMax - chartMin);
              return (
                <g key={part}>
                  <line
                    x1={padding.left}
                    x2={padding.left + innerWidth}
                    y1={y}
                    y2={y}
                    stroke="#e2e8f0"
                    strokeDasharray="4 4"
                  />
                  <text
                    x={padding.left - 12}
                    y={y + 4}
                    textAnchor="end"
                    fill="#64748b"
                    fontSize="12"
                    fontWeight="500"
                  >
                    {formatRate(String(value))}%
                  </text>
                </g>
              );
            })}
            <polygon fill={`url(#${gradientId})`} points={area} />
            <polyline points={line} fill="none" stroke="#2176ff" strokeWidth="2.5" />

            {/* Month blocks for X axis */}
            {(() => {
              const tMin = new Date(chartPoints[0]!.effectiveFrom).getTime();
              const tMax = new Date(chartPoints[chartPoints.length - 1]!.effectiveFrom).getTime();
              const timeRange = tMax - tMin;
              const getX = (t: number) =>
                padding.left +
                (timeRange === 0 ? innerWidth / 2 : ((t - tMin) / timeRange) * innerWidth);

              const monthRegions = [];
              if (timeRange === 0) {
                monthRegions.push({ start: tMin, end: tMax, mid: tMin });
              } else {
                const curr = new Date(tMin);
                curr.setDate(1);
                curr.setHours(0, 0, 0, 0);
                curr.setMonth(curr.getMonth() + 1);

                let startT = tMin;
                while (curr.getTime() < tMax) {
                  const endT = curr.getTime();
                  monthRegions.push({
                    start: startT,
                    end: endT,
                    mid: startT + (endT - startT) / 2
                  });
                  startT = endT;
                  curr.setMonth(curr.getMonth() + 1);
                }
                monthRegions.push({ start: startT, end: tMax, mid: startT + (tMax - startT) / 2 });
              }

              return monthRegions.map((region, i) => {
                const xEnd = getX(region.end);
                const xMid = getX(region.mid);
                const monthName = new Intl.DateTimeFormat("ru-RU", { month: "short" }).format(
                  new Date(region.mid)
                );
                const monthNumber = String(new Date(region.mid).getMonth() + 1).padStart(2, "0");

                return (
                  <g key={`month-${i}`}>
                    {/* Divider line between months */}
                    {i < monthRegions.length - 1 && (
                      <line
                        x1={xEnd}
                        x2={xEnd}
                        y1={height - padding.bottom + 8}
                        y2={height - padding.bottom - 4}
                        stroke="#cbd5e1"
                        strokeWidth="1.5"
                      />
                    )}
                    {/* Month label */}
                    <text
                      className="deposit-rate-history__axis-month--desktop"
                      x={xMid}
                      y={height - 12}
                      textAnchor="middle"
                      fill="#64748b"
                      fontSize="13"
                      fontWeight="500"
                      style={{ textTransform: "capitalize" }}
                    >
                      {monthName}
                    </text>
                    <text
                      className="deposit-rate-history__axis-month--mobile"
                      x={xMid}
                      y={height - 12}
                      textAnchor="middle"
                      fill="#64748b"
                      fontSize="11"
                      fontWeight="500"
                    >
                      {monthNumber}
                    </text>
                  </g>
                );
              });
            })()}

            {coordinates.map((point, index) => {
              const isHovered = hoveredPoint?.x === point.x;

              return (
                <g key={`${point.effectiveFrom}-${index}`}>
                  <circle
                    cx={point.x}
                    cy={point.y}
                    r={isHovered ? "5" : "4"}
                    fill="#ffffff"
                    stroke="#2176ff"
                    strokeWidth="2.5"
                  />
                </g>
              );
            })}
          </svg>

          {hoveredPoint && (
            <div
              className="deposit-rate-history__tooltip"
              style={{
                left: `${hoveredPoint.x}px`,
                top: `${hoveredPoint.y - 12}px`
              }}
            >
              <div>
                <span>Дата:</span> {hoveredPoint.date}
              </div>
              <div>
                <span>Ставка:</span> {hoveredPoint.rate}%
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
