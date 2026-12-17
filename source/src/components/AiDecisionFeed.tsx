import React from 'react';
import type { AiDecision } from './aiEngine';

export type AutonomyLevel = 'L2' | 'L3' | 'L4';

interface Props {
  decisions: AiDecision[];
  autonomyLevel: AutonomyLevel;
  balanceScore: number;
  onChangeAutonomy: (level: AutonomyLevel) => void;
  onAdopt: (id: string) => void;
  onAdoptAll: () => void;
  onDismiss: (id: string) => void;
  onFocusBus: (idx: number) => void;
}

const KIND_META: Record<AiDecision['kind'], { icon: string; color: string; label: string }> = {
  bunch: { icon: '⇆', color: '#ef4444', label: '串车' },
  pace: { icon: '⏱', color: '#f59e0b', label: '控速' },
  eta: { icon: '◎', color: '#a78bfa', label: '承诺' },
  water: { icon: '🌊', color: '#38bdf8', label: '水情' },
  glosa: { icon: '✦', color: '#22c55e', label: '绿波' },
  incident: { icon: '📡', color: '#fbbf24', label: '群体感知' },
  surge: { icon: '🚇', color: '#c084fc', label: '客流脉冲' },
  soc: { icon: '🔋', color: '#34d399', label: '电量换班' },
};

const STAGE_COLOR: Record<string, string> = {
  感知: '#22d3ee',
  预测: '#a78bfa',
  决策: '#38bdf8',
  Themis: '#f59e0b',
};

const AUTONOMY_META: Record<AutonomyLevel, { label: string; tip: string; col: string }> = {
  L2: { label: 'L2 人工审批', tip: 'AI 仅提供推理链与方案，全部由管理者确认执行', col: '#94a3b8' },
  L3: { label: 'L3 常规托管', tip: '控速提醒与常规水情由 Elena 自主静默闭环，高风险/跨部门决策呈报审批', col: '#38bdf8' },
  L4: { label: 'L4 全自动托管', tip: 'Themis 红线内（置信度 ≥ 85%）全部自主闭环执行', col: '#a78bfa' },
};

