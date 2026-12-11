import { getRoute179Data, type RouteDirection } from '../data/route179';
import type { SegmentIncident, SegmentProfile, SignalLight, StopState, TwinVehicleFrame } from '../types/zhanghai';
import type { GlosaAdvice, Headway } from './aiEngine';

/** AI 感知检测框（四角括号风格 + 类别/置信度标签） */
function drawDetBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  color: string,
  showLabel = true,
) {
  const c = Math.max(3, Math.min(w, h) * 0.28);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(x, y + c); ctx.lineTo(x, y); ctx.lineTo(x + c, y);
  ctx.moveTo(x + w - c, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + c);
  ctx.moveTo(x + w, y + h - c); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w - c, y + h);
  ctx.moveTo(x + c, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + h - c);
  ctx.stroke();
  if (showLabel) {
    ctx.font = '600 8.5px monospace';
    const tw = ctx.measureText(label).width + 6;
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(x, y - 11, tw, 11);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#04101c';
    ctx.fillText(label, x + 3, y - 2.5);
  }
}

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export interface SegmentWaterInfo {
  depthCm: number;
  speedFactor: number;
  penaltyPct: number;
  level: 'dry' | 'wet' | 'shallow' | 'moderate' | 'deep';
}

export function getSegmentWaterInfo(seg: SegmentProfile, weather: 'clear' | 'rain' | 'storm'): SegmentWaterInfo {
  if (weather === 'clear' || seg.tunnel) {
    return { depthCm: 0, speedFactor: 1, penaltyPct: 0, level: 'dry' };
  }
  const risk = seg.waterRisk ?? 0.35;
  if (weather === 'rain') {
    const depthCm = Math.round(risk * 4.2 * 10) / 10;
    const penalty = clamp(0.03 + risk * 0.1, 0.03, 0.14);
    return {
      depthCm,
      speedFactor: 1 - penalty,
      penaltyPct: Math.round(penalty * 100),
      level: depthCm >= 2.8 ? 'shallow' : 'wet',
    };
  }
  // 暴雨：不同路段排水差异导致积水深度从 3cm 到 24.5cm 剧烈分化，车速衰减 12%–55%
  const depthCm = Math.round((1.5 + Math.pow(risk, 1.25) * 24) * 10) / 10;
  const penalty = clamp(0.08 + Math.pow(risk, 1.35) * 0.48, 0.1, 0.56);
  const level = depthCm >= 15 ? 'deep' : depthCm >= 8 ? 'moderate' : 'shallow';
  return {
    depthCm,
    speedFactor: 1 - penalty,
    penaltyPct: Math.round(penalty * 100),
    level,
  };
}

export function lightState(lt: SignalLight, tSec: number, weatherF: number) {
  const hour = ((tSec % 86400) + 86400) % 86400 / 3600;
  const usePeak = Boolean(lt.morningPeak && hour >= 7.0 && hour < 9.5);
  const greenSec = usePeak ? lt.morningPeak!.greenSec : lt.greenSec;
  const redSec = usePeak ? lt.morningPeak!.redSec : lt.redSec;
  const qMax = usePeak ? lt.morningPeak!.qMax : lt.qMax;
  const activeLabel = usePeak ? lt.morningPeak!.label : lt.label;
  const cyc = greenSec + redSec;
  const p = ((tSec + lt.phaseSec) % cyc + cyc) % cyc;
  const isGreen = p < greenSec;
  const remain = isGreen ? Math.ceil(greenSec - p) : Math.ceil(cyc - p);
  const qLen = isGreen
    ? Math.max(0, Math.round(qMax * (1 - p / greenSec) * 0.55))
    : Math.round(qMax * weatherF * clamp((p - greenSec) / redSec, 0.25, 1));
  return { isGreen, remain, qLen, activeLabel, isPeakBand: usePeak };
}

export interface TwinSimState {
  simSec: number;
  animT: number;
  buses: TwinVehicleFrame[];
  stops: StopState[];
  focusIdx: number;
  selectedSegIdx: number | null;
  hoverBusIdx: number | null;
  hoverSegIdx: number | null;
  paceOn: boolean;
  showGps: boolean;
  holdOn: boolean;
  weather: 'clear' | 'rain' | 'storm';
  horizonMin: number;
  paused: boolean;
  simSpeed: 1 | 2 | 4;
  direction: RouteDirection;
  originDiscipline: boolean;
  aiPerception: boolean;
  glosaByBus: Array<GlosaAdvice | null>;
  headways: Headway[];
  incidents: SegmentIncident[];
}

