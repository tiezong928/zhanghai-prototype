import React, { useEffect, useRef, useState } from 'react';
import type { BotMessage } from '../types/zhanghai';

interface Props {
  roomName: string;
  roomSub: string;
  allowDriverPersona?: boolean;
  quickChips: string[];
  messages: BotMessage[];
  onSend: (persona: 'mgr' | 'driver', text: string) => void;
  onApproval: (msgId: string, decision: 'approved' | 'rejected') => void;
}

export const VirtualGroupChat: React.FC<Props> = ({
  roomName,
  roomSub,
  allowDriverPersona = true,
  quickChips,
  messages,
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
        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
          {chips.map((c) => (
            <button
              key={c}
              onClick={() => onSend(persona, c)}
              style={{ padding: '3px 8px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg)', fontSize: 11 }}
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
