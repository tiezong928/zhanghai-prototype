import React, { useState } from 'react';
import type { CounterfactualResult as Result } from '../types/zhanghai';
import type { ProactiveTask, SelfReflection } from './agenticEngine';
import type { AiDecision } from './aiEngine';

export function Comparison({ data: d }: { data: Result }) {
  const valid = d.aiArrivals > 0 && d.rawArrivals > 0;
  const delta = +(d.aiOnTimePct - d.rawOnTimePct).toFixed(1);
  return (
    <section className="compare">
      <div className="eyebrow">未来 {d.horizonMin} 分钟 · 仿真快照</div>
      <h3>{valid ? (delta === 0 ? '重点站准点率持平' : '准点率' + (delta > 0 ? '提高 ' : '降低 ') + Math.abs(delta) + ' 个百分点') : '重点站到站样本不足'}</h3>
      <div className="legend">
        <span>无干预</span>
        <span>AI 干预</span>
      </div>
      {(
        [
          ['重点站准点率', d.rawOnTimePct, d.aiOnTimePct, '%', 100],
          ['车距均衡', d.rawBalance, d.aiBalance, ' 分', 100],
          ['站台峰值积压', d.rawMaxWait, d.aiMaxWait, ' 人', Math.max(1, d.aiMaxWait, d.rawMaxWait)],
        ] as const
      ).map(([label, a, b, unit, max], i) =>
        i === 0 && !valid ? null : (
          <div className="metric" key={label}>
            <div>
              {label}
              <span>
                {a}
                {unit}　<strong>{b}{unit}</strong>
              </span>
            </div>
            <i style={{ width: (a / max) * 100 + '%' }} />
            <i style={{ width: (b / max) * 100 + '%' }} />
          </div>
        ),
      )}
      <small>重点站到站样本　{d.rawArrivals} / {d.aiArrivals} 次 · 积压按人数越少越好</small>
    </section>
  );
}

type Props = {
  items: AiDecision[];
  proactiveTasks?: ProactiveTask[];
  autoProactiveLog?: Array<{ id: string; title: string; detail: string; receipt?: string }>;
  reflections?: SelfReflection[];
  appliedReflections?: string[];
  gps: boolean;
  clock: string;
  count: number;
  balance: number;
  scene: string;
  level: string;
  simulate: () => Result;
  adopt: (id: string) => void;
  skip: (id: string) => void;
  focus: (i: number) => void;
  onApproveProactive?: (task: ProactiveTask) => void;
  onDismissProactive?: (id: string) => void;
  onUndoAutoProactive?: (id: string) => void;
  onApplyReflection?: (ref: SelfReflection) => void;
};

