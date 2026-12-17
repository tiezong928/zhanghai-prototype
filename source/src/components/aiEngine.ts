/**
 * 章亥 AI · 站段孪生推理引擎（Elena 推理层的前端沙盒实现）
 * - 绿波车速引导 GLOSA：预测抵达信号灯时的相位，反推最优车速
 * - 下一重点站 ETA 概率分布：串联下游站段 P50/σ + 水情 + 驾驶风格，计算承诺窗兑现概率
 * - 车距均衡 / 串车检测：按站段 P50 把空间间距换算为时间间隔
 * - 决策生成：感知 → 预测 → 决策 → Themis 校验，输出可采纳的调度动作
 */
import { getRoute179Data, type RouteDirection } from '../data/route179';
import type { SegmentIncident, TwinVehicleFrame } from '../types/zhanghai';
import { clamp, getSegmentWaterInfo, lightState } from './twinRenderer';

type Weather = 'clear' | 'rain' | 'storm';

export interface AiSimView {
  simSec: number;
  weather: Weather;
  direction?: RouteDirection;
  paceOn: boolean;
  holdOn: boolean;
  buses: TwinVehicleFrame[];
  incidents?: SegmentIncident[];
}

const weatherFactor = (w: Weather) => (w === 'storm' ? 1.5 : w === 'rain' ? 1.25 : 1.0);

// ───────────────────────── 绿波车速引导 ─────────────────────────
export interface GlosaAdvice {
  lightLabel: string;
  distM: number;
  isGreenNow: boolean;
  remainNow: number;
  mode: 'pass' | 'coast';
  advisedKmh: number;
  arriveRemain: number;
  text: string;
}

export function computeGlosa(b: TwinVehicleFrame, v: AiSimView): GlosaAdvice | null {
  const { segments } = getRoute179Data(v.direction ?? 'up');
  const segIdx = Math.min(segments.length - 1, Math.floor(b.pos));
  const seg = segments[segIdx];
  const curM = (b.pos - segIdx) * seg.lengthM;
  const wf = weatherFactor(v.weather);
  const next = seg.lights
    .map((lt) => ({ lt, d: lt.atRatio * seg.lengthM - curM }))
    .filter((x) => x.d > 10)
    .sort((a, c) => a.d - c.d)[0];
  if (!next) return null;

  const water = getSegmentWaterInfo(seg, v.weather);
  const vCap = water.depthCm >= 15 ? 19 : water.depthCm >= 8 ? 26 : 45;
  const vMax = Math.min(b.recMax + 5, vCap);
  const vMin = Math.max(8, Math.min(vMax - 2, b.recMin - 8));
  const now = lightState(next.lt, v.simSec, wf);
  const center = (b.recMin + b.recMax) / 2;

  let best: { v: number; remain: number; score: number } | null = null;
  for (let s = vMax; s >= vMin; s -= 1) {
    const t = next.d / (s / 3.6);
    const fut = lightState(next.lt, v.simSec + t, wf);
    if (fut.isGreen && fut.remain >= 4 && fut.qLen <= 2) {
      const score = Math.abs(s - center);
      if (!best || score < best.score) best = { v: s, remain: fut.remain, score };
    }
  }
  if (best) {
    return {
      lightLabel: next.lt.label,
      distM: Math.round(next.d),
      isGreenNow: now.isGreen,
      remainNow: now.remain,
      mode: 'pass',
      advisedKmh: best.v,
      arriveRemain: best.remain,
      text: `绿波引导 ${best.v} km/h · 抵达${next.lt.label.split(' ')[0]}剩绿 ${best.remain}s`,
    };
  }
  return {
    lightLabel: next.lt.label,
    distM: Math.round(next.d),
    isGreenNow: now.isGreen,
    remainNow: now.remain,
    mode: 'coast',
    advisedKmh: vMin,
    arriveRemain: 0,
    text: `${next.lt.label.split(' ')[0]} 本周期无法通过 → 提前滑行减速，避免急刹（能耗 -6%）`,
  };
}

