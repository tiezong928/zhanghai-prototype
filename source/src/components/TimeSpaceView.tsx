import React from 'react';
import type { SegmentProfile, StopState, TwinVehicleFrame } from '../types/zhanghai';
import { formatSimClock, getSegmentWaterInfo } from './twinRenderer';

export interface TrajectoryPoint {
  simSec: number;
  pos: number; // 0..N
}

interface Props {
  stops: StopState[];
  segments: SegmentProfile[];
  buses: TwinVehicleFrame[];
  trajectories: Record<string, TrajectoryPoint[]>;
  simSec: number;
  weather: 'clear' | 'rain' | 'storm';
  focusIdx: number;
  onFocusBus: (idx: number) => void;
}

const BUS_COLORS = ['#38bdf8', '#4ade80', '#f87171', '#a78bfa', '#fbbf24'];

/**
 * 实时时空轨迹图（Time-Space Diagram）：
 * 公交调度核心专业视图 —— 横轴时间（过去 10 分钟实迹 + 未来 6 分钟 AI 预测虚线），纵轴站段位置。
 * 两条线斜率不同并趋近交叉 = 串车预警；水平段 = 红灯排队/停站/驻站；斜率放缓 = 积水/占道降速。
 */
export const TimeSpaceView: React.FC<Props> = ({
  stops,
  segments,
  buses,
  trajectories,
  simSec,
  weather,
  focusIdx,
  onFocusBus,
}) => {
  const W = 760;
  const H = 266;
  const padL = 74;
  const padR = 20;
  const padT = 18;
  const padB = 24;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const n = segments.length;

  const pastSpanSec = 600; // 过去 10 分钟
  const futureSpanSec = 360; // 未来 6 分钟预测
  const tMin = simSec - pastSpanSec;
  const tMax = simSec + futureSpanSec;

  const xOf = (t: number) => padL + ((t - tMin) / (tMax - tMin)) * plotW;
  const yOf = (pos: number) => padT + plotH - (Math.max(0, Math.min(n, pos)) / n) * plotH;
  const nowX = xOf(simSec);

  // 计算每台车未来 6 分钟的预测轨迹点（按当前车速与下游站段 P50/水情推演）
  const futureLines = buses.map((b) => {
    const pts: Array<{ t: number; pos: number }> = [{ t: simSec, pos: b.pos }];
    let curPos = b.pos;
    const stepSec = 30;
    for (let dt = stepSec; dt <= futureSpanSec; dt += stepSec) {
      const idx = Math.min(n - 1, Math.max(0, Math.floor(curPos)));
      const seg = segments[idx];
      const wi = getSegmentWaterInfo(seg, weather);
      const baseMs = (seg.lengthM / seg.p50Sec) * wi.speedFactor;
      const styleMul = b.style === 'fast' ? 1.18 : b.style === 'slow' ? 0.82 : 1.0;
      const spdMs = Math.max(2.2, baseMs * styleMul);
      curPos += (spdMs * stepSec) / seg.lengthM;
      if (curPos >= n) {
        pts.push({ t: simSec + dt, pos: n });
        break;
      }
      pts.push({ t: simSec + dt, pos: curPos });
    }
    return pts;
  });

  // 检测未来 6 分钟内是否存在两条预测轨迹趋近/交叉（串车风险点）
  const bunchPoints: Array<{ x: number; y: number; label: string }> = [];
  for (let i = 0; i < futureLines.length; i++) {
    for (let j = i + 1; j < futureLines.length; j++) {
      const a = futureLines[i];
      const c = futureLines[j];
      const len = Math.min(a.length, c.length);
      for (let k = 1; k < len; k++) {
        if (Math.abs(a[k].pos - c[k].pos) < 0.28) {
          const minAhead = Math.max(1, Math.round((a[k].t - simSec) / 60));
          bunchPoints.push({
            x: xOf(a[k].t),
            y: yOf((a[k].pos + c[k].pos) * 0.5),
            label: `⚠ +${minAhead}分串车风险`,
          });
          break;
        }
      }
    }
  }

  return (
    <div style={{ height: 274, flexShrink: 0, background: 'linear-gradient(180deg, #060c18, #091326)', padding: '6px 10px', display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 10.5 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ color: 'var(--primary)', fontWeight: 700 }}>📈 实时时空轨迹图（防串车诊断）</span>
          <span style={{ color: 'var(--muted)' }}>实线=历史实迹 · 虚线=未来 6 分钟 AI 预测</span>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {buses.map((b, i) => (
            <button
              key={b.vehicleId}
              onClick={() => onFocusBus(i)}
              style={{
                background: i === focusIdx ? 'rgba(56,189,248,0.18)' : 'transparent',
                border: `1px solid ${i === focusIdx ? BUS_COLORS[i % BUS_COLORS.length] : 'transparent'}`,
                borderRadius: 5,
                padding: '1px 5px',
                fontSize: 10,
                color: BUS_COLORS[i % BUS_COLORS.length],
                fontWeight: i === focusIdx ? 700 : 500,
              }}
            >
              ● {b.vehicleId}
            </button>
          ))}
        </div>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', flex: 1, display: 'block' }}>
        {/* 未来预测区浅紫背景 */}
        <rect x={nowX} y={padT} width={W - padR - nowX} height={plotH} fill="rgba(167,139,250,0.06)" />

        {/* 重点站水平参考线 */}
        {stops.map((s, idx) => {
          if (!s.isKey && idx !== 0 && idx !== n) return null;
          const y = yOf(idx);
          return (
            <g key={s.index}>
              <line
                x1={padL}
                x2={W - padR}
                y1={y}
                y2={y}
                stroke={s.isKey ? 'rgba(34,197,94,0.32)' : 'rgba(148,163,184,0.18)'}
                strokeDasharray={s.isKey ? '4 3' : undefined}
              />
              <text
                x={padL - 6}
                y={y + 3}
                textAnchor="end"
                fontSize="9.5"
                fill={s.isKey ? '#86efac' : '#8699b8'}
                fontWeight={s.isKey ? 600 : 400}
              >
                {s.isKey ? `★${s.name.slice(0, 4)}` : s.name.slice(0, 4)}
              </text>
            </g>
          );
        })}

        {/* 时间网格与此刻竖线 */}
        {[-10, -5, 0, 3, 6].map((min) => {
          const t = simSec + min * 60;
          const x = xOf(t);
          return (
            <g key={min}>
              <line
                x1={x}
                x2={x}
                y1={padT}
                y2={H - padB}
                stroke={min === 0 ? 'rgba(56,189,248,0.75)' : 'rgba(148,163,184,0.14)'}
                strokeWidth={min === 0 ? 1.5 : 1}
                strokeDasharray={min === 0 ? '3 2' : undefined}
              />
              <text x={x} y={H - 8} textAnchor="middle" fontSize="9.5" fill={min === 0 ? '#38bdf8' : '#8699b8'}>
                {min === 0 ? `此刻 ${formatSimClock(simSec).slice(0, 5)}` : min < 0 ? `${min}分` : `+${min}分`}
              </text>
            </g>
          );
        })}

        {/* 各车历史实迹（实线，跨圈处断开不画回跳斜线） */}
        {buses.map((b, bi) => {
          const col = BUS_COLORS[bi % BUS_COLORS.length];
          const hist = (trajectories[b.vehicleId] ?? []).filter((p) => p.simSec >= tMin && p.simSec <= simSec);
          const chunks: TrajectoryPoint[][] = [];
          hist.forEach((pt) => {
            const cur = chunks[chunks.length - 1];
            if (!cur || pt.pos < cur[cur.length - 1].pos - 1) chunks.push([pt]);
            else cur.push(pt);
          });
          const isFocus = bi === focusIdx;
          return (
            <g key={b.vehicleId}>
              {chunks.map((ch, ci) =>
                ch.length > 1 ? (
                  <polyline
                    key={ci}
                    fill="none"
                    stroke={col}
                    strokeWidth={isFocus ? 2.6 : 1.6}
                    opacity={isFocus ? 1 : 0.72}
                    points={ch.map((p) => `${xOf(p.simSec).toFixed(1)},${yOf(p.pos).toFixed(1)}`).join(' ')}
                  />
                ) : null,
              )}
              {/* 未来预测虚线 */}
              <polyline
                fill="none"
                stroke={col}
                strokeWidth={isFocus ? 2 : 1.3}
                strokeDasharray="5 3"
                opacity={isFocus ? 0.9 : 0.55}
                points={futureLines[bi].map((p) => `${xOf(p.t).toFixed(1)},${yOf(p.pos).toFixed(1)}`).join(' ')}
              />
              {/* 当前车辆圆点 */}
              <circle
                cx={nowX}
                cy={yOf(b.pos)}
                r={isFocus ? 5 : 3.5}
                fill={col}
                stroke="#04101c"
                strokeWidth={1.5}
                style={{ cursor: 'pointer' }}
                onClick={() => onFocusBus(bi)}
              />
            </g>
          );
        })}

        {/* AI 预测串车交叉预警点 */}
        {bunchPoints.slice(0, 2).map((bp, i) => (
          <g key={i}>
            <circle cx={bp.x} cy={bp.y} r={9} fill="rgba(239,68,68,0.22)" stroke="#ef4444" strokeWidth={1.5} />
            <rect x={Math.min(W - 108, bp.x + 8)} y={bp.y - 10} width={96} height={17} rx={4} fill="rgba(127,29,29,0.92)" stroke="#f87171" strokeWidth={1} />
            <text x={Math.min(W - 104, bp.x + 12)} y={bp.y + 2} fontSize="9.5" fontWeight={700} fill="#fecaca">
              {bp.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
};
