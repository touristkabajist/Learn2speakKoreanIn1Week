// ABOUTME: 四维测评趋势图：纯 SVG 折线图，展示历次主动测评的维度得分率（0-100），无第三方依赖。

import type { Dimension, SkillTrendDTO } from '../../contracts/domain';
import type { MessageKey } from '../i18n';

const SERIES: Array<{ dimension: Dimension; color: string; labelKey: MessageKey }> = [
  { dimension: 'listening', color: '#e85d75', labelKey: 'dimListening' },
  { dimension: 'reading', color: '#4f46e5', labelKey: 'dimReading' },
  { dimension: 'writing', color: '#0e9f8f', labelKey: 'dimWriting' },
  { dimension: 'speaking', color: '#d97706', labelKey: 'dimSpeaking' },
];

interface SkillTrendChartProps {
  trend: SkillTrendDTO;
  t: (key: MessageKey) => string;
}

const WIDTH = 480;
const HEIGHT = 230;
const PAD = { top: 16, right: 16, bottom: 34, left: 34 };

export function SkillTrendChart({ trend, t }: SkillTrendChartProps) {
  const points = trend.points;
  if (points.length === 0) return null;

  const innerWidth = WIDTH - PAD.left - PAD.right;
  const innerHeight = HEIGHT - PAD.top - PAD.bottom;
  const xFor = (index: number): number => {
    if (points.length === 1) return PAD.left + innerWidth / 2;
    return PAD.left + (innerWidth * index) / (points.length - 1);
  };
  const yFor = (value: number): number => PAD.top + innerHeight * (1 - Math.max(0, Math.min(100, value)) / 100);

  return (
    <div className="trend-chart">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={t('assessTrend')} className="trend-svg">
        {[0, 25, 50, 75, 100].map(grid => (
          <g key={grid}>
            <line className="trend-grid" x1={PAD.left} x2={WIDTH - PAD.right} y1={yFor(grid)} y2={yFor(grid)} />
            <text className="trend-axis-label" x={PAD.left - 6} y={yFor(grid) + 4} textAnchor="end">{grid}</text>
          </g>
        ))}
        {points.map((point, index) => (
          <text key={point.takenAt} className="trend-x-label" x={xFor(index)} y={HEIGHT - 10} textAnchor="middle">
            {index + 1}
          </text>
        ))}
        {SERIES.map(series => {
          const coords = points.map((point, index) => `${xFor(index)},${yFor(point[series.dimension])}`);
          return (
            <g key={series.dimension}>
              {points.length > 1 && (
                <polyline className="trend-line" points={coords.join(' ')} fill="none" stroke={series.color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
              )}
              {points.map((point, index) => (
                <circle key={`${series.dimension}-${index}`} cx={xFor(index)} cy={yFor(point[series.dimension])} r={3.5} fill={series.color} />
              ))}
            </g>
          );
        })}
      </svg>
      <ul className="trend-legend">
        {SERIES.map(series => (
          <li key={series.dimension}>
            <span className="trend-dot" style={{ backgroundColor: series.color }} />
            {t(series.labelKey)}
          </li>
        ))}
      </ul>
    </div>
  );
}
