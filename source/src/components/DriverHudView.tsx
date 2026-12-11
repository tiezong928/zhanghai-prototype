import React from 'react';
import type { SegmentProfile, TwinVehicleFrame } from '../types/zhanghai';
import type { EtaPrediction, GlosaAdvice } from './aiEngine';
import type { SegmentWaterInfo } from './twinRenderer';

interface Props {
  bus: TwinVehicleFrame;
  seg: SegmentProfile;
  distToNextM: number;
  etaNextSec: number;
  simClock: string;
  glosa: GlosaAdvice | null;
  eta: EtaPrediction | null;
  water: SegmentWaterInfo;
  weather: 'clear' | 'rain' | 'storm';
  gpsReplay: boolean;
}

export const DriverHudView: React.FC<Props> = ({
  bus,
  seg,
  distToNextM,
  etaNextSec,
  simClock,
  glosa,
  eta,
  water,
  weather,
  gpsReplay,
}) => {
  const spd = Math.round(bus.speedKmh);
  const inBand = spd >= bus.recMin - 2 && spd <= bus.recMax + 2;
  const tooFast = spd > bus.recMax + 2;
  const speedPct = Math.min(100, Math.max(0, (spd / 50) * 100));
  const recLeft = Math.min(100, Math.max(0, (bus.recMin / 50) * 100));
  const recWidth = Math.max(6, Math.min(100 - recLeft, ((bus.recMax - bus.recMin) / 50) * 100));

  const voiceMsg =
    bus.state === 'hold'
      ? `重点站防早到驻站，请等待 ${Math.max(1, Math.ceil(bus.holdLeftSec))} 秒后平稳发车`
      : bus.state === 'dwell'
        ? `停站上下客中，下车 ${bus.dwellAlighted ?? 0} 人 / 上车 ${bus.dwellBoarded ?? 0} 人`
        : water.depthCm >= 15
          ? `前方低洼深积水 ${water.depthCm.toFixed(0)}cm，请保持 ${bus.recMin}–${bus.recMax} km/h 涉水缓行`
          : glosa
            ? glosa.text
            : tooFast
              ? `当前偏快 +${spd - bus.recMax} km/h，请轻收油门回到 ${bus.recMin}–${bus.recMax} km/h`
              : `当前车速理想，稳稳命中下游重点站承诺窗`;

  return (
    <div style={{ padding: 14, background: 'linear-gradient(180deg, #050a14, #091326)', height: 296, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', flexShrink: 0 }}>
      {/* 顶栏 */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ padding: '2px 7px', borderRadius: 5, background: 'rgba(56,189,248,0.18)', color: 'var(--primary)', fontWeight: 700 }}>
            🚌 司机车载屏
          </span>
          <b>{bus.vehicleId}</b>
          <span style={{ color: 'var(--muted)' }}>{bus.driverName}</span>
        </div>
        <div className="num" style={{ color: 'var(--muted)' }}>
          {gpsReplay && <span style={{ color: '#4ade80', marginRight: 6 }}>● 04-03 实测GPS</span>}
          {simClock}
        </div>
      </div>

      {/* 中央大车速仪表 + 建议车速区间 */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.25fr', gap: 12, alignItems: 'center' }}>
        <div style={{ textAlign: 'center', padding: '10px 8px', borderRadius: 12, background: 'rgba(13,20,36,0.9)', border: `1px solid ${inBand || bus.state !== 'cruise' ? 'rgba(56,189,248,0.4)' : 'rgba(239,68,68,0.6)'}` }}>
          <div style={{ fontSize: 10, color: 'var(--muted)' }}>当前车速</div>
          <div className="num" style={{ fontSize: 44, fontWeight: 800, lineHeight: 1.05, color: tooFast ? '#f87171' : '#f8fafc', marginTop: 2 }}>
            {spd}
          </div>
          <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>km/h</div>
          {/* 建议车速色带 */}
          <div style={{ position: 'relative', height: 8, borderRadius: 99, background: '#1e293b', marginTop: 10 }}>
            <div style={{ position: 'absolute', left: `${recLeft}%`, width: `${recWidth}%`, top: 0, bottom: 0, borderRadius: 99, background: 'rgba(34,197,94,0.65)' }} />
            <div style={{ position: 'absolute', left: `${speedPct}%`, top: -2, width: 4, height: 12, borderRadius: 2, background: tooFast ? '#ef4444' : '#38bdf8', transform: 'translateX(-50%)' }} />
          </div>
          <div className="num" style={{ fontSize: 10.5, color: '#4ade80', marginTop: 5, fontWeight: 600 }}>
            AI 建议区间 {bus.recMin}–{bus.recMax} km/h
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ padding: '8px 10px', borderRadius: 10, background: 'rgba(56,189,248,0.1)', border: '1px solid rgba(56,189,248,0.35)' }}>
            <div style={{ fontSize: 10, color: 'var(--primary)', fontWeight: 600 }}>🔊 车载语音/HUD 引导</div>
            <div style={{ fontSize: 12, fontWeight: 600, marginTop: 3, lineHeight: 1.45, color: '#f8fafc' }}>{voiceMsg}</div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 11 }}>
            <div style={{ padding: '6px 8px', borderRadius: 8, background: 'var(--card)', border: '1px solid var(--border)' }}>
              <div style={{ fontSize: 9.5, color: 'var(--muted)' }}>下一站</div>
              <div style={{ fontWeight: 600, marginTop: 2 }}>{seg.toStop}</div>
              <div className="num" style={{ fontSize: 10, color: 'var(--primary)' }}>{distToNextM}m · 约 {etaNextSec}s</div>
            </div>
            <div style={{ padding: '6px 8px', borderRadius: 8, background: 'var(--card)', border: '1px solid var(--border)' }}>
              <div style={{ fontSize: 9.5, color: 'var(--muted)' }}>下一重点站命中</div>
              <div style={{ fontWeight: 600, marginTop: 2 }}>{eta ? `★ ${eta.stopName}` : '终点进场'}</div>
              <div className="num" style={{ fontSize: 10, color: eta && eta.onTimeProb >= 0.9 ? 'var(--success)' : 'var(--warning)' }}>
                {eta ? `承诺命中 ${Math.round(eta.onTimeProb * 100)}%` : '平稳进站'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 底部安全状态条 */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10.5, paddingTop: 6, borderTop: '1px solid var(--border)', color: 'var(--muted)' }}>
        <span className="num">
          荷载：{bus.onboardPax}/{bus.capacity}人 ·{' '}
          <span style={{ color: (bus.socPct ?? 80) <= 28 ? '#fca5a5' : '#6ee7b7' }}>🔋 SOC {Math.round(bus.socPct ?? 80)}%</span>
        </span>
        <span>
          {weather === 'clear' ? '☀ 路面干燥' : seg.tunnel ? '✓ 隧道无积水' : `💧 积水 ${water.depthCm.toFixed(1)}cm (假设)`}
        </span>
      </div>
    </div>
  );
};
