import { REAL_GPS_REPLAY_META, REAL_GPS_TRACKS } from '../data/realGpsReplay';
import { getRoute179Data, type RouteDirection } from '../data/route179';
import type { CounterfactualResult, KeyArrivalRecord, TwinVehicleFrame } from '../types/zhanghai';
import { computeGlosa, computeHeadways, headwayBalanceScore } from './aiEngine';
import { clamp, getSegmentWaterInfo, lightState, type TwinSimState } from './twinRenderer';

export function createInitialBuses(dir: RouteDirection = 'up'): TwinVehicleFrame[] {
  const drivers: Array<{ id: string; name: string; style: 'good' | 'fast' | 'slow'; score: number; bias: number; isAutonomous?: boolean; vehicleId?: string }> = [
    { id: 'd1', name: '张建国师傅', style: 'good', score: 96, bias: 0 },
    { id: 'auto1', name: '无人驾驶 · L4', style: 'good', score: 100, bias: 0, isAutonomous: true, vehicleId: '179-A1' },
    { id: 'd3', name: '陈志强师傅', style: 'fast', score: 54, bias: 9.2 },
    { id: 'd4', name: '王秀英师傅', style: 'good', score: 95, bias: -0.4 },
    { id: 'd5', name: '刘强师傅', style: 'slow', score: 61, bias: -7.5 },
  ];
  const { segments } = getRoute179Data(dir);
  const n = segments.length;
  return drivers.map((d, i) => ({
    vehicleId: d.vehicleId ?? `179-0${i * 2 + 1}`,
    driverId: d.id,
    driverName: d.name,
    style: d.style,
    complyScore: d.score,
    paceBias: d.bias,
    pos: (i * (n / drivers.length) + 0.15) % n,
    speedKmh: 24,
    recMin: 22,
    recMax: 26,
    complyStatus: d.style === 'good' ? 'ok' : 'warn',
    paceDiff: 0,
    devSec: (i - 2) * 14,
    state: 'cruise',
    holdLeftSec: 0,
    onboardPax: 18 + i * 4,
    capacity: 55,
    rawGpsPos: (i * (n / drivers.length) + 0.12) % n,
    rawGpsAgeSec: i * 2,
    intentText: d.isAutonomous ? '🤖 L4 规划直写巡航（ODD 正常）' : '遵循建议车速巡航',
    frontGapM: 95,
    socPct: [84, 86, 72, 88, 28][i] ?? 80,
    isAutonomous: Boolean(d.isAutonomous),
    oddStatus: d.isAutonomous ? 'in_odd' : undefined,
    remoteOperator: d.isAutonomous ? '远程安全员·林涛 (1拖3)' : undefined,
  }));
}

export interface SegObservation {
  segmentId: string;
  label: string;
  baseP50: number;
  samples: number[];
}

/** 实测 10s GPS 轨迹回放步进（2023-04-03 周一早高峰 07:35–08:05，5 台真实在途车） */
export function stepRealGpsReplay(st: TwinSimState, stepDt: number) {
  const { startSec, endSec } = REAL_GPS_REPLAY_META;
  st.simSec += stepDt;
  if (st.simSec < startSec || st.simSec >= endSec) {
    st.simSec = startSec;
  }
  const t = st.simSec;
  const { segments } = getRoute179Data('up');

  st.buses.forEach((b, idx) => {
    const tr = REAL_GPS_TRACKS[idx % REAL_GPS_TRACKS.length];
    if (!tr || !tr.points.length) return;
    b.vehicleId = tr.license;
    const pts = tr.points;
    let pos = pts[0][1];
    let spd = pts[0][2];
    if (t >= pts[pts.length - 1][0]) {
      pos = pts[pts.length - 1][1];
      spd = pts[pts.length - 1][2];
    } else if (t > pts[0][0]) {
      for (let i = 0; i < pts.length - 1; i++) {
        const [t0, p0, s0] = pts[i];
        const [t1, p1, s1] = pts[i + 1];
        if (t >= t0 && t <= t1) {
          const frac = (t - t0) / Math.max(1, t1 - t0);
          pos = p0 + (p1 - p0) * frac;
          spd = s0 + (s1 - s0) * frac;
          break;
        }
      }
    }
    b.pos = clamp(pos, 0, segments.length - 0.02);
    b.rawGpsPos = b.pos;
    b.rawGpsAgeSec = t % 10;
    b.speedKmh = spd;
    b.state = spd < 2 ? 'queue' : 'cruise';
    b.complyStatus = 'ok';
    b.laneShift = 0;
    const segIdx = Math.min(segments.length - 1, Math.floor(b.pos));
    const seg = segments[segIdx];
    const baseKmh = Math.round((seg.lengthM / seg.p50Sec) * 3.6);
    b.recMin = Math.max(12, baseKmh - 2);
    b.recMax = Math.min(42, baseKmh + 2);
    b.intentText = `📡 2023-04-03 10s 实测GPS · 车速 ${Math.round(spd)} km/h`;
  });
}