// ───────────────────────── 下一重点站 ETA 概率 ─────────────────────────
export interface EtaPrediction {
  stopName: string;
  travelSec: number;
  devPred: number; // 正=晚到，负=早到
  sigma: number;
  windowSec: number;
  onTimeProb: number;
  earlyProb: number;
  lateProb: number;
  waterDelay: number;
}

function erf(x: number) {
  const s = Math.sign(x);
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
}
const normCdf = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));

export function predictNextKeyStop(b: TwinVehicleFrame, v: AiSimView): EtaPrediction | null {
  const { segments, stops } = getRoute179Data(v.direction ?? 'up');
  const n = segments.length;
  const segIdx = Math.min(n - 1, Math.floor(b.pos));
  let k = -1;
  for (let i = segIdx; i < n; i++) {
    if (segments[i].isKeyDest) {
      k = i;
      break;
    }
  }
  if (k < 0) return null;
  const frac = b.pos - segIdx;
  const sdW = v.weather === 'storm' ? 1.35 : v.weather === 'rain' ? 1.15 : 1;
  const sdStyle = b.style !== 'good' ? 1.45 : 1;
  const sdPace = v.paceOn && b.style === 'good' ? 0.8 : 1;
  let travel = 0;
  let varSum = 0;
  let waterDelay = 0;
  for (let i = segIdx; i <= k; i++) {
    const seg = segments[i];
    const share = i === segIdx ? 1 - frac : 1;
    const w = getSegmentWaterInfo(seg, v.weather);
    travel += (seg.p50Sec * share) / w.speedFactor;
    waterDelay += seg.p50Sec * share * (1 / w.speedFactor - 1);
    const sd = seg.sdSec * share * sdW * sdStyle * sdPace;
    varSum += sd * sd;
  }
  const sigma = Math.max(8, Math.sqrt(varSum));
  const styleDrift = b.style === 'fast' ? -travel * 0.12 : b.style === 'slow' ? travel * 0.1 : 0;
  const paceDamp = v.paceOn && b.style === 'good' ? 0.55 : 1;
  let devPred = b.devSec * paceDamp + waterDelay * 0.45 + styleDrift;
  // 防早到驻站会把早到吸收掉大部分
  if (v.holdOn && devPred < 0) devPred = devPred * 0.35;
  const stopName = stops[k + 1]?.name ?? '';
  const windowSec = stopName === '广阳政府' ? 300 : 180;
  const earlyProb = normCdf((-windowSec - devPred) / sigma);
  const lateProb = 1 - normCdf((windowSec - devPred) / sigma);
  return {
    stopName,
    travelSec: Math.round(travel),
    devPred: Math.round(devPred),
    sigma: Math.round(sigma),
    windowSec,
    onTimeProb: clamp(1 - earlyProb - lateProb, 0, 1),
    earlyProb,
    lateProb,
    waterDelay: Math.round(waterDelay),
  };
}

// ───────────────────────── 车距均衡 / 串车检测 ─────────────────────────
export interface Headway {
  leaderIdx: number;
  followerIdx: number;
  gapSec: number;
  idealSec: number;
  status: 'bunch' | 'gap' | 'ok';
}

export function computeHeadways(buses: TwinVehicleFrame[], dir: RouteDirection = 'up'): Headway[] {
  const { segments } = getRoute179Data(dir);
  const cum = [0];
  segments.forEach((s, i) => cum.push(cum[i] + s.p50Sec));
  const timeAt = (pos: number) => {
    const i = Math.min(segments.length - 1, Math.floor(pos));
    return cum[i] + (pos - i) * segments[i].p50Sec;
  };
  const total = cum[cum.length - 1];
  const ideal = total / buses.length;
  const order = buses.map((_, i) => i).sort((a, c) => buses[c].pos - buses[a].pos);
  return order.map((leaderIdx, i) => {
    const followerIdx = order[(i + 1) % order.length];
    let gap = timeAt(buses[leaderIdx].pos) - timeAt(buses[followerIdx].pos);
    if (gap <= 0) gap += total;
    const status: Headway['status'] = gap < ideal * 0.45 ? 'bunch' : gap > ideal * 1.65 ? 'gap' : 'ok';
    return { leaderIdx, followerIdx, gapSec: Math.round(gap), idealSec: Math.round(ideal), status };
  });
}