export function formatSimClock(simSec: number): string {
  const total = Math.floor(simSec) % 86400;
  const hh = String(Math.floor(total / 3600)).padStart(2, '0');
  const mm = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function drawFsdCanvas(cv: HTMLCanvasElement, st: TwinSimState) {
  const dpr = window.devicePixelRatio || 1;
  const W = cv.clientWidth;
  const H = cv.clientHeight;
  if (!W || !H) return;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
  }
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const { segments } = getRoute179Data(st.direction);
  const b = st.buses[st.focusIdx] || st.buses[0];
  const segIdx = Math.min(segments.length - 1, Math.floor(b.pos));
  const seg = segments[segIdx];
  const u = b.pos - segIdx;
  const curM = u * seg.lengthM;
  const wf = st.weather === 'storm' ? 1.5 : st.weather === 'rain' ? 1.25 : 1.0;
  const curve = seg.curve ?? 0;

  const horizonY = H * 0.25;
  const bottomY = H * 0.96;
  const cx = W * 0.5;
  const roadBotW = Math.min(W * 0.62, 460);
  const roadTopW = roadBotW * 0.13;
  const viewM = 235;

  const proj = (lx: number, m: number) => {
    const t = clamp((m + 20) / (viewM + 20), 0, 1.04);
    const p = 1 - Math.pow(1 - t, 1.85);
    const y = bottomY - (bottomY - horizonY) * p;
    const hw = (roadBotW * (1 - p) + roadTopW * p) * 0.5;
    const curveShift = curve * p * p * W * 0.42;
    return { x: cx + curveShift + lx * hw, y, scale: (hw * 2) / roadBotW, p };
  };

  // 1. 天空与地平线氛围
  const stormFlash =
    st.weather === 'storm' && (st.animT % 9.5) < 0.22
      ? Math.sin(((st.animT % 9.5) / 0.22) * Math.PI) * 0.28
      : 0;
  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 28);
  if (seg.tunnel) {
    skyGrad.addColorStop(0, '#04060c');
    skyGrad.addColorStop(1, '#0d1322');
  } else if (st.weather === 'storm') {
    skyGrad.addColorStop(0, '#04070f');
    skyGrad.addColorStop(0.55, '#0d1728');
    skyGrad.addColorStop(1, '#1a2942');
  } else if (st.weather === 'rain') {
    skyGrad.addColorStop(0, '#050b16');
    skyGrad.addColorStop(0.55, '#0f1d33');
    skyGrad.addColorStop(1, '#1a2e4a');
  } else {
    skyGrad.addColorStop(0, '#060c1a');
    skyGrad.addColorStop(1, '#10213d');
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, W, horizonY + 12);

  // 雨天低垂移动乌云层 + 暴雨远处微闪电
  if (!seg.tunnel && st.weather !== 'clear') {
    const cloudCount = st.weather === 'storm' ? 7 : 5;
    for (let i = 0; i < cloudCount; i++) {
      const drift = (st.animT * (st.weather === 'storm' ? 9 : 4.5) + i * 115) % (W + 180) - 90;
      const cy = 12 + (i % 3) * 18;
      const rx = 68 + (i % 4) * 24;
      const ry = 18 + (i % 2) * 8;
      const cg = ctx.createRadialGradient(drift, cy, 4, drift, cy, rx);
      const baseAlpha = st.weather === 'storm' ? 0.42 : 0.26;
      cg.addColorStop(0, `rgba(100, 116, 139, ${baseAlpha + stormFlash * 0.5})`);
      cg.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(drift, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (stormFlash > 0.01) {
      ctx.fillStyle = `rgba(186, 230, 253, ${stormFlash * 0.45})`;
      ctx.fillRect(0, 0, W, horizonY + 16);
    }
  }

  // 远景建筑剪影（非隧道时）
  if (!seg.tunnel) {
    ctx.fillStyle = st.weather !== 'clear' ? 'rgba(12, 22, 40, 0.85)' : 'rgba(15, 29, 52, 0.72)';
    const skylineHeights = [14, 24, 18, 32, 16, 26, 20, 36, 15, 22, 28, 17, 25, 19, 30, 16];
    const bw = W / skylineHeights.length;
    skylineHeights.forEach((bh, i) => {
      ctx.fillRect(i * bw + 1, horizonY - bh + 2, bw - 3, bh);
    });
  }

  // 地面底色
  const groundGrad = ctx.createLinearGradient(0, horizonY, 0, H);
  groundGrad.addColorStop(0, seg.tunnel ? '#070a12' : st.weather !== 'clear' ? '#08101e' : '#091121');
  groundGrad.addColorStop(1, '#040811');
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, horizonY, W, H - horizonY);

  // 地平线微光 / 雨雾弥漫层
  const hGlow = ctx.createLinearGradient(0, horizonY - 10, 0, horizonY + 26);
  hGlow.addColorStop(0, 'rgba(56,189,248,0)');
  hGlow.addColorStop(
    0.45,
    seg.tunnel
      ? 'rgba(251,191,36,0.16)'
      : st.weather === 'storm'
        ? `rgba(148, 163, 184, ${0.32 + stormFlash * 0.4})`
        : st.weather === 'rain'
          ? 'rgba(148, 184, 220, 0.24)'
          : 'rgba(56,189,248,0.18)',
  );
  hGlow.addColorStop(1, 'rgba(56,189,248,0)');
  ctx.fillStyle = hGlow;
  ctx.fillRect(0, horizonY - 10, W, 36);

  // 2. 迎龙隧道拱顶与暖色照明灯带
  if (seg.tunnel) {
    const slices = [210, 165, 125, 90, 60, 34, 12];
    slices.forEach((m, idx) => {
      const pL = proj(-1.28, m);
      const pR = proj(1.28, m);
      const rx = (pR.x - pL.x) * 0.52;
      const ry = rx * 0.72;
      const midX = (pL.x + pR.x) * 0.5;
      ctx.strokeStyle = `rgba(100, 116, 139, ${0.16 + idx * 0.05})`;
      ctx.lineWidth = Math.max(1.2, 4 * pL.scale);
      ctx.beginPath();
      ctx.ellipse(midX, pL.y, rx, ry, 0, Math.PI, 0);
      ctx.stroke();

      // 隧道顶部暖色灯
      const lampY = pL.y - ry * 0.92;
      ctx.fillStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.fillRect(midX - 10 * pL.scale, lampY, 20 * pL.scale, Math.max(1.5, 3 * pL.scale));
      const glow = ctx.createRadialGradient(midX, lampY, 0, midX, lampY, 26 * pL.scale);
      glow.addColorStop(0, 'rgba(251, 191, 36, 0.25)');
      glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(midX, lampY, 26 * pL.scale, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // 3. 弯曲路面（分段多边形，真实体现 curve）
  const roadSteps = 18;
  const leftPts: Array<{ x: number; y: number; scale: number }> = [];
  const rightPts: Array<{ x: number; y: number; scale: number }> = [];
  for (let i = 0; i <= roadSteps; i++) {
    const m = -20 + ((viewM + 20) * i) / roadSteps;
    leftPts.push(proj(-1, m));
    rightPts.push(proj(1, m));
  }

  const roadGrad = ctx.createLinearGradient(0, horizonY, 0, bottomY);
  roadGrad.addColorStop(0, '#0f1b30');
  roadGrad.addColorStop(0.55, st.weather !== 'clear' ? '#13223b' : '#162540');
  roadGrad.addColorStop(1, '#1a2c4a');
  ctx.fillStyle = roadGrad;
  ctx.beginPath();
  ctx.moveTo(leftPts[0].x, leftPts[0].y);
  for (let i = 1; i <= roadSteps; i++) ctx.lineTo(leftPts[i].x, leftPts[i].y);
  for (let i = roadSteps; i >= 0; i--) ctx.lineTo(rightPts[i].x, rightPts[i].y);
  ctx.closePath();
  ctx.fill();

  // 公交专用道微着色
  const egoLaneX = 1 - 1 / seg.lanes;
  if (seg.hasBusLane) {
    const laneLeftX = 1 - 2 / seg.lanes;
    ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
    ctx.beginPath();
    for (let i = 0; i <= roadSteps; i++) {
      const m = -20 + ((viewM + 20) * i) / roadSteps;
      const p = proj(laneLeftX, m);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    for (let i = roadSteps; i >= 0; i--) {
      const m = -20 + ((viewM + 20) * i) / roadSteps;
      const p = proj(1, m);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fill();
  }

  // 道路边线发光描边
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  leftPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();
  ctx.beginPath();
  rightPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();

  // 车道虚线
  for (let l = 1; l < seg.lanes; l++) {
    const lx = -1 + (2 * l) / seg.lanes;
    const isBusDivider = seg.hasBusLane && l === seg.lanes - 1;
    ctx.strokeStyle = isBusDivider ? 'rgba(245, 158, 11, 0.65)' : 'rgba(148, 163, 184, 0.28)';
    for (let m = -(curM % 18); m < viewM; m += 18) {
      const a = proj(lx, m);
      const c = proj(lx, m + 8.5);
      ctx.lineWidth = Math.max(1, 2.3 * a.scale);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
    }
  }

  // 雨天/暴雨积水渲染（中雨仅湿滑+零星小水洼；暴雨按路段 waterRisk 呈现大片漫路深积水、水波纹与涉水警戒）
  const waterInfo = getSegmentWaterInfo(seg, st.weather);
  if (st.weather !== 'clear' && !seg.tunnel) {
    const isStorm = st.weather === 'storm';
    const depth = waterInfo.depthCm;

    // 1) 湿滑路面基础反光
    const wetAlpha = isStorm ? 0.13 : 0.065;
    for (let lane = 0; lane < seg.lanes; lane++) {
      const lx = -1 + ((lane + 0.5) * 2) / seg.lanes;
      const pNear = proj(lx, 0);
      const pFar = proj(lx, viewM * 0.85);
      const gWet = ctx.createLinearGradient(pNear.x, pNear.y, pFar.x, pFar.y);
      gWet.addColorStop(0, `rgba(125, 211, 252, ${wetAlpha * 0.9})`);
      gWet.addColorStop(0.5, `rgba(186, 230, 253, ${wetAlpha * 0.5})`);
      gWet.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.strokeStyle = gWet;
      ctx.lineWidth = Math.max(5, 18 * pNear.scale);
      ctx.beginPath();
      ctx.moveTo(pNear.x, pNear.y);
      ctx.lineTo(pFar.x, pFar.y);
      ctx.stroke();
    }

    // 2) 中雨：仅在路边低点绘制零星小水洼
    if (!isStorm) {
      if (depth >= 1.5) {
        for (let m = 24 - (curM % 48); m < viewM * 0.78; m += 48) {
          const side = Math.floor((m + curM) / 48) % 2 === 0 ? 0.55 : -0.58;
          const pA = proj(side - 0.28, m);
          const pB = proj(side + 0.28, m + 9);
          ctx.fillStyle = 'rgba(14, 116, 144, 0.22)';
          ctx.strokeStyle = 'rgba(125, 211, 252, 0.22)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.ellipse(
            (pA.x + pB.x) * 0.5,
            (pA.y + pB.y) * 0.5,
            Math.max(8, Math.abs(pB.x - pA.x) * 0.45),
            Math.max(2, Math.abs(pA.y - pB.y) * 0.45),
            0,
            0,
            Math.PI * 2,
          );
          ctx.fill();
          ctx.stroke();
        }
      }
    } else {
      // 3) 暴雨：按水深分级绘制明显的大面积积水湖面 + 动态水波纹 + 涉水警戒线
      if (depth >= 8) {
        const floodStrength = clamp((depth - 6) / 18, 0.25, 1);
        const floodSteps = 16;
        // 整段低洼漫水层（覆盖大部分或全部车道）
        const halfSpan = depth >= 15 ? 0.99 : 0.84;
        const floodGrad = ctx.createLinearGradient(0, horizonY, 0, bottomY);
        floodGrad.addColorStop(0, `rgba(8, 76, 118, ${0.22 + floodStrength * 0.28})`);
        floodGrad.addColorStop(0.55, `rgba(12, 112, 158, ${0.32 + floodStrength * 0.3})`);
        floodGrad.addColorStop(1, `rgba(6, 78, 116, ${0.42 + floodStrength * 0.28})`);
        ctx.fillStyle = floodGrad;
        ctx.beginPath();
        for (let i = 0; i <= floodSteps; i++) {
          const m = -18 + ((viewM * 0.92 + 18) * i) / floodSteps;
          const wave = Math.sin(m * 0.06 + st.animT * 1.6) * 0.04;
          const p = proj(-halfSpan + wave, m);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        for (let i = floodSteps; i >= 0; i--) {
          const m = -18 + ((viewM * 0.92 + 18) * i) / floodSteps;
          const wave = Math.cos(m * 0.06 + st.animT * 1.4) * 0.04;
          const p = proj(halfSpan + wave, m);
          ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();
        ctx.fill();

        // 积水表面亮青色水岸反光边 + 横向流动水波纹
        ctx.strokeStyle = `rgba(103, 232, 249, ${0.28 + floodStrength * 0.34})`;
        for (let m = 12 - (curM % 22); m < viewM * 0.86; m += 22) {
          const pL = proj(-halfSpan * 0.86, m);
          const pR = proj(halfSpan * 0.86, m);
          const shimmer = Math.sin(st.animT * 3 + m * 0.15) * 4 * pL.scale;
          ctx.lineWidth = Math.max(0.8, 1.8 * pL.scale);
          ctx.beginPath();
          ctx.moveTo(pL.x, pL.y);
          ctx.quadraticCurveTo((pL.x + pR.x) * 0.5, pL.y + shimmer, pR.x, pR.y);
          ctx.stroke();
        }

        // 深积水区（>=15cm）：道路透视涉水警戒标识带 + 水深浮标
        if (depth >= 15) {
          const warnM = 62;
          const wL = proj(-0.96, warnM);
          const wR = proj(0.96, warnM);
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
          ctx.lineWidth = Math.max(1.5, 2.6 * wL.scale);
          ctx.setLineDash([7 * wL.scale, 5 * wL.scale]);
          ctx.beginPath();
          ctx.moveTo(wL.x, wL.y);
          ctx.lineTo(wR.x, wR.y);
          ctx.stroke();
          ctx.setLineDash([]);

          // 路侧积水深度标牌
          const tagX = wL.x - 10;
          const tagY = wL.y - 14;
          const tagTxt = `🌊 深积水 ${depth.toFixed(0)}cm · 涉水限速`;
          ctx.font = '700 10px -apple-system, sans-serif';
          const tw = ctx.measureText(tagTxt).width + 12;
          const bx = clamp(tagX - tw * 0.35, 10, W - tw - 10);
          ctx.fillStyle = 'rgba(8, 47, 73, 0.9)';
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(bx, tagY - 12, tw, 18, 5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#bae6fd';
          ctx.fillText(tagTxt, bx + 6, tagY + 0.5);
        }
      } else {
        // 暴雨但该路段排水较好（<8cm）：局部清晰积水洼
        for (let m = 20 - (curM % 34); m < viewM * 0.85; m += 34) {
          const side = Math.floor((m + curM) / 34) % 2 === 0 ? 0.35 : -0.38;
          const pA = proj(side - 0.42, m);
          const pB = proj(side + 0.42, m + 12);
          ctx.fillStyle = 'rgba(14, 116, 144, 0.34)';
          ctx.strokeStyle = 'rgba(103, 232, 249, 0.35)';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.ellipse(
            (pA.x + pB.x) * 0.5,
            (pA.y + pB.y) * 0.5,
            Math.max(12, Math.abs(pB.x - pA.x) * 0.48),
            Math.max(3, Math.abs(pA.y - pB.y) * 0.55),
            0,
            0,
            Math.PI * 2,
          );
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    // 4) 路面雨滴溅射涟漪（暴雨高积水段密度和尺寸大幅提升）
    const splashCount = isStorm ? (depth >= 12 ? 44 : 26) : 10;
    for (let i = 0; i < splashCount; i++) {
      const life = (st.animT * (isStorm ? 2.8 : 2.1) + i * 0.37) % 1;
      const sm = 6 + ((i * 53.7) % 155);
      const slx = ((i * 37.9) % 180) / 90 - 1;
      const sp = proj(slx * 0.92, sm);
      const maxR = isStorm && depth >= 12 ? 12.5 : isStorm ? 8.5 : 5.5;
      const r = (2 + life * maxR) * sp.scale;
      ctx.strokeStyle = `rgba(186, 230, 253, ${(1 - life) * (isStorm ? 0.68 : 0.3)})`;
      ctx.lineWidth = Math.max(0.8, (isStorm && depth >= 12 ? 1.6 : 1.1) * sp.scale);
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, r, r * 0.32, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // 4. 下游站台 + 候车乘客（进入视野时绘制）
  const nextStopIdx = Math.min(st.stops.length - 1, segIdx + 1);
  const nextStop = st.stops[nextStopIdx];
  const stopDist = seg.lengthM - curM;
  if (nextStop && stopDist > -6 && stopDist < viewM) {
    const sp = proj(1.06, stopDist);
    const spBack = proj(1.36, stopDist);
    const sc = sp.scale;
    const isKey = nextStop.isKey;
    const accent = isKey ? '#22c55e' : '#38bdf8';

    // 站台地面底座
    ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(1, 1.5 * sc);
    const platW = Math.max(18, 46 * sc);
    const platH = Math.max(4, 10 * sc);
    ctx.beginPath();
    ctx.roundRect(sp.x, sp.y - platH * 0.5, platW, platH, 3);
    ctx.fill();
    ctx.stroke();

    // 雨棚立柱与顶棚
    const roofH = Math.max(12, 34 * sc);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.lineWidth = Math.max(1, 2 * sc);
    ctx.beginPath();
    ctx.moveTo(sp.x + platW * 0.2, sp.y - platH * 0.4);
    ctx.lineTo(sp.x + platW * 0.2, sp.y - roofH);
    ctx.moveTo(sp.x + platW * 0.85, sp.y - platH * 0.4);
    ctx.lineTo(sp.x + platW * 0.85, sp.y - roofH);
    ctx.stroke();

    ctx.fillStyle = isKey ? 'rgba(34, 197, 94, 0.28)' : 'rgba(56, 189, 248, 0.25)';
    ctx.strokeStyle = accent;
    ctx.beginPath();
    ctx.roundRect(sp.x - 2 * sc, sp.y - roofH - 4 * sc, platW + 6 * sc, Math.max(3, 5 * sc), 2);
    ctx.fill();
    ctx.stroke();

    // 候车乘客小人轮廓
    const paxCount = Math.min(8, Math.max(1, Math.round(nextStop.waitingPax / 3)));
    for (let k = 0; k < paxCount; k++) {
      const px = sp.x + (k + 0.8) * (platW / (paxCount + 1));
      const py = sp.y - platH * 0.4;
      const ph = Math.max(4, 11 * sc);
      ctx.fillStyle = nextStop.waitingPax >= 14 ? '#fbbf24' : '#cbd5e1';
      ctx.beginPath();
      ctx.arc(px, py - ph, Math.max(1.2, 2.2 * sc), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(px - Math.max(1, 1.8 * sc), py - ph + 2 * sc, Math.max(2, 3.6 * sc), ph * 0.72);
    }

    // 站牌标签
    if (sc > 0.22) {
      const label = `${isKey ? '★ ' : ''}${nextStop.name} · 候车${Math.round(nextStop.waitingPax)}人`;
      ctx.font = '600 10px -apple-system, sans-serif';
      const tw = ctx.measureText(label).width + 12;
      const lx = Math.min(W - tw - 8, spBack.x - 10);
      const ly = sp.y - roofH - 22;
      ctx.fillStyle = 'rgba(7, 13, 25, 0.88)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(lx, ly, tw, 18, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(label, lx + 6, ly + 12.5);
    }

    // AI 感知：站台候车人数识别
    if (st.aiPerception && sc > 0.2) {
      drawDetBox(ctx, sp.x - 3, sp.y - roofH - 8 * sc, platW + 8, roofH + 6 * sc, `乘客×${Math.round(nextStop.waitingPax)} 0.94`, '#a78bfa', sc > 0.3);
    }
  }

  // 5. 红绿灯龙门架 + 3D 排队车辆
  seg.lights.forEach((lt) => {
    const dist = lt.atRatio * seg.lengthM - curM;
    if (dist > -5 && dist < viewM) {
      const ls = lightState(lt, st.simSec, wf);
      const pL = proj(-1, dist);
      const pR = proj(1, dist);
      const sc = pL.scale;

      // 停止线
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.65)';
      ctx.lineWidth = Math.max(1.5, 3.2 * sc);
      ctx.beginPath();
      ctx.moveTo(pL.x, pL.y);
      ctx.lineTo(pR.x, pR.y);
      ctx.stroke();

      // 龙门架立柱与横梁
      const gx = (pL.x + pR.x) * 0.5;
      const gy = pR.y - 70 * sc;
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
      ctx.lineWidth = Math.max(1, 2.2 * sc);
      ctx.beginPath();
      ctx.moveTo(pR.x + 8 * sc, pR.y);
      ctx.lineTo(pR.x + 8 * sc, gy);
      ctx.lineTo(gx - 30 * sc, gy);
      ctx.stroke();

      // 信号灯在湿滑路面上的红/绿拉长倒影
      if (st.weather !== 'clear' && !seg.tunnel) {
        const refH = (st.weather === 'storm' ? 54 : 36) * sc;
        const refGrad = ctx.createLinearGradient(gx, pL.y, gx, pL.y + refH);
        const refRgb = ls.isGreen ? '34, 197, 94' : '239, 68, 68';
        refGrad.addColorStop(0, `rgba(${refRgb}, ${st.weather === 'storm' ? 0.34 : 0.22})`);
        refGrad.addColorStop(1, `rgba(${refRgb}, 0)`);
        ctx.fillStyle = refGrad;
        ctx.beginPath();
        ctx.ellipse(gx, pL.y + refH * 0.45, Math.max(10, 28 * sc), refH * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // 信号灯发光晕
      const lightCol = ls.isGreen ? '#22c55e' : '#ef4444';
      const halo = ctx.createRadialGradient(gx - 17, gy, 1, gx - 17, gy, 18);
      halo.addColorStop(0, ls.isGreen ? 'rgba(34,197,94,0.45)' : 'rgba(239,68,68,0.45)');
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(gx - 17, gy, 18, 0, Math.PI * 2);
      ctx.fill();

      // 灯箱本体
      ctx.fillStyle = '#091120';
      ctx.strokeStyle = lightCol;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(gx - 29, gy - 10, 58, 20, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = lightCol;
      ctx.beginPath();
      ctx.arc(gx - 17, gy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 10px monospace';
      ctx.fillText(`${ls.remain}s`, gx - 6, gy + 3.5);

      // AI 感知：信号灯相位识别
      if (st.aiPerception) {
        drawDetBox(ctx, gx - 33, gy - 14, 66, 28, `信号·${ls.isGreen ? '绿' : '红'} 0.99`, '#22d3ee');
      }

      // 绿波引导标签（仅当前即将到达的那一盏灯）
      const glosa = st.glosaByBus[st.focusIdx];
      if (glosa && glosa.lightLabel === lt.label) {
        const pass = glosa.mode === 'pass';
        const txt = pass ? `✦ 绿波 ${glosa.advisedKmh}km/h · 到灯剩绿${glosa.arriveRemain}s` : '✦ 本周期不可过 · 提前滑行';
        ctx.font = '700 10px -apple-system, sans-serif';
        const tw = ctx.measureText(txt).width + 12;
        const bx = clamp(gx - tw / 2, 8, W - tw - 8);
        const by = gy + 21;
        ctx.fillStyle = pass ? 'rgba(20, 83, 45, 0.92)' : 'rgba(120, 53, 15, 0.92)';
        ctx.strokeStyle = pass ? '#4ade80' : '#fbbf24';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(bx, by, tw, 17, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = pass ? '#dcfce7' : '#fef3c7';
        ctx.fillText(txt, bx + 6, by + 12);
      }

      // 排队车辆（从远到近画，避免遮挡错乱）
      for (let q = ls.qLen - 1; q >= 0; q--) {
        const qd = dist - 10 - q * 9.8;
        if (qd > 13 && qd < viewM) {
          const qp = proj(q % 2 === 0 ? egoLaneX : -0.32, qd);
          const cw = 32 * qp.scale;
          const ch = 17 * qp.scale;
          // 投影
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
          ctx.fillRect(qp.x - cw * 0.54, qp.y - 2 * qp.scale, cw * 1.08, 4 * qp.scale);
          // 车身
          ctx.fillStyle = '#334155';
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(qp.x - cw * 0.5, qp.y - ch, cw, ch, 3 * qp.scale);
          ctx.fill();
          ctx.stroke();
          // 后挡风玻璃
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(qp.x - cw * 0.36, qp.y - ch * 0.86, cw * 0.72, ch * 0.32);
          // 刹车尾灯
          if (!ls.isGreen || ls.qLen >= 3) {
            ctx.fillStyle = '#ef4444';
            ctx.fillRect(qp.x - cw * 0.44, qp.y - ch * 0.42, cw * 0.16, Math.max(1.5, 2.5 * qp.scale));
            ctx.fillRect(qp.x + cw * 0.28, qp.y - ch * 0.42, cw * 0.16, Math.max(1.5, 2.5 * qp.scale));
          }
          // AI 感知：社会车辆检测框
          if (st.aiPerception) {
            const conf = (0.97 - q * 0.03 - (1 - qp.scale) * 0.08).toFixed(2);
            drawDetBox(ctx, qp.x - cw * 0.62, qp.y - ch * 1.15, cw * 1.24, ch * 1.25, `car ${conf}`, '#a3e635', qp.scale > 0.42);
          }
        }
      }
    }
  });

  // 5.5 站段动态突发工况（违停占道 / 事故缓行 / 站台大客流脉冲）
  const segIncidents = st.incidents.filter((inc) => inc.segIdx === segIdx);
  const laneStepNorm = 2 / seg.lanes;
  const activeObstacle = segIncidents.find((inc) => inc.type === 'blocked_lane' || inc.type === 'accident');
  const activeSurge = segIncidents.find((inc) => inc.type === 'pax_surge');

  // 如果下游站有轨道换乘大客流脉冲，在站台上方绘制扩散光环
  if (activeSurge && stopDist > -6 && stopDist < viewM) {
    const sp = proj(1.16, stopDist);
    const pulse = (st.animT * 1.4) % 1;
    ctx.strokeStyle = `rgba(167, 139, 250, ${(1 - pulse) * 0.78})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(sp.x + 14 * sp.scale, sp.y - 6 * sp.scale, (16 + pulse * 34) * sp.scale, (6 + pulse * 12) * sp.scale, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (sp.scale > 0.2) {
      const txt = '🚇 轨道出站大客流脉冲';
      ctx.font = '700 10px -apple-system, sans-serif';
      const tw = ctx.measureText(txt).width + 12;
      const tx = clamp(sp.x - tw * 0.3, 8, W - tw - 8);
      const ty = sp.y - 62 * sp.scale;
      ctx.fillStyle = 'rgba(76, 29, 149, 0.92)';
      ctx.strokeStyle = '#a78bfa';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(tx, ty, tw, 18, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ede9fe';
      ctx.fillText(txt, tx + 6, ty + 12.5);
    }
  }

  // 绘制前方违停占道 / 事故缓行障碍物
  let obsDistM: number | null = null;
  if (activeObstacle) {
    const od = activeObstacle.atRatio * seg.lengthM - curM;
    obsDistM = od;
    if (od > -4 && od < viewM) {
      const op = proj(egoLaneX, od);
      const cw = 38 * op.scale;
      const ch = 21 * op.scale;
      const blinkOn = Math.floor(st.animT * 4) % 2 === 0;
      const isAcc = activeObstacle.type === 'accident';

      // 施工/警示锥桶（后方 2 个）
      for (const cd of [od - 10, od - 5]) {
        if (cd > 6 && cd < viewM) {
          const cp = proj(egoLaneX - 0.14, cd);
          ctx.fillStyle = '#f97316';
          ctx.beginPath();
          ctx.moveTo(cp.x, cp.y - 10 * cp.scale);
          ctx.lineTo(cp.x - 4.5 * cp.scale, cp.y);
          ctx.lineTo(cp.x + 4.5 * cp.scale, cp.y);
          ctx.closePath();
          ctx.fill();
        }
      }

      // 占道社会车辆主体
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(op.x - cw * 0.56, op.y - 2 * op.scale, cw * 1.12, 4 * op.scale);
      ctx.fillStyle = isAcc ? '#451a1a' : '#3b2f1e';
      ctx.strokeStyle = isAcc ? '#ef4444' : '#f59e0b';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(op.x - cw * 0.5, op.y - ch, cw, ch, 4 * op.scale);
      ctx.fill();
      ctx.stroke();

      // 双闪警示灯 / 事故红蓝警灯
      if (isAcc) {
        ctx.fillStyle = blinkOn ? '#ef4444' : '#3b82f6';
        ctx.fillRect(op.x - cw * 0.25, op.y - ch - 4 * op.scale, cw * 0.5, Math.max(2, 4 * op.scale));
      }
      if (blinkOn) {
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(op.x - cw * 0.36, op.y - ch * 0.38, Math.max(2, 3.6 * op.scale), 0, Math.PI * 2);
        ctx.arc(op.x + cw * 0.36, op.y - ch * 0.38, Math.max(2, 3.6 * op.scale), 0, Math.PI * 2);
        ctx.fill();
      }

      if (st.aiPerception) {
        drawDetBox(
          ctx,
          op.x - cw * 0.65,
          op.y - ch * 1.25,
          cw * 1.3,
          ch * 1.35,
          isAcc ? '🚨 事故占道 0.98' : '⚠ 违停占道 0.96',
          isAcc ? '#f87171' : '#fbbf24',
          op.scale > 0.28,
        );
      }
    }
  }

  // 6. 弯曲 AI 预测光带 + S形借道绕行轨迹 + 流动引导箭头
  const paceWarn = b.complyStatus === 'warn' && b.state === 'cruise';
  const isBypass = obsDistM !== null && obsDistM > -12 && obsDistM < 120;
  const rgb = paceWarn ? '239,68,68' : b.state === 'hold' || b.state === 'dwell' ? '34,197,94' : isBypass ? '167,139,250' : b.state === 'queue' ? '245,158,11' : '56,189,248';
  const ribSteps = 16;
  const maxRibM = Math.max(18, b.frontGapM);

  // 计算任意前瞻距离 m 处的 AI 规划横向车道中心（遇占道自动生成平滑 S 形借道轨迹）
  const plannedLaneX = (m: number) => {
    let shift = b.laneShift ?? 0;
    if (obsDistM !== null && obsDistM > -12 && obsDistM < 130) {
      // 在障碍物前后 [-14m, +26m] 区间向左借道 1 条车道，平滑高斯钟形曲线
      const d = m - obsDistM;
      const bell = Math.exp(-Math.pow((d + 4) / 26, 2));
      shift = Math.min(shift, -bell * 0.95);
    }
    return egoLaneX + shift * laneStepNorm;
  };

  const ribGrad = ctx.createLinearGradient(0, proj(plannedLaneX(10), 10).y, 0, proj(plannedLaneX(maxRibM), maxRibM).y);
  ribGrad.addColorStop(0, `rgba(${rgb}, 0.4)`);
  ribGrad.addColorStop(1, `rgba(${rgb}, 0.05)`);
  ctx.fillStyle = ribGrad;
  ctx.beginPath();
  for (let i = 0; i <= ribSteps; i++) {
    const m = 10 + ((maxRibM - 10) * i) / ribSteps;
    const lx = plannedLaneX(m);
    const p = proj(lx - 0.15, m);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  for (let i = ribSteps; i >= 0; i--) {
    const m = 10 + ((maxRibM - 10) * i) / ribSteps;
    const lx = plannedLaneX(m);
    const p = proj(lx + 0.15, m);
    ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.fill();

  // 流动箭头
  const flowPhase = (st.animT * Math.max(0.6, b.speedKmh / 14)) % 1;
  for (let k = 0; k < 4; k++) {
    const m = 14 + ((k + flowPhase) / 4) * (maxRibM - 18);
    if (m > maxRibM - 4) continue;
    const lx = plannedLaneX(m);
    const lxNext = plannedLaneX(m + 4);
    const pC = proj(lxNext, m + 4);
    const pL = proj(lx - 0.11, m);
    const pR = proj(lx + 0.11, m);
    ctx.strokeStyle = `rgba(${rgb}, ${0.7 * (1 - m / maxRibM)})`;
    ctx.lineWidth = Math.max(1.2, 2.2 * pC.scale);
    ctx.beginPath();
    ctx.moveTo(pL.x, pL.y);
    ctx.lineTo(pC.x, pC.y);
    ctx.lineTo(pR.x, pR.y);
    ctx.stroke();
  }

  // 7. 反事实幽灵车 + 偏离轨迹连线
  if (st.horizonMin > 0) {
    const ghostM = clamp(26 + st.horizonMin * 2.5, 26, 112);
    const ep0 = proj(egoLaneX, 8);
    const gp = proj(egoLaneX - 0.05, ghostM);

    // 偏离虚线
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(ep0.x, ep0.y);
    ctx.lineTo(gp.x, gp.y);
    ctx.stroke();
    ctx.setLineDash([]);

    const gw = 50 * gp.scale;
    const gh = 34 * gp.scale;
    ctx.fillStyle = 'rgba(239, 68, 68, 0.28)';
    ctx.strokeStyle = '#f87171';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(gp.x - gw * 0.5, gp.y - gh, gw, gh, 5 * gp.scale);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fecaca';
    ctx.font = '600 10px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`不干预 +${st.horizonMin}分 偏离`, gp.x, gp.y - gh - 6);
    ctx.textAlign = 'left';
  }

  // 8. 传统 GPS 滞后对比点（脉冲圈 + 滞后秒数）
  if (st.showGps) {
    const dm = (b.rawGpsPos - b.pos) * seg.lengthM;
    if (dm > -16 && dm < 95) {
      const gp = proj(egoLaneX, dm);
      const pulse = 1 + 0.25 * Math.sin(st.animT * 3);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(gp.x, gp.y - 5, 14 * pulse, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(gp.x, gp.y - 5, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#fbbf24';
      ctx.font = '600 9px monospace';
      ctx.fillText(`GPS ${Math.round(b.rawGpsAgeSec)}s`, gp.x + 13, gp.y - 2);
    }
  }

  // 9. 主角 3D 矢量公交车（支持借道绕行横向偏移 + 停站开门光效）
  const egoActualX = egoLaneX + (b.laneShift ?? 0) * laneStepNorm;
  const ep = proj(egoActualX, 0);
  const bw = 60;
  const bh = 46;
  const accent = paceWarn ? '#ef4444' : b.state === 'hold' || b.state === 'dwell' ? '#22c55e' : isBypass ? '#a78bfa' : '#38bdf8';

  // 雨天车头远光灯雾锥 + 湿滑路面尾灯倒影 + 行驶水雾
  if (st.weather !== 'clear') {
    // 车头双光束穿透雨雾
    const beamFarL = proj(egoLaneX - 0.22, 72);
    const beamFarR = proj(egoLaneX + 0.22, 72);
    const beamGrad = ctx.createLinearGradient(ep.x, ep.y - 24, (beamFarL.x + beamFarR.x) * 0.5, beamFarL.y);
    beamGrad.addColorStop(0, st.weather === 'storm' ? 'rgba(224, 242, 254, 0.24)' : 'rgba(224, 242, 254, 0.14)');
    beamGrad.addColorStop(1, 'rgba(224, 242, 254, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(ep.x - bw * 0.35, ep.y - bh + 8);
    ctx.lineTo(beamFarL.x, beamFarL.y);
    ctx.lineTo(beamFarR.x, beamFarR.y);
    ctx.lineTo(ep.x + bw * 0.35, ep.y - bh + 8);
    ctx.closePath();
    ctx.fill();

    // 湿滑路面红色尾灯倒影
    const tailRef = ctx.createRadialGradient(ep.x, ep.y + 8, 2, ep.x, ep.y + 14, bw * 0.72);
    tailRef.addColorStop(0, 'rgba(239, 68, 68, 0.32)');
    tailRef.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = tailRef;
    ctx.beginPath();
    ctx.ellipse(ep.x, ep.y + 10, bw * 0.68, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // 行驶时车轮溅起的水汽尾流（暴雨积水段掀起明显扇形破浪水花 + V形水波尾迹）
    if (b.speedKmh > 3) {
      const depth = waterInfo.depthCm;
      if (st.weather === 'storm' && depth >= 8) {
        const splashScale = clamp((depth / 18) * (b.speedKmh / 16), 0.55, 1.7);
        // V 形涉水尾波
        ctx.strokeStyle = `rgba(186, 230, 253, ${0.42 + Math.min(0.35, depth * 0.015)})`;
        ctx.lineWidth = 2.2;
        for (const side of [-1, 1]) {
          const wx = ep.x + side * (bw * 0.46);
          ctx.beginPath();
          ctx.moveTo(wx, ep.y - 4);
          ctx.quadraticCurveTo(wx + side * 14 * splashScale, ep.y + 5, wx + side * 24 * splashScale, ep.y + 13);
          ctx.stroke();

          // 扇形飞溅白浪水花
          ctx.fillStyle = 'rgba(224, 242, 254, 0.52)';
          for (let k = 0; k < 3; k++) {
            const ang = (st.animT * 9 + k * 2.1 + side) % 3;
            const r = (3.5 + ang * 2.4) * splashScale;
            ctx.beginPath();
            ctx.ellipse(
              wx + side * (7 + k * 5) * splashScale,
              ep.y - 3 - k * 2.5 * splashScale + Math.sin(st.animT * 10 + k) * 2,
              r,
              r * 0.55,
              side * -0.4,
              0,
              Math.PI * 2,
            );
            ctx.fill();
          }
        }
      } else if (b.speedKmh > 6) {
        const sprayAlpha = clamp(b.speedKmh / 40, 0.1, 0.28);
        ctx.fillStyle = `rgba(186, 230, 253, ${sprayAlpha})`;
        for (const side of [-1, 1]) {
          const sx = ep.x + side * (bw * 0.48);
          const wobble = Math.sin(st.animT * 8 + side) * 2;
          ctx.beginPath();
          ctx.ellipse(sx, ep.y - 2 + wobble, 8, 4, side * 0.25, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // 底部阴影 + 霓虹微光
  ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
  ctx.beginPath();
  ctx.ellipse(ep.x, ep.y + 1, bw * 0.58, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // 车顶透视顶面
  ctx.fillStyle = '#1e3354';
  ctx.beginPath();
  ctx.moveTo(ep.x - bw * 0.44, ep.y - bh - 7);
  ctx.lineTo(ep.x + bw * 0.44, ep.y - bh - 7);
  ctx.lineTo(ep.x + bw * 0.5, ep.y - bh);
  ctx.lineTo(ep.x - bw * 0.5, ep.y - bh);
  ctx.closePath();
  ctx.fill();

  // 车尾主体
  ctx.fillStyle = '#132038';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(ep.x - bw * 0.5, ep.y - bh, bw, bh, 7);
  ctx.fill();
  ctx.stroke();

  // 后窗
  ctx.fillStyle = '#091224';
  ctx.beginPath();
  ctx.roundRect(ep.x - bw * 0.4, ep.y - bh + 5, bw * 0.8, 14, 3);
  ctx.fill();

  // 车顶载客满载率进度条
  const loadRatio = clamp(b.onboardPax / b.capacity, 0, 1);
  const barW = bw * 0.72;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.fillRect(ep.x - barW * 0.5, ep.y - bh - 5, barW, 3);
  ctx.fillStyle = loadRatio > 0.8 ? '#f59e0b' : '#38bdf8';
  ctx.fillRect(ep.x - barW * 0.5, ep.y - bh - 5, barW * loadRatio, 3);

  // 刹车尾灯 + 停站上下客开门灯带
  const braking = b.state === 'queue' || b.state === 'hold' || b.state === 'dwell';
  ctx.fillStyle = braking ? '#ff3b3b' : '#b91c1c';
  ctx.fillRect(ep.x - bw * 0.44, ep.y - 12, 9, 4);
  ctx.fillRect(ep.x + bw * 0.44 - 9, ep.y - 12, 9, 4);
  if (braking) {
    ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
    ctx.beginPath();
    ctx.arc(ep.x - bw * 0.44 + 4.5, ep.y - 10, 9, 0, Math.PI * 2);
    ctx.arc(ep.x + bw * 0.44 - 4.5, ep.y - 10, 9, 0, Math.PI * 2);
    ctx.fill();
  }
  if (b.state === 'dwell') {
    // 右侧车门开启暖绿光晕 + 上下客实时浮标
    ctx.fillStyle = 'rgba(34, 197, 94, 0.45)';
    ctx.fillRect(ep.x + bw * 0.5, ep.y - bh * 0.65, 5, bh * 0.45);
    const dwellTxt =
      (b.overflowPax ?? 0) > 0
        ? `⚠ 满载留客 ${b.overflowPax}人 · 剩${Math.ceil(b.dwellLeftSec ?? 0)}s`
        : `🚪 上下客 下${b.dwellAlighted ?? 0}/上${b.dwellBoarded ?? 0} · 剩${Math.ceil(b.dwellLeftSec ?? 0)}s`;
    ctx.font = '700 9.5px -apple-system, sans-serif';
    const dw = ctx.measureText(dwellTxt).width + 10;
    const dx = clamp(ep.x - dw * 0.5, 8, W - dw - 8);
    const dy = ep.y - bh - 26;
    ctx.fillStyle = (b.overflowPax ?? 0) > 0 ? 'rgba(127, 29, 29, 0.92)' : 'rgba(20, 83, 45, 0.92)';
    ctx.strokeStyle = (b.overflowPax ?? 0) > 0 ? '#f87171' : '#4ade80';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(dx, dy, dw, 17, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'left';
    ctx.fillText(dwellTxt, dx + 5, dy + 12);
  }

  // 车牌与载客数字
  ctx.fillStyle = '#e8effa';
  ctx.font = '700 10px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${b.onboardPax}/${b.capacity}人`, ep.x, ep.y - 18);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 9px monospace';
  ctx.fillText(b.vehicleId, ep.x, ep.y - 5);

  // AI 感知：多源融合定位精度标注 + 向前扫描波
  if (st.aiPerception) {
    ctx.textAlign = 'right';
    ctx.font = '600 9px monospace';
    ctx.fillStyle = '#67e8f9';
    ctx.fillText('融合定位 ±0.4m', ep.x - bw * 0.62, ep.y - bh + 10);
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('GPS+CAN+IMU', ep.x - bw * 0.62, ep.y - bh + 21);
    ctx.textAlign = 'center';

    const sweepT = (st.animT * 0.45) % 1;
    const sweepM = 6 + sweepT * (viewM * 0.9);
    const sL = proj(-1, sweepM);
    const sR = proj(1, sweepM);
    ctx.strokeStyle = `rgba(34, 211, 238, ${0.55 * (1 - sweepT)})`;
    ctx.lineWidth = Math.max(1, 2 * sL.scale);
    ctx.beginPath();
    ctx.moveTo(sL.x, sL.y);
    ctx.lineTo(sR.x, sR.y);
    ctx.stroke();
  }
  ctx.textAlign = 'left';

  // 10. 双层景深雨幕 + 轻微水雾滤镜
  if (st.weather !== 'clear' && !seg.tunnel) {
    const isStorm = st.weather === 'storm';
    const slant = isStorm ? 0.34 : 0.22;

    // 远景细密雨丝
    const farCount = isStorm ? 150 : 75;
    const farSpeed = isStorm ? 340 : 210;
    ctx.strokeStyle = isStorm ? 'rgba(186, 230, 253, 0.24)' : 'rgba(186, 230, 253, 0.16)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let i = 0; i < farCount; i++) {
      const seed = i * 73.17;
      const rx = ((seed * 17.3 + st.animT * (isStorm ? 95 : 45)) % (W + 60)) - 30;
      const ry = ((seed * 31.7 + st.animT * farSpeed) % (H + 30)) - 15;
      const len = isStorm ? 13 : 9;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - len * slant, ry + len);
    }
    ctx.stroke();

    // 近景粗雨丝（更有速度与层次感）
    const nearCount = isStorm ? 85 : 38;
    const nearSpeed = isStorm ? 560 : 350;
    ctx.strokeStyle = isStorm ? 'rgba(224, 242, 254, 0.48)' : 'rgba(186, 230, 253, 0.32)';
    ctx.lineWidth = isStorm ? 1.5 : 1.15;
    ctx.beginPath();
    for (let i = 0; i < nearCount; i++) {
      const seed = i * 113.53 + 17;
      const rx = ((seed * 19.1 + st.animT * (isStorm ? 140 : 70)) % (W + 80)) - 40;
      const ry = ((seed * 41.3 + st.animT * nearSpeed) % (H + 40)) - 20;
      const len = isStorm ? 24 : 16;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - len * slant, ry + len);
    }
    ctx.stroke();

    // 底部轻微雨雾压暗边缘，强化氛围
    const mistGrad = ctx.createLinearGradient(0, horizonY, 0, H);
    mistGrad.addColorStop(0, isStorm ? 'rgba(148, 163, 184, 0.12)' : 'rgba(148, 184, 220, 0.06)');
    mistGrad.addColorStop(0.5, 'rgba(15, 23, 42, 0)');
    mistGrad.addColorStop(1, isStorm ? 'rgba(6, 12, 24, 0.22)' : 'rgba(6, 12, 24, 0.1)');
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, horizonY, W, H - horizonY);
  }
}

export function getRibbonLayout(W: number, H: number, segCount: number) {
  const pad = 28;
  const y = H * 0.44;
  const xOf = (pos: number) => pad + (W - pad * 2) * (pos / segCount);
  return { pad, y, xOf };
}

export function drawRibbonCanvas(cv: HTMLCanvasElement, st: TwinSimState) {
  const dpr = window.devicePixelRatio || 1;
  const W = cv.clientWidth;
  const H = cv.clientHeight;
  if (!W || !H) return;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
  }
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  const { segments } = getRoute179Data(st.direction);
  const n = segments.length;
  const { y, xOf } = getRibbonLayout(W, H, n);

  // AI 车距均衡：相邻车辆时间间隔连线（红=串车 黄=大间隔 青=均衡）
  st.headways.forEach((h) => {
    const lx = xOf(st.buses[h.leaderIdx].pos);
    const fx = xOf(st.buses[h.followerIdx].pos);
    if (lx <= fx) return; // 跨终点回环的间隔不画
    const col = h.status === 'bunch' ? '#ef4444' : h.status === 'gap' ? '#f59e0b' : 'rgba(34, 211, 238, 0.45)';
    ctx.strokeStyle = col;
    ctx.lineWidth = h.status === 'ok' ? 1.2 : 2.2;
    ctx.setLineDash(h.status === 'ok' ? [3, 3] : []);
    ctx.beginPath();
    ctx.moveTo(fx + 13, y - 8);
    ctx.lineTo(lx - 13, y - 8);
    ctx.stroke();
    ctx.setLineDash([]);
    if (h.status !== 'ok') {
      const mid = (lx + fx) / 2;
      const m = Math.floor(h.gapSec / 60);
      const s = String(h.gapSec % 60).padStart(2, '0');
      const txt = `${h.status === 'bunch' ? '⚠ 串车' : '大间隔'} ${m}′${s}″`;
      ctx.font = '700 9px -apple-system, sans-serif';
      const tw = ctx.measureText(txt).width + 8;
      const bx = clamp(mid - tw / 2, 2, W - tw - 2);
      ctx.fillStyle = h.status === 'bunch' ? 'rgba(127, 29, 29, 0.92)' : 'rgba(120, 53, 15, 0.9)';
      ctx.beginPath();
      ctx.roundRect(bx, 1, tw, 12, 3);
      ctx.fill();
      ctx.fillStyle = h.status === 'bunch' ? '#fecaca' : '#fde68a';
      ctx.textAlign = 'left';
      ctx.fillText(txt, bx + 4, 10);
    }
  });

  // 18 段轨迹线（含选中 / 悬停高亮）
  segments.forEach((seg, i) => {
    const x1 = xOf(i) + 1.5;
    const x2 = xOf(i + 1) - 1.5;
    const isSelected = st.selectedSegIdx === i;
    const isHover = st.hoverSegIdx === i;

    if (isSelected || isHover) {
      ctx.fillStyle = isSelected ? 'rgba(56, 189, 248, 0.16)' : 'rgba(148, 163, 184, 0.1)';
      ctx.beginPath();
      ctx.roundRect(x1 - 1, y - 10, Math.max(4, x2 - x1 + 2), 20, 4);
      ctx.fill();
    }

    ctx.strokeStyle = seg.grade === 1 ? '#ef4444' : seg.grade === 2 ? '#f59e0b' : '#22c55e';
    ctx.lineWidth = isSelected ? 6 : isHover ? 5.5 : 4;
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();

    // 暴雨/中雨模式下在串联条上标记各站段积水深浅（青蓝色积水覆层）
    const wi = getSegmentWaterInfo(seg, st.weather);
    if (wi.depthCm >= 8) {
      ctx.fillStyle = wi.depthCm >= 15 ? 'rgba(56, 189, 248, 0.65)' : 'rgba(56, 189, 248, 0.34)';
      ctx.fillRect(x1, y - (wi.depthCm >= 15 ? 7 : 5.5), Math.max(3, x2 - x1), wi.depthCm >= 15 ? 3.5 : 2.2);
    }

    // 站段实时突发事件标记（群体感知共享：违停/大客流/事故）
    const inc = st.incidents.find((item) => item.segIdx === i);
    if (inc) {
      const mx = (x1 + x2) * 0.5;
      ctx.fillStyle = inc.type === 'accident' ? '#ef4444' : inc.type === 'pax_surge' ? '#a78bfa' : '#f59e0b';
      ctx.beginPath();
      ctx.arc(mx, y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#04101c';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  });

  // 站点圆点 + 候车人数迷你柱状条 + 重点站标签
  st.stops.forEach((s, i) => {
    const x = xOf(i);

    // 候车人数迷你柱（向下延伸）
    if (s.waitingPax > 1 && i < n) {
      const barH = clamp((s.waitingPax / 30) * 14, 2, 14);
      ctx.fillStyle = s.waitingPax >= 14 ? 'rgba(245, 158, 11, 0.8)' : 'rgba(56, 189, 248, 0.5)';
      ctx.fillRect(x - 2, y + 6, 4, barH);
    }

    ctx.fillStyle = '#0d1424';
    ctx.strokeStyle = s.isKey ? '#22c55e' : '#64748b';
    ctx.lineWidth = s.isKey ? 2 : 1;
    ctx.beginPath();
    ctx.arc(x, y, s.isKey ? 4.5 : 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (s.isKey || i === 0 || i === n) {
      ctx.fillStyle = s.isKey ? '#e8effa' : '#8699b8';
      ctx.font = s.isKey ? '600 9.5px -apple-system, sans-serif' : '9.5px -apple-system, sans-serif';
      if (i === 0) {
        ctx.textAlign = 'left';
        ctx.fillText(st.direction === 'up' ? '江南' : '明月沱', x - 8, y + 29);
      } else if (st.direction === 'up' && i === 1) {
        ctx.textAlign = 'left';
        ctx.fillText('★长生桥', x - 2, y + 29);
      } else if (st.direction === 'down' && i === n - 1) {
        ctx.textAlign = 'right';
        ctx.fillText('★长生桥', x + 2, y + 29);
      } else if (i === n) {
        ctx.textAlign = 'right';
        ctx.fillText(st.direction === 'up' ? '明月沱' : '江南', x + 8, y + 29);
      } else {
        ctx.textAlign = 'center';
        ctx.fillText(s.name.slice(0, 4), x, y + 29);
      }
    }
  });

  // 车辆胶囊（可点击切换聚焦）
  st.buses.forEach((b, idx) => {
    const x = xOf(b.pos);
    const isFocus = idx === st.focusIdx;
    const isHover = idx === st.hoverBusIdx;
    const col = b.style !== 'good' ? '#ef4444' : isFocus ? '#38bdf8' : '#22c55e';

    if (isFocus) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.beginPath();
      ctx.roundRect(x - 16, y - 30, 32, 18, 5);
      ctx.fill();
    }

    ctx.fillStyle = col;
    ctx.strokeStyle = isFocus || isHover ? '#f8fafc' : 'transparent';
    ctx.lineWidth = isFocus ? 1.6 : 1;
    ctx.beginPath();
    ctx.roundRect(x - 13, y - 27, 26, 13, 3.5);
    ctx.fill();
    ctx.stroke();

    // 指向轨道的小三角
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(x - 3, y - 14);
    ctx.lineTo(x + 3, y - 14);
    ctx.lineTo(x, y - 10);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#04101c';
    ctx.font = '700 8.5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${b.onboardPax}`, x, y - 17.5);
  });

  ctx.textAlign = 'left';
}
