import React from 'react';
import type { ThemisAuditEntry, ThemisPolicy } from '../types/zhanghai';

interface Props {
  policies: ThemisPolicy[];
  audits: ThemisAuditEntry[];
  mnemeVersion: 'v2.0' | 'v2.1';
  onTogglePolicy: (id: string) => void;
  onRollback: (entryId: string, key: 'mneme_v21' | 'storm_plan') => void;
}

export const ThemisPanel: React.FC<Props> = ({ policies, audits, mnemeVersion, onTogglePolicy, onRollback }) => {
  const activeCount = policies.filter((p) => p.enabled).length;

  return (
    <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 12, overflow: 'auto', height: '100%' }}>
      {/* 顶部概览 */}
      <div style={{ padding: 10, borderRadius: 10, background: 'var(--bg)', border: '1px solid rgba(245,158,11,0.35)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <div style={{ fontWeight: 600 }}>
              <span style={{ color: 'var(--warning)' }}>⚖</span> Themis 执衡 · 受控准入与安全护栏
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
              AI 建议与参数演进均经策略集校验，关键变更支持一键回滚
            </div>
          </div>
          <span
            className="num"
            style={{
              padding: '3px 8px',
              borderRadius: 99,
              fontSize: 10.5,
              fontWeight: 700,
              background: mnemeVersion === 'v2.1' ? 'rgba(167,139,250,0.2)' : 'rgba(56,189,248,0.16)',
              color: mnemeVersion === 'v2.1' ? '#ddd6fe' : 'var(--primary)',
              flexShrink: 0,
            }}
          >
            站段库 {mnemeVersion}
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginTop: 8 }}>
          <div style={{ padding: '5px 8px', borderRadius: 7, background: 'var(--card)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: 10, color: 'var(--muted)' }}>生效策略集</div>
            <div className="num" style={{ fontSize: 14, fontWeight: 700, color: 'var(--success)' }}>
              {activeCount} / {policies.length}
            </div>
          </div>
          <div style={{ padding: '5px 8px', borderRadius: 7, background: 'var(--card)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: 10, color: 'var(--muted)' }}>安全红线</div>
            <div className="num" style={{ fontSize: 14, fontWeight: 700, color: 'var(--warning)' }}>
              零越界
            </div>
          </div>
          <div style={{ padding: '5px 8px', borderRadius: 7, background: 'var(--card)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: 10, color: 'var(--muted)' }}>审计留痕</div>
            <div className="num" style={{ fontSize: 14, fontWeight: 700, color: 'var(--primary)' }}>
              {audits.length} 条
            </div>
          </div>
        </div>
      </div>

      {/* 6 条最小策略集 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ fontWeight: 600, fontSize: 12 }}>最小策略集（6 条实时监护）</div>
        {policies.map((p) => {
          const isHard = p.level === 'hard';
          return (
            <div
              key={p.id}
              style={{
                padding: '7px 9px',
                borderRadius: 8,
                background: 'var(--bg)',
                border: `1px solid ${isHard ? 'rgba(245,158,11,0.45)' : p.enabled ? 'var(--border)' : 'rgba(148,163,184,0.2)'}`,
                opacity: p.enabled ? 1 : 0.6,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <b style={{ fontSize: 11.5 }}>{p.name}</b>
                  <span
                    style={{
                      fontSize: 9.5,
                      padding: '0 5px',
                      borderRadius: 4,
                      background: isHard ? 'rgba(239,68,68,0.18)' : 'rgba(56,189,248,0.14)',
                      color: isHard ? '#fca5a5' : 'var(--primary)',
                    }}
                  >
                    {isHard ? '安全红线 · 强制' : '运营护栏'}
                  </span>
                  <span className="num" style={{ fontSize: 10, color: 'var(--muted)' }}>
                    触发 {p.hitCount} 次
                  </span>
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--muted)', marginTop: 2 }}>{p.desc}</div>
              </div>
              <button
                disabled={isHard}
                onClick={() => onTogglePolicy(p.id)}
                title={isHard ? '安全红线策略不可关闭' : p.enabled ? '点击暂挂此运营护栏' : '点击启用此运营护栏'}
                style={{
                  width: 34,
                  height: 18,
                  borderRadius: 99,
                  border: 'none',
                  background: p.enabled ? (isHard ? '#f59e0b' : '#22c55e') : '#334155',
                  position: 'relative',
                  cursor: isHard ? 'not-allowed' : 'pointer',
                  flexShrink: 0,
                }}
              >
                <span
                  style={{
                    position: 'absolute',
                    top: 3,
                    left: p.enabled ? 19 : 3,
                    width: 12,
                    height: 12,
                    borderRadius: 99,
                    background: '#fff',
                    transition: 'left .18s',
                  }}
                />
              </button>
            </div>
          );
        })}
      </div>

      {/* 实时审计留痕与一键回滚 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ fontWeight: 600, fontSize: 12 }}>审计留痕与回滚队列</div>
        {audits.map((a) => {
          const vCol = a.verdict === 'pass' ? 'var(--success)' : a.verdict === 'rollback' ? 'var(--mneme)' : 'var(--warning)';
          const vTxt = a.verdict === 'pass' ? '✓ 合规放行' : a.verdict === 'rollback' ? '↺ 已回滚' : '⚠ 拦截/否决';
          return (
            <div
              key={a.id}
              style={{
                padding: '7px 9px',
                borderRadius: 8,
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, fontSize: 10.5 }}>
                <span>
                  <b style={{ color: 'var(--primary)', marginRight: 5 }}>[{a.source}]</b>
                  <span style={{ color: vCol, fontWeight: 600 }}>{vTxt}</span>
                </span>
                <span className="num" style={{ color: 'var(--muted)' }}>{a.time}</span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--fg)', lineHeight: 1.4 }}>{a.action}</div>
              {a.rollbackKey && !a.rolledBack && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 2 }}>
                  <button
                    onClick={() => onRollback(a.id, a.rollbackKey!)}
                    style={{
                      background: 'rgba(167,139,250,0.16)',
                      border: '1px solid rgba(167,139,250,0.45)',
                      color: '#ddd6fe',
                      borderRadius: 6,
                      padding: '2px 8px',
                      fontSize: 10.5,
                      fontWeight: 600,
                    }}
                  >
                    ↺ 一键回滚
                  </button>
                </div>
              )}
              {a.rolledBack && (
                <div style={{ fontSize: 10, color: 'var(--muted)', textAlign: 'right' }}>已执行回滚复位</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
