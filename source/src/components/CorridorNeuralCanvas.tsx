import React, { useEffect, useRef, useState } from 'react';
import { getRoute179Data, type RouteDirection } from '../data/route179';
import type { SegmentIncident, StopState, TwinVehicleFrame } from '../types/zhanghai';
import type { AiDecision, Headway } from './aiEngine';
import { getSegmentWaterInfo } from './twinRenderer';

interface Props {
  direction: RouteDirection;
  weather: 'clear' | 'rain' | 'storm';
  buses: TwinVehicleFrame[];
  stops: StopState[];
  headways: Headway[];
  incidents: SegmentIncident[];
  decisions: AiDecision[];
  focusIdx: number;
  selectedSegIdx: number | null;
  crisisMode?: boolean;
  autonomyLevel: 'L2' | 'L3' | 'L4';
  onSelectBus: (idx: number) => void;
  onSelectSeg: (segIdx: number | null) => void;
  onOpenPip: (mode: 'fsd' | 'driver' | 'stop' | 'timespace') => void;
  compact?: boolean;
}

/**
 * 全线活体神经网络走廊主画布：
 * - 用双折 S 形舒展全景走廊展示 179 路 18/20 段实测站段，告别 70px 细条
 * - 车距弹簧张力线（串车红压缩 / 正常青蓝 / 脱节琥珀拉伸）
 * - 站台客流热力波峰 + 低洼积水波纹 + 隧道标识
 * - 顶部悬浮 Elena 神经中枢节点，向正在被干预的车辆发射动态指令脉冲光束
 */