/** 单步仿真推进（主循环与反事实快进共用同一套物理引擎） */
export function stepTwinSim(
  st: TwinSimState,
  dtReal: number,
  stepDt: number,
  mnemeVersion: 'v2.0' | 'v2.1',
  arrivalsOut?: KeyArrivalRecord[],
  skipGpsNoise = false,
  liveP50Overrides?: Record<string, number>,
  segObsMap?: Map<string, SegObservation>,
  segEnterSec?: number[],
) {
  const wf = st.weather === 'storm' ? 1.5 : st.weather === 'rain' ? 1.25 : 1.0;
  const { segments } = getRoute179Data(st.direction);
  const n = segments.length;

  st.simSec += stepDt;

  // 1. 站点候车增长（按实测 board_by_stop_peak 比例）
  st.stops.forEach((s, i) => {
    if (i === st.stops.length - 1) return;
    const rate = clamp(s.peakUpBoardings / 90000, 0.008, 0.075);
    s.waitingPax = Math.min(38, s.waitingPax + rate * stepDt);
  });

  // 2. 突发事件 TTL 倒计时衰减
  if (st.incidents.length) {
    st.incidents = st.incidents
      .map((inc) => ({ ...inc, ttlSec: inc.ttlSec - stepDt }))
      .filter((inc) => inc.ttlSec > 0);
  }

  // 3. 车辆物理步进
  st.buses.forEach((b, bi) => {
    const segIdx = Math.min(n - 1, Math.floor(b.pos));
    const seg = segments[segIdx];
    const u = b.pos - segIdx;
    const curM = u * seg.lengthM;
    b.frontGapM = 105;

    // 真实停站上下客（dwell）物理
    if ((b.dwellLeftSec ?? 0) > 0) {
      b.dwellLeftSec = Math.max(0, (b.dwellLeftSec ?? 0) - stepDt);
      b.speedKmh = Math.max(0, b.speedKmh - dtReal * 50);
      b.state = 'dwell';
      b.frontGapM = 14;
      b.laneShift = (b.laneShift ?? 0) * Math.max(0, 1 - dtReal * 6);
      b.intentText =
        (b.overflowPax ?? 0) > 0
          ? `⚠ 满载留客 ${b.overflowPax}人（上下客剩 ${Math.max(1, Math.ceil(b.dwellLeftSec))}s）`
          : `🚪 停站上下客：下${b.dwellAlighted ?? 0}上${b.dwellBoarded ?? 0}（剩 ${Math.max(1, Math.ceil(b.dwellLeftSec))}s）`;
      return;
    }

    if (b.holdLeftSec > 0) {
      b.holdLeftSec = Math.max(0, b.holdLeftSec - stepDt);
      b.speedKmh = Math.max(0, b.speedKmh - dtReal * 45);
      b.devSec += stepDt;
      b.state = 'hold';
      b.frontGapM = 16;
      b.laneShift = (b.laneShift ?? 0) * Math.max(0, 1 - dtReal * 6);
      b.intentText = `重点站防早到驻站（剩 ${Math.max(1, Math.ceil(b.holdLeftSec))}s）`;
      return;
    }

    // 站段突发占道/事故障碍
    const obs = st.incidents.find(
      (inc) => inc.segIdx === segIdx && (inc.type === 'blocked_lane' || inc.type === 'accident'),
    );
    let bypassActive: { type: 'blocked_lane' | 'accident'; distM: number } | null = null;
    let targetLaneShift = 0;
    if (obs) {
      const distM = obs.atRatio * seg.lengthM - curM;
      if (distM > -16 && distM < 80) {
        bypassActive = { type: obs.type as 'blocked_lane' | 'accident', distM };
        if (distM > -12 && distM < 56) targetLaneShift = -0.95;
      }
    }
    b.laneShift = (b.laneShift ?? 0) + (targetLaneShift - (b.laneShift ?? 0)) * Math.min(1, dtReal * 4.5);

    let blocked: { label: string; remain: number; qLen: number; creep?: boolean } | null = null;
    for (const lt of seg.lights) {
      const ls = lightState(lt, st.simSec, wf);
      const d2l = (lt.atRatio - u) * seg.lengthM;
      const gap = d2l - ls.qLen * 9.5 - 6;
      if (d2l > 0 && gap < b.frontGapM) b.frontGapM = Math.max(10, gap);
      if (!ls.isGreen && d2l > -2 && gap < 14) {
        blocked = { label: lt.label, remain: ls.remain, qLen: ls.qLen };
        break;
      }
      if (ls.isGreen && ls.qLen >= 3 && d2l > 0 && gap < 16) {
        blocked = { label: lt.label, remain: ls.remain, qLen: ls.qLen, creep: true };
        break;
      }
    }

    const water = getSegmentWaterInfo(seg, st.weather);
    b.waterCm = water.depthCm;
    b.waterPenaltyPct = water.penaltyPct;

    // 无人驾驶公交 ODD 运行设计域边界检测（暴雨深积水超出 ODD → 安全靠边降级并请求远程安全员接管）
    if (b.isAutonomous) {
      if (st.weather === 'storm' && (water.depthCm >= 12 || !seg.tunnel)) {
        b.oddStatus = 'out_of_odd';
        b.oddReason = `暴雨积水 ${water.depthCm.toFixed(0)}cm 超出 ODD 边界`;
      } else if (st.weather === 'rain' && water.depthCm >= 8) {
        b.oddStatus = 'near_odd';
        b.oddReason = `中雨积水 ${water.depthCm.toFixed(0)}cm 临近 ODD`;
      } else {
        b.oddStatus = 'in_odd';
        b.oddReason = undefined;
      }
    }

    // Mneme v2.1 实效：优先应用实时观测闭环标定值，否则回落上行首段标定 120s
    const overrideP50 = mnemeVersion === 'v2.1' ? liveP50Overrides?.[seg.segmentId] : undefined;
    const effectiveP50 = overrideP50 ?? (mnemeVersion === 'v2.1' && st.direction === 'up' && seg.seq === 1 ? 120 : seg.p50Sec);
    const baseMs = (seg.lengthM / effectiveP50) * water.speedFactor;
    const minRec = water.depthCm >= 15 ? 9 : water.depthCm >= 8 ? 12 : 16;
    const maxRec = water.depthCm >= 15 ? 19 : water.depthCm >= 8 ? 26 : 40;
    const recCenter = clamp(baseMs * 3.6 + clamp(b.devSec * 0.12, -5, 6) * water.speedFactor, minRec, maxRec);
    b.recMin = Math.round(recCenter - 2);
    b.recMax = Math.round(recCenter + 2);

    let target =
      st.paceOn && b.style === 'good'
        ? recCenter + b.paceBias * water.speedFactor
        : clamp(baseMs * 3.6 + b.paceBias * (0.45 + 0.55 * water.speedFactor), 8, water.depthCm >= 15 ? 24 : 46);

    // 真实时刻偏差演进：实际速度相对标定基线速度的快慢自然累积到 devSec（而非凭空衰减）
    const nominalKmh = (seg.lengthM / effectiveP50) * 3.6;
    if (st.paceOn && b.style === 'good') {
      b.devSec += -b.devSec * Math.min(0.4, dtReal * 0.14);
    } else if (!st.paceOn) {
      // 无建议车速控制时，快/慢司机与水情自然拉大偏差
      b.devSec += ((nominalKmh - target) / Math.max(10, nominalKmh)) * stepDt * 0.65;
    }

    // 绿波车速引导
    const gl = st.paceOn ? computeGlosa(b, st) : null;
    st.glosaByBus[bi] = gl;
    if (gl && b.style === 'good') {
      if (gl.mode === 'pass') {
        target = gl.advisedKmh;
        b.recMin = gl.advisedKmh - 2;
        b.recMax = gl.advisedKmh + 2;
      } else {
        target = Math.min(target, gl.advisedKmh + 2);
        b.recMin = Math.max(6, gl.advisedKmh - 2);
        b.recMax = gl.advisedKmh + 3;
      }
    }

    if (b.isAutonomous && b.oddStatus === 'out_of_odd') {
      target = Math.min(target, 5);
      b.recMin = 0;
      b.recMax = 6;
    }

    if (bypassActive) {
      const cap = bypassActive.type === 'accident' ? 10 : 15;
      target = Math.min(target, cap);
      b.recMin = Math.min(b.recMin, cap - 3);
      b.recMax = Math.min(b.recMax, cap + 1);
      b.devSec += stepDt * (bypassActive.type === 'accident' ? 0.55 : 0.25);
    }

    if (blocked) {
      target = blocked.creep ? Math.min(7, 7 * water.speedFactor) : 0;
      b.state = 'queue';
      b.intentText = blocked.creep
        ? `${blocked.label} 绿灯放行蠕行（前 ${blocked.qLen} 车）`
        : `${blocked.label} 红灯排队 ${blocked.qLen} 车（等 ${blocked.remain}s）`;
      if (!blocked.creep) b.devSec += stepDt * 0.5 * wf;
    } else if (bypassActive) {
      b.state = 'cruise';
      b.complyStatus = 'ok';
      b.paceDiff = 0;
      b.intentText =
        bypassActive.type === 'accident'
          ? `🚨 前方 ${Math.max(0, Math.round(bypassActive.distM))}m 事故瓶颈 · AI 借道缓行`
          : `📡 前方 ${Math.max(0, Math.round(bypassActive.distM))}m 违停占道 · AI 借道绕行`;
    } else {
      b.state = 'cruise';
      if (b.speedKmh > b.recMax + 2.5) {
        b.complyStatus = 'warn';
        b.paceDiff = Math.round(b.speedKmh - b.recMax);
        b.intentText =
          water.depthCm >= 12
            ? `⚠ 积水 ${water.depthCm.toFixed(0)}cm 涉水超速（+${b.paceDiff} km/h）`
            : `⚠ 偏离建议车速（超 +${b.paceDiff} km/h）`;
      } else if (b.speedKmh < b.recMin - 2.5) {
        b.complyStatus = 'warn';
        b.paceDiff = Math.round(b.speedKmh - b.recMin);
        b.intentText = `⚠ 偏离建议车速（偏慢 ${b.paceDiff} km/h）`;
      } else {
        b.complyStatus = 'ok';
        b.paceDiff = 0;
        b.intentText =
          water.depthCm >= 12
            ? `🌊 积水 ${water.depthCm.toFixed(0)}cm 涉水控速（降速 -${water.penaltyPct}%）`
            : gl && b.style === 'good'
              ? `✦ ${gl.text}`
              : water.depthCm >= 3
                ? `💧 浅积水 ${water.depthCm.toFixed(1)}cm · 建议 ${b.recMin}–${b.recMax} km/h`
                : `✓ 遵循建议车速 ${b.recMin}–${b.recMax} km/h`;
      }
    }

    b.speedKmh += (target - b.speedKmh) * Math.min(1, dtReal * 4);
    // 纯电 SOC 耗电模型（行驶 + 空调/雨天涉水阻力）
    const drainPerSec = (0.006 + (b.speedKmh / 40) * 0.012) * (water.depthCm >= 12 ? 1.55 : wf);
    b.socPct = clamp((b.socPct ?? 80) - drainPerSec * stepDt, 8, 100);
    const prev = segIdx;
    b.pos += ((b.speedKmh / 3.6) * stepDt) / seg.lengthM;
    if (Math.floor(b.pos) > prev) {
      // Mneme 真闭环：记录该车完成当前站段的真实仿真耗时
      if (segObsMap && segEnterSec) {
        const enter = segEnterSec[bi];
        if (enter !== undefined && enter > 0) {
          const dur = st.simSec - enter;
          if (dur > 15 && dur < seg.p50Sec * 3.2) {
            const existing = segObsMap.get(seg.segmentId);
            if (existing) {
              existing.samples.push(Math.round(dur));
              if (existing.samples.length > 20) existing.samples.shift();
            } else {
              segObsMap.set(seg.segmentId, {
                segmentId: seg.segmentId,
                label: `${seg.fromStop} → ${seg.toStop}`,
                baseP50: seg.p50Sec,
                samples: [Math.round(dur)],
              });
            }
          }
        }
        segEnterSec[bi] = st.simSec;
      }
      const arr = Math.floor(b.pos);
      if (arr >= n) {
        b.pos = 0.02;
        b.onboardPax = 16;
        // 始发站发车纪律：开启核验 ±15s，否则模拟下行历史散漫发车 σ=110s
        if (st.direction === 'down' && !st.originDiscipline) {
          b.devSec = ((bi % 2 === 0 ? 1 : -1) * (85 + bi * 18));
        } else {
          b.devSec = ((bi - 2) * 6);
        }
      } else {
        const stop = st.stops[arr];
        const alight = Math.min(b.onboardPax, Math.round(b.onboardPax * (stop.isKey ? 0.28 : 0.15)));
        b.onboardPax = Math.max(0, b.onboardPax - alight);
        const wantBoard = Math.floor(stop.waitingPax);
        const board = Math.min(b.capacity - b.onboardPax, wantBoard);
        const overflow = Math.max(0, wantBoard - board);
        b.onboardPax += board;
        stop.waitingPax = Math.max(0, stop.waitingPax - board);
        b.dwellAlighted = alight;
        b.dwellBoarded = board;
        b.overflowPax = overflow;
        const crowdMul = b.onboardPax / b.capacity > 0.85 ? 1.45 : 1.0;
        b.dwellLeftSec = alight + board > 0 ? clamp(5 + (alight * 0.5 + board * 0.9) * crowdMul, 7, 26) : 0;

        // 防早到驻站兜底：先应用驻站吸收早到，再记录重点站真实到站兑现
        let effectiveDev = b.devSec;
        if (st.holdOn && stop.isKey && b.devSec < -14) {
          const holdSec = Math.min(45, Math.abs(b.devSec));
          b.holdLeftSec = holdSec;
          effectiveDev = b.devSec + holdSec;
        }

        if (stop.isKey && arrivalsOut) {
          const windowSec = stop.name === '广阳政府' ? 300 : 180;
          arrivalsOut.push({
            simSec: st.simSec,
            vehicleId: b.vehicleId,
            stopName: stop.name,
            devSec: Math.round(effectiveDev),
            windowSec,
            onTime: effectiveDev >= -windowSec && effectiveDev <= windowSec,
          });
        }
      }
    }

    if (!skipGpsNoise) {
      b.rawGpsAgeSec += stepDt;
      if (b.rawGpsAgeSec >= 10) {
        b.rawGpsAgeSec = 0;
        b.rawGpsPos = clamp(b.pos + (Math.random() - 0.55) * 0.05, 0, n - 0.01);
      }
    }
  });
}

