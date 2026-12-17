import React, { useEffect, useState } from 'react';
import type { CounterfactualResult } from '../types/zhanghai';
import { runMultiAgentNegotiation, type NegotiationPlanId } from './agenticEngine';
import { Comparison } from './DecisionStudio';

export type CrisisPlanChoice = NegotiationPlanId;

interface Props {
  cfData: CounterfactualResult | null;
  weather?: 'clear' | 'rain' | 'storm';
  topWaitPax?: number;
  lowSocPct?: number;
  decidedPlan: CrisisPlanChoice | null;
  onDecide: (choice: CrisisPlanChoice) => void;
  onExitCrisis: () => void;
}

export const CrisisWarRoom: React.FC<Props> = ({
  cfData,
  weather = 'storm',
  topWaitPax = 32,
  lowSocPct = 26,
  decidedPlan,
  onDecide,
  onExitCrisis,
}) => {
  const [roundShown, setRoundShown] = useState(1);
  const neg = runMultiAgentNegotiation(cfData, weather, topWaitPax, lowSocPct);

  useEffect(() => {
    setRoundShown(1);
    const t1 = window.setTimeout(() => setRoundShown(2), 550);
    const t2 = window.setTimeout(() => setRoundShown(3), 1200);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  const planLabel = (id: CrisisPlanChoice) =>
    id === 'plan_c' ? '三方共识方案 C（¥138 · 帕累托最优）' : id === 'plan_a' ? '偏向成本方案 A（¥95）' : '偏向服务方案 B（¥240）';

  return (
    <div className="studio crisis">
      <div className="eyebrow">
        <em /> 需人类裁决　/　三方博弈 · 预算与服务价值权衡
        <button onClick={onExitCrisis}>返回协同群</button>
      </div>

      <h2>{decidedPlan ? `已裁决执行：${planLabel(decidedPlan)}` : neg.headline}</h2>
      <p style={{ margin: '0 0 12px' }}>{neg.summary}</p>

      {/* 3 轮动态博弈交锋时间线 */}
      <div className="eyebrow" style={{ marginBottom: 6 }}>
        自主协商轨迹（第 {roundShown} / 3 轮）
      </div>
      <div className="chain" style={{ margin: '10px 0 16px' }}>
        {neg.rounds.slice(0, roundShown).map((r) => (
          <article key={r.round}>
            <b style={{ color: r.color, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span>{r.phaseTitle} · {r.speaker}</span>
              <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 99, background: `${r.color}22`, color: r.color }}>
                {r.badge}
              </span>
            </b>
            <div>{r.statement}</div>
          </article>
        ))}
      </div>

      {/* 三方效用矩阵（安全 / 成本 / 服务三维对比） */}
      {roundShown >= 2 && (
        <>
          <div className="eyebrow" style={{ marginBottom: 8 }}>
            三方方案效用对比（安全 · 服务 · 成本）
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 14 }}>
            {neg.proposals.map((p) => {
              const isConsensus = p.agentId === 'consensus';
              return (
                <div
                  key={p.agentId}
                  style={{
                    padding: '9px 11px',
                    borderRadius: 10,
                    background: isConsensus ? 'rgba(89,223,211,0.1)' : '#091422',
                    border: `1px solid ${isConsensus ? 'rgba(89,223,211,0.5)' : '#203348'}`,
                    opacity: p.status === 'vetoed' ? 0.65 : 1,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5, marginBottom: 4 }}>
                    <span style={{ fontWeight: 700, color: p.color }}>
                      {p.agentName} <span style={{ fontWeight: 400, color: 'var(--muted)', fontSize: 10.5 }}>· {p.proposalTitle}</span>
                    </span>
                    <span
                      className="num"
                      style={{
                        fontSize: 10,
                        padding: '1px 6px',
                        borderRadius: 99,
                        background: p.status === 'converged' ? 'rgba(89,223,211,0.2)' : p.status === 'vetoed' ? 'rgba(239,68,68,0.18)' : 'rgba(245,158,11,0.16)',
                        color: p.status === 'converged' ? '#66e6af' : p.status === 'vetoed' ? '#fca5a5' : '#fcd34d',
                        fontWeight: 700,
                      }}
                    >
                      {p.status === 'converged' ? `共识 ${p.scores.total}分` : p.status === 'vetoed' ? '博弈否决' : `${p.scores.total}分`}
                    </span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, fontSize: 10 }}>
                    {[
                      ['安全', p.scores.safety, '#f59e0b'],
                      ['服务', p.scores.service, '#60a5fa'],
                      ['成本', p.scores.cost, '#34d399'],
                    ].map(([lbl, val, col]) => (
                      <div key={lbl as string}>
                        <div className="num" style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--muted)' }}>
                          <span>{lbl as string}</span>
                          <b style={{ color: col as string }}>{val as number}</b>
                        </div>
                        <div style={{ height: 3.5, borderRadius: 99, background: 'rgba(148,163,184,0.15)', marginTop: 2, overflow: 'hidden' }}>
                          <div style={{ width: `${val as number}%`, height: '100%', background: col as string, borderRadius: 99 }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* 人类最终裁决区（推荐帕累托共识方案 C，同时允许人类覆盖选择） */}
      {roundShown >= 3 && (
        <>
          <div className="eyebrow">管理者最终裁决　/　默认推荐三方共识</div>
          <div
            style={{
              margin: '8px 0 10px',
              padding: 12,
              borderRadius: 11,
              background: decidedPlan === 'plan_c' ? 'rgba(89,223,211,0.18)' : '#112539',
              border: `1px solid ${decidedPlan === 'plan_c' ? 'var(--primary)' : 'rgba(89,223,211,0.55)'}`,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <b style={{ color: 'var(--primary)', fontSize: 13 }}>✦ 共识方案 C · 高峰区间短驳（长生桥—广阳政府 · 8.2km）</b>
              <span className="num" style={{ fontSize: 18, fontWeight: 700, color: '#f4f9ff' }}>¥ 138</span>
            </div>
            <div style={{ fontSize: 11.5, color: '#c9daea', margin: '4px 0 10px' }}>
              派机动司机周顺驾 B-02 跑核心 6 站 · 少空驶 10.3 车公里省 ¥102 · 安全 96 · 7 分钟清客
            </div>
            <button
              className="solid"
              disabled={!!decidedPlan}
              onClick={() => onDecide('plan_c')}
              style={{ width: '100%' }}
            >
              {decidedPlan === 'plan_c' ? '✓ 已裁决执行共识方案 C' : decidedPlan ? '未选用' : '✦ 批准执行三方共识方案 C'}
            </button>
          </div>

          <div className="plans" style={{ marginTop: 6 }}>
            {(['plan_a', 'plan_b'] as const).map((id, i) => (
              <article key={id} className={decidedPlan === id ? 'chosen' : ''}>
                <b>{i ? 'B · 极速疏运' : 'A · 极致控本'}</b>
                <h2 style={{ fontSize: 20 }}>¥ {i ? 240 : 95}</h2>
                <div style={{ fontSize: 11 }}>{i ? 'L4 全托管 · 6分清客' : '区间抽调 · 16分清客'}</div>
                <button disabled={!!decidedPlan} onClick={() => onDecide(id)}>
                  {decidedPlan === id ? '已执行' : decidedPlan ? '未选用' : i ? '改选方案 B' : '改选方案 A'}
                </button>
              </article>
            ))}
          </div>
        </>
      )}

      {cfData && <Comparison data={cfData} />}
    </div>
  );
};
