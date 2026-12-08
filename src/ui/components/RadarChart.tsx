// ABOUTME: 纯 SVG 四维能力镭射图，0-100 分刻度，支持多语言多能力叠加。

import type { SkillDTO } from '../../contracts/domain';

interface RadarChartProps {
  skills: SkillDTO[];
  dimensionLabels: { listening: string; reading: string; writing: string; speaking: string };
  size?: number;
}

const PALETTE = ['#e85d75', '#4f46e5', '#0e9f8f', '#d97706', '#7c3aed', '#0284c7'];

interface Axis {
  key: 'listening' | 'reading' | 'writing' | 'speaking';
  label: string;
  angle: number;
}

export function RadarChart({ skills, dimensionLabels, size = 300 }: RadarChartProps) {
  const center = size / 2;
  const radius = size * 0.32;
  const axes: Axis[] = [
    { key: 'listening', label: dimensionLabels.listening, angle: -Math.PI / 2 },
    { key: 'reading', label: dimensionLabels.reading, angle: 0 },
    { key: 'writing', label: dimensionLabels.writing, angle: Math.PI / 2 },
    { key: 'speaking', label: dimensionLabels.speaking, angle: Math.PI },
  ];

  const point = (angle: number, value: number): [number, number] => {
    const r = radius * (Math.max(0, Math.min(100, value)) / 100);
    return [center + r * Math.cos(angle), center + r * Math.sin(angle)];
  };

  const polygonFor = (skill: SkillDTO): string =>
    axes.map(axis => point(axis.angle, skill[axis.key]).join(',')).join(' ');

  const rings = [25, 50, 75, 100];

  return (
    <div className="radar-wrap">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="ability radar chart">
        {rings.map(ring => (
          <polygon
            key={ring}
            className="radar-ring"
            points={axes.map(axis => point(axis.angle, ring).join(',')).join(' ')}
          />
        ))}
        {axes.map(axis => {
          const [x, y] = point(axis.angle, 100);
          const [lx, ly] = point(axis.angle, 118);
          return (
            <g key={axis.key}>
              <line className="radar-axis" x1={center} y1={center} x2={x} y2={y} />
              <text className="radar-label" x={lx} y={ly} textAnchor="middle" dominantBaseline="middle">
                {axis.label}
              </text>
            </g>
          );
        })}
        {skills.map((skill, index) => {
          const color = PALETTE[index % PALETTE.length];
          return (
            <g key={skill.langCode} className="radar-series">
              <polygon className="radar-area" points={polygonFor(skill)} fill={color} stroke={color} />
              {axes.map(axis => {
                const [dx, dy] = point(axis.angle, skill[axis.key]);
                return <circle key={axis.key} cx={dx} cy={dy} r={3.5} fill={color} />;
              })}
            </g>
          );
        })}
      </svg>
      <ul className="radar-legend">
        {skills.map((skill, index) => (
          <li key={skill.langCode}>
            <span className="radar-dot" style={{ backgroundColor: PALETTE[index % PALETTE.length] }} />
            <span className="radar-legend-label">{skill.label}</span>
            <span className="radar-legend-source">{skill.source}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