export const AiDecisionFeed: React.FC<Props> = ({
  decisions,
  autonomyLevel,
  balanceScore,
  onChangeAutonomy,
  onAdopt,
  onAdoptAll,
  onDismiss,
  onFocusBus,
}) => {
  const autoCount = decisions.filter((d) => d.status === 'auto').length;
  const executed = decisions.filter((d) => d.status === 'adopted' || d.status === 'auto');
  const decided = decisions.filter((d) => d.status === 'adopted' || d.status === 'auto' || d.status === 'dismissed').length;
  const adoptRate = decided ? Math.round((executed.length / decided) * 100) : 0;
  const saved = executed.reduce((s, d) => s + d.savedSec, 0);
  const pending = decisions.filter((d) => d.status === 'pending').length;
  const list = decisions.slice(0, 6);

  return (
    <div style={{ borderRadius: 10, border: '1px solid rgba(167,139,250,0.35)', background: 'linear-gradient(180deg, rgba(167,139,250,0.08), rgba(56,189,248,0.03))', padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div className="ai-orb" style={{ width: 20, height: 20, borderRadius: 6, display: 'grid', placeItems: 'center', fontSize: 10, fontWeight: 700, color: '#04101c' }}>E</div>
        <div style={{ flex: 1, minWidth: 120 }}>
          <div style={{ fontWeight: 600, fontSize: 12 }}>
            Elena 自治决策流{' '}
            {pending > 0 && (
              <span style={{ marginLeft: 4, fontSize: 10, padding: '0 6px', borderRadius: 99, background: 'var(--error)', color: '#fff' }}>
                {pending} 待审批
              </span>
            )}
          </div>
          <div style={{ fontSize: 10, color: 'var(--muted)' }}>{AUTONOMY_META[autonomyLevel].tip}</div>
        </div>

        {/* AI 分级自治选择器（L2 / L3 / L4） */}
        <div style={{ display: 'flex', borderRadius: 7, overflow: 'hidden', border: '1px solid var(--border)', background: 'var(--bg)' }}>
          {(['L2', 'L3', 'L4'] as const).map((lv) => {
            const on = autonomyLevel === lv;
            return (
              <button
                key={lv}
                onClick={() => onChangeAutonomy(lv)}
                title={AUTONOMY_META[lv].tip}
                style={{
                  padding: '2px 7px',
                  border: 'none',
                  fontSize: 10,
                  fontWeight: on ? 700 : 400,
                  background: on ? AUTONOMY_META[lv].col : 'transparent',
                  color: on ? '#04101c' : 'var(--muted)',
                }}
              >
                {lv}
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
        {[
          ['车距均衡', `${balanceScore}`, balanceScore >= 75 ? 'var(--success)' : balanceScore >= 55 ? 'var(--warning)' : 'var(--error)'],
          ['AI 自主闭环', `${autoCount} 次`, '#c4b5fd'],
          ['采纳率', decided ? `${adoptRate}%` : '—', 'var(--primary)'],
          ['估算减延误', `${saved}s`, 'var(--success)'],
        ].map(([k, v, c]) => (
          <div key={k} style={{ padding: '5px 6px', borderRadius: 7, background: 'var(--bg)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: 9.5, color: 'var(--muted)' }}>{k}</div>
            <div className="num" style={{ fontSize: 13.5, fontWeight: 700, color: c }}>{v}</div>
          </div>
        ))}
      </div>

      {pending > 1 && (
        <button
          onClick={onAdoptAll}
          style={{
            width: '100%',
            padding: '5px 8px',
            borderRadius: 7,
            background: 'linear-gradient(90deg, rgba(56,189,248,0.2), rgba(167,139,250,0.22))',
            border: '1px solid rgba(167,139,250,0.45)',
            color: '#e0f2fe',
            fontSize: 11,
            fontWeight: 600,
          }}
        >
          ✦ 一键让 Elena 采纳并闭环全部 {pending} 项待审批建议
        </button>
      )}

      {list.length === 0 && (
        <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', padding: '10px 0' }}>
          Elena 正在持续推演全线 5 台车… 当前全线平稳，无需人工介入
        </div>
      )}

      {list.map((d) => {
        const meta = KIND_META[d.kind];
        const done = d.status !== 'pending';
        return (
          <div
            key={d.id}
            style={{
              padding: 8,
              borderRadius: 8,
              background: 'var(--bg)',
              border: `1px solid ${d.status === 'pending' ? meta.color : 'var(--border)'}`,
              opacity: d.status === 'dismissed' || d.status === 'expired' ? 0.5 : 1,
              animation: 'aiFadeIn .35s ease',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 9.5, fontWeight: 700, padding: '1px 5px', borderRadius: 4, background: `${meta.color}22`, color: meta.color }}>
                {meta.icon} {meta.label}
              </span>
              <button onClick={() => onFocusBus(d.busIdx)} style={{ background: 'none', border: 'none', padding: 0, fontWeight: 600, fontSize: 11.5, textAlign: 'left', flex: 1 }} title="聚焦该车">
                {d.title}
              </button>
              <span className="num" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{d.time}</span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4, lineHeight: 1.45 }}>{d.detail}</div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flex: 1 }}>
                <span style={{ fontSize: 9.5, color: 'var(--muted)' }}>置信度</span>
                <div style={{ flex: 1, maxWidth: 66, height: 4, borderRadius: 99, background: '#1e293b', overflow: 'hidden' }}>
                  <div style={{ width: `${Math.round(d.confidence * 100)}%`, height: '100%', background: d.confidence >= 0.85 ? '#22c55e' : '#f59e0b' }} />
                </div>
                <span className="num" style={{ fontSize: 10, fontWeight: 600 }}>{Math.round(d.confidence * 100)}%</span>
                <span style={{ fontSize: 10, color: 'var(--success)', marginLeft: 4 }}>↗ {d.impact}</span>
              </div>
              {d.status === 'pending' ? (
                <>
                  <button onClick={() => onDismiss(d.id)} style={{ background: 'transparent', border: '1px solid var(--border)', borderRadius: 6, padding: '2px 8px', fontSize: 10.5, color: 'var(--muted)' }}>忽略</button>
                  <button onClick={() => onAdopt(d.id)} style={{ background: meta.color, border: 'none', borderRadius: 6, padding: '2px 10px', fontSize: 10.5, fontWeight: 700, color: '#04101c' }}>采纳</button>
                </>
              ) : (
                <span style={{ fontSize: 10, fontWeight: 600, color: d.status === 'dismissed' || d.status === 'expired' ? 'var(--muted)' : d.status === 'auto' ? '#c4b5fd' : 'var(--success)' }}>
                  {d.status === 'dismissed' ? '已忽略' : d.status === 'expired' ? '已过期（态势已变化）' : d.status === 'auto' ? '✦ AI 自主闭环' : '✓ 已采纳执行'}
                </span>
              )}
            </div>

            <details style={{ marginTop: 6 }} open={!done && (d.kind === 'bunch' || d.kind === 'soc')}>
              <summary style={{ cursor: 'pointer', fontSize: 10, color: 'var(--primary)' }}>推理链</summary>
              <div style={{ marginTop: 5, display: 'flex', flexDirection: 'column', gap: 3, borderLeft: '1px dashed var(--border)', marginLeft: 3, paddingLeft: 8 }}>
                {d.chain.map((c) => (
                  <div key={c.stage} style={{ fontSize: 10.5, lineHeight: 1.4 }}>
                    <b style={{ color: STAGE_COLOR[c.stage], marginRight: 4 }}>{c.stage}</b>
                    <span style={{ color: 'var(--muted)' }}>{c.text}</span>
                  </div>
                ))}
              </div>
            </details>
          </div>
        );
      })}
    </div>
  );
};