export const CorridorNeuralCanvas: React.FC<Props> = ({
  direction,
  weather,
  buses,
  stops,
  headways,
  incidents,
  decisions,
  focusIdx,
  selectedSegIdx,
  crisisMode = false,
  autonomyLevel,
  onSelectBus,
  onSelectSeg,
  onOpenPip,
  compact = false,
}) => {
  const cvRef = useRef<HTMLCanvasElement | null>(null);
  const [hoverTip, setHoverTip] = useState<{ x: number; y: number; text: string } | null>(null);

  // 将连续 pos ∈ [0, N] 映射到画布上的 S 形双层平滑走廊坐标（上半程左→右，右侧弧形折返，下半程右→左）
  const mapPosToXY = (pos: number, n: number, w: number, h: number) => {
    const padX = Math.max(46, w * 0.068);
    const topY = compact ? Math.max(44, h * 0.3) : Math.max(92, h * 0.36);
    const botY = compact ? Math.min(h - 32, h * 0.74) : Math.min(h - 48, h * 0.76);
    const half = n / 2;
    const turnSpan = 0.65; // 右端 U 形折返占用的虚拟段数

    if (pos <= half - turnSpan / 2) {
      const t = pos / Math.max(0.1, half - turnSpan / 2);
      const x = padX + t * (w - padX * 2);
      const y = topY + Math.sin(t * Math.PI) * -10;
      return { x, y, row: 0 as const };
    }
    if (pos >= half + turnSpan / 2) {
      const t = (pos - (half + turnSpan / 2)) / Math.max(0.1, n - (half + turnSpan / 2));
      const x = w - padX - t * (w - padX * 2);
      const y = botY + Math.sin(t * Math.PI) * 10;
      return { x, y, row: 1 as const };
    }
    // 右侧平滑半圆折返
    const u = (pos - (half - turnSpan / 2)) / turnSpan;
    const ang = -Math.PI / 2 + u * Math.PI;
    const cy = (topY + botY) / 2;
    const r = (botY - topY) / 2;
    return {
      x: w - padX + Math.cos(ang) * Math.min(34, padX * 0.52),
      y: cy + Math.sin(ang) * r,
      row: 0 as const,
    };
  };

  useEffect(() => {
    let raf = 0;
    const render = (now: number) => {
      const cv = cvRef.current;
      if (!cv) return;
      const dpr = window.devicePixelRatio || 1;
      const rect = cv.getBoundingClientRect();
      const w = Math.max(300, Math.round(rect.width));
      const h = Math.max(compact ? 140 : 220, Math.round(rect.height));
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      const ctx = cv.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      const t = now * 0.001;
      const { segments } = getRoute179Data(direction);
      const n = segments.length;

      // 1. 深空神经网络背景 + 微妙呼吸光晕
      const bg = ctx.createRadialGradient(w * 0.5, 24, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
      if (crisisMode) {
        bg.addColorStop(0, '#301d2c');
        bg.addColorStop(0.45, '#0b1020');
        bg.addColorStop(1, '#060913');
      } else {
        bg.addColorStop(0, '#132c40');
        bg.addColorStop(0.45, '#091122');
        bg.addColorStop(1, '#050a14');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // 极淡空间网格线
      ctx.strokeStyle = 'rgba(148,163,184,0.045)';
      ctx.lineWidth = 1;
      for (let gx = 40; gx < w; gx += 48) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = 36; gy < h; gy += 48) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      // 2. 顶部中央：Elena 神经中枢呼吸节点（三屏紧凑模式下由上方神经投影担当，此处隐藏防遮挡）
      const hubX = w * 0.5;
      const hubY = compact ? 14 : 34;
      const pulse = 0.5 + 0.5 * Math.sin(t * (crisisMode ? 4.2 : 2.1));
      if (!compact) {
        const hubCol = crisisMode ? '#f87171' : '#a78bfa';
        const hubGlow = ctx.createRadialGradient(hubX, hubY, 4, hubX, hubY, 34 + pulse * 14);
        hubGlow.addColorStop(0, crisisMode ? 'rgba(239,68,68,0.42)' : 'rgba(167,139,250,0.38)');
        hubGlow.addColorStop(1, 'rgba(167,139,250,0)');
        ctx.fillStyle = hubGlow;
        ctx.beginPath();
        ctx.arc(hubX, hubY, 46, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(11,17,32,0.88)';
        ctx.strokeStyle = crisisMode ? 'rgba(248,113,113,0.7)' : 'rgba(167,139,250,0.6)';
        ctx.lineWidth = 1.2;
        const pillW = crisisMode ? 248 : 226;
        ctx.beginPath();
        ctx.roundRect(hubX - pillW / 2, hubY - 14, pillW, 28, 14);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = hubCol;
        ctx.beginPath();
        ctx.arc(hubX - pillW / 2 + 15, hubY, 4.5 + pulse * 1.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#f1f5f9';
        ctx.font = '600 11.5px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          crisisMode ? '✦ Elena 危机联合作战中枢 · 多 Agent 协同' : `✦ Elena ${autonomyLevel} 静默自治中枢 · 全线受控`,
          hubX + 7,
          hubY,
        );
      }

      // 3. 绘制 18/20 段全景活体走廊（逐段着色：分级耗时 / 暴雨积水波纹 / 隧道）
      for (let i = 0; i < n; i++) {
        const seg = segments[i];
        const wi = getSegmentWaterInfo(seg, weather);
        const isSel = selectedSegIdx === i;
        const p0 = mapPosToXY(i, n, w, h);
        const pMid = mapPosToXY(i + 0.5, n, w, h);
        const p1 = mapPosToXY(i + 1, n, w, h);

        let strokeCol = seg.grade === 3 ? '#f59e0b' : seg.grade === 2 ? '#38bdf8' : '#22c55e';
        if (weather !== 'clear' && !seg.tunnel && wi.depthCm >= 15) strokeCol = '#ef4444';
        else if (weather !== 'clear' && !seg.tunnel && wi.depthCm >= 8) strokeCol = '#f59e0b';
        else if (seg.tunnel) strokeCol = '#818cf8';

        // 底层发光晕
        ctx.save();
        ctx.strokeStyle = isSel ? 'rgba(56,189,248,0.55)' : `${strokeCol}33`;
        ctx.lineWidth = isSel ? 16 : 11;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.quadraticCurveTo(pMid.x, pMid.y, p1.x, p1.y);
        ctx.stroke();

        // 主路段轨道
        ctx.strokeStyle = isSel ? '#38bdf8' : strokeCol;
        ctx.lineWidth = isSel ? 5.5 : 4;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.quadraticCurveTo(pMid.x, pMid.y, p1.x, p1.y);
        ctx.stroke();
        ctx.restore();

        // 低洼深积水动态波纹
        if (weather !== 'clear' && !seg.tunnel && wi.depthCm >= 12) {
          const rWave = 6 + ((t * 14 + i * 5) % 14);
          const alpha = Math.max(0, 1 - rWave / 20);
          ctx.strokeStyle = wi.depthCm >= 16 ? `rgba(248,113,113,${alpha * 0.75})` : `rgba(56,189,248,${alpha * 0.7})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(pMid.x, pMid.y, rWave, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // 4. 站台节点 + 客流热力脉冲柱（重点站高亮标注）
      stops.forEach((st, idx) => {
        const pt = mapPosToXY(idx, n, w, h);
        const pax = Math.round(st.waitingPax);
        const isHot = pax >= 14;
        if (isHot) {
          const glowR = 8 + Math.min(18, pax * 0.45) + pulse * 3;
          const g = ctx.createRadialGradient(pt.x, pt.y, 2, pt.x, pt.y, glowR);
          g.addColorStop(0, pax >= 22 ? 'rgba(244,114,182,0.55)' : 'rgba(245,158,11,0.45)');
          g.addColorStop(1, 'rgba(245,158,11,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, glowR, 0, Math.PI * 2);
          ctx.fill();
        }

        // 站台点
        ctx.fillStyle = st.isKey ? '#fde047' : isHot ? '#fb923c' : '#94a3b8';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, st.isKey ? 4.8 : 3, 0, Math.PI * 2);
        ctx.fill();

        // 重点站 / 首末站 / 热力站文字标签
        const showLabel = st.isKey || idx === 0 || idx === stops.length - 1 || pax >= 20;
        if (showLabel) {
          const labelY = pt.row === 0 ? pt.y + 18 : pt.y + 18;
          ctx.font = st.isKey ? '600 10.5px -apple-system, sans-serif' : '500 9.5px -apple-system, sans-serif';
          ctx.fillStyle = st.isKey ? '#fef08a' : '#cbd5e1';
          ctx.textAlign = 'center';
          const shortName = st.name.length > 5 ? st.name.slice(0, 5) : st.name;
          ctx.fillText(st.isKey ? `★${shortName}` : shortName, pt.x, labelY);
          if (pax >= 10) {
            ctx.fillStyle = pax >= 22 ? '#f472b6' : '#fcd34d';
            ctx.font = '600 9.5px ui-monospace, monospace';
            ctx.fillText(`${pax}人`, pt.x, labelY + 12);
          }
        }
      });

      // 5. 突发事件空间标记（违停 / 事故 / 大客流）
      incidents.forEach((inc) => {
        const pt = mapPosToXY(inc.segIdx + inc.atRatio, n, w, h);
        const col = inc.type === 'accident' ? '#ef4444' : inc.type === 'pax_surge' ? '#c084fc' : '#f59e0b';
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 10 + pulse * 5, 0, Math.PI * 2);
        ctx.stroke();

        const incTxt = inc.label.slice(0, 7);
        ctx.font = '600 9.5px -apple-system, sans-serif';
        const tw = Math.max(66, Math.ceil(ctx.measureText(incTxt).width) + 14);
        ctx.fillStyle = 'rgba(15,23,42,0.92)';
        ctx.beginPath();
        ctx.roundRect(pt.x - tw / 2, pt.y - 34, tw, 18, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = col;
        ctx.textAlign = 'center';
        ctx.fillText(incTxt, pt.x, pt.y - 25);
      });

      // 6. 车距弹簧张力连线（相邻在途车辆之间）
      const sortedBusIdx = buses.map((_, i) => i).sort((a, b) => buses[a].pos - buses[b].pos);
      for (let k = 0; k < sortedBusIdx.length - 1; k++) {
        const i1 = sortedBusIdx[k];
        const i2 = sortedBusIdx[k + 1];
        const p1 = mapPosToXY(buses[i1].pos, n, w, h);
        const p2 = mapPosToXY(buses[i2].pos, n, w, h);
        // 仅在同排时画直连弹簧，避免跨排拉斜线混乱
        if (p1.row !== p2.row) continue;
        const hw = headways.find(
          (hItem) =>
            (hItem.leaderIdx === i2 && hItem.followerIdx === i1) ||
            (hItem.leaderIdx === i1 && hItem.followerIdx === i2),
        );
        const status = hw?.status ?? 'ok';
        const col = status === 'bunch' ? '#ef4444' : status === 'gap' ? '#f59e0b' : 'rgba(56,189,248,0.45)';
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = status === 'ok' ? 1.2 : 2.2;
        ctx.setLineDash(status === 'bunch' ? [4, 3] : [6, 5]);
        ctx.beginPath();
        const midY = (p1.y + p2.y) / 2 - 22;
        ctx.moveTo(p1.x, p1.y - 10);
        ctx.quadraticCurveTo((p1.x + p2.x) / 2, midY, p2.x, p2.y - 10);
        ctx.stroke();
        ctx.restore();

        if (hw && (status !== 'ok' || Math.abs(p2.x - p1.x) > 76)) {
          const gapMin = hw.gapSec / 60;
          ctx.fillStyle = status === 'bunch' ? '#fca5a5' : status === 'gap' ? '#fcd34d' : '#7dd3fc';
          ctx.font = '600 9.5px ui-monospace, monospace';
          ctx.textAlign = 'center';
          ctx.fillText(
            status === 'bunch' ? `⚠ 串车 ${gapMin.toFixed(1)}′` : `${gapMin.toFixed(1)}′`,
            (p1.x + p2.x) / 2,
            midY + 2,
          );
        }
      }

      // 7. AI 神经指令脉冲光束（从 Elena 中枢节点射向异常/正在被引导的车辆）
      const activeTargetIdx = new Set<number>();
      decisions.slice(0, 4).forEach((d) => {
        if (d.status === 'pending' || d.status === 'auto') activeTargetIdx.add(d.busIdx);
      });
      buses.forEach((b, idx) => {
        if (b.style !== 'good' || (b.socPct ?? 80) <= 28 || idx === focusIdx) activeTargetIdx.add(idx);
      });

      activeTargetIdx.forEach((bIdx) => {
        const b = buses[bIdx];
        if (!b) return;
        const pt = mapPosToXY(b.pos, n, w, h);
        const isAlert = b.style !== 'good' || (b.socPct ?? 80) <= 28;
        const beamCol = isAlert ? '#f472b6' : '#38bdf8';

        ctx.save();
        ctx.strokeStyle = isAlert ? 'rgba(244,114,182,0.34)' : 'rgba(56,189,248,0.22)';
        ctx.lineWidth = isAlert ? 1.8 : 1.1;
        ctx.beginPath();
        const ctrlX = (hubX + pt.x) * 0.5;
        const ctrlY = Math.min(hubY + 34, pt.y - 46);
        ctx.moveTo(hubX, hubY + 14);
        ctx.quadraticCurveTo(ctrlX, ctrlY, pt.x, pt.y - 12);
        ctx.stroke();

        // 沿贝塞尔曲线奔跑的神经脉冲光点
        const u = (t * (isAlert ? 0.85 : 0.5) + bIdx * 0.23) % 1;
        const inv = 1 - u;
        const px = inv * inv * hubX + 2 * inv * u * ctrlX + u * u * pt.x;
        const py = inv * inv * (hubY + 14) + 2 * inv * u * ctrlY + u * u * (pt.y - 12);
        ctx.fillStyle = beamCol;
        ctx.shadowColor = beamCol;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(px, py, isAlert ? 3.4 : 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // 8. 绘制在途车辆活体胶囊（带实时车速、电量预警、无人驾驶混编标识与 ODD 接管态）
      buses.forEach((b, idx) => {
        const pt = mapPosToXY(b.pos, n, w, h);
        const isFocus = idx === focusIdx;
        const lowSoc = (b.socPct ?? 80) <= 28;
        const badPace = b.style !== 'good';
        const oddOut = b.isAutonomous && b.oddStatus === 'out_of_odd';
        const pillCol = oddOut ? '#f59e0b' : lowSoc || badPace ? '#ef4444' : b.isAutonomous ? '#c084fc' : isFocus ? '#38bdf8' : '#22c55e';

        if (isFocus || oddOut) {
          ctx.strokeStyle = oddOut ? 'rgba(245,158,11,0.75)' : 'rgba(56,189,248,0.55)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y - 12, 16 + pulse * 3, 0, Math.PI * 2);
          ctx.stroke();
        }

        // 车辆胶囊
        const bw = b.isAutonomous ? 52 : 46;
        const bh = 20;
        ctx.fillStyle = isFocus ? '#0f172a' : b.isAutonomous ? 'rgba(26,18,46,0.94)' : 'rgba(11,17,32,0.92)';
        ctx.strokeStyle = pillCol;
        ctx.lineWidth = isFocus || oddOut ? 2 : 1.4;
        ctx.beginPath();
        ctx.roundRect(pt.x - bw / 2, pt.y - 22, bw, bh, 7);
        ctx.fill();
        ctx.stroke();

        // 车号与车速
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 10px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const shortId = b.vehicleId.replace('179-', '');
        ctx.fillText(b.isAutonomous ? `A1·${Math.round(b.speedKmh)}` : `${shortId}·${Math.round(b.speedKmh)}`, pt.x, pt.y - 12);

        // ODD 接管 / 低电量 / 偏离小徽标
        if (oddOut) {
          ctx.fillStyle = '#fcd34d';
          ctx.font = '700 9px -apple-system, sans-serif';
          ctx.fillText('⚠ ODD接管', pt.x, pt.y - 31);
        } else if (lowSoc) {
          ctx.fillStyle = '#ef4444';
          ctx.font = '700 9px ui-monospace, monospace';
          ctx.fillText(`🔋${Math.round(b.socPct ?? 26)}%`, pt.x, pt.y - 31);
        } else if (b.isAutonomous) {
          ctx.fillStyle = '#d8b4fe';
          ctx.font = '600 8.5px -apple-system, sans-serif';
          ctx.fillText('L4无人', pt.x, pt.y - 31);
        } else if (badPace) {
          ctx.fillStyle = '#fca5a5';
          ctx.font = '700 9px -apple-system, sans-serif';
          ctx.fillText(b.style === 'fast' ? '⚡偏快' : '🐢偏慢', pt.x, pt.y - 31);
        }
      });

      ctx.restore();
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [direction, weather, buses, stops, headways, incidents, decisions, focusIdx, selectedSegIdx, crisisMode, autonomyLevel]);

  const hitTest = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const cv = cvRef.current;
    if (!cv) return { busIdx: null as number | null, segIdx: null as number | null, x: 0, y: 0 };
    const rect = cv.getBoundingClientRect();
    const rx = e.clientX - rect.left;
    const ry = e.clientY - rect.top;
    const { segments } = getRoute179Data(direction);
    const n = segments.length;

    for (let i = buses.length - 1; i >= 0; i--) {
      const pt = mapPosToXY(buses[i].pos, n, rect.width, rect.height);
      if (Math.abs(rx - pt.x) <= 26 && Math.abs(ry - (pt.y - 12)) <= 16) {
        return { busIdx: i, segIdx: null, x: rx, y: ry };
      }
    }
    let bestSeg: number | null = null;
    let bestDist = 22;
    for (let i = 0; i < n; i++) {
      const pt = mapPosToXY(i + 0.5, n, rect.width, rect.height);
      const d = Math.hypot(rx - pt.x, ry - pt.y);
      if (d < bestDist) {
        bestDist = d;
        bestSeg = i;
      }
    }
    return { busIdx: null, segIdx: bestSeg, x: rx, y: ry };
  };

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', minHeight: compact ? 150 : 260, overflow: 'hidden' }}>
      <canvas
        ref={cvRef}
        onPointerMove={(e) => {
          const hit = hitTest(e);
          const { segments } = getRoute179Data(direction);
          if (hit.busIdx !== null) {
            const b = buses[hit.busIdx];
            setHoverTip({
              x: hit.x,
              y: hit.y,
              text: `${b.vehicleId} ${b.driverName} · ${Math.round(b.speedKmh)}km/h · 🔋${Math.round(b.socPct ?? 80)}%（点击聚焦并可开 FSD 画中画）`,
            });
          } else if (hit.segIdx !== null) {
            const seg = segments[hit.segIdx];
            const wi = getSegmentWaterInfo(seg, weather);
            setHoverTip({
              x: hit.x,
              y: hit.y,
              text: `#${seg.seq} ${seg.fromStop}→${seg.toStop} · P50 ${seg.p50Sec}s${weather !== 'clear' && !seg.tunnel ? ` · 积水${wi.depthCm.toFixed(0)}cm` : ''}`,
            });
          } else {
            setHoverTip(null);
          }
        }}
        onPointerLeave={() => setHoverTip(null)}
        onClick={(e) => {
          const hit = hitTest(e);
          if (hit.busIdx !== null) {
            onSelectBus(hit.busIdx);
            onSelectSeg(null);
          } else if (hit.segIdx !== null) {
            onSelectSeg(selectedSegIdx === hit.segIdx ? null : hit.segIdx);
          }
        }}
        style={{ width: '100%', height: '100%', display: 'block', cursor: hoverTip ? 'pointer' : 'default' }}
      />

      {/* 右上角：按需弹出的专业单车/站牌画中画快捷入口（三屏模式下隐藏） */}
      {!compact && (
      <div style={{ position: 'absolute', top: 10, right: 12, display: 'flex', gap: 5, zIndex: 4 }}>
        {([
          ['fsd', '🎥 3D 驾驶视角'],
          ['driver', '🚌 司机屏'],
          ['stop', '🚏 电子站牌'],
          ['timespace', '📈 时空图'],
        ] as const).map(([m, label]) => (
          <button
            key={m}
            onClick={() => onOpenPip(m)}
            style={{
              padding: '3px 8px',
              borderRadius: 7,
              background: 'rgba(11,17,32,0.82)',
              border: '1px solid rgba(148,163,184,0.28)',
              color: '#cbd5e1',
              fontSize: 10.5,
              backdropFilter: 'blur(6px)',
            }}
          >
            {label}
          </button>
        ))}
      </div>
      )}

      {/* 左下角：极简图例 */}
      {!compact && <div style={{ position: 'absolute', left: 12, bottom: 8, display: 'flex', gap: 10, fontSize: 10, color: 'var(--muted)', pointerEvents: 'none' }}>
        <span>● 脉冲光束 = Elena 实时指令传导</span>
        <span>● 虚线 = 车距张力</span>
        <span>● 光晕 = 站台客流热力</span>
      </div>}

      {hoverTip && (
        <div
          style={{
            position: 'absolute',
            left: Math.min(Math.max(12, hoverTip.x - 90), 560),
            top: Math.max(8, hoverTip.y - 36),
            pointerEvents: 'none',
            background: 'rgba(7,13,25,0.94)',
            border: '1px solid var(--primary)',
            borderRadius: 7,
            padding: '3px 8px',
            fontSize: 10.5,
            color: '#f8fafc',
            whiteSpace: 'nowrap',
            zIndex: 8,
          }}
        >
          {hoverTip.text}
        </div>
      )}
    </div>
  );
};
