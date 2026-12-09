// ABOUTME: 四维能力镭射图：左侧语言面板（标签、四维具体分值、显示/隐藏开关）+ 右侧纯 SVG 多边形，可见性由组件内部状态控制。

import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { SkillDTO } from '../../contracts/domain';

const PALETTE = ['#e85d75', '#4f46e5', '#0e9f8f', '#d97706', '#7c3aed', '#0284c7', '#c026d3', '#65a30d'];

interface Axis {
  key: 'listening' | 'reading' | 'writing' | 'speaking';
  label: string;
  angle: number;
}

interface RadarChartProps {
  skills: SkillDTO[];
  dimensionLabels: {
    listening: string;
    reading: string;
    writing: string;
    speaking: string;
  };
  size?: number;
}

export function RadarChart({ skills, dimensionLabels, size = 300 }: RadarChartProps) {
  const [hiddenCodes, setHiddenCodes] = useState<ReadonlySet<string>>(new Set());

  if (skills.length === 0) return null;

  const axes: Axis[] = [
    { key: 'listening', label: dimensionLabels.listening, angle: -Math.PI / 2 },
    { key: 'reading', label: dimensionLabels.reading, angle: 0 },
    { key: 'writing', label: dimensionLabels.writing, angle: Math.PI / 2 },
    { key: 'speaking', label: dimensionLabels.speaking, angle: Math.PI },
  ];

  const center = size / 2;
  const radius = size * 0.32;

  const point = (angle: number, value: number): [number, number] => {
    const r = radius * (Math.max(0, Math.min(100, value)) / 100);
    return [center + r * Math.cos(angle), center + r * Math.sin(angle)];
  };

  const polygonFor = (skill: SkillDTO): string =>
    axes.map(axis => point(axis.angle, skill[axis.key]).join(',')).join(' ');

  const toggle = (code: string): void => {
    setHiddenCodes(prev => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const visibleSkills = skills.filter(skill => !hiddenCodes.has(skill.langCode));

  return (
    <div className="radar-layout">
      <div className="radar-side">
        {skills.map((skill, index) => {
          const color = PALETTE[index % PALETTE.length];
          const isHidden = hiddenCodes.has(skill.langCode);
          return (
            <div
              key={skill.langCode}
              className={isHidden ? 'radar-language-row is-hidden' : 'radar-language-row'}
              data-testid={`radar-row-${skill.langCode}`}
            >
              <div className="radar-row-head">
                <button
                  type="button"
                  className="radar-toggle"
                  aria-pressed={!isHidden}
                  aria-label={skill.label}
                  title={skill.label}
                  onClick={() => toggle(skill.langCode)}
                >
                  {isHidden ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                </button>
                <span className="radar-dot" style={{ backgroundColor: color }} />
                <span className="radar-legend-label">{skill.label}</span>
                <span className="radar-legend-source">{skill.source}</span>
              </div>
              <div className="radar-scores">
                <span className="radar-score">
                  <small>{dimensionLabels.listening}</small>
                  <strong>{skill.listening}</strong>
                </span>
                <span className="radar-score">
                  <small>{dimensionLabels.reading}</small>
                  <strong>{skill.reading}</strong>
                </span>
                <span className="radar-score">
                  <small>{dimensionLabels.writing}</small>
                  <strong>{skill.writing}</strong>
                </span>
                <span className="radar-score">
                  <small>{dimensionLabels.speaking}</small>
                  <strong>{skill.speaking}</strong>
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="radar chart" className="radar-svg">
        {[25, 50, 75, 100].map(ring => (
          <polygon
            key={ring}
            className="radar-ring"
            points={axes.map(axis => point(axis.angle, ring).join(',')).join(' ')}
          />
        ))}
        {axes.map(axis => {
          const [x, y] = point(axis.angle, 100);
          return (
            <g key={axis.key}>
              <line className="radar-axis" x1={center} y1={center} x2={x} y2={y} />
              <text
                className="radar-label"
                x={center + (radius + 26) * Math.cos(axis.angle)}
                y={center + (radius + 26) * Math.sin(axis.angle)}
                textAnchor="middle"
                dominantBaseline="middle"
              >
                {axis.label}
              </text>
            </g>
          );
        })}
        {visibleSkills.map((skill, index) => {
          const color = PALETTE[skills.indexOf(skill) % PALETTE.length];
          return (
            <g key={skill.langCode} className="radar-series">
              <polygon className="radar-area" points={polygonFor(skill)} fill={color} stroke={color} />
              {axes.map(axis => {
                const [x, y] = point(axis.angle, skill[axis.key]);
                return <circle key={axis.key} cx={x} cy={y} r={3.5} fill={color} />;
              })}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
