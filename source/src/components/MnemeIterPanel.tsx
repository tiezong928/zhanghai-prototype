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
    setTimeout(() => setStep(2), 450);
    setTimeout(() => setStep(3), 900);
    setTimeout(() => setStep(4), 1300);
  };

  const publish = () => {
    setStep(4);
    const overrides: Record<string, number> = {};
    liveObservations.forEach((o) => {
      overrides[o.segmentId] = Math.round(o.baseP50 * 0.55 + o.obsP50 * 0.45);
    });
    const extra = liveObservations.length
      ? `并已将本轮实时观测到的 ${liveObservations.length} 个站段耗时中位数反哺写入引擎。`
      : '首段 P50 标定收敛（134s→120s）、肥料厂建议车速收紧、4 个重点站承诺时间已更新。';
    onPublish(`◆ Mneme ${d.targetVersion} 已通过 Themis 审核并实时写入站段数字孪生：${extra}`, overrides);
  };

  const totalSamples = liveObservations.reduce((acc, o) => acc + o.count, 0);

  return (
    <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 11, overflow: 'auto', height: '100%' }}>
      {/* 顶部：Mneme 海马体记忆演化总览卡 */}
      <div
        style={{
          padding: 11,
          borderRadius: 11,
          background: published
            ? 'linear-gradient(135deg, rgba(168,85,247,0.16), rgba(15,23,42,0.95))'
            : 'linear-gradient(135deg, rgba(56,189,248,0.1), rgba(15,23,42,0.95))',
          border: `1px solid ${published ? 'rgba(192,132,252,0.55)' : 'var(--border)'}`,
          display: 'flex',
          flexDirection: 'column',
          gap: 9,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ color: '#c084fc' }}>◆</span>
              <span>Mneme 海马体记忆演进</span>
              <span
                className="num"
                style={{
                  fontSize: 10,
                  padding: '1px 7px',
                  borderRadius: 99,
                  background: published ? 'rgba(192,132,252,0.24)' : 'rgba(56,189,248,0.16)',
                  color: published ? '#e9d5ff' : 'var(--primary)',
                }}
              >
                {mnemeVersion}
              </span>
            </div>
            <div style={{ fontSize: 10.5, color: 'var(--muted)', marginTop: 2 }}>{d.dataSummary}</div>
          </div>
          <button
            onClick={runIter}
            style={{
              background: 'rgba(192,132,252,0.2)',
              color: '#e9d5ff',
              border: '1px solid rgba(192,132,252,0.45)',
              borderRadius: 8,
              padding: '5px 9px',
              fontWeight: 600,
              fontSize: 10.5,
              flexShrink: 0,
            }}
          >
            {published ? '↻ 再次复盘' : '▶ 运行复盘'}
          </button>
        </div>

        {/* 3 枚演进核心指标 */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
          <div style={{ padding: '6px 8px', borderRadius: 8, background: 'rgba(6,10,20,0.65)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: 9.5, color: 'var(--muted)' }}>实时采样反哺</div>
            <div className="num" style={{ fontSize: 13, fontWeight: 700, color: '#c084fc', marginTop: 2 }}>
              {liveObservations.length} 段 <span style={{ fontSize: 10, fontWeight: 500, color: 'var(--muted)' }}>(n={totalSamples})</span>
            </div>
          </div>
          <div style={{ padding: '6px 8px', borderRadius: 8, background: 'rgba(6,10,20,0.65)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: 9.5, color: 'var(--muted)' }}>重点站兑现跃升</div>
            <div className="num" style={{ fontSize: 13, fontWeight: 700, color: '#4ade80', marginTop: 2 }}>
              +8.2%
            </div>
          </div>
          <div style={{ padding: '6px 8px', borderRadius: 8, background: 'rgba(6,10,20,0.65)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: 9.5, color: 'var(--muted)' }}>演进状态</div>
            <div style={{ fontSize: 12, fontWeight: 700, color: published ? '#4ade80' : '#fcd34d', marginTop: 2 }}>
              {published ? '✓ 已固化生效' : '待审核发布'}
            </div>
          </div>
        </div>

        {/* 准点率进化双轨对比条 */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--muted)' }}>
            <span>全线重点站兑现率演进对比</span>
            <span className="num">
              <span style={{ color: '#94a3b8' }}>v2.0 84.6%</span>
              <span style={{ margin: '0 4px' }}>→</span>
              <b style={{ color: '#4ade80' }}>v2.1 92.8%</b>
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
            <div style={{ height: 5, borderRadius: 99, background: 'rgba(148,163,184,0.15)', overflow: 'hidden' }}>
              <div style={{ width: '84.6%', height: '100%', background: '#64748b', borderRadius: 99 }} />
            </div>
            <div style={{ height: 5, borderRadius: 99, background: 'rgba(148,163,184,0.15)', overflow: 'hidden' }}>
              <div style={{ width: '92.8%', height: '100%', background: 'linear-gradient(90deg, #a855f7, #4ade80)', borderRadius: 99 }} />
            </div>
          </div>
        </div>

        {/* 3 阶段进度 */}
        <div style={{ display: 'flex', gap: 5, fontSize: 10 }}>
          {['① 采样漂移校准', '② 迭代发车间隔', '③ 刷新站台承诺'].map((t, i) => {
            const done = published || step > i + 1;
            return (
              <div
                key={t}
                style={{
                  flex: 1,
                  textAlign: 'center',
                  padding: '4px 3px',
                  borderRadius: 7,
                  border: `1px solid ${done ? 'rgba(34,197,94,0.5)' : 'var(--border)'}`,
                  background: done ? 'rgba(34,197,94,0.1)' : 'transparent',
                  color: done ? '#86efac' : 'var(--muted)',
                }}
              >
                {done ? '✓ ' : ''}
                {t}
              </div>
            );
          })}
        </div>
      </div>

      {/* ① 活体站段 P50 漂移可视化对比图 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: 600, fontSize: 11.5 }}>① 活体站段耗时漂移对比（基线 vs 实时观测）</span>
          <span style={{ fontSize: 10, color: '#c084fc' }}>{published ? 'v2.1 已写入' : '待反哺'}</span>
        </div>

        {liveObservations.length > 0 ? (
          <div style={{ padding: 9, borderRadius: 9, background: 'rgba(168,85,247,0.08)', border: '1px solid rgba(192,132,252,0.35)', display: 'flex', flexDirection: 'column', gap: 7 }}>
            {liveObservations.map((o) => {
              const blended = Math.round(o.baseP50 * 0.55 + o.obsP50 * 0.45);
              const delta = blended - o.baseP50;
              const maxSec = Math.max(o.baseP50, o.obsP50, 120);
              const basePct = Math.round((o.baseP50 / maxSec) * 100);
              const obsPct = Math.round((o.obsP50 / maxSec) * 100);
              return (
                <div key={o.segmentId} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <div className="num" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5 }}>
                    <span style={{ color: '#e2e8f0', fontWeight: 600 }}>
                      {o.label} <span style={{ color: 'var(--muted)', fontWeight: 400 }}>(n={o.count})</span>
                    </span>
                    <span>
                      <span style={{ color: '#94a3b8' }}>{o.baseP50}s</span>
                      <span style={{ margin: '0 4px', color: 'var(--muted)' }}>→</span>
                      <b style={{ color: '#d8b4fe' }}>{blended}s</b>
                      <span style={{ marginLeft: 5, fontSize: 10, color: delta > 0 ? '#fcd34d' : '#4ade80', fontWeight: 700 }}>
                        {delta > 0 ? `+${delta}s` : `${delta}s`}
                      </span>
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <div style={{ height: 4, borderRadius: 99, background: 'rgba(148,163,184,0.14)', overflow: 'hidden' }}>
                      <div style={{ width: `${basePct}%`, height: '100%', background: '#64748b', borderRadius: 99 }} />
                    </div>
                    <div style={{ height: 4, borderRadius: 99, background: 'rgba(148,163,184,0.14)', overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${obsPct}%`,
                          height: '100%',
                          background: delta > 0 ? 'linear-gradient(90deg, #a855f7, #f59e0b)' : 'linear-gradient(90deg, #a855f7, #38bdf8)',
                          borderRadius: 99,
                        }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ padding: '7px 9px', borderRadius: 8, background: 'rgba(168,85,247,0.06)', border: '1px dashed rgba(192,132,252,0.35)', fontSize: 10.5, color: 'var(--muted)' }}>
            ✦ 正在持续采集在途车过段样本，以下展示昨日 179 路全天实测标定差异：
          </div>
        )}

        {d.segmentDiffs.map((s) => (
          <div key={s.segment} style={{ padding: 8, borderRadius: 8, background: 'var(--bg)', border: `1px solid ${published ? 'rgba(192,132,252,0.4)' : 'var(--border)'}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
              <b>{s.segment}</b>
              <span className="num">
                <s style={{ color: 'var(--muted)', marginRight: 6 }}>{s.oldVal}</s>
                <b style={{ color: '#d8b4fe' }}>{s.newVal}</b>
              </span>
            </div>
            <div style={{ fontSize: 10.5, color: 'var(--muted)', marginTop: 3 }}>
              <b>{s.field}：</b>
              {s.reason}
            </div>
          </div>
        ))}
      </div>

      {/* ② 明日发车策略迭代 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ fontWeight: 600, fontSize: 11.5 }}>② 站段串联 → 迭代明日发车策略</div>
        {d.timetableDiffs.map((t) => (
          <div key={t.band} style={{ padding: 8, borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
              <b>{t.band}</b>
              <span className="num">
                <span style={{ color: 'var(--muted)' }}>{t.oldPlan}</span> ➔ <b style={{ color: 'var(--primary)' }}>{t.newPlan}</b>
              </span>
            </div>
            <div style={{ fontSize: 10.5, color: 'var(--muted)', marginTop: 3 }}>✦ {t.note}</div>
          </div>
        ))}
      </div>

      {/* ③ 重点站承诺演进 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ fontWeight: 600, fontSize: 11.5 }}>③ 中途重点站承诺时间轴（P5 不早到优先）</div>
        <div style={{ borderLeft: '2px solid rgba(34,197,94,0.4)', paddingLeft: 10, marginLeft: 4, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {d.commitmentDiffs.map((c) => (
            <div key={c.stop} style={{ padding: 7, borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 11 }}>{c.stop}</div>
                <div className="num" style={{ fontSize: 10.5 }}>
                  <s style={{ color: 'var(--muted)', marginRight: 6 }}>{c.oldWin}</s>
                  <b style={{ color: 'var(--success)' }}>{c.newWin}</b>
                </div>
              </div>
              <span className="num" style={{ padding: '2px 8px', borderRadius: 99, background: 'rgba(34,197,94,0.16)', color: 'var(--success)', fontWeight: 600, fontSize: 10.5 }}>
                {c.oldRate} → {c.predRate}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 底部：Themis 受控发布与一键回滚 */}
      <div
        style={{
          padding: 10,
          borderRadius: 10,
          background: 'var(--bg)',
          border: `1px solid ${published ? 'var(--success)' : 'rgba(192,132,252,0.5)'}`,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>
          {published ? `✓ 已通过 Themis 审核并写入 (${d.targetVersion})，左脑海马体已同步巩固` : 'Themis 受控准入：确认后实时反哺物理引擎并点亮左脑记忆波'}
        </div>
        {published ? (
          <button
            onClick={onRollback}
            style={{ background: 'rgba(167,139,250,0.18)', color: '#ddd6fe', border: '1px solid rgba(167,139,250,0.45)', borderRadius: 8, padding: '6px 10px', fontWeight: 600, fontSize: 11, flexShrink: 0 }}
          >
            ↺ 回滚 v2.0
          </button>
        ) : (
          <button
            onClick={publish}
            style={{
              background: 'linear-gradient(90deg, #a855f7, #38bdf8)',
              color: '#04101c',
              border: 'none',
              borderRadius: 8,
              padding: '6px 12px',
              fontWeight: 700,
              fontSize: 11,
              flexShrink: 0,
            }}
          >
            ✦ 固化记忆至 v2.1
          </button>
        )}
      </div>
    </div>
  );
};
