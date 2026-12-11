import React from 'react';
import type { AiDecision } from './aiEngine';

interface Props {
  decisions: AiDecision[];
  autopilot: boolean;
  balanceScore: number;
  onToggleAutopilot: () => void;
  onAdopt: (id: string) => void;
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

export const AiDecisionFeed: React.FC<Props> = ({ decisions, autopilot, balanceScore, onToggleAutopilot, onAdopt, onDismiss, onFocusBus }) => {
  const total = decisions.length;
  const executed = decisions.filter((d) => d.status === 'adopted' || d.status === 'auto');
  const decided = decisions.filter((d) => d.status === 'adopted' || d.status === 'auto' || d.status === 'dismissed').length;
  const adoptRate = decided ? Math.round((executed.length / decided) * 100) : 0;
  const saved = executed.reduce((s, d) => s + d.savedSec, 0);
  const pending = decisions.filter((d) => d.status === 'pending').length;
  const list = decisions.slice(0, 6);

  return (
    <div style={{ borderRadius: 10, border: '1px solid rgba(167,139,250,0.35)', background: 'linear-gradient(180deg, rgba(167,139,250,0.07), rgba(56,189,248,0.03))', padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div className="ai-orb" style={{ width: 20, height: 20, borderRadius: 6, display: 'grid', placeItems: 'center', fontSize: 10, fontWeight: 700, color: '#04101c' }}>E</div>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 600, fontSize: 12 }}>Elena 实时决策流 {pending > 0 && <span style={{ marginLeft: 4, fontSize: 10, padding: '0 6px', borderRadius: 99, background: 'var(--error)', color: '#fff' }}>{pending} 待处理</span>}</div>
          <div style={{ fontSize: 10, color: 'var(--muted)' }}>感知 → 预测 → 决策 → Themis 校验</div>
        </div>
        <button
          onClick={onToggleAutopilot}
          title="开启后置信度 ≥ 85% 且通过 Themis 校验的决策将自动执行"
          style={{
            display: 'flex', alignItems: 'center', gap: 6, padding: '3px 8px', borderRadius: 99, fontSize: 10.5, fontWeight: 600,
            border: `1px solid ${autopilot ? '#a78bfa' : 'var(--border)'}`,
            background: autopilot ? 'rgba(167,139,250,0.2)' : 'var(--bg)',
            color: autopilot ? '#ddd6fe' : 'var(--muted)',
          }}
        >
          <span style={{ width: 22, height: 12, borderRadius: 99, background: autopilot ? '#a78bfa' : '#334155', position: 'relative', transition: 'all .2s' }}>
            <span style={{ position: 'absolute', top: 2, left: autopilot ? 12 : 2, width: 8, height: 8, borderRadius: 99, background: '#fff', transition: 'all .2s' }} />
          </span>
          AI 自动执行
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
        {[
          ['车距均衡度', `${balanceScore}`, balanceScore >= 75 ? 'var(--success)' : balanceScore >= 55 ? 'var(--warning)' : 'var(--error)'],
          ['AI 决策', `${total}`, 'var(--fg)'],
          ['采纳率', decided ? `${adoptRate}%` : '—', 'var(--primary)'],
          ['估算减延误', `${saved}s`, 'var(--mneme)'],
        ].map(([k, v, c]) => (
          <div key={k} style={{ padding: '5px 6px', borderRadius: 7, background: 'var(--bg)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: 9.5, color: 'var(--muted)' }}>{k}</div>
            <div className="num" style={{ fontSize: 14, fontWeight: 700, color: c }}>{v}</div>
          </div>
        ))}
      </div>

      {list.length === 0 && (
        <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', padding: '10px 0' }}>Elena 正在持续推演全线 5 台车… 暂无需要干预的事项</div>
      )}

      {list.map((d) => {
        const meta = KIND_META[d.kind];
        const done = d.status !== 'pending';
        return (
          <div
            key={d.id}
            style={{
              padding: 8, borderRadius: 8, background: 'var(--bg)',
              border: `1px solid ${d.status === 'pending' ? meta.color : 'var(--border)'}`,
              opacity: d.status === 'dismissed' || d.status === 'expired' ? 0.5 : 1,
              animation: 'aiFadeIn .35s ease',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 9.5, fontWeight: 700, padding: '1px 5px', borderRadius: 4, background: `${meta.color}22`, color: meta.color }}>{meta.icon} {meta.label}</span>
              <button onClick={() => onFocusBus(d.busIdx)} style={{ background: 'none', border: 'none', padding: 0, fontWeight: 600, fontSize: 11.5, textAlign: 'left', flex: 1 }} title="聚焦该车">
                {d.title}
              </button>
              <span className="num" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{d.time}</span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4, lineHeight: 1.45 }}>{d.detail}</div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flex: 1 }}>
                <span style={{ fontSize: 9.5, color: 'var(--muted)' }}>置信度</span>
                <div style={{ flex: 1, maxWidth: 70, height: 4, borderRadius: 99, background: '#1e293b', overflow: 'hidden' }}>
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
                  {d.status === 'dismissed' ? '已忽略' : d.status === 'expired' ? '已过期（态势已变化）' : d.status === 'auto' ? '✦ AI 自动执行' : '✓ 已采纳执行'}
                </span>
              )}
            </div>

            <details style={{ marginTop: 6 }} open={!done && d.kind === 'bunch'}>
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
