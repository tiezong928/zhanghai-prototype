import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getRoute179Data, type RouteDirection } from '../data/route179';
import type { SegmentIncident, StopState, TwinVehicleFrame } from '../types/zhanghai';
import type { AiDecision, Headway } from './aiEngine';

interface Props {
  direction: RouteDirection;
  weather: 'clear' | 'rain' | 'storm';
  buses: TwinVehicleFrame[];
  stops: StopState[];
  headways: Headway[];
  incidents: SegmentIncident[];
  decisions: AiDecision[];
  focusIdx: number;
  crisisMode?: boolean;
  autonomyLevel: 'L2' | 'L3' | 'L4';
  mnemeVersion: 'v2.0' | 'v2.1';
  arrivalSamples: number;
  balanceScore: number;
  onSelectBus: (idx: number) => void;
  onOpenView: (mode: 'corridor' | 'fsd' | 'driver' | 'stop' | 'timespace') => void;
  onAskElena?: (prompt: string) => void;
  onTriggerCrisis?: () => void;
  onOpenPanel?: (tab: 'chat' | 'themis' | 'mneme') => void;
  externalPulse?: { zone: 'thought' | 'brake' | 'memory'; label: string; nonce: number } | null;
  compact?: boolean;
}

interface Signal {
  id: string;
  title: string;
  reason: string;
  guard: string;
  action: string;
  run: () => void;
  busIdx?: number;
  askPrompt?: string;
  decisionKey?: string;
  station?: number;
  opensView?: boolean;
}

// Match the simulator's swap target (lowest SOC), not the currently selected bus.
function sense(p: Props): Signal[] {
  const { segments } = getRoute179Data(p.direction);
  const signals: Signal[] = [];
  const station = { action: '查看站牌', opensView: true, run: () => p.onOpenView('stop') };
  const council = p.onTriggerCrisis
    ? { action: '启动多角色会商', run: p.onTriggerCrisis }
    : p.onAskElena
      ? { action: '推演暴雨影响', run: () => p.onAskElena?.('如果现在突然下暴雨，未来 20 分钟会怎样？') }
      : { action: '查看路面', run: () => p.onOpenView('fsd') };
  const oddOut = p.buses.find(b => b.isAutonomous && b.oddStatus === 'out_of_odd');
  if (oddOut) {
    const oIdx = p.buses.indexOf(oddOut);
    signals.push({
      id: `odd-${oddOut.vehicleId}`, busIdx: oIdx,
      title: `${oddOut.vehicleId} 超出 ODD · 请求远程接管`,
      reason: '评估远程安全员负荷并调后方人工车补位', guard: '严禁无人车超 ODD 涉水行驶',
      askPrompt: `请对无人车 ${oddOut.vehicleId} 触发 ODD 降级做因果归因`, ...council,
    });
  }
  const wet = p.buses.filter(b => (b.waterCm ?? 0) >= 15).sort((a, b) => b.waterCm! - a.waterCm!);
  if (p.crisisMode) signals.push({
    id: 'crisis', title: '复合危机 · 多角色会商', reason: '比较疏运能力与到站延误', guard: '优先保障涉水安全',
    askPrompt: '如果现在突然下暴雨，未来 20 分钟会怎样？',
    action: '看时空轨迹', opensView: true, run: () => p.onOpenView('timespace'),
  });
  for (const b of wet) {
    const i = Math.floor(b.pos);
    const bIdx = p.buses.indexOf(b);
    signals.push({
      id: `water-${b.vehicleId}-${i}`, decisionKey: `water-${bIdx}-${i}`, busIdx: bIdx,
      title: `${segments[i]?.fromStop ?? b.vehicleId} · 积水 ${b.waterCm!.toFixed(1)} cm`,
      reason: '推演降速后的到站时间', guard: b.waterPenaltyPct ? `涉水降速 ${b.waterPenaltyPct}%` : '抑制常速涉水',
      askPrompt: `请对 ${b.vehicleId}（${b.driverName}）在涉水路段做物理因果归因`, ...council
    });
  }
  for (const inc of p.incidents) {
    const surge = inc.type === 'pax_surge';
    const stop = p.stops[inc.segIdx + 1];
    signals.push({
      id: inc.id, decisionKey: `${surge ? 'surge' : 'inc'}-${inc.id}`,
      station: surge ? stop?.index : undefined,
      title: surge && stop ? `${stop.name} · 候车 ${Math.round(stop.waitingPax)} 人` : inc.label,
      reason: surge ? '估算后车剩余运力' : '比较绕行与等待时间', guard: surge ? '限制超载上客' : '避开受阻车道',
      askPrompt: surge ? '汇报 179 路当前运行情况' : '切到时空图看看',
      ...(surge ? station : { action: '放大 3D 借道', opensView: true, run: () => p.onOpenView('fsd') }),
    });
  }
  for (const s of p.stops.slice(0, -1).sort((a, b) => b.waitingPax - a.waitingPax)) {
    if (s.waitingPax >= 20 && !signals.some(x => x.station === s.index)) signals.push({
      id: `pax-${s.index}`, station: s.index, title: `${s.name} · 候车 ${Math.round(s.waitingPax)} 人`,
      reason: '估算后车剩余运力', guard: '限制超载上客',
      askPrompt: '汇报 179 路当前运行情况', ...station
    });
  }
  const low = p.buses.filter(b => (b.socPct ?? 100) <= 28).sort((a, b) => a.socPct! - b.socPct!)[0];
  if (low) {
    const i = p.buses.indexOf(low);
    signals.push({
      id: `soc-${low.vehicleId}`, decisionKey: `soc-${i}`, busIdx: i, title: `${low.vehicleId} · 余电 ${Math.round(low.socPct!)}%`,
      reason: '比较续航余量与接驳时间', guard: '保留回场电量', action: p.onAskElena ? '派 B-02 顶班' : '查看车辆',
      askPrompt: `为什么 ${low.vehicleId} 电量这么低？请做因果归因`,
      run: () => {
        p.onSelectBus(i);
        if (p.onAskElena) p.onAskElena('立即派备车 B-02 顶班换车');
        else p.onOpenView('fsd');
      }
    });
  }
  return signals;
}