function cloneSimState(st: TwinSimState, overrides: Partial<TwinSimState>): TwinSimState {
  return {
    ...st,
    buses: st.buses.map((b) => ({ ...b })),
    stops: st.stops.map((s) => ({ ...s })),
    incidents: st.incidents.map((inc) => ({ ...inc })),
    glosaByBus: [],
    headways: [],
    ...overrides,
  };
}

/**
 * 真·反事实平行未来推演：
 * 从当前状态克隆两份独立仿真世界（World A: AI 建议车速+防早到驻站 vs World B: 无 AI 干预），
 * 快进跑满 horizonMin 分钟，统计真实的到站兑现率、最大候车积压与聚焦车偏差。
 */
export function runCounterfactualComparison(
  st: TwinSimState,
  horizonMin: number,
  mnemeVersion: 'v2.0' | 'v2.1',
): CounterfactualResult {
  const totalSec = Math.max(60, horizonMin * 60);
  const stepSec = 2; // 2s 步长，30 分钟仅 900 步（< 4ms）
  const steps = Math.round(totalSec / stepSec);

  const worldAi = cloneSimState(st, { paceOn: true, holdOn: true, originDiscipline: true });
  const worldRaw = cloneSimState(st, { paceOn: false, holdOn: false, originDiscipline: false });

  // 在无干预世界里，未遵循建议车速的司机自然保持自由驾驶偏差
  const aiArrivals: KeyArrivalRecord[] = [];
  const rawArrivals: KeyArrivalRecord[] = [];
  let aiMaxWait = Math.max(...worldAi.stops.slice(0, -1).map((s) => s.waitingPax));
  let rawMaxWait = Math.max(...worldRaw.stops.slice(0, -1).map((s) => s.waitingPax));

  for (let i = 0; i < steps; i++) {
    stepTwinSim(worldAi, 0.5, stepSec, mnemeVersion, aiArrivals, true);
    stepTwinSim(worldRaw, 0.5, stepSec, mnemeVersion, rawArrivals, true);
    const curAiMax = Math.max(...worldAi.stops.slice(0, -1).map((s) => s.waitingPax));
    const curRawMax = Math.max(...worldRaw.stops.slice(0, -1).map((s) => s.waitingPax));
    if (curAiMax > aiMaxWait) aiMaxWait = curAiMax;
    if (curRawMax > rawMaxWait) rawMaxWait = curRawMax;
  }

  const calcRate = (arr: KeyArrivalRecord[], fallbackBuses: TwinVehicleFrame[]) => {
    if (arr.length > 0) {
      return Math.round((arr.filter((a) => a.onTime).length / arr.length) * 1000) / 10;
    }
    // 极短推演窗口（如 +5min 恰好无车过重点站）时，按所有在途车当前偏差落入 ±180s 比例统计
    const inWin = fallbackBuses.filter((b) => Math.abs(b.devSec) <= 180).length;
    return Math.round((inWin / Math.max(1, fallbackBuses.length)) * 1000) / 10;
  };

  const focusAi = worldAi.buses[st.focusIdx] ?? worldAi.buses[0];
  const focusRaw = worldRaw.buses[st.focusIdx] ?? worldRaw.buses[0];

  return {
    horizonMin,
    aiOnTimePct: calcRate(aiArrivals, worldAi.buses),
    rawOnTimePct: calcRate(rawArrivals, worldRaw.buses),
    aiArrivals: aiArrivals.length,
    rawArrivals: rawArrivals.length,
    aiMaxWait: Math.round(aiMaxWait),
    rawMaxWait: Math.round(rawMaxWait),
    aiFocusDevSec: Math.round(focusAi?.devSec ?? 0),
    rawFocusDevSec: Math.round(focusRaw?.devSec ?? 0),
    aiBalance: headwayBalanceScore(computeHeadways(worldAi.buses, worldAi.direction)),
    rawBalance: headwayBalanceScore(computeHeadways(worldRaw.buses, worldRaw.direction)),
  };
}

export function computeLiveOnTimeRate(arrivals: KeyArrivalRecord[], buses: TwinVehicleFrame[]): { rate: number; samples: number } {
  const recent = arrivals.slice(-30);
  if (recent.length > 0) {
    const rate = Math.round((recent.filter((a) => a.onTime).length / recent.length) * 1000) / 10;
    return { rate, samples: recent.length };
  }
  const inWin = buses.filter((b) => Math.abs(b.devSec) <= 180).length;
  return { rate: Math.round((inWin / Math.max(1, buses.length)) * 1000) / 10, samples: 0 };
}