export function DecisionStudio({
  items,
  proactiveTasks = [],
  autoProactiveLog = [],
  reflections = [],
  appliedReflections = [],
  gps,
  clock,
  count,
  balance,
  scene,
  level,
  simulate,
  adopt,
  skip,
  focus,
  onApproveProactive,
  onDismissProactive,
  onUndoAutoProactive,
  onApplyReflection,
}: Props) {
  const [selected, setSelected] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const priority = scene === 'blocked' ? 'incident' : scene === 'surge' ? 'surge' : '';
  const d =
    items.find((x) => x.id === selected) ??
    items.find((x) => x.kind === priority) ??
    items.find((x) => x.status === 'pending') ??
    items[0];
  const steps = gps
    ? [
        '2023 年 4 月 3 日早高峰，定位采样间隔 10 秒。',
        '拖动时间轴，对照走廊中各车的位置和间隔。',
        '点击车辆，查看实测轨迹对应的路段。',
        '历史回放仅供复盘。',
      ]
    : d
      ? d.chain.map((x) => x.text)
      : [
          '正在跟踪 ' + count + ' 辆车，监测车距与站台候车人数。',
          '当前车距均衡度 ' + balance + ' 分，持续检查串车风险。',
          '等待新的调度事件，可先推演未来 20 分钟。',
          '按 ' + level + ' 权限处理后续建议。',
        ];

  const topProactive = !gps ? proactiveTasks[0] : undefined;
  const topAutoDone = !gps && !topProactive ? autoProactiveLog[0] : undefined;
  const topReflection = !gps ? reflections[0] : undefined;
  const reflectionApplied = topReflection ? appliedReflections.includes(topReflection.id) : false;

  return (
    <div className="studio">
      {/* S1: L4 / L3 零干预自主闭环事后回执（无需人工点击批准，仅提供撤回权） */}
      {topAutoDone && (
        <section
          style={{
            marginBottom: 14,
            padding: '10px 12px',
            borderRadius: 11,
            background: 'rgba(89,223,211,0.08)',
            border: '1px solid rgba(89,223,211,0.3)',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <div className="eyebrow" style={{ color: '#66e6af' }}>
            <em /> {level} 自主闭环 · 零人工干预
            <button onClick={() => onUndoAutoProactive?.(topAutoDone.id)} style={{ fontSize: 10.5 }}>
              ↺ 撤回
            </button>
          </div>
          <div style={{ fontWeight: 650, fontSize: 12.5, color: '#eef5ff' }}>✓ 已自动下发调度令：{topAutoDone.title}</div>
          <div style={{ fontSize: 11, color: '#9aadbf' }}>{topAutoDone.detail}</div>
          {topAutoDone.receipt && (
            <div style={{ fontSize: 10.5, color: '#66e6af', marginTop: 2 }}>
              📡 {topAutoDone.receipt}
            </div>
          )}
        </section>
      )}

      {/* S1: 仅当超出当前自治权限（如 L2 人工审批，或 L3 涉及额外成本）时才呈报人工批准 */}
      {topProactive && (
        <section
          style={{
            marginBottom: 16,
            padding: '12px 13px',
            borderRadius: 12,
            background: 'linear-gradient(135deg, rgba(89,223,211,0.14), rgba(11,26,42,0.94))',
            border: '1px solid rgba(89,223,211,0.45)',
          }}
        >
          <div className="eyebrow" style={{ marginBottom: 4 }}>
            <em /> ELENA 主动发起任务　·　提前 {topProactive.leadMin} 分钟预警
          </div>
          <div style={{ fontWeight: 700, fontSize: 13.5, color: '#f4f9ff', marginBottom: 4 }}>{topProactive.title}</div>
          <div style={{ fontSize: 11.5, color: '#a5b9cd', marginBottom: 4 }}>{topProactive.evidence}</div>
          <div style={{ fontSize: 11.5, color: '#d8eef5', marginBottom: 10 }}>{topProactive.draftPlan}</div>
          <div className="actions">
            <button
              className="solid"
              onClick={() => {
                if (topProactive.busIdx !== undefined) focus(topProactive.busIdx);
                onApproveProactive?.(topProactive);
              }}
            >
              ✓ {topProactive.actionLabel}
            </button>
            <button onClick={() => onDismissProactive?.(topProactive.id)}>暂缓处理</button>
          </div>
        </section>
      )}

      {/* 核心推理时间线 */}
      <div className="eyebrow">
        <em /> ELENA　/　{gps ? '历史回放' : '人机混编调度'} <time>{clock}</time>
      </div>
      <h2>{gps ? '从轨迹回看早高峰' : d?.title ?? '监测全线运行状态'}</h2>
      {!gps && (
        <div style={{ fontSize: 10.5, color: '#7f97b0', marginBottom: 6 }}>
          数据可信度：GPS 实时 10s · CAN 遥测 · 视频客流 86% · IC 卡刷卡(滞后 15m)
        </div>
      )}
      {!gps && d && (
        <div className="meta">
          <button onClick={() => focus(d.busIdx)}>{d.vehicleId} ↗</button> {d.time}　置信度 {Math.round(d.confidence * 100)}%{' '}
          <strong>{{ auto: '自动执行', pending: '待确认', adopted: '已采纳', expired: '已过期', dismissed: '已忽略' }[d.status]}</strong>
        </div>
      )}
      <div className="chain" key={gps ? 'gps' : d?.id ?? 'idle'}>
        {steps.map((s, i) => (
          <article key={i} style={{ animationDelay: i * 110 + 'ms' }}>
            <b>{(gps ? ['数据来源', '时间对照', '车辆定位', '使用范围'] : ['感知', '影响预测', '调度建议', 'Themis 校验'])[i]}</b>
            <div>{s}</div>
          </article>
        ))}
      </div>
      {!gps && d?.status === 'pending' && (
        <div className="actions">
          <button
            className="solid"
            onClick={() => {
              setSelected(d.id);
              adopt(d.id);
            }}
          >
            采纳建议
          </button>
          <button
            onClick={() => {
              setSelected(d.id);
              skip(d.id);
            }}
          >
            忽略
          </button>
        </div>
      )}
      {!gps && (
        <>
          <button className="predict" onClick={() => setResult(simulate())}>
            {result ? '重新推演' : '对比 AI 干预与无干预'}　→　20 分钟
          </button>
          {result && <Comparison data={result} />}
        </>
      )}

      {/* S3: AI 自我反思（主动承认预测偏差、剖析失败根因并提交可落地的物理模型参数修正） */}
      {topReflection && (
        <section
          style={{
            marginBottom: 18,
            padding: '12px 13px',
            borderRadius: 12,
            background: 'linear-gradient(135deg, rgba(168,85,247,0.12), rgba(9,20,34,0.96))',
            border: `1px solid ${reflectionApplied ? 'rgba(102,230,175,0.45)' : 'rgba(192,132,252,0.42)'}`,
          }}
        >
          <div className="eyebrow" style={{ color: reflectionApplied ? '#66e6af' : '#d8b4fe', marginBottom: 4 }}>
            <em /> AI 自我反思　/　{topReflection.isLiveSample ? '实测误差复盘' : '校准误差复盘'}
            <span className="num" style={{ marginLeft: 'auto', fontSize: 10.5, color: '#fcd34d' }}>
              {topReflection.errorDeltaText}
            </span>
          </div>
          <div style={{ fontWeight: 700, fontSize: 12.5, color: '#f4f9ff', marginBottom: 5 }}>{topReflection.stopOrSeg}</div>
          <div className="num" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 11, marginBottom: 7 }}>
            <div style={{ padding: '5px 7px', borderRadius: 7, background: '#07101c', color: '#9aadbf' }}>
              预测：{topReflection.predictedText}
            </div>
            <div style={{ padding: '5px 7px', borderRadius: 7, background: '#07101c', color: '#fcd34d' }}>
              实际：{topReflection.actualText}
            </div>
          </div>
          <div style={{ fontSize: 11.5, color: '#c9daea', marginBottom: 6 }}>
            <b style={{ color: '#d8b4fe' }}>失败归因：</b>
            {topReflection.failureCause}
          </div>
          <div style={{ fontSize: 11.5, color: '#8fd6e7', marginBottom: 9 }}>
            <b>修正提案：</b>
            {topReflection.correctionLabel}
          </div>
          <button
            className={reflectionApplied ? '' : 'solid'}
            disabled={reflectionApplied}
            onClick={() => onApplyReflection?.(topReflection)}
            style={{ width: '100%' }}
          >
            {reflectionApplied ? '✓ 已批准修正并写入 Mneme 物理引擎' : '✦ 批准反思修正模型（写入 Mneme）'}
          </button>
        </section>
      )}

      {!gps && items.length > 0 && (
        <>
          <div className="eyebrow">本幕决策记录　{items.length}</div>
          {items.map((x) => (
            <button
              className="record"
              key={x.id}
              aria-pressed={x.id === d?.id}
              onClick={() => {
                setSelected(x.id);
                focus(x.busIdx);
              }}
            >
              <time>{x.time}</time>
              {x.title}
            </button>
          ))}
        </>
      )}
    </div>
  );
}