const TAU = Math.PI * 2;
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const nodes = {
  sense: [242, 206, '#ff8d7b'], thought: [374, 149, '#73dfff'],
  brake: [484, 102, '#ffbe65'], act: [548, 196, '#61ffdc'], memory: [403, 252, '#c39aff'],
} as const;
type Zone = keyof typeof nodes;
const zones = Object.keys(nodes) as Zone[];
type Ctx = CanvasRenderingContext2D;
function dot(c: Ctx, x: number, y: number, r: number, color: string, alpha: number) {
  c.globalAlpha = clamp(alpha);
  c.fillStyle = color;
  c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
}

// Soft additive light, rasterized once per pigment instead of blurring each particle.
function lights(c: Ctx) {
  const sprites = new Map<string, HTMLCanvasElement>();
  return (x: number, y: number, r: number, color: string, alpha: number) => {
    let sprite = sprites.get(color);
    if (!sprite) {
      sprite = document.createElement('canvas');
      sprite.width = sprite.height = 128;
      const g = sprite.getContext('2d')!;
      const halo = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      halo.addColorStop(0, color); halo.addColorStop(.16, color + '91');
      halo.addColorStop(.46, color + '32'); halo.addColorStop(1, color + '00');
      g.fillStyle = halo; g.fillRect(0, 0, 128, 128);
      sprites.set(color, sprite);
    }
    c.globalAlpha = clamp(alpha);
    c.drawImage(sprite, x - r, y - r, r * 2, r * 2);
  };
}

