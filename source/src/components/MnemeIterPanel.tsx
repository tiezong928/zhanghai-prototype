import React, { useState } from 'react';
import { ROUTE_179_MNEME_DRAFT } from '../data/route179';
import type { MnemeLiveObs } from './SegmentTwinCanvas';

interface Props {
  mnemeVersion: 'v2.0' | 'v2.1';
  liveObservations?: MnemeLiveObs[];
  onPublish: (summary: string, overrides?: Record<string, number>) => void;
  onRollback: () => void;
}

export const MnemeIterPanel: React.FC<Props> = ({ mnemeVersion, liveObservations = [], onPublish, onRollback }) => {
  const [step, setStep] = useState(0);
  const published = mnemeVersion === 'v2.1';
  const d = ROUTE_179_MNEME_DRAFT;

  const runIter = () => {
    setStep(1);
    setTimeout(() => setStep(2), 500);
    setTimeout(() => setStep(3), 1000);
    setTimeout(() => setStep(4), 1450);
  };

  const publish = () => {
    setStep(4);
    const overrides: Record<string, number> = {};
    liveObservations.forEach((o) => {
      // 平滑融合基线 P50 与本轮仿真观测 P50（防止单样本抖动）
      overrides[o.segmentId] = Math.round(o.baseP50 * 0.55 + o.obsP50 * 0.45);
    });
    const extra = liveObservations.length
      ? `并已将本轮实时观测到的 ${liveObservations.length} 个站段耗时中位数反哺写入引擎。`
      : '首段 P50 标定收敛（134s→120s）、肥料厂建议车速收紧、4 个重点站承诺时间已更新。';
    onPublish(`◆ Mneme ${d.targetVersion} 已通过 Themis 审核并实时写入站段数字孪生：${extra}`, overrides);
  };

  return (
    <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 12, overflow: 'auto', height: '100%' }}>
      <div style={{ padding: 10, borderRadius: 10, background: 'var(--bg)', border: `1px solid ${published ? 'var(--mneme)' : 'var(--border)'}` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <div style={{ fontWeight: 600 }}>
              <span style={{ color: 'var(--mneme)' }}>◆</span> Mneme 数据闭环 · 重庆 179 路{' '}
              <span
                className="num"
                style={{
                  fontSize: 10,
                  padding: '1px 6px',
                  borderRadius: 99,
                  marginLeft: 4,
                  background: published ? 'rgba(167,139,250,0.22)' : 'rgba(56,189,248,0.16)',
                  color: published ? '#ddd6fe' : 'var(--primary)',
                }}
              >
                当前 {mnemeVersion}
              </span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{d.dataSummary}</div>
          </div>
          <button onClick={runIter} style={{ background: 'var(--mneme)', color: '#04101c', border: 'none', borderRadius: 8, padding: '6px 10px', fontWeight: 600, fontSize: 11, flexShrink: 0 }}>
            {published ? '↻ 再次复盘' : '▶ 运行今日迭代'}
          </button>
        </div>
        <div style={{ display: 'flex', gap: 6, marginTop: 8, fontSize: 11 }}>
          {['① 分析数据完善站段', '② 迭代明日发车策略', '③ 更新中途站承诺'].map((t, i) => {
            const done = published || step > i + 1;
            return (
              <div
                key={t}
                style={{
                  flex: 1,
                  textAlign: 'center',
                  padding: '5px 4px',
                  borderRadius: 8,
                  border: `1px solid ${done ? 'var(--success)' : 'var(--border)'}`,
                  color: done ? 'var(--success)' : 'var(--muted)',
                }}
              >
                {done ? '✓ ' : ''}
                {t}
              </div>
            );
          })}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ fontWeight: 600 }}>① 站段参数标定升级（{published ? `已实时生效 ${d.targetVersion}` : `${d.fromVersion} → ${d.targetVersion}`}）</div>
        {liveObservations.length > 0 && (
          <div style={{ padding: 8, borderRadius: 8, background: 'rgba(167,139,250,0.08)', border: '1px solid rgba(167,139,250,0.35)' }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: '#ddd6fe', marginBottom: 4 }}>
              ✦ 本轮实时仿真采样反哺（真闭环 · 已观测 {liveObservations.length} 段）
            </div>
            {liveObservations.map((o) => {
              const blended = Math.round(o.baseP50 * 0.55 + o.obsP50 * 0.45);
              return (
                <div key={o.segmentId} className="num" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, padding: '2px 0', color: 'var(--muted)' }}>
                  <span>{o.label} (n={o.count})</span>
                  <span>
                    基线 {o.baseP50}s · 观测 {o.obsP50}s → <b style={{ color: 'var(--mneme)' }}>{blended}s</b>
                  </span>
                </div>
              );
            })}
          </div>
        )}
        {d.segmentDiffs.map((s) => (
          <div key={s.segment} style={{ padding: 8, borderRadius: 8, background: 'var(--bg)', border: `1px solid ${published ? 'rgba(167,139,250,0.4)' : 'var(--border)'}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <b>{s.segment}</b>
              <span className="num">
                <s style={{ color: 'var(--muted)', marginRight: 6 }}>{s.oldVal}</s>
                <b style={{ color: 'var(--mneme)' }}>{s.newVal}</b>
              </span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>
              <b>{s.field}：</b>
              {s.reason}
            </div>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ fontWeight: 600 }}>② 站段串联 → 迭代明日发车策略</div>
        {d.timetableDiffs.map((t) => (
          <div key={t.band} style={{ padding: 8, borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <b>{t.band}</b>
              <span className="num">
                <span style={{ color: 'var(--muted)' }}>{t.oldPlan}</span> ➔ <b style={{ color: 'var(--primary)' }}>{t.newPlan}</b>
              </span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>✦ {t.note}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ fontWeight: 600 }}>③ 中途重点站承诺时间轴（P5 不早到优先）</div>
        <div style={{ borderLeft: '2px solid rgba(34,197,94,0.4)', paddingLeft: 10, marginLeft: 4, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {d.commitmentDiffs.map((c) => (
            <div key={c.stop} style={{ padding: 8, borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontWeight: 600 }}>{c.stop}</div>
                <div className="num" style={{ fontSize: 11 }}>
                  <s style={{ color: 'var(--muted)', marginRight: 6 }}>{c.oldWin}</s>
                  <b style={{ color: 'var(--success)' }}>{c.newWin}</b>
                </div>
              </div>
              <span className="num" style={{ padding: '2px 8px', borderRadius: 99, background: 'rgba(34,197,94,0.16)', color: 'var(--success)', fontWeight: 600, fontSize: 11 }}>
                {c.oldRate} → {c.predRate}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div style={{ padding: 10, borderRadius: 10, background: 'var(--bg)', border: `1px solid ${published ? 'var(--success)' : 'var(--warning)'}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div style={{ fontSize: 11, color: 'var(--muted)' }}>
          {published ? `✓ 已通过 Themis 审核并实时生效 (${d.targetVersion})，右侧孪生参数已同步更新` : 'Themis 受控准入：Mneme 仅提交候选，审核后实时写入孪生与明日计划'}
        </div>
        {published ? (
          <button
            onClick={onRollback}
            style={{ background: 'rgba(167,139,250,0.18)', color: '#ddd6fe', border: '1px solid rgba(167,139,250,0.45)', borderRadius: 8, padding: '6px 10px', fontWeight: 600, fontSize: 11, flexShrink: 0 }}
          >
            ↺ 回滚至 v2.0
          </button>
        ) : (
          <button onClick={publish} style={{ background: 'var(--primary)', color: '#04101c', border: 'none', borderRadius: 8, padding: '6px 12px', fontWeight: 600, fontSize: 11, flexShrink: 0 }}>
            审核并发布
          </button>
        )}
      </div>
    </div>
  );
};