export function headwayBalanceScore(hws: Headway[]): number {
  if (!hws.length) return 100;
  const ideal = hws[0].idealSec;
  const cv = Math.sqrt(hws.reduce((s, h) => s + (h.gapSec - ideal) ** 2, 0) / hws.length) / ideal;
  return Math.round(clamp(100 - cv * 70, 0, 100));
}

// ───────────────────────── 决策生成 ─────────────────────────
export type AiActionType = 'hold' | 'remind' | 'slow' | 'fast' | 'notify' | 'bypass' | 'dispatch_backup' | 'swap_backup' | 'none';

export interface AiDecision {
  id: string;
  key: string;
  time: string;
  kind: 'bunch' | 'pace' | 'eta' | 'water' | 'glosa' | 'incident' | 'surge' | 'soc';
  busIdx: number;
  vehicleId: string;
  title: string;
  detail: string;
  confidence: number;
  impact: string;
  chain: Array<{ stage: '感知' | '预测' | '决策' | 'Themis'; text: string }>;
  action: { type: AiActionType; sec?: number };
  status: 'pending' | 'adopted' | 'auto' | 'dismissed' | 'expired';
  savedSec: number;
  createdSim: number;
}

const fmtGap = (s: number) => `${Math.floor(s / 60)}′${String(Math.round(s % 60)).padStart(2, '0')}″`;