// Lateral projection. Layered sulci, cerebellar folia and fine branching axons
// share a fixed coordinate system with the animated tracts and hit targets.
function cortex(scale: number) {
  const layer = document.createElement('canvas');
  layer.width = Math.ceil(560 * scale); layer.height = Math.ceil(340 * scale);
  const c = layer.getContext('2d')!;
  c.scale(scale, scale); c.translate(-120, -20);
  const glow = lights(c);
  let seed = 179;
  const rand = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  const outline = new Path2D('M184 231 C156 214 167 164 187 151 Q191 118 229 111 Q248 76 290 79 Q315 53 353 62 Q382 45 420 59 Q454 49 483 69 Q523 64 543 93 Q580 95 593 130 Q631 149 622 181 C650 229 595 259 554 243 C504 232 495 267 451 266 C414 274 391 301 356 284 C321 290 291 264 299 234 C276 260 211 269 184 231 Z');
  const folds = [outline,
    new Path2D('M183 202 C191 137 258 187 259 137 S335 127 338 71 M203 240 C210 181 270 236 300 172 S375 146 390 62'),
    new Path2D('M192 153 C224 113 265 151 279 99 M243 252 C251 210 307 245 332 197 S426 158 448 207'),
    new Path2D('M298 236 C353 170 392 234 459 193 S528 151 588 193 M320 267 C372 213 408 263 467 217 S564 239 615 204'),
    new Path2D('M419 60 C447 107 380 100 395 145 M467 65 C489 116 416 96 431 154 M498 85 C523 126 475 124 473 166'),
    new Path2D('M539 89 C523 144 597 113 585 161 M617 181 C567 143 513 171 529 124 M504 254 C545 203 580 262 614 215'),
    new Path2D('M442 269 C457 298 438 304 430 335 M483 263 C473 295 459 319 456 341'),
  ];
  c.strokeStyle = '#7ecdff';
  folds.forEach((path, i) => {
    for (let k = 0; k < 16; k++) {
      c.save(); c.translate(400, 180);
      c.scale(1 - k * .003, 1 - k * .008); c.translate(-400 + rand() * 5, -180 + rand() * 6);
      c.lineWidth = k === 0 ? 1.1 : .65;
      c.globalAlpha = (i === 0 ? .26 : .15) * (1 - k / 19);
      c.stroke(path); c.restore();
    }
  });
  for (let i = 0; i < 29; i++) {
    c.globalAlpha = .25; c.lineWidth = .8;
    c.beginPath(); c.moveTo(473 + i * .76, 267 + i * 1.24);
    c.bezierCurveTo(519, 220 + i * 4, 558, 273 + i * 2.4, 587 - i * 1.38, 246 + i * 2); c.stroke();
  }
  c.save(); c.clip(outline);
  glow(355, 125, 234, '#1677cf', .46); glow(514, 190, 158, '#675ada', .35);
  function branch(x: number, y: number, a: number, len: number, depth: number) {
    const b = a + rand() - .5;
    const X = x + Math.cos(b) * len, Y = y + Math.sin(b) * len;
    c.globalAlpha = .08 + depth * .072; c.lineWidth = .32 + depth * .16;
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * len * .6, y + Math.sin(a) * len * .6, X, Y); c.stroke();
    if (depth > 0) {
      branch(X, Y, b + .42, len * .74, depth - 1); branch(X, Y, b - .57, len * .69, depth - 1);
    } else dot(c, X, Y, rand() * .9, '#b2faff', rand() * .72);
  }
  for (let i = 0; i < 145; i++) {
    const x = 166 + rand() * 466, y = 55 + rand() * 237;
    const size = rand() ** 3;
    glow(x, y, 6 + size * 24, '#369bff', .55);
    for (let j = 0; j < 5; j++) branch(x, y, j * 1.257 + rand(), 9 + size * 16, 3);
    dot(c, x, y, .55 + size * 1.7, '#ccfaff', .56 + size * .44);
  }
  c.restore();
  for (let i = 0; i < 900; i++) dot(c, 124 + rand() * 550, 32 + rand() * 300, rand() * .85, '#87c9ff', rand() * .42);
  return layer;
}
// Each bundle has its own conduction delay. The upper candidate terminates
// at the inhibitory synapse. Only the lower candidate reaches the motor cell.
type Curve = [number, number, number, number, number, number, number, number];
const tracts: [Zone, number, number, Curve][] = [
  ['sense', 0, .48, [82, 326, 210, 314, 134, 192, 242, 206]],
  ['sense', .08, .4, [151, 125, 215, 119, 190, 191, 242, 206]],
  ['thought', .48, .54, [242, 206, 290, 217, 271, 116, 374, 149]],
  ['thought', .48, .54, [242, 206, 330, 175, 297, 192, 374, 149]],
  ['thought', 1.02, .54, [374, 149, 396, 80, 453, 113, 461, 145]],
  ['thought', 1.02, .68, [374, 149, 405, 207, 431, 166, 461, 186]],
  ['thought', 1.02, .68, [374, 149, 388, 223, 436, 224, 461, 186]],
  ['brake', 1.18, .38, [484, 102, 478, 127, 450, 107, 461, 145]],
  ['act', 1.7, .5, [461, 186, 482, 155, 537, 153, 548, 196]],
  ['act', 1.7, .5, [461, 186, 493, 198, 504, 225, 548, 196]],
  ['memory', 0, .86, [548, 196, 517, 263, 424, 194, 403, 252]],
  ['memory', .08, .95, [548, 196, 551, 278, 419, 189, 403, 252]],
  ['memory', .86, .7, [403, 252, 378, 302, 304, 236, 376, 233]],
];
const start: Record<Zone, number> = { sense: .38, thought: .92, brake: 1.14, act: 2, memory: .65 };
const REVIEW_MS = 2200;
interface Scene {
  props: Props;
  current?: Signal;
  reviewing: boolean;
  inspect: Zone | null;
}
function animate(canvas: HTMLCanvasElement, scene: React.MutableRefObject<Scene>) {
  const c = canvas.getContext('2d')!;
  const glow = lights(c);
  let w = 0, h = 0, dpr = 0, scale = 1, frame = 0, last = performance.now(), time = 0, attention = 0, age = 0;
  let layer: HTMLCanvasElement;
  let episode: string | undefined;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const positions = new Map<string, number>();
  const resize = () => {
    w = canvas.clientWidth; h = canvas.clientHeight; dpr = window.devicePixelRatio || 1;
    if (!w || !h) return;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    scale = Math.min(w / 530, h / 400);
    layer = cortex(scale * dpr);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  function draw(now: number) {
    frame = requestAnimationFrame(draw);
    if (dpr !== window.devicePixelRatio) resize();
    if (!w || !h) return;
    const dt = Math.min(.06, (now - last) / 1000); last = now;
    const { props: p, current, reviewing, inspect } = scene.current;
    const key = reviewing ? 'review' : current?.id;
    if (key !== episode) { age = 0; episode = key; }
    age += dt;
    const reduced = motion.matches;
    time += reduced ? 0 : dt;
    attention += ((key ? 1 : 0) - attention) * (reduced ? 1 : 1 - Math.exp(-dt * 4));
    const breath = Math.sin(time * .83);
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    c.globalCompositeOperation = 'lighter';
    // The peripheral reflex never connects to the cortical layer.
    const quiet = (1 - attention * .87) * (.82 + .12 * breath);
    const wave = (u: number, k: number) => h * (.845 + .052 * Math.sin(7 * u + time * .23 + k * .1) + .024 * Math.sin(16 * u - time * .31 + k * .18) + k * .004);
    for (let k = -14; k <= 14; k++) {
      c.beginPath();
      for (let i = 0; i <= 100; i++) c.lineTo(i * w / 100, wave(i / 100, k));
      c.lineWidth = k % 6 === 0 ? 3 : .72; c.strokeStyle = k < 0 ? '#519bff' : '#3ddabe';
      c.globalAlpha = quiet * (k % 6 === 0 ? .024 : .104) * (1 - Math.abs(k) / 16); c.stroke();
    }
    const { segments } = getRoute179Data(p.direction);
    segments.forEach((seg, i) => {
      const u = (i + .5) / segments.length;
      glow(w * u, wave(u, 0), 11, '#6abaff', quiet * .5);
      seg.lights.forEach(lt => {
        const v = (i + lt.atRatio) / segments.length;
        glow(w * v, wave(v, 5), 6, '#51efc6', quiet * (.36 + .19 * Math.cos(v * 16 - time)));
      });
    });
    p.buses.forEach((b, i) => {
      const target = b.pos / segments.length;
      const old = positions.get(b.vehicleId) ?? target;
      const u = Math.abs(old - target) > .4 || reduced ? target : old + (target - old) * (1 - Math.exp(-dt * 5));
      positions.set(b.vehicleId, u);
      const x = w * u, y = wave(u, i - 2);
      glow(x, y, 27, '#46d7ff', quiet * .65); glow(x, y, 7, '#bcfffc', quiet);
    });
    c.translate(w / 2, h / 2); c.scale(scale, scale); c.translate(-400, -200);
    c.globalAlpha = (.79 + .09 * breath) * (1 - .55 * attention);
    c.drawImage(layer, 120, 20, 560, 340);
    if (!key) return;
    const t = reduced ? 2.28 : reviewing ? age : age % 3.55;
    const elapsed = reduced ? 3 : age;
    const fade = reviewing ? clamp((REVIEW_MS / 1000 - age) * 2) : 1;
    for (const [zone, delay, duration, curve] of tracts) {
      const memory = zone === 'memory';
      if (memory && !reviewing) continue;
      const color = nodes[zone][2];
      const [x, y, a, b, d, e, X, Y] = curve;
      const strength = attention * (reviewing && !memory ? clamp(1 - age * 2) : fade * clamp((elapsed - delay) * 5));
      if (!strength) continue;
      const gate = X === 461 && Y === 145 && zone === 'thought';
      const intensity = strength * (gate && t > 1.56 ? .14 : inspect === zone ? 1.35 : 1);
      c.strokeStyle = color;
      for (let i = -5; i <= 5; i++) {
        c.globalAlpha = clamp(intensity * (i === 0 ? .7 : .13)); c.lineWidth = i === 0 ? 1.25 : .66;
        c.beginPath(); c.moveTo(x, y);
        c.bezierCurveTo(a + i * 1.8, b + i * 3, d - i * 2, e + Math.sin(i) * 10, X, Y); c.stroke();
      }
      if (reduced || (reviewing && !memory)) continue;
      for (let j = 0; j < 18; j++) {
        const u = (t - delay) / duration - j * .018;
        if (u < 0 || u > 1) continue;
        const v = 1 - u;
        const px = v * v * v * x + 3 * v * v * u * a + 3 * v * u * u * d + u * u * u * X;
        const py = v * v * v * y + 3 * v * v * u * b + 3 * v * u * u * e + u * u * u * Y;
        glow(px, py, 13, color, intensity * (1 - j / 18) * .48);
        dot(c, px, py, 2.3 - j * .115, color, intensity * (1 - j / 18));
      }
    }
    if (!reviewing && elapsed > 1.55) {
      const pulse = Math.exp(-Math.abs(t - 1.56) * 5);
      glow(461, 145, 32, nodes.brake[2], attention * (.45 + pulse));
      c.strokeStyle = nodes.brake[2]; c.lineWidth = 2; c.globalAlpha = attention * .9;
      c.beginPath(); c.moveTo(451, 149); c.lineTo(471, 141); c.stroke();
    }
    for (const zone of zones) {
      if (zone === 'memory' && !reviewing) continue;
      const [x, y, color] = nodes[zone];
      const active = inspect === zone;
      const power = attention * (reviewing && zone !== 'memory' ? clamp(1 - age) : fade * clamp((elapsed - start[zone]) * 5));
      if (!power) continue;
      const pulse = active ? 1 : Math.exp(-Math.abs(t - start[zone] - .16) * 3);
      c.strokeStyle = color;
      c.lineWidth = .76;
      c.beginPath();
      for (let i = 0; i < 15; i++) {
        const a = i * 2.4 + x;
        const r = 18 + 12 * Math.sin(i * 21 + y);
        const ax = x + Math.cos(a) * r, ay = y + Math.sin(a) * r;
        c.moveTo(x, y);
        c.quadraticCurveTo(x + Math.cos(a + .4) * r * .6, y + Math.sin(a + .4) * r * .6, ax, ay);
        for (const offset of [-.6, .32]) {
          c.moveTo(ax, ay);
          c.lineTo(ax + Math.cos(a + offset) * r * .65, ay + Math.sin(a + offset) * r * .65);
        }
      }
      c.globalAlpha = power * (.28 + .36 * pulse);
      c.stroke();
      glow(x, y, 96, color, power * (.46 + .4 * pulse)); glow(x, y, 26, color, power);
      dot(c, x, y, 4 + pulse * 2, '#f3ffff', power);
      c.strokeStyle = color; c.lineWidth = 1; c.globalAlpha = power * (active ? 1 : .55);
      c.beginPath(); c.arc(x, y, 10 + 4 * pulse, 0, TAU); c.stroke();
      const waveAge = (time * .56 + start[zone]) % 1;
      c.globalAlpha = power * (1 - waveAge) * .44; c.beginPath(); c.arc(x, y, 14 + waveAge * 24, 0, TAU); c.stroke();
    }
  }
  frame = requestAnimationFrame(draw);
  return () => { observer.disconnect(); cancelAnimationFrame(frame); };
}
const views = [['corridor', '全线走廊'], ['fsd', '3D 路面'], ['stop', '电子站牌'], ['timespace', '时空图']] as const;
const closed = (p: Props) => new Set(p.decisions.filter(d => d.status === 'adopted' || d.status === 'auto').map(d => d.id));

export const ElenaBrainCanvas: React.FC<Props> = props => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const signals = sense(props);
  const [handled, setHandled] = useState<string[]>([]);
  const [reviewing, setReviewing] = useState(false);
  const [reviewCaption, setReviewCaption] = useState<string | null>(null);
  const [signalCursor, setSignalCursor] = useState(0);
  const [hover, setHover] = useState<Zone | null>(null);
  const [pin, setPin] = useState<Zone | null>(null);
  const inspect = hover ?? pin;
  const activeSignals = signals.filter(s => !handled.includes(s.id));
  const current = reviewing ? undefined : activeSignals[signalCursor % Math.max(1, activeSignals.length)];
  const scene = useRef<Scene>({ props, current, reviewing, inspect });
  const previousClosed = useRef(closed(props));
  const previous = useRef(current);
  const lastExtNonce = useRef<number>(0);
  const council = useRef(false);
  const pendingView = useRef<Signal['run']>();
  useLayoutEffect(() => { scene.current = { props, current, reviewing, inspect }; });
  useEffect(() => animate(canvas.current!, scene), []);

  // 外部产品事件（群聊/⌘K 提问、Themis 变更、Mneme 发布/回滚）反向触发大脑记忆回流或思考脉冲
  useEffect(() => {
    const ext = props.externalPulse;
    if (!ext || ext.nonce === lastExtNonce.current) return;
    lastExtNonce.current = ext.nonce;
    if (ext.zone === 'memory') {
      setReviewCaption(ext.label);
      setReviewing(true);
    } else {
      setPin(ext.zone);
      const t = window.setTimeout(() => setPin(p => (p === ext.zone ? null : p)), 2000);
      return () => window.clearTimeout(t);
    }
  }, [props.externalPulse]);

  // 当前大脑聚焦的异常关联到某台具体车辆时，同步联动下方聚焦诊断锁定该车
  useEffect(() => {
    if (current?.busIdx !== undefined && current.busIdx >= 0 && current.busIdx !== props.focusIdx) {
      props.onSelectBus(current.busIdx);
    }
  }, [current?.id]);

  // Acknowledge an episode only while its source persists. Routine automatic
  // decisions never reach the foreground, even as the decision list rotates.
  useEffect(() => {
    const done = closed(props);
    const prior = previous.current;
    const resolved = prior && prior.decisionKey && props.decisions.some(d =>
      d.key === prior.decisionKey && done.has(d.id) && !previousClosed.current.has(d.id));
    previousClosed.current = done;
    previous.current = current;
    const keep = handled.filter(id => signals.some(s => s.id === id));
    if (keep.length !== handled.length) setHandled(keep);
    if (reviewing) return;
    if (prior && (resolved || !signals.some(s => s.id === prior.id))) {
      if (resolved) setHandled([...keep, prior.id]);
      setReviewing(true);
    }
  });
  useEffect(() => {
    setPin(null); setHover(null);
    if (!reviewing) return;
    const timer = window.setTimeout(() => {
      pendingView.current?.();
      pendingView.current = undefined;
      if (council.current) {
        // The host creates storm and transfer signals together on council start.
        const related = sense(scene.current.props).filter(s =>
          s.id === 'crisis' || s.id.startsWith('water-') || s.id.startsWith('pax_surge-'));
        setHandled(ids => Array.from(new Set([...ids, ...related.map(s => s.id)])));
        council.current = false;
      }
      setReviewing(false);
      setReviewCaption(null);
    }, pendingView.current ? 1200 : REVIEW_MS);
    return () => window.clearTimeout(timer);
  }, [reviewing, current?.id]);
  const act = () => {
    if (!current) return;
    council.current = current.run === props.onTriggerCrisis;
    setHandled([...handled, current.id]);
    setReviewCaption(`Mneme · 复盘沉淀 (${current.action})`);
    setReviewing(true);
    // Switching the parent view unmounts the canvas. Let the return pulse arrive first.
    if (current.opensView) pendingView.current = current.run;
    else current.run();
  };
  // 点击大脑活性节点直接串联整个产品对应模块（而非孤立看文字）
  const handleZoneClick = (zone: Zone) => {
    if (zone === 'act') {
      act();
      return;
    }
    setPin(pin === zone ? null : zone);
    if (zone === 'sense') {
      if (current?.busIdx !== undefined) props.onSelectBus(current.busIdx);
    } else if (zone === 'thought') {
      props.onOpenPanel?.('chat');
      if (current?.askPrompt) props.onAskElena?.(current.askPrompt);
    } else if (zone === 'brake') {
      props.onOpenPanel?.('themis');
    } else if (zone === 'memory') {
      props.onOpenPanel?.('mneme');
    }
  };
  // 点击底层静息波纹中的微光车辆，直接聚焦该车并同步下方诊断
  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    setPin(null);
    const cv = canvas.current;
    if (!cv) return;
    const rect = cv.getBoundingClientRect();
    const rx = e.clientX - rect.left;
    const ry = e.clientY - rect.top;
    if (ry < rect.height * 0.7) return;
    const { segments } = getRoute179Data(props.direction);
    let bestIdx = -1;
    let bestDist = 36;
    props.buses.forEach((b, idx) => {
      const bx = (b.pos / Math.max(1, segments.length)) * rect.width;
      const d = Math.abs(rx - bx);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    if (bestIdx >= 0) props.onSelectBus(bestIdx);
  };
  const detail: Record<Zone, string> = {
    sense: `${current?.title ?? ''}（点击聚焦车辆）`,
    thought: `${current?.reason ?? ''}（点击追问 Elena 因果归因）`,
    brake: `Themis · ${current?.guard ?? ''}（点击打开执衡护栏）`,
    act: current?.action ?? '',
    memory: `Mneme ${props.mnemeVersion} · ${props.arrivalSamples} 条到站样本（点击查看演进）`,
  };
  const visible: Zone[] = reviewing ? ['memory'] : current ? ['sense', 'thought', 'brake', 'act'] : [];
  const label = inspect && visible.includes(inspect) ? inspect : null;
  return <div className="elena-field" onKeyDown={e => { if (e.key === 'Escape') { setPin(null); setHover(null); } }}>
    <style>{`
      .elena-field { position:relative; width:100%; height:100%; overflow:hidden; container-type:size;
        background:radial-gradient(ellipse at 48% 48%,#102647 0%,#071428 44%,#030914 82%); }
      .elena-field canvas { display:block; width:100%; height:100% }
      .elena-field button { border:0; background:none; padding:0; cursor:pointer; }
      .elena-field button:focus-visible { outline:1px solid #93e9ff; outline-offset:3px }
      .elena-field nav { position:absolute; right:12px; top:10px; display:flex; align-items:center; }
      .elena-field nav button { font-size:11px; color:#92a9c0; padding:5px 8px; border-radius:20px; transition:color .2s,background .2s }
      .elena-field nav button:hover { color:white; background:#93caff19 }
      .elena-plane { position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); width:min(100cqw,132.5cqh); aspect-ratio:530/400; pointer-events:none; }
      .elena-plane button { pointer-events:auto }
      .elena-field .elena-cell { position:absolute; width:36px; height:36px; border-radius:50%; transform:translate(-50%,-50%); }
      .elena-caption { position:absolute; width:max-content; max-width:92%; left:50%; top:78%; transform:translateX(-50%); font-size:12px; letter-spacing:.4px; text-shadow:0 1px 6px #000; }
      .elena-field .elena-action { position:absolute; left:78%; top:59%; transform:translateX(-50%); color:#e4faff; font-size:12px; white-space:nowrap; text-shadow:0 1px 5px #030914,0 0 10px #030914; }
      .elena-action span { display:block; width:max-content; margin:4px auto 0; padding:5px 12px; border-radius:20px; color:#83ffe0; background:#09252eeb; box-shadow:inset 0 0 0 1px #65fadc4d; transition:background .2s,color .2s }
      .elena-action:hover span { color:#07202a; background:#91ffe1 }
      @media (prefers-reduced-motion:no-preference) {
        .elena-action { animation:elena-arrive .45s 1.95s both }
        .elena-cell { animation:elena-arrive .2s both }
        @keyframes elena-arrive { from {opacity:0;visibility:hidden} to {opacity:1;visibility:visible} }
      }
      @container (width<410px) { .elena-field nav {right:4px} .elena-field nav button {padding:5px} .elena-field .elena-action {left:67%;top:64%} .elena-caption {top:94%} }
    `}</style>
    <canvas ref={canvas} aria-label="Elena 神经投影" onClick={handleCanvasClick} />
    {!props.compact && (
      <nav aria-label="物理视角">{views.map(([mode, name]) => <button type="button" key={mode} onClick={() => props.onOpenView(mode)}>{name}</button>)}</nav>
    )}
    {activeSignals.length > 1 && !reviewing && (
      <div style={{ position: 'absolute', left: 14, bottom: 12, display: 'flex', alignItems: 'center', gap: 6, zIndex: 5 }}>
        <button
          type="button"
          onClick={() => setSignalCursor(c => (c + 1) % activeSignals.length)}
          style={{
            padding: '3px 9px',
            borderRadius: 99,
            background: 'rgba(9, 20, 38, 0.72)',
            border: '1px solid rgba(115, 223, 255, 0.28)',
            color: '#93c5fd',
            fontSize: 10.5,
          }}
        >
          焦点 {(signalCursor % activeSignals.length) + 1}/{activeSignals.length} · 切换 ↻
        </button>
      </div>
    )}
    <div className="elena-plane" key={current?.id ?? 'rest'}>
      {visible.map(zone => {
        const [x, y] = nodes[zone];
        return <button type="button" key={zone} className="elena-cell" aria-label={detail[zone]}
          style={{ left: `${(x - 135) / 5.3}%`, top: `${y / 4}%`, animationDelay: `${start[zone]}s` }}
          onPointerEnter={() => setHover(zone)} onPointerLeave={() => setHover(null)}
          onFocus={() => setHover(zone)} onBlur={() => setHover(null)}
          onClick={() => handleZoneClick(zone)} />;
      })}
      {current && <button type="button" className="elena-action" onClick={act}>
        {current.title}<span>{current.action}　↗</span>
      </button>}
      <div className="elena-caption" role="status" style={{ color: label ? nodes[label][2] : nodes.memory[2] }}>
        {label ? detail[label] : reviewing ? (reviewCaption ?? 'Mneme · 复盘沉淀') : ''}
      </div>
    </div>
  </div>;
};
