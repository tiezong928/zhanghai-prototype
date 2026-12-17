import React, { useEffect, useRef, useState } from 'react';

interface Props {
  onClose: () => void;
  onExecute: (prompt: string) => void;
}

const SUGGESTIONS = [
  { text: '如果现在突然下暴雨，未来 20 分钟有 AI 护航会怎样？', tag: 'What-If 沙盘' },
  { text: '处理偏离车速的师傅，然后切到时空图看看', tag: '复合指令' },
  { text: '切到 L4 全自动托管并开启暴雨', tag: '分级自治' },
  { text: '开启实测GPS回放并切到 4倍速', tag: '实测复盘' },
  { text: '一键全部采纳并生成交接班复盘报告', tag: '一键闭环' },
];

export const CommandPaletteModal: React.FC<Props> = ({ onClose, onExecute }) => {
  const [val, setVal] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = (prompt: string) => {
    const q = prompt.trim();
    if (!q) return;
    onExecute(q);
    onClose();
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(4, 8, 18, 0.72)',
        backdropFilter: 'blur(5px)',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'flex-start',
        paddingTop: '13vh',
        zIndex: 60,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(580px, 92vw)',
          background: 'var(--card)',
          border: '1px solid rgba(167,139,250,0.55)',
          borderRadius: 14,
          boxShadow: '0 24px 70px rgba(0,0,0,0.65), 0 0 36px rgba(56,189,248,0.16)',
          overflow: 'hidden',
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(val);
          }}
          style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderBottom: '1px solid var(--border)' }}
        >
          <div className="ai-orb" style={{ width: 24, height: 24, borderRadius: 7, display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 12, color: '#04101c', flexShrink: 0 }}>
            ✦
          </div>
          <input
            ref={inputRef}
            value={val}
            onChange={(e) => setVal(e.target.value)}
            placeholder="用一句话指挥 Elena（支持复合多指令，例如：纠偏车速并切到时空图）…"
            style={{ flex: 1, background: 'transparent', border: 'none', outline: 'none', color: 'var(--fg)', fontSize: 14 }}
          />
          <button
            type="submit"
            style={{ background: 'var(--primary)', color: '#04101c', border: 'none', borderRadius: 7, padding: '5px 12px', fontWeight: 700, fontSize: 12 }}
          >
            执行 ↵
          </button>
        </form>

        <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: 10.5, color: 'var(--muted)', padding: '2px 6px 4px' }}>
            推荐自然语言复合指令（替代传统逐层找菜单操作）
          </div>
          {SUGGESTIONS.map((s) => (
            <button
              key={s.text}
              onClick={() => submit(s.text)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 10px',
                borderRadius: 8,
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                textAlign: 'left',
                fontSize: 12,
              }}
            >
              <span>✦ {s.text}</span>
              <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 99, background: 'rgba(167,139,250,0.16)', color: '#c4b5fd' }}>
                {s.tag}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