export function generateDecisions(v: AiSimView, clock: string, cooldown: Map<string, number>): AiDecision[] {
  const { segments, stops } = getRoute179Data(v.direction ?? 'up');
  const out: AiDecision[] = [];
  const ready = (key: string, cd: number) => {
    const last = cooldown.get(key);
    if (last !== undefined && v.simSec - last < cd) return false;
    cooldown.set(key, v.simSec);
    return true;
  };
  const mk = (d: Omit<AiDecision, 'id' | 'time' | 'status' | 'createdSim'> & { status?: AiDecision['status'] }): AiDecision => ({
    ...d,
    id: `${d.key}-${Math.round(v.simSec)}-${Math.random().toString(36).slice(2, 6)}`,
    time: clock,
    status: d.status ?? 'pending',
    createdSim: v.simSec,
  });

  // 0. 群体感知：站段突发工况（违停占道 / 事故缓行 / 轨道大客流）
  (v.incidents ?? []).forEach((inc) => {
    const seg = segments[inc.segIdx];
    if (!seg) return;
    if (inc.type === 'blocked_lane' || inc.type === 'accident') {
      const key = `inc-${inc.id}`;
      if (!ready(key, 9999)) return;
      const isAcc = inc.type === 'accident';
      const leadIdx = v.buses.findIndex((b) => inc.reportedBy ? b.vehicleId === inc.reportedBy : Math.floor(b.pos) === inc.segIdx);
      const busIdx = leadIdx >= 0 ? leadIdx : 0;
      const reporter = inc.reportedBy ?? v.buses[busIdx]?.vehicleId ?? '179-01';
      out.push(
        mk({
          key,
          kind: 'incident',
          busIdx,
          vehicleId: reporter,
          title: `群体感知：${seg.fromStop}→${seg.toStop} ${isAcc ? '前方事故缓行' : '右侧违停占道'}`,
          detail: `${reporter} 视觉感知并上报障碍，已规划 S 形借道轨迹；建议广播全线后车预留 +${isAcc ? 55 : 28}s 阻抗并动态刷新下游承诺窗`,
          confidence: isAcc ? 0.98 : 0.95,
          impact: isAcc ? '全线后车提前避让，减少二次积压' : '后车提前并线绕行，单车省 22s',
          chain: [
            { stage: '感知', text: `前车 ${reporter} 视觉+毫米波识别${isAcc ? '事故瓶颈' : '双闪违停占道'}（置信度 ${isAcc ? '98%' : '95%'}）` },
            { stage: '预测', text: `单车道通行能力下降 ${isAcc ? '62%' : '35%'}，将波及后续 2 班车到站时间` },
            { stage: '决策', text: '写入 Mneme 活体站段阻抗层，向后车推送借道引导并同步修正 ETA' },
            { stage: 'Themis', text: '借道时限速 ≤ 18 km/h ✓ · 群体广播合规 ✓' },
          ],
          action: { type: 'bypass' },
          savedSec: isAcc ? 55 : 28,
        }),
      );
    } else if (inc.type === 'pax_surge') {
      const key = `surge-${inc.id}`;
      if (!ready(key, 9999)) return;
      const stopName = stops[inc.segIdx + 1]?.name ?? seg.toStop;
      const approachIdx = v.buses.findIndex((b) => Math.floor(b.pos) === inc.segIdx);
      const busIdx = approachIdx >= 0 ? approachIdx : 0;
      const b = v.buses[busIdx];
      const remCap = Math.max(0, (b?.capacity ?? 55) - (b?.onboardPax ?? 30));
      out.push(
        mk({
          key,
          kind: 'surge',
          busIdx,
          vehicleId: b?.vehicleId ?? '179-01',
          title: `大客流脉冲：${stopName} 预计满载留客`,
          detail: `站台瞬时涌入换乘客流，${b?.vehicleId ?? '前车'} 仅余 ${remCap} 座；建议加速后车接驳留客，并在站牌推送下一班空座预告`,
          confidence: 0.92,
          impact: '消除站台焦躁，平均候车时间 -38%',
          chain: [
            { stage: '感知', text: `轨道出站闸机脉冲 + 站台视频人数识别：${stopName} 候车突增` },
            { stage: '预测', text: `${b?.vehicleId ?? '前车'} 满载率将达 100%，预计留客 8–14 人` },
            { stage: '决策', text: '调度后车适度提速补位 + 电子站牌播报下一班余座' },
            { stage: 'Themis', text: '后车提速在安全上限内 ✓ · 乘客侧透明告知 ✓' },
          ],
          action: { type: 'dispatch_backup' },
          savedSec: 48,
        }),
      );
    }
  });

  // 1. 串车预警
  const hws = computeHeadways(v.buses, v.direction ?? 'up');
  hws.forEach((h) => {
    if (h.status !== 'bunch') return;
    // Themis 连锁校验：若后车身后也很近，驻站会引发连锁串车，暂不建议
    const behind = hws.find((x) => x.leaderIdx === h.followerIdx);
    if (behind && behind.gapSec < behind.idealSec * 0.6) return;
    const key = `bunch-${h.followerIdx}`;
    if (!ready(key, 260)) return;
    const f = v.buses[h.followerIdx];
    const l = v.buses[h.leaderIdx];
    const hold = Math.round(clamp((h.idealSec * 0.6 - h.gapSec) * 0.45, 20, 60));
    out.push(
      mk({
        key,
        kind: 'bunch',
        busIdx: h.followerIdx,
        vehicleId: f.vehicleId,
        title: `串车预警：${f.vehicleId} 紧跟 ${l.vehicleId}`,
        detail: `当前间隔 ${fmtGap(h.gapSec)}（理想 ${fmtGap(h.idealSec)}），建议 ${f.vehicleId} 就近驻站 ${hold}s 拉开间距`,
        confidence: clamp(0.78 + (1 - h.gapSec / h.idealSec) * 0.2, 0.7, 0.97),
        impact: `后续站候车均衡 +${Math.round(8 + (1 - h.gapSec / h.idealSec) * 14)}%`,
        chain: [
          { stage: '感知', text: `10s GPS + CAN 融合定位，两车时间间隔 ${fmtGap(h.gapSec)}` },
          { stage: '预测', text: `前车 ${l.vehicleId} 载客 ${l.onboardPax} 人上客慢，不干预 10 分钟内将形成串车` },
          { stage: '决策', text: `后车驻站 ${hold}s，比前车提速更安全且不影响前车乘客` },
          { stage: 'Themis', text: `驻站 ≤ 60s ✓ · 下游重点站承诺不受影响 ✓` },
        ],
        action: { type: 'hold', sec: hold },
        savedSec: Math.round(hold * 1.6),
      }),
    );
  });

  v.buses.forEach((b, idx) => {
    const segIdx = Math.min(segments.length - 1, Math.floor(b.pos));
    const seg = segments[segIdx];

    // 2. 驾驶员控速偏离
    if (b.style !== 'good' && b.state === 'cruise' && b.complyStatus === 'warn') {
      const key = `pace-${idx}`;
      if (ready(key, 300)) {
        const fast = b.paceDiff > 0;
        out.push(
          mk({
            key,
            kind: 'pace',
            busIdx: idx,
            vehicleId: b.vehicleId,
            title: `${b.driverName} ${fast ? '持续超出' : '持续低于'}建议车速`,
            detail: `实际 ${Math.round(b.speedKmh)} km/h，建议 ${b.recMin}–${b.recMax} km/h；本段方差中驾驶员占 ${Math.round(seg.driverVarianceShare * 100)}%`,
            confidence: clamp(0.8 + Math.abs(b.paceDiff) * 0.015, 0.8, 0.96),
            impact: fast ? '避免重点站早到 + 降低急刹风险' : '避免后车追上形成串车',
            chain: [
              { stage: '感知', text: `近 3 分钟平均偏差 ${b.paceDiff > 0 ? '+' : ''}${b.paceDiff} km/h，遵循率 ${b.complyScore}%` },
              { stage: '预测', text: fast ? '保持当前车速将早到下一重点站并触发驻站' : '保持当前车速将拉大与前车间隔' },
              { stage: '决策', text: '车载屏 + 群内友好提醒，回到建议车速区间' },
              { stage: 'Themis', text: '提醒类动作，无需人工审批 ✓ · 已记录采纳统计' },
            ],
            action: { type: 'remind' },
            savedSec: 35,
          }),
        );
      }
    }

    // 3. 承诺窗兑现风险
    const eta = predictNextKeyStop(b, v);
    if (eta && eta.onTimeProb < 0.82 && b.state !== 'hold') {
      const key = `eta-${idx}-${eta.stopName}`;
      if (ready(key, 360)) {
        const late = eta.devPred > 0;
        const water = getSegmentWaterInfo(seg, v.weather);
        const canSpeed = late && water.depthCm < 8;
        out.push(
          mk({
            key,
            kind: 'eta',
            busIdx: idx,
            vehicleId: b.vehicleId,
            title: `★${eta.stopName} 承诺兑现概率 ${Math.round(eta.onTimeProb * 100)}%`,
            detail: late
              ? canSpeed
                ? `${b.vehicleId} 预计晚到 ${eta.devPred}s，建议在水情允许范围内上调车速 +3 km/h`
                : `${b.vehicleId} 受积水影响预计晚到 ${eta.devPred}s，不宜提速，建议通知候车乘客并由 Mneme 临时放宽承诺窗`
              : `${b.vehicleId} 预计早到 ${-eta.devPred}s，建议均匀降速 3 km/h 消化早到`,
            confidence: clamp(0.7 + (0.82 - eta.onTimeProb) * 0.6, 0.72, 0.95),
            impact: `兑现概率 → ${Math.min(99, Math.round(eta.onTimeProb * 100 + (canSpeed || !late ? 14 : 6)))}%`,
            chain: [
              { stage: '感知', text: `当前偏差 ${b.devSec > 0 ? '+' : ''}${Math.round(b.devSec)}s，下游 ${eta.travelSec}s 行程` },
              { stage: '预测', text: `串联站段 P50/σ 推演：偏差 ${eta.devPred > 0 ? '+' : ''}${eta.devPred}s ± ${eta.sigma}s${eta.waterDelay > 0 ? `（积水贡献 +${eta.waterDelay}s）` : ''}` },
              { stage: '决策', text: late ? (canSpeed ? '小幅提速追回偏差' : '安全优先：不提速，改为乘客侧信息补偿') : '提前降速，替代到站后长时间驻站' },
              { stage: 'Themis', text: canSpeed || !late ? '车速调整在建议区间 ±3 km/h 内 ✓' : '涉水路段禁止提速 ✓ · 承诺窗调整需留痕 ✓' },
            ],
            action: { type: late ? (canSpeed ? 'fast' : 'notify') : 'slow' },
            savedSec: Math.round(Math.abs(eta.devPred) * 0.5),
          }),
        );
      }
    }

    // 4. 前方深积水：Themis 安全规则自动执行
    const nextSeg = segments[segIdx + 1];
    if (nextSeg && b.pos - segIdx > 0.55) {
      const nw = getSegmentWaterInfo(nextSeg, v.weather);
      if (nw.depthCm >= 15) {
        const key = `water-${idx}-${segIdx + 1}`;
        if (ready(key, 600)) {
          out.push(
            mk({
              key,
              kind: 'water',
              busIdx: idx,
              vehicleId: b.vehicleId,
              title: `前方 ${nextSeg.fromStop}→${nextSeg.toStop} 深积水 ${nw.depthCm.toFixed(0)}cm`,
              detail: `已自动向 ${b.vehicleId} 下发涉水限速并车内播报提醒乘客扶稳`,
              confidence: 0.93,
              impact: `安全优先 · 预计该段多耗时 ${Math.round(nextSeg.p50Sec * (1 / nw.speedFactor - 1))}s`,
              chain: [
                { stage: '感知', text: `路侧水位计 + 前车视觉分割估计水深 ${nw.depthCm.toFixed(1)}cm` },
                { stage: '预测', text: `${nextSeg.waterNote ?? ''}，常速通过存在溅水/熄火风险` },
                { stage: '决策', text: `涉水限速，降速 ${nw.penaltyPct}%` },
                { stage: 'Themis', text: '安全类规则命中 → 免审批自动执行 ✓' },
              ],
              action: { type: 'none' },
              status: 'auto',
              savedSec: 0,
            }),
          );
        }
      }
    }
    // 5. 纯电低电量 SOC 预警：提前联动机务与计划员安排备车 B-02 顶班补电
    if ((b.socPct ?? 80) <= 26) {
      const key = `soc-${idx}`;
      if (ready(key, 600)) {
        const soc = Math.round(b.socPct ?? 25);
        out.push(
          mk({
            key,
            kind: 'soc',
            busIdx: idx,
            vehicleId: b.vehicleId,
            title: `低电量换班：${b.vehicleId} 剩余 SOC ${soc}%`,
            detail: `按当前能耗跑完本圈后余电不足以支撑下一圈，建议本圈终点回场补电 35 分钟，派备车 B-02（SOC 95%）顶班`,
            confidence: 0.94,
            impact: '避免中途趴窝 · 保障下一班准点发车',
            chain: [
              { stage: '感知', text: `车载 CAN 实时回传 ${b.vehicleId} 剩余 SOC ${soc}%，电池温度 29°C` },
              { stage: '预测', text: `结合剩余里程与当前天气能耗，下一圈终点前将跌破 12% 安全底线` },
              { stage: '决策', text: '联动 @机务维保员 与 @营运计划员：本圈末站回场快充，备车 B-02 顶班' },
              { stage: 'Themis', text: '电池安全余量红线校验 ✓ · 备车 B-02 电量 95% 可用 ✓' },
            ],
            action: { type: 'swap_backup' },
            savedSec: 60,
          }),
        );
      }
    }
  });

  return out;
}
