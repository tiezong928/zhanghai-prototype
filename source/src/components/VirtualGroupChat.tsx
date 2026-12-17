import React, { useEffect, useRef, useState } from 'react';
import type { BotMessage } from '../types/zhanghai';

interface Props {
  roomName: string;
  roomSub: string;
  allowDriverPersona?: boolean;
  quickChips: string[];
  messages: BotMessage[];
  thinkingText?: string | null;
  onSend: (persona: 'mgr' | 'driver', text: string) => void;
  onApproval: (msgId: string, decision: 'approved' | 'rejected') => void;
}

export const VirtualGroupChat: React.FC<Props> = ({
  roomName,
  roomSub,
  allowDriverPersona = true,
  quickChips,
  messages,
  thinkingText,
  onSend,
  onApproval,
}) => {
  const [persona, setPersona] = useState<'mgr' | 'driver'>('mgr');
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!allowDriverPersona && persona === 'driver') setPersona('mgr');
  }, [allowDriverPersona, persona]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, roomName]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSend(persona, text.trim());
    setText('');
  };

  const chips =
    persona === 'driver' && allowDriverPersona
      ? ['调度，我家里有急事，明天上午请半天假', '右前轮胎压报警了，麻烦机务看下', '前方站台排队人太多，车已经满载了']
      : quickChips;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ height: 48, flexShrink: 0, padding: '0 14px', borderBottom: '1px solid var(--border)', background: 'var(--card)', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <div style={{ fontWeight: 600 }}>{roomName}</div>
        <div style={{ fontSize: 11, color: 'var(--muted)' }}>{roomSub}</div>
      </div>

      <div ref={listRef} style={{ flex: 1, overflow: 'auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {messages.map((m) => {
          const isMe = (persona === 'mgr' && m.fromId === 'mgr') || (persona === 'driver' && m.fromId === 'd1');
          return (
            <div key={m.id} style={{ display: 'flex', justifyContent: isMe ? 'flex-end' : 'flex-start', gap: 8 }}>
              {!isMe && (
                <div style={{ width: 28, height: 28, borderRadius: 8, background: m.fromCol, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 11, flexShrink: 0 }}>
                  {m.fromAv}
                </div>
              )}
              <div style={{ maxWidth: '84%' }}>
                {!isMe && (
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 3 }}>
                    <b style={{ color: m.isBot ? m.fromCol : 'var(--fg)' }}>{m.fromName}</b> · {m.time}
                  </div>
                )}
                <div
                  style={{
                    padding: '8px 12px',
                    borderRadius: 12,
                    background: isMe ? 'var(--primary)' : 'var(--card)',
                    color: isMe ? '#04101c' : 'var(--fg)',
                    border: isMe ? 'none' : '1px solid var(--border)',
                    lineHeight: 1.55,
                    whiteSpace: 'pre-line',
                  }}
                >
                  <div>{m.text}</div>

                  {m.widget && m.widget.kind === 'whatif' && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: '9px 10px',
                        borderRadius: 10,
                        background: 'linear-gradient(135deg, rgba(15,23,42,0.95), rgba(30,27,75,0.65))',
                        border: '1px solid rgba(167,139,250,0.38)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 7,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: '#ddd6fe' }}>✦ {m.widget.title}</span>
                        <span style={{ fontSize: 10, color: 'var(--muted)' }}>{m.widget.subtitle}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--muted)' }}>
                        <span style={{ color: '#38bdf8' }}>● {m.widget.leftLabel}</span>
                        <span style={{ color: '#94a3b8' }}>● {m.widget.rightLabel}</span>
                      </div>
                      {m.widget.rows.map((r) => (
                        <div key={r.label} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5 }}>
                            <span style={{ color: '#cbd5e1' }}>{r.label}</span>
                            <span className="num">
                              <b style={{ color: '#38bdf8' }}>{r.leftVal}</b>
                              <span style={{ color: 'var(--muted)', margin: '0 4px' }}>vs</span>
                              <span style={{ color: '#94a3b8' }}>{r.rightVal}</span>
                              <span style={{ marginLeft: 5, fontSize: 10, color: '#4ade80', fontWeight: 700 }}>{r.delta}</span>
                            </span>
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                            <div style={{ height: 5, borderRadius: 99, background: 'rgba(148,163,184,0.14)', overflow: 'hidden' }}>
                              <div style={{ width: `${Math.max(8, Math.min(100, r.leftPct))}%`, height: '100%', background: 'linear-gradient(90deg, #38bdf8, #818cf8)', borderRadius: 99 }} />
                            </div>
                            <div style={{ height: 5, borderRadius: 99, background: 'rgba(148,163,184,0.14)', overflow: 'hidden' }}>
                              <div style={{ width: `${Math.max(8, Math.min(100, r.rightPct))}%`, height: '100%', background: '#64748b', borderRadius: 99 }} />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {m.widget && m.widget.kind === 'attribution' && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: '8px 10px',
                        borderRadius: 10,
                        background: 'var(--bg)',
                        border: '1px solid rgba(56,189,248,0.32)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 5,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
                        <b style={{ color: '#e2e8f0' }}>{m.widget.vehicleId} · {m.widget.driverName}</b>
                        <span style={{ fontSize: 10, color: 'var(--muted)' }}>{m.widget.segmentLabel}</span>
                      </div>
                      {m.widget.bars.map((b) => (
                        <div key={b.label} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--muted)' }}>
                            <span>{b.label}</span>
                            <span className="num" style={{ color: b.color, fontWeight: 700 }}>{b.pct}%</span>
                          </div>
                          <div style={{ height: 4, borderRadius: 99, background: 'rgba(148,163,184,0.15)', overflow: 'hidden' }}>
                            <div style={{ width: `${Math.max(6, Math.min(100, b.pct))}%`, height: '100%', background: b.color, borderRadius: 99 }} />
                          </div>
                        </div>
                      ))}
                      <div style={{ fontSize: 10.5, color: '#4ade80', marginTop: 2 }}>推荐杠杆：{m.widget.lever}</div>
                    </div>
                  )}

                  {m.approval && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: '8px 10px',
                        borderRadius: 9,
                        background: 'var(--bg)',
                        border: `1px solid ${
                          m.approval.status === 'approved'
                            ? 'var(--success)'
                            : m.approval.status === 'rejected'
                              ? 'var(--border)'
                              : 'var(--warning)'
                        }`,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5, fontWeight: 600 }}>
                        <span>⚖ {m.approval.title}</span>
                        <span
                          style={{
                            fontSize: 10,
                            padding: '1px 6px',
                            borderRadius: 99,
                            background:
                              m.approval.status === 'approved'
                                ? 'rgba(34,197,94,0.16)'
                                : m.approval.status === 'rejected'
                                  ? 'rgba(148,163,184,0.16)'
                                  : 'rgba(245,158,11,0.18)',
                            color:
                              m.approval.status === 'approved'
                                ? 'var(--success)'
                                : m.approval.status === 'rejected'
                                  ? 'var(--muted)'
                                  : 'var(--warning)',
                          }}
                        >
                          {m.approval.status === 'approved' ? '✓ 已批准执行' : m.approval.status === 'rejected' ? '已驳回' : '待 Themis 人工确认'}
                        </span>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{m.approval.summary}</div>
                      {m.approval.status === 'pending' && (
                        <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                          <button
                            onClick={() => onApproval(m.id, 'approved')}
                            style={{ background: 'var(--primary)', color: '#04101c', border: 'none', borderRadius: 6, padding: '4px 10px', fontSize: 11, fontWeight: 700 }}
                          >
                            ✓ 批准执行
                          </button>
                          <button
                            onClick={() => onApproval(m.id, 'rejected')}
                            style={{ background: 'transparent', color: 'var(--muted)', border: '1px solid var(--border)', borderRadius: 6, padding: '4px 10px', fontSize: 11 }}
                          >
                            驳回
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {m.actions && m.actions.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 8 }}>
                      {m.actions.map((act) => {
                        const col =
                          act.tone === 'warn'
                            ? '#f59e0b'
                            : act.tone === 'success'
                              ? '#22c55e'
                              : '#a78bfa';
                        const bg =
                          act.tone === 'warn'
                            ? 'rgba(245,158,11,0.14)'
                            : act.tone === 'success'
                              ? 'rgba(34,197,94,0.14)'
                              : 'rgba(139,92,246,0.16)';
                        return (
                          <button
                            key={act.label}
                            onClick={() => onSend('mgr', act.prompt)}
                            style={{
                              padding: '3px 8px',
                              borderRadius: 7,
                              border: `1px solid ${col}66`,
                              background: bg,
                              color: '#f1f5f9',
                              fontSize: 11,
                              fontWeight: 600,
                            }}
                          >
                            {act.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {(m.mneme || m.themis) && (
                    <details style={{ marginTop: 6, padding: '5px 8px', borderRadius: 8, background: 'var(--bg)', fontSize: 11 }}>
                      <summary style={{ cursor: 'pointer', color: 'var(--primary)' }}>✦ AI 推理与三层协同校验</summary>
                      <div style={{ marginTop: 4, color: 'var(--muted)', display: 'flex', flexDirection: 'column', gap: 2 }}>
                        {m.mneme && (
                          <div>
                            <b style={{ color: 'var(--mneme)' }}>◆ Mneme：</b>
                            {m.mneme}
                          </div>
                        )}
                        {m.themis && (
                          <div>
                            <b style={{ color: 'var(--warning)' }}>● Themis：</b>
                            {m.themis}
                          </div>
                        )}
                      </div>
                    </details>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        {thinkingText && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px', borderRadius: 10, background: 'rgba(167,139,250,0.1)', border: '1px dashed rgba(167,139,250,0.45)', fontSize: 11.5, color: '#ddd6fe' }}>
            <span className="ai-orb" style={{ width: 16, height: 16, borderRadius: 99, display: 'inline-block', flexShrink: 0 }} />
            <span>{thinkingText}</span>
          </div>
        )}
      </div>

      <div style={{ padding: 10, borderTop: '1px solid var(--border)', background: 'var(--card)', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {allowDriverPersona && (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 11 }}>
            <span style={{ color: 'var(--muted)' }}>发言身份：</span>
            <button
              onClick={() => setPersona('mgr')}
              style={{
                padding: '2px 8px',
                borderRadius: 6,
                border: `1px solid ${persona === 'mgr' ? 'var(--primary)' : 'var(--border)'}`,
                background: persona === 'mgr' ? 'var(--primary)' : 'var(--bg)',
                color: persona === 'mgr' ? '#04101c' : 'var(--fg)',
              }}
            >
              👔 管理者
            </button>
            <button
              onClick={() => setPersona('driver')}
              style={{
                padding: '2px 8px',
                borderRadius: 6,
                border: `1px solid ${persona === 'driver' ? 'var(--primary)' : 'var(--border)'}`,
                background: persona === 'driver' ? 'var(--primary)' : 'var(--bg)',
                color: persona === 'driver' ? '#04101c' : 'var(--fg)',
              }}
            >
              🚌 模拟张建国师傅
            </button>
          </div>
        )}
        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
          {persona === 'mgr' && (
            <span style={{ fontSize: 10, color: '#c4b5fd', fontWeight: 600 }}>✦ 建议:</span>
          )}
          {chips.map((c) => (
            <button
              key={c}
              onClick={() => onSend(persona, c)}
              style={{
                padding: '3px 8px',
                borderRadius: 6,
                border: persona === 'mgr' ? '1px solid rgba(167,139,250,0.32)' : '1px solid var(--border)',
                background: persona === 'mgr' ? 'rgba(139,92,246,0.08)' : 'var(--bg)',
                color: 'var(--fg)',
                fontSize: 11,
              }}
            >
              {c}
            </button>
          ))}
        </div>
        <form onSubmit={submit} style={{ display: 'flex', gap: 6, padding: '4px 8px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg)' }}>
          <span style={{ color: 'var(--primary)', alignSelf: 'center' }}>✦</span>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={allowDriverPersona ? '向调度 Bot 发消息（或切换驾驶员模拟请假/报修）…' : `向 ${roomName} 下发指令或查询…`}
            style={{ flex: 1, background: 'transparent', border: 'none', color: 'var(--fg)', outline: 'none', fontSize: 13 }}
          />
          <button type="submit" style={{ background: 'var(--primary)', color: '#04101c', border: 'none', borderRadius: 7, padding: '5px 12px', fontWeight: 600, fontSize: 12 }}>
            发送
          </button>
        </form>
      </div>
    </div>
  );
};
