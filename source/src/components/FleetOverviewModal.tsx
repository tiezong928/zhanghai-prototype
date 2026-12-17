import React from 'react';
import type { LiveKpiMetrics } from '../types/zhanghai';

interface Props {
  kpi: LiveKpiMetrics;
  onClose: () => void;
  onDrill179: (mode?: 'fsd' | 'timespace') => void;
}

export const FleetOverviewModal: React.FC<Props> = ({ kpi, onClose, onDrill179 }) => {
  const routes = [
    {
      code: '179 路',
      corridor: '江南枢纽 ⇄ 明月沱（长生桥走廊）',
      buses: kpi.busCount,
      onTime: kpi.onTimeRate,
      balance: kpi.balanceScore,
      alerts: [
        ...(kpi.maxWaterCm >= 15 ? [`低洼深积水 ${kpi.maxWaterCm}cm（涉水限速生效）`] : []),
        ...(kpi.balanceScore < 75 ? ['存在串车风险 · 建议切时空图诊断'] : ['运行平稳 · 18/20 段实测标定驱动']),
      ],
      warn: kpi.maxWaterCm >= 15 || kpi.balanceScore < 75,
      measured: true,
    },
    {
      code: '178 路',
      corridor: '江南枢纽 ⇄ 迎龙镇',
      buses: 6,
      onTime: 94.2,
      balance: 84,
      alerts: ['长生桥路口早高峰轻度排队'],
      warn: false,
      measured: false,
    },
    {
      code: '188 路',
      corridor: '茶园枢纽 ⇄ 广阳岛渡口',
      buses: 4,
      onTime: 86.8,
      balance: 71,
      alerts: ['景区换乘客流波峰 · 关注车距均衡'],
      warn: true,
      measured: false,
    },
    {
      code: '389 路',
      corridor: '轨道刘家坪 ⇄ 江南枢纽',
      buses: 8,
      onTime: 96.1,
      balance: 91,
      alerts: ['绿波巡航正常'],
      warn: false,
      measured: false,
    },
  ];

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(4, 8, 18, 0.72)',
        backdropFilter: 'blur(4px)',
        display: 'grid',
        placeItems: 'center',
        zIndex: 50,
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(760px, 95vw)',
          background: 'var(--card)',
          border: '1px solid var(--border)',
          borderRadius: 14,
          padding: 16,
          boxShadow: '0 24px 60px rgba(0,0,0,0.6)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>🗺 重庆南岸茶园分公司 · 全网线路态势总览</div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
              179 路为实测标定实时驱动样板（可下钻站段孪生或时空图），周边 3 条关联线路标注为态势示意
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 7, padding: '5px 10px', fontSize: 11 }}>
            关闭
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10, marginTop: 12 }}>
          {routes.map((r) => (
            <div
              key={r.code}
              style={{
                padding: 12,
                borderRadius: 10,
                background: 'var(--bg)',
                border: `1px solid ${r.measured ? 'var(--primary)' : r.warn ? 'rgba(245,158,11,0.5)' : 'var(--border)'}`,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <b style={{ fontSize: 15, color: r.measured ? 'var(--primary)' : 'var(--fg)' }}>{r.code}</b>
                <span
                  style={{
                    fontSize: 10,
                    padding: '1px 7px',
                    borderRadius: 99,
                    background: r.measured ? 'rgba(34,197,94,0.18)' : 'rgba(148,163,184,0.16)',
                    color: r.measured ? '#4ade80' : 'var(--muted)',
                  }}
                >
                  {r.measured ? '实测样板 · 实时驱动' : '态势示意'}
                </span>
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1' }}>{r.corridor}</div>
              <div className="num" style={{ display: 'flex', gap: 12, fontSize: 11.5, color: 'var(--muted)' }}>
                <span>在途 <b style={{ color: 'var(--fg)' }}>{r.buses} 台</b></span>
                <span>承诺 <b style={{ color: r.onTime >= 90 ? 'var(--success)' : 'var(--warning)' }}>{r.onTime.toFixed(1)}%</b></span>
                <span>均衡 <b style={{ color: r.balance >= 75 ? 'var(--primary)' : 'var(--warning)' }}>{r.balance} 分</b></span>
              </div>
              <div style={{ fontSize: 11, color: r.warn ? '#fcd34d' : 'var(--muted)' }}>
                {r.alerts.map((a) => (
                  <div key={a}>• {a}</div>
                ))}
              </div>
              {r.measured && (
                <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                  <button
                    onClick={() => onDrill179('fsd')}
                    style={{ background: 'var(--primary)', color: '#04101c', border: 'none', borderRadius: 6, padding: '4px 10px', fontSize: 11, fontWeight: 700 }}
                  >
                    下钻 FSD 站段孪生 →
                  </button>
                  <button
                    onClick={() => onDrill179('timespace')}
                    style={{ background: 'rgba(167,139,250,0.16)', color: '#ddd6fe', border: '1px solid rgba(167,139,250,0.45)', borderRadius: 6, padding: '4px 10px', fontSize: 11, fontWeight: 600 }}
                  >
                    📈 打开时空图诊断
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
