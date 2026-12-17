import React from 'react';

export type DayPhaseId = 'pre_shift' | 'peak_cruise' | 'crisis_council' | 'post_review';

interface Props {
  activePhase: DayPhaseId;
  onSelectPhase: (phase: DayPhaseId) => void;
}

const PHASES: Array<{ id: DayPhaseId; time: string; label: string; badge: string; accent: string }> = [
  { id: 'pre_shift', time: '06:30', label: '班前自进化', badge: 'Mneme', accent: '#a78bfa' },
  { id: 'peak_cruise', time: '07:45', label: '早高峰静默自治', badge: 'Elena L3', accent: '#38bdf8' },
  { id: 'crisis_council', time: '08:12', label: '复合危机联合会商', badge: '4 Agent · A/B', accent: '#ef4444' },
  { id: 'post_review', time: '21:00', label: '班后记忆反哺', badge: '闭环复盘', accent: '#22c55e' },
];

export const DayLifecycleBar: React.FC<Props> = ({ activePhase, onSelectPhase }) => {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '5px 14px',
        background: 'rgba(9, 14, 26, 0.92)',
        borderBottom: '1px solid var(--border)',
        flexShrink: 0,
        overflowX: 'auto',
      }}
    >
      <span style={{ fontSize: 10.5, fontWeight: 700, color: '#94a3b8', letterSpacing: 0.3, flexShrink: 0 }}>
        ✦ 章亥 AI 一天演进轴
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1 }}>
        {PHASES.map((p, idx) => {
          const active = activePhase === p.id;
          return (
            <React.Fragment key={p.id}>
              <button
                onClick={() => onSelectPhase(p.id)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '3px 10px',
                  borderRadius: 99,
                  border: `1px solid ${active ? p.accent : 'var(--border)'}`,
                  background: active ? `${p.accent}22` : 'rgba(15,23,42,0.55)',
                  color: active ? '#f8fafc' : 'var(--muted)',
                  fontSize: 11,
                  fontWeight: active ? 700 : 500,
                  flexShrink: 0,
                }}
              >
                <span className="num" style={{ color: active ? p.accent : '#64748b', fontWeight: 700 }}>{p.time}</span>
                <span>{p.label}</span>
                <span
                  style={{
                    fontSize: 9.5,
                    padding: '0 5px',
                    borderRadius: 99,
                    background: active ? `${p.accent}33` : 'rgba(148,163,184,0.1)',
                    color: active ? '#f8fafc' : '#94a3b8',
                  }}
                >
                  {p.badge}
                </span>
              </button>
              {idx < PHASES.length - 1 && (
                <span style={{ color: '#334155', fontSize: 11, userSelect: 'none' }}>→</span>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};
