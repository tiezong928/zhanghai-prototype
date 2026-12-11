import React, { useState } from 'react';
import type { SegmentIncident, SegmentProfile, StopState, TwinVehicleFrame } from '../types/zhanghai';
import { getSegmentWaterInfo } from './twinRenderer';

interface Props {
  stops: StopState[];
  segments: SegmentProfile[];
  buses: TwinVehicleFrame[];
  incidents: SegmentIncident[];
  weather: 'clear' | 'rain' | 'storm';
  direction: 'up' | 'down';
  simClock: string;
}

export const PassengerBoardView: React.FC<Props> = ({
  stops,
  segments,
  buses,
  incidents,
  weather,
  direction,
  simClock,
}) => {
  const keyStops = stops.filter((s) => s.isKey);
  const [selectedStopIdx, setSelectedStopIdx] = useState<number>(() => keyStops[0]?.index ?? 1);
  const stop = stops.find((s) => s.index === selectedStopIdx) ?? keyStops[0] ?? stops[1];
  const targetIdx = stop.index;

  // 计算每台车到达该重点站的剩余站数、距离、ETA 与拥挤度
  const approaching = buses
    .map((b) => {
      const n = segments.length;
      let segDiff = targetIdx - b.pos;
      if (segDiff < 0) segDiff += n;
      let etaSec = 0;
      let distM = 0;
      const startSeg = Math.floor(b.pos);
      const frac = b.pos - startSeg;
      const steps = Math.ceil(segDiff);
      for (let k = 0; k < steps && k < n; k++) {
        const idx = (startSeg + k) % n;
        const seg = segments[idx];
        const share = k === 0 ? Math.min(1 - frac, segDiff) : k === steps - 1 ? Math.max(0.05, segDiff - Math.floor(segDiff)) : 1;
        const wi = getSegmentWaterInfo(seg, weather);
        distM += seg.lengthM * share;
        etaSec += (seg.p50Sec * share) / wi.speedFactor;
      }
      const loadRatio = b.onboardPax / b.capacity;
      const freeSeats = Math.max(0, b.capacity - b.onboardPax);
      const confPct = Math.max(72, Math.min(99, Math.round(97 - (weather === 'storm' ? 7 : weather === 'rain' ? 3 : 0) - (b.style !== 'good' ? 6 : 0))));
      return {
        vehicleId: b.vehicleId,
        stopsAway: Math.max(1, Math.ceil(segDiff)),
        distKm: (distM / 1000).toFixed(1),
        etaMin: Math.max(1, Math.round(etaSec / 60)),
        freeSeats,
        loadRatio,
        confPct,
      };
    })
    .sort((a, b) => a.etaMin - b.etaMin)
    .slice(0, 3);

  const terminalName = direction === 'up' ? '明月沱' : '江南枢纽';
  const hasIncident = incidents.length > 0;

  return (
    <div style={{ padding: 12, background: 'linear-gradient(180deg, #060d1b, #0a162b)', height: 296, display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0, overflow: 'auto' }}>
      {/* 站牌顶栏 + 重点站切换 */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ padding: '2px 7px', borderRadius: 5, background: 'rgba(34,197,94,0.18)', color: '#4ade80', fontWeight: 700, fontSize: 11 }}>
            🚏 179 路电子站牌
          </span>
          <span style={{ fontSize: 11, color: 'var(--muted)' }}>开往 {terminalName}</span>
        </div>
        <span className="num" style={{ fontSize: 10.5, color: 'var(--muted)' }}>{simClock}</span>
      </div>

      {/* 重点站选择器 */}
      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
        {keyStops.map((ks) => (
          <button
            key={ks.index}
            onClick={() => setSelectedStopIdx(ks.index)}
            style={{
              padding: '2px 8px',
              borderRadius: 6,
              fontSize: 10.5,
              border: `1px solid ${ks.index === stop.index ? '#4ade80' : 'var(--border)'}`,
              background: ks.index === stop.index ? 'rgba(34,197,94,0.18)' : 'var(--bg)',
              color: ks.index === stop.index ? '#dcfce7' : 'var(--muted)',
              fontWeight: ks.index === stop.index ? 600 : 400,
            }}
          >
            ★ {ks.name} ({Math.round(ks.waitingPax)}人)
          </button>
        ))}
      </div>

      {/* Themis 乘客侧透明告知条 */}
      {(weather !== 'clear' || hasIncident) && (
        <div style={{ padding: '5px 8px', borderRadius: 7, background: 'rgba(56,189,248,0.12)', border: '1px solid rgba(56,189,248,0.35)', fontSize: 10.5, color: '#bae6fd' }}>
          ℹ 透明告知：
          {weather === 'storm' ? '暴雨低洼路段安全涉水降速，以下到站时间已实时动态修正。' : weather === 'rain' ? '雨天路面湿滑稳速行驶，到站窗口已同步更新。' : ''}
          {hasIncident ? ` 前方路段存在「${incidents[0].label}」，已安排绕行/补位。` : ''}
        </div>
      )}

      {/* 最近 3 班车到达预报 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
        {approaching.map((item, idx) => {
          const crowded = item.loadRatio >= 0.85;
          const medium = item.loadRatio >= 0.6;
          return (
            <div
              key={item.vehicleId}
              style={{
                padding: '7px 10px',
                borderRadius: 8,
                background: idx === 0 ? 'rgba(34,197,94,0.09)' : 'var(--card)',
                border: `1px solid ${idx === 0 ? 'rgba(34,197,94,0.4)' : 'var(--border)'}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                  <b style={{ color: idx === 0 ? '#4ade80' : 'var(--fg)' }}>{idx === 0 ? '即将进站' : `第 ${idx + 1} 班`}</b>
                  <span className="num" style={{ color: 'var(--muted)', fontSize: 11 }}>{item.vehicleId} · 距 {item.stopsAway} 站 ({item.distKm}km)</span>
                </div>
                <div style={{ fontSize: 10.5, marginTop: 3, display: 'flex', gap: 8 }}>
                  <span style={{ color: crowded ? '#fca5a5' : medium ? '#fcd34d' : '#4ade80' }}>
                    {crowded ? `🔴 预计满载（余 ${item.freeSeats} 座）` : medium ? `🟡 较挤（余 ${item.freeSeats} 座）` : `🟢 舒适（余 ${item.freeSeats} 座）`}
                  </span>
                  <span className="num" style={{ color: 'var(--muted)' }}>±3′承诺置信 {item.confPct}%</span>
                </div>
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div className="num" style={{ fontSize: 18, fontWeight: 800, color: idx === 0 ? '#4ade80' : 'var(--primary)' }}>
                  约 {item.etaMin} 分
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
