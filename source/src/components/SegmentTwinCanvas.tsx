import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { AiDecisionFeed } from './AiDecisionFeed';
import { DriverHudView } from './DriverHudView';
import { PassengerBoardView } from './PassengerBoardView';
import {
  computeGlosa,
  computeHeadways,
  generateDecisions,
  headwayBalanceScore,
  predictNextKeyStop,
  type AiDecision,
  type GlosaAdvice,
} from './aiEngine';
import { getRoute179Data, ROUTE_179_STOPS, type RouteDirection } from '../data/route179';
import type { CounterfactualResult, KeyArrivalRecord, LiveKpiMetrics, SegmentIncident, StopState, TwinControlHandle, TwinVehicleFrame } from '../types/zhanghai';
import {
  clamp,
  drawFsdCanvas,
  drawRibbonCanvas,
  formatSimClock,
  getRibbonLayout,
  getSegmentWaterInfo,
  type TwinSimState,
} from './twinRenderer';
import { computeLiveOnTimeRate, createInitialBuses, runCounterfactualComparison, stepRealGpsReplay, stepTwinSim, type SegObservation } from './twinSimEngine';
import { REAL_GPS_REPLAY_META } from '../data/realGpsReplay';

export interface MnemeLiveObs {
  segmentId: string;
  label: string;
  baseP50: number;
  obsP50: number;
  count: number;
}

interface Props {
  mnemeVersion?: 'v2.0' | 'v2.1';
  liveP50Overrides?: Record<string, number>;
  onRemindDriver: (bus: TwinVehicleFrame) => void;
  onAiDecision?: (text: string, themis: string) => void;
  onMetrics?: (m: LiveKpiMetrics) => void;
  onObservations?: (obs: MnemeLiveObs[]) => void;
}

export const SegmentTwinCanvas = forwardRef<TwinControlHandle, Props>(({ mnemeVersion = 'v2.0', liveP50Overrides, onRemindDriver, onAiDecision, onMetrics, onObservations }, ref) => {
  const fsdRef = useRef<HTMLCanvasElement | null>(null);
  const ribRef = useRef<HTMLCanvasElement | null>(null);

  const [focusIdx, setFocusIdx] = useState(0);
  const [selectedSegIdx, setSelectedSegIdx] = useState<number | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{ text: string; x: number } | null>(null);
  const [paceOn, setPaceOn] = useState(true);
  const [showGps, setShowGps] = useState(true);
  const [holdOn, setHoldOn] = useState(true);
  const [weather, setWeather] = useState<'clear' | 'rain' | 'storm'>('clear');
  const [horizonMin, setHorizonMin] = useState(0);
  const [paused, setPaused] = useState(false);
  const [simSpeed, setSimSpeed] = useState<1 | 2 | 4>(1);
  const [direction, setDirection] = useState<RouteDirection>('up');
  const [originDiscipline, setOriginDiscipline] = useState(true);
  const [viewMode, setViewMode] = useState<'fsd' | 'driver' | 'stop'>('fsd');
  const [gpsReplay, setGpsReplay] = useState(false);
  const [simClock, setSimClock] = useState('07:45:00');
  const [busesUi, setBusesUi] = useState<TwinVehicleFrame[]>(() => createInitialBuses());
  const [stopsUi, setStopsUi] = useState<StopState[]>(() => ROUTE_179_STOPS.map((s) => ({ ...s })));
  const [aiPerception, setAiPerception] = useState(true);
  const [autopilot, setAutopilot] = useState(false);
  const [decisions, setDecisions] = useState<AiDecision[]>([]);
  const [glosaUi, setGlosaUi] = useState<Array<GlosaAdvice | null>>([]);
  const [balanceScore, setBalanceScore] = useState(100);
  const [incidentsUi, setIncidentsUi] = useState<SegmentIncident[]>([]);
  const [cfResult, setCfResult] = useState<CounterfactualResult | null>(null);
  const [arrivalsUi, setArrivalsUi] = useState<KeyArrivalRecord[]>([]);
  const [gpsSecUi, setGpsSecUi] = useState(REAL_GPS_REPLAY_META.startSec);
  const [deckTab, setDeckTab] = useState<'fleet' | 'stops' | 'controls'>('fleet');

  const arrivalsRef = useRef<KeyArrivalRecord[]>([]);
  const segObsRef = useRef<Map<string, SegObservation>>(new Map());
  const segEnterRef = useRef<number[]>([0, 0, 0, 0, 0]);
  const gpsReplayRef = useRef(false);
  gpsReplayRef.current = gpsReplay;
  const overridesRef = useRef(liveP50Overrides);
  overridesRef.current = liveP50Overrides;
  const decisionsRef = useRef<AiDecision[]>([]);
  const cooldownRef = useRef(new Map<string, number>());
  const autopilotRef = useRef(false);
  const cbRef = useRef({ onRemindDriver, onAiDecision, onMetrics, onObservations });
  cbRef.current = { onRemindDriver, onAiDecision, onMetrics, onObservations };
  const mnemeRef = useRef(mnemeVersion);
  mnemeRef.current = mnemeVersion;
  autopilotRef.current = autopilot;

  const stateRef = useRef<TwinSimState>({
    simSec: 7 * 3600 + 45 * 60,
    animT: 0,
    buses: createInitialBuses(),
    stops: ROUTE_179_STOPS.map((s) => ({ ...s })),
    focusIdx: 0,
    selectedSegIdx: null,
    hoverBusIdx: null,
    hoverSegIdx: null,
    paceOn: true,
    showGps: true,
    holdOn: true,
    weather: 'clear',
    horizonMin: 0,
    paused: false,
    simSpeed: 1,
    direction: 'up',
    originDiscipline: true,
    aiPerception: true,
    glosaByBus: [],
    headways: [],
    incidents: [],
  });

  useEffect(() => {
    const st = stateRef.current;
    st.focusIdx = focusIdx;
    st.selectedSegIdx = selectedSegIdx;
    st.paceOn = paceOn;
    st.showGps = showGps;
    st.holdOn = holdOn;
    st.weather = weather;
    st.horizonMin = horizonMin;
    st.paused = paused;
    st.simSpeed = simSpeed;
    st.direction = direction;
    st.originDiscipline = originDiscipline;
    st.aiPerception = aiPerception;
  }, [focusIdx, selectedSegIdx, paceOn, showGps, holdOn, weather, horizonMin, paused, simSpeed, direction, originDiscipline, aiPerception]);

  const switchDirection = (dir: RouteDirection) => {
    if (dir === direction) return;
    const st = stateRef.current;
    const nextData = getRoute179Data(dir);
    st.direction = dir;
    st.stops = nextData.stops.map((s) => ({ ...s }));
    st.incidents = [];
    st.buses.forEach((b, i) => {
      b.pos = (i * (nextData.segments.length / st.buses.length) + 0.15) % nextData.segments.length;
      b.rawGpsPos = b.pos;
      b.holdLeftSec = 0;
      b.dwellLeftSec = 0;
      b.laneShift = 0;
      b.devSec = dir === 'down' && !originDiscipline ? Math.round((i % 2 === 0 ? 1 : -1) * (75 + i * 18)) : Math.round((i - 2) * 10);
    });
    setDirection(dir);
    arrivalsRef.current = [];
    setArrivalsUi([]);
    setSelectedSegIdx(null);
    setIncidentsUi([]);
    setStopsUi(st.stops.map((s) => ({ ...s })));
    setBusesUi(st.buses.map((b) => ({ ...b })));
  };

  const toggleOriginDiscipline = () => {
    const next = !originDiscipline;
    setOriginDiscipline(next);
    stateRef.current.originDiscipline = next;
    stateRef.current.buses.forEach((b, i) => {
      b.devSec = next ? Math.round((i - 2) * 8) : Math.round((i % 2 === 0 ? 1 : -1) * (82 + i * 16));
    });
  };

  const toggleGpsReplay = () => {
    const next = !gpsReplay;
    setGpsReplay(next);
    gpsReplayRef.current = next;
    const st = stateRef.current;
    if (next) {
      // 实测 GPS 切片为 2023-04-03 上行早高峰 07:35-08:05
      if (direction !== 'up') switchDirection('up');
      st.simSec = REAL_GPS_REPLAY_META.startSec;
      stepRealGpsReplay(st, 0);
    } else {
      st.simSec = 7 * 3600 + 45 * 60;
      st.buses = createInitialBuses(st.direction);
    }
    setBusesUi(st.buses.map((b) => ({ ...b })));
  };

  // 执行 AI 决策动作（人工采纳 / 自动执行共用）
  const executeDecision = (d: AiDecision, auto: boolean) => {
    const b = stateRef.current.buses[d.busIdx];
    if (!b) return;
    switch (d.action.type) {
      case 'hold':
        b.holdLeftSec = d.action.sec ?? 30;
        break;
      case 'remind':
        b.style = 'good';
        b.paceBias = 0;
        b.complyScore = 92;
        cbRef.current.onRemindDriver(b);
        break;
      case 'slow':
        b.devSec *= 0.4;
        if (b.style !== 'good') { b.style = 'good'; b.paceBias = 0; }
        break;
      case 'fast':
        b.devSec *= 0.6;
        if (b.style !== 'good') { b.style = 'good'; b.paceBias = 0; }
        break;
      case 'bypass':
        // 群体感知广播后，该站段所有车辆提前平滑降速并线
        b.devSec = Math.max(0, b.devSec - 15);
        break;
      case 'dispatch_backup': {
        // 加速紧随其后的车辆补位接驳留客
        const nextIdx = (d.busIdx + stateRef.current.buses.length - 1) % stateRef.current.buses.length;
        const back = stateRef.current.buses[nextIdx];
        if (back) {
          back.devSec = Math.max(back.devSec, 35);
          back.intentText = '✦ 响应 Elena 调度：加速接驳前站留客';
        }
        break;
      }
      case 'swap_backup':
        // 备车 B-02（SOC 95%）顶班接替低电量车
        b.socPct = 95;
        b.intentText = '🔋 已完成备车 B-02 顶班换车（SOC 95%）';
        break;
      default:
        break;
    }
    if (d.action.type !== 'remind' && d.action.type !== 'none') {
      const themis = d.chain.find((c) => c.stage === 'Themis')?.text ?? '已通过 Themis 校验';
      cbRef.current.onAiDecision?.(`✦ ${auto ? 'AI 自动执行' : '管理者已采纳'}：${d.title}。${d.detail}`, themis);
    }
  };

  const updateDecision = (id: string, status: AiDecision['status']) => {
    decisionsRef.current = decisionsRef.current.map((x) => (x.id === id ? { ...x, status } : x));
    setDecisions(decisionsRef.current);
  };

  const handleAdopt = (id: string) => {
    const d = decisionsRef.current.find((x) => x.id === id);
    if (!d || d.status !== 'pending') return;
    executeDecision(d, false);
    updateDecision(id, 'adopted');
  };

  // 一键注入真实站段突发工况（突破传统静态监控，实时验证 AI 世界模型感知与决策）
  const injectIncident = (type: SegmentIncident['type']) => {
    const st = stateRef.current;
    const { segments } = getRoute179Data(st.direction);
    const b = st.buses[st.focusIdx] || st.buses[0];
    const segIdx = Math.min(segments.length - 1, Math.floor(b.pos));
    const seg = segments[segIdx];
    const u = b.pos - segIdx;
    // 把障碍放在当前聚焦车前方约 85–115m 处（若离站太近则放到下一段开头）
    const aheadM = type === 'accident' ? 110 : 88;
    const targetSegIdx = u * seg.lengthM + aheadM < seg.lengthM - 15 ? segIdx : (segIdx + 1) % segments.length;
    const targetSeg = segments[targetSegIdx];
    const atRatio =
      targetSegIdx === segIdx
        ? clamp((u * seg.lengthM + aheadM) / seg.lengthM, 0.15, 0.92)
        : clamp(aheadM / targetSeg.lengthM, 0.18, 0.65);

    const inc: SegmentIncident = {
      id: `${type}-${Date.now()}`,
      type,
      segIdx: type === 'pax_surge' ? segIdx : targetSegIdx,
      atRatio: type === 'pax_surge' ? 0.98 : atRatio,
      label: type === 'blocked_lane' ? '右侧违停占道' : type === 'accident' ? '前方事故缓行' : '轨道换乘大客流',
      severity: type === 'accident' ? 0.95 : 0.75,
      ttlSec: 180,
      reportedBy: b.vehicleId,
    };

    // 如果是轨道大客流，立刻给下游站台注入 +18 名候车乘客，并适当提高车内人数以触发留客预判
    if (type === 'pax_surge') {
      const nextStop = st.stops[Math.min(st.stops.length - 1, segIdx + 1)];
      if (nextStop) nextStop.waitingPax = Math.min(40, nextStop.waitingPax + 18);
      if (b.onboardPax < 42) b.onboardPax = 44;
    }

    st.incidents = [...st.incidents.filter((x) => !(x.segIdx === inc.segIdx && x.type === inc.type)), inc];
    setIncidentsUi([...st.incidents]);
    if (paused) setPaused(false);
  };

  const clearIncidents = () => {
    stateRef.current.incidents = [];
    setIncidentsUi([]);
  };

  useImperativeHandle(ref, () => ({
    getSnapshot: () => {
      const st = stateRef.current;
      const warnDrivers = st.buses.filter((b) => b.style !== 'good').map((b) => `${b.driverName}(${b.vehicleId})`);
      const avgSpeedKmh = Math.round(st.buses.reduce((s, b) => s + b.speedKmh, 0) / Math.max(1, st.buses.length));
      const maxWaterCm = Math.max(0, ...st.buses.map((b) => b.waterCm ?? 0));
      const top = [...st.stops.slice(0, -1)].sort((a, b) => b.waitingPax - a.waitingPax)[0];
      return {
        weather: st.weather,
        balanceScore: headwayBalanceScore(st.headways.length ? st.headways : computeHeadways(st.buses, st.direction)),
        warnDrivers,
        avgSpeedKmh,
        maxWaterCm: Math.round(maxWaterCm * 10) / 10,
        topStop: { name: top?.name ?? '轨道长生桥', pax: Math.round(top?.waitingPax ?? 0) },
        activeIncidents: st.incidents.length,
        autopilot: autopilotRef.current,
      };
    },
    fixAllWarnDrivers: () => {
      const fixed: string[] = [];
      stateRef.current.buses.forEach((b) => {
        if (b.style !== 'good') {
          b.style = 'good';
          b.paceBias = 0;
          b.complyScore = 93;
          fixed.push(`${b.driverName}(${b.vehicleId})`);
        }
      });
      setBusesUi(stateRef.current.buses.map((x) => ({ ...x })));
      return fixed;
    },
    setWeather: (w) => {
      setWeather(w);
    },
    setAutopilot: (on) => {
      setAutopilot(on);
    },
    injectScenario: (type) => {
      injectIncident(type);
    },
    setDirection: (dir) => {
      if (gpsReplayRef.current) setGpsReplay(false);
      switchDirection(dir);
    },
    setViewMode: (mode) => {
      setViewMode(mode);
    },
    setGpsReplay: (on) => {
      if (on !== gpsReplayRef.current) toggleGpsReplay();
    },
    setPaused: (p) => {
      setPaused(p);
    },
    setSimSpeed: (sp) => {
      setSimSpeed(sp);
    },
    focusBusByQuery: (query) => {
      const idx = stateRef.current.buses.findIndex(
        (b) => b.driverName.includes(query) || b.vehicleId.toLowerCase().includes(query.toLowerCase()),
      );
      if (idx >= 0) {
        setFocusIdx(idx);
        setSelectedSegIdx(null);
        const b = stateRef.current.buses[idx];
        return `${b.driverName} (${b.vehicleId})`;
      }
      return null;
    },
  }));

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let uiAcc = 0;
    let decAcc = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const st = stateRef.current;
      const stepDt = st.paused ? 0 : dt * 3.5 * st.simSpeed;
      if (!st.paused) {
        st.animT += dt * 2 * st.simSpeed;
        if (gpsReplayRef.current) {
          stepRealGpsReplay(st, stepDt);
        } else {
          stepTwinSim(
            st,
            dt,
            stepDt,
            mnemeRef.current,
            arrivalsRef.current,
            false,
            overridesRef.current,
            segObsRef.current,
            segEnterRef.current,
          );
          if (arrivalsRef.current.length > 60) {
            arrivalsRef.current = arrivalsRef.current.slice(-40);
          }
        }
      }

      if (fsdRef.current) drawFsdCanvas(fsdRef.current, st);
      if (ribRef.current) drawRibbonCanvas(ribRef.current, st);

      // AI 决策生成（约每 1.2s 推演一次全线） + 反事实快进刷新
      decAcc += dt;
      if (decAcc > 1.2 && !st.paused) {
        decAcc = 0;
        st.headways = computeHeadways(st.buses, st.direction);
        // 超过 5 分钟（仿真时间）未处理的建议自动过期，避免决策流堆积
        let expiredAny = false;
        decisionsRef.current = decisionsRef.current.map((x) => {
          if (x.status === 'pending' && st.simSec - x.createdSim > 300) {
            expiredAny = true;
            return { ...x, status: 'expired' };
          }
          return x;
        });
        if (expiredAny) setDecisions(decisionsRef.current);
        const pendingKeys = new Set(decisionsRef.current.filter((x) => x.status === 'pending').map((x) => x.key));
        const fresh = generateDecisions(st, formatSimClock(st.simSec).slice(0, 5), cooldownRef.current).filter((d) => !pendingKeys.has(d.key));
        if (fresh.length) {
          fresh.forEach((d) => {
            if (autopilotRef.current && d.status === 'pending' && d.confidence >= 0.85 && d.action.type !== 'notify') {
              executeDecision(d, true);
              d.status = 'auto';
            }
          });
          decisionsRef.current = [...fresh.reverse(), ...decisionsRef.current].slice(0, 40);
          setDecisions(decisionsRef.current);
        }
        setBalanceScore(headwayBalanceScore(st.headways));
        if (st.horizonMin > 0 && !gpsReplayRef.current) {
          setCfResult(runCounterfactualComparison(st, st.horizonMin, mnemeRef.current));
        }
        // 上报实时观测到的站段耗时样本给 Mneme 真闭环
        if (segObsRef.current.size > 0) {
          const obsList: MnemeLiveObs[] = [];
          segObsRef.current.forEach((o) => {
            const sorted = [...o.samples].sort((a, b) => a - b);
            const med = sorted[Math.floor(sorted.length / 2)];
            obsList.push({
              segmentId: o.segmentId,
              label: o.label,
              baseP50: o.baseP50,
              obsP50: med,
              count: o.samples.length,
            });
          });
          cbRef.current.onObservations?.(obsList.sort((a, b) => b.count - a.count).slice(0, 5));
        }
      }

      uiAcc += dt;
      if (uiAcc > 0.35) {
        uiAcc = 0;
        setSimClock(formatSimClock(st.simSec));
        setBusesUi(st.buses.map((x) => ({ ...x })));
        setStopsUi(st.stops.map((x) => ({ ...x })));
        setGlosaUi([...st.glosaByBus]);
        setIncidentsUi([...st.incidents]);
        setArrivalsUi(arrivalsRef.current.slice(-8).reverse());
        if (gpsReplayRef.current) setGpsSecUi(Math.round(st.simSec));
        const bal = headwayBalanceScore(st.headways.length ? st.headways : computeHeadways(st.buses, st.direction));
        const okCount = st.buses.filter((x) => x.style === 'good').length;
        const maxW = Math.max(0, ...st.buses.map((x) => x.waterCm ?? 0));
        const liveOt = computeLiveOnTimeRate(arrivalsRef.current, st.buses);
        cbRef.current.onMetrics?.({
          onTimeRate: liveOt.rate,
          onTimeSamples: liveOt.samples,
          balanceScore: bal,
          complyRate: Math.round((okCount / Math.max(1, st.buses.length)) * 100),
          weather: st.weather,
          maxWaterCm: Math.round(maxW * 10) / 10,
          busCount: st.buses.length,
          direction: st.direction,
        });
      }
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // 18段串联条点击与悬停命中检测
  const hitTestRibbon = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cv = ribRef.current;
    if (!cv) return { busIdx: null as number | null, segIdx: null as number | null, rx: 0 };
    const rect = cv.getBoundingClientRect();
    const rx = e.clientX - rect.left;
    const ry = e.clientY - rect.top;
    const { segments } = getRoute179Data(stateRef.current.direction);
    const n = segments.length;
    const { y, xOf } = getRibbonLayout(rect.width, rect.height, n);
    const st = stateRef.current;

    // 1. 优先命中车辆胶囊
    let hitBus: number | null = null;
    for (let i = st.buses.length - 1; i >= 0; i--) {
      const bx = xOf(st.buses[i].pos);
      if (Math.abs(rx - bx) <= 16 && ry >= y - 32 && ry <= y - 6) {
        hitBus = i;
        break;
      }
    }
    if (hitBus !== null) return { busIdx: hitBus, segIdx: null, rx };

    // 2. 其次命中站段
    const rawPos = ((rx - 28) / Math.max(1, rect.width - 56)) * n;
    if (rawPos >= 0 && rawPos < n && ry >= y - 14 && ry <= y + 26) {
      return { busIdx: null, segIdx: Math.floor(rawPos), rx };
    }
    return { busIdx: null, segIdx: null, rx };
  };

  const handleRibbonMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { busIdx, segIdx, rx } = hitTestRibbon(e);
    const st = stateRef.current;
    st.hoverBusIdx = busIdx;
    st.hoverSegIdx = segIdx;
    if (busIdx !== null) {
      const b = st.buses[busIdx];
      setHoverInfo({ text: `点击聚焦 ${b.vehicleId} · ${b.driverName} (${Math.round(b.speedKmh)} km/h)`, x: rx });
    } else if (segIdx !== null) {
      const { segments } = getRoute179Data(st.direction);
      const seg = segments[segIdx];
      const stop = st.stops[segIdx + 1];
      const wi = getSegmentWaterInfo(seg, st.weather);
      const waterTxt =
        st.weather === 'clear'
          ? ''
          : seg.tunnel
            ? ' · 隧道无积水'
            : ` · 积水 ${wi.depthCm.toFixed(1)}cm (限速 -${wi.penaltyPct}%)`;
      setHoverInfo({
        text: `#${seg.seq} ${seg.fromStop}→${seg.toStop} · P50 ${seg.p50Sec}s${waterTxt} · 候车 ${Math.round(stop?.waitingPax ?? 0)}人`,
        x: rx,
      });
    } else {
      setHoverInfo(null);
    }
  };

  const handleRibbonLeave = () => {
    stateRef.current.hoverBusIdx = null;
    stateRef.current.hoverSegIdx = null;
    setHoverInfo(null);
  };

  const handleRibbonClick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { busIdx, segIdx } = hitTestRibbon(e);
    if (busIdx !== null) {
      setFocusIdx(busIdx);
      setSelectedSegIdx(null);
    } else if (segIdx !== null) {
      setSelectedSegIdx((prev) => (prev === segIdx ? null : segIdx));
    }
  };

  const { segments: curSegments } = getRoute179Data(direction);
  const curBus = busesUi[focusIdx] || busesUi[0];
  const curBusSegIdx = Math.min(curSegments.length - 1, Math.floor(curBus.pos));
  const curBusSeg = curSegments[curBusSegIdx];
  const curWater = getSegmentWaterInfo(curBusSeg, weather);
  const inspectedSeg = selectedSegIdx !== null ? curSegments[selectedSegIdx] : curBusSeg;
  const inspectedWater = getSegmentWaterInfo(inspectedSeg, weather);
  const distToNextM = Math.max(0, Math.round((1 - (curBus.pos - curBusSegIdx)) * curBusSeg.lengthM));
  const etaNextSec = Math.max(5, Math.round(distToNextM / Math.max(3, curBus.speedKmh / 3.6)));
  const topStops = stopsUi.slice(0, -1).sort((a, b) => b.waitingPax - a.waitingPax).slice(0, 3);

  // 拉动平行未来滑块时，立刻运行真实双世界反事实快进仿真
  const handleHorizonChange = (min: number) => {
    setHorizonMin(min);
    stateRef.current.horizonMin = min;
    if (min > 0) {
      setCfResult(runCounterfactualComparison(stateRef.current, min, mnemeVersion));
    } else {
      setCfResult(null);
    }
  };

  // AI 预测：聚焦车下一重点站 ETA 概率分布
  const eta = predictNextKeyStop(curBus, { simSec: 0, weather, direction, paceOn, holdOn, buses: busesUi });
  const curGlosa = glosaUi[focusIdx] ?? null;
  const etaSvg = (() => {
    if (!eta) return null;
    const Wd = 168, Hd = 34;
    const range = eta.windowSec * 2;
    const xOf = (dev: number) => ((clamp(dev, -range, range) + range) / (range * 2)) * Wd;
    const pts: string[] = [];
    for (let i = 0; i <= 48; i++) {
      const dev = -range + (i / 48) * range * 2;
      const z = (dev - eta.devPred) / eta.sigma;
      const yv = Math.exp(-0.5 * z * z);
      pts.push(`${xOf(dev).toFixed(1)},${(Hd - 4 - yv * (Hd - 10)).toFixed(1)}`);
    }
    const prob = Math.round(eta.onTimeProb * 100);
    const col = prob >= 90 ? '#22c55e' : prob >= 75 ? '#f59e0b' : '#ef4444';
    return { Wd, Hd, xOf, pts: pts.join(' '), prob, col };
  })();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', background: 'var(--bg)' }}>
      {/* 精简单一顶栏：三视角 + 上下行 + 天气 + 实测GPS */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', padding: '6px 12px', borderBottom: '1px solid var(--border)', background: 'var(--card)', fontSize: 11, flexShrink: 0 }}>
        <div style={{ display: 'flex', borderRadius: 7, overflow: 'hidden', border: '1px solid var(--border)' }}>
          {([
            ['fsd', 'FSD 调度'],
            ['driver', '🚌 司机屏'],
            ['stop', '🚏 电子站牌'],
          ] as const).map(([m, label]) => (
            <button
              key={m}
              onClick={() => setViewMode(m)}
              style={{
                padding: '3px 9px',
                border: 'none',
                fontSize: 10.5,
                fontWeight: viewMode === m ? 700 : 400,
                background: viewMode === m ? 'var(--accent)' : 'transparent',
                color: viewMode === m ? 'var(--primary)' : 'var(--muted)',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', borderRadius: 7, overflow: 'hidden', border: '1px solid var(--border)' }}>
          {(['up', 'down'] as const).map((d) => (
            <button
              key={d}
              onClick={() => {
                if (gpsReplay) setGpsReplay(false);
                switchDirection(d);
              }}
              style={{
                padding: '3px 8px',
                border: 'none',
                fontSize: 10.5,
                fontWeight: direction === d ? 700 : 400,
                background: direction === d ? 'var(--primary)' : 'transparent',
                color: direction === d ? '#04101c' : 'var(--muted)',
              }}
            >
              {d === 'up' ? '↑ 上行(18段)' : '↓ 下行(20段)'}
            </button>
          ))}
        </div>

        <button
          onClick={toggleGpsReplay}
          title="切换为 2023-04-03 周一早高峰 gps_179.sqlite 真实 10s GPS 轨迹回放"
          style={{
            padding: '3px 8px',
            borderRadius: 6,
            fontSize: 10.5,
            fontWeight: 600,
            border: `1px solid ${gpsReplay ? '#4ade80' : 'var(--border)'}`,
            background: gpsReplay ? 'rgba(34,197,94,0.18)' : 'transparent',
            color: gpsReplay ? '#4ade80' : 'var(--muted)',
          }}
        >
          {gpsReplay ? '📡 04-03 实测GPS中' : '📡 实测GPS回放'}
        </button>

        {direction === 'down' && !gpsReplay && (
          <button
            onClick={toggleOriginDiscipline}
            style={{
              padding: '3px 8px',
              borderRadius: 6,
              fontSize: 10.5,
              fontWeight: 600,
              border: `1px solid ${originDiscipline ? 'var(--success)' : 'var(--error)'}`,
              background: originDiscipline ? 'rgba(34,197,94,0.14)' : 'rgba(239,68,68,0.16)',
              color: originDiscipline ? '#4ade80' : '#fca5a5',
            }}
          >
            {originDiscipline ? '🎯 明月沱始发 ±15s' : '⚠ 历史散漫 σ=110s'}
          </button>
        )}

        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 4 }}>
          {(['clear', 'rain', 'storm'] as const).map((w) => (
            <button
              key={w}
              onClick={() => setWeather(w)}
              style={{
                padding: '3px 8px',
                borderRadius: 6,
                fontSize: 10.5,
                border: `1px solid ${weather === w ? 'var(--primary)' : 'var(--border)'}`,
                background: weather === w ? 'var(--primary)' : 'var(--bg)',
                color: weather === w ? '#04101c' : 'var(--fg)',
              }}
            >
              {w === 'clear' ? '晴' : w === 'rain' ? '中雨' : '暴雨'}
            </button>
          ))}
        </div>
      </div>

      {/* 三视角主视口：FSD 3D 调度视角 / 司机车载屏 / 乘客电子站牌 */}
      {viewMode === 'driver' ? (
        <DriverHudView
          bus={curBus}
          seg={curBusSeg}
          distToNextM={distToNextM}
          etaNextSec={etaNextSec}
          simClock={simClock}
          glosa={curGlosa}
          eta={eta}
          water={curWater}
          weather={weather}
          gpsReplay={gpsReplay}
        />
      ) : viewMode === 'stop' ? (
        <PassengerBoardView
          stops={stopsUi}
          segments={curSegments}
          buses={busesUi}
          incidents={incidentsUi}
          weather={weather}
          direction={direction}
          simClock={simClock}
        />
      ) : (
      /* FSD 3D 视口（宽幅主舞台） */
      <div style={{ position: 'relative', height: 274, flexShrink: 0, background: '#070d19' }}>
        <canvas ref={fsdRef} style={{ width: '100%', height: '100%', display: 'block' }} />

        {/* 左上 HUD：聚焦车辆 */}
        <div style={{ position: 'absolute', left: 10, top: 10, background: 'rgba(8,13,24,0.84)', backdropFilter: 'blur(6px)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, padding: '8px 10px', width: 214 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
            <b>{curBus.vehicleId} · {curBus.driverName.slice(0, 3)}</b>
            <span style={{ color: curBus.style !== 'good' ? '#f87171' : '#4ade80', fontWeight: 600 }}>
              {curBus.style !== 'good' ? '⚠ 偏离车速' : '✓ 控速优良'}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
            <span className="num" style={{ fontSize: 24, fontWeight: 700 }}>{Math.round(curBus.speedKmh)}</span>
            <span style={{ fontSize: 10, opacity: 0.65 }}>km/h</span>
            <span className="num" style={{ marginLeft: 'auto', fontSize: 11, color: '#38bdf8' }}>建议 {curBus.recMin}–{curBus.recMax}</span>
          </div>
          <div style={{ fontSize: 11, opacity: 0.86, marginTop: 4 }}>{curBus.intentText}</div>
          {curGlosa && curBus.style !== 'good' && (
            <div style={{ fontSize: 10.5, marginTop: 3, color: '#fbbf24' }}>✦ AI 建议：{curGlosa.text}（司机未遵循）</div>
          )}
        </div>

        {/* 右上 HUD：当前站段 + 模拟时钟 + 距下站 */}
        <div style={{ position: 'absolute', right: 10, top: 10, background: 'rgba(8,13,24,0.84)', backdropFilter: 'blur(6px)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, padding: '6px 10px', textAlign: 'right' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
            {curBusSeg.tunnel && (
              <span style={{ fontSize: 9.5, padding: '1px 5px', borderRadius: 4, background: 'rgba(251,191,36,0.18)', color: '#fbbf24', fontWeight: 600 }}>隧道</span>
            )}
            <span style={{ fontSize: 11, fontWeight: 600 }}>{curBusSeg.fromStop} → {curBusSeg.toStop}</span>
          </div>
          <div className="num" style={{ fontSize: 10, opacity: 0.72, marginTop: 2 }}>
            {curBusSeg.lengthM}m · P50 {mnemeVersion === 'v2.1' && curBusSeg.seq === 1 ? 120 : curBusSeg.p50Sec}s · σ {curBusSeg.sdSec}s
            {mnemeVersion === 'v2.1' && (curBusSeg.seq === 1 || curBusSeg.seq === 11) && (
              <span style={{ color: '#c4b5fd', marginLeft: 4 }}>v2.1</span>
            )}
          </div>
          <div className="num" style={{ fontSize: 10, color: '#38bdf8', marginTop: 2 }}>
            {simClock} · 距下站 {distToNextM}m（约 {etaNextSec}s）
          </div>
          {weather !== 'clear' && (
            <div
              className="num"
              style={{
                marginTop: 4,
                display: 'inline-block',
                fontSize: 10,
                fontWeight: 600,
                padding: '1px 6px',
                borderRadius: 5,
                background: curBusSeg.tunnel
                  ? 'rgba(34,197,94,0.16)'
                  : curWater.depthCm >= 15
                    ? 'rgba(239,68,68,0.22)'
                    : curWater.depthCm >= 8
                      ? 'rgba(245,158,11,0.22)'
                      : 'rgba(56,189,248,0.16)',
                color: curBusSeg.tunnel
                  ? '#4ade80'
                  : curWater.depthCm >= 15
                    ? '#fca5a5'
                    : curWater.depthCm >= 8
                      ? '#fcd34d'
                      : '#7dd3fc',
                border: `1px solid ${
                  curBusSeg.tunnel
                    ? 'rgba(34,197,94,0.35)'
                    : curWater.depthCm >= 15
                      ? 'rgba(239,68,68,0.45)'
                      : curWater.depthCm >= 8
                        ? 'rgba(245,158,11,0.4)'
                        : 'rgba(56,189,248,0.3)'
                }`,
              }}
            >
              {curBusSeg.tunnel
                ? '✓ 隧道无积水 · 正常巡航'
                : curWater.depthCm >= 15
                  ? `🌊 深积水 ${curWater.depthCm.toFixed(1)}cm (假设) · 降速 -${curWater.penaltyPct}%`
                  : `💧 积水 ${curWater.depthCm.toFixed(1)}cm (假设) · 降速 -${curWater.penaltyPct}%`}
            </div>
          )}
        </div>

        {/* 左下浮层（播放条上方）：AI 预测下一重点站到站概率分布，避开右侧主车 */}
        {eta && etaSvg && (
          <div style={{ position: 'absolute', left: 10, bottom: 42, width: 188, background: 'rgba(8,13,24,0.86)', backdropFilter: 'blur(6px)', border: '1px solid rgba(167,139,250,0.4)', borderRadius: 10, padding: '6px 10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: 10.5 }}>
              <span style={{ color: 'var(--mneme)', fontWeight: 600 }}>✦ ★{eta.stopName} 到站预测</span>
              <b className="num" style={{ color: etaSvg.col, fontSize: 13 }}>{etaSvg.prob}%</b>
            </div>
            <svg width={etaSvg.Wd} height={etaSvg.Hd} style={{ display: 'block', marginTop: 2 }}>
              <rect x={etaSvg.xOf(-eta.windowSec)} y={2} width={etaSvg.xOf(eta.windowSec) - etaSvg.xOf(-eta.windowSec)} height={etaSvg.Hd - 6} fill="rgba(34,197,94,0.14)" stroke="rgba(34,197,94,0.45)" strokeDasharray="3 2" rx={3} />
              <polyline points={etaSvg.pts} fill="none" stroke={etaSvg.col} strokeWidth={1.8} />
              <line x1={etaSvg.xOf(eta.devPred)} x2={etaSvg.xOf(eta.devPred)} y1={2} y2={etaSvg.Hd - 4} stroke="#f8fafc" strokeWidth={1.2} />
              <line x1={etaSvg.xOf(0)} x2={etaSvg.xOf(0)} y1={etaSvg.Hd - 6} y2={etaSvg.Hd - 2} stroke="#94a3b8" />
            </svg>
            <div className="num" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9.5, color: 'var(--muted)' }}>
              <span>早 {Math.round(eta.earlyProb * 100)}%</span>
              <span style={{ color: 'var(--fg)' }}>偏差 {eta.devPred > 0 ? '+' : ''}{eta.devPred}s ±{eta.sigma}s</span>
              <span>晚 {Math.round(eta.lateProb * 100)}%</span>
            </div>
          </div>
        )}

        {/* 左下浮层：播放/倍速控件（避开右侧公交车道与 GPS 环） */}
        <div style={{ position: 'absolute', left: 10, bottom: 10, display: 'flex', gap: 4, background: 'rgba(8,13,24,0.84)', backdropFilter: 'blur(6px)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, padding: '3px 5px' }}>
          <button
            onClick={() => setPaused((p) => !p)}
            style={{ background: paused ? 'var(--primary)' : 'transparent', color: paused ? '#04101c' : 'var(--fg)', border: 'none', borderRadius: 5, padding: '2px 7px', fontSize: 10.5, fontWeight: 600 }}
          >
            {paused ? '▶ 继续' : '⏸ 暂停'}
          </button>
          {([1, 2, 4] as const).map((sp) => (
            <button
              key={sp}
              onClick={() => setSimSpeed(sp)}
              className="num"
              style={{
                background: simSpeed === sp ? 'rgba(56,189,248,0.22)' : 'transparent',
                color: simSpeed === sp ? '#38bdf8' : 'var(--muted)',
                border: 'none',
                borderRadius: 5,
                padding: '2px 6px',
                fontSize: 10.5,
                fontWeight: simSpeed === sp ? 700 : 400,
              }}
            >
              {sp}x
            </button>
          ))}
        </div>
      </div>
      )}

      {/* 群体感知 V2X 实时共享条（不遮挡 3D 画面，跨车同步站段活体阻抗） */}
      {incidentsUi.length > 0 && (
        <div style={{ padding: '5px 12px', background: 'rgba(245,158,11,0.1)', borderTop: '1px solid rgba(245,158,11,0.35)', display: 'flex', alignItems: 'center', gap: 8, fontSize: 10.5 }}>
          <span style={{ color: '#fbbf24', fontWeight: 700, flexShrink: 0 }}>📡 群体感知广播</span>
          <span style={{ color: 'var(--fg)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
            {incidentsUi.map((inc) => {
              const s = curSegments[inc.segIdx];
              return `${inc.reportedBy ?? '前车'} 共享 ${s?.fromStop ?? ''}→${s?.toStop ?? ''}「${inc.label}」`;
            }).join(' · ')}
          </span>
          <span className="num" style={{ color: 'var(--muted)', flexShrink: 0 }}>已同步全线后车 ETA</span>
        </div>
      )}

      {/* 实测 GPS 回放时间轴（gpsReplay 时替换推演滑块，支持直接拖到 07:35–08:05 任意时刻） */}
      {gpsReplay ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px', borderTop: '1px solid rgba(34,197,94,0.35)', borderBottom: '1px solid var(--border)', background: 'rgba(34,197,94,0.06)', fontSize: 11 }}>
          <span style={{ color: '#4ade80', fontWeight: 600 }}>📡 04-03 早高峰 GPS 时间轴</span>
          <input
            type="range"
            min={REAL_GPS_REPLAY_META.startSec}
            max={REAL_GPS_REPLAY_META.endSec}
            step={10}
            value={clamp(gpsSecUi, REAL_GPS_REPLAY_META.startSec, REAL_GPS_REPLAY_META.endSec)}
            onChange={(e) => {
              const sec = +e.target.value;
              setGpsSecUi(sec);
              stateRef.current.simSec = sec;
              stepRealGpsReplay(stateRef.current, 0);
              setSimClock(formatSimClock(sec));
              setBusesUi(stateRef.current.buses.map((x) => ({ ...x })));
            }}
            style={{ flex: 1 }}
          />
          <span className="num" style={{ width: 58, textAlign: 'right', color: '#4ade80', fontWeight: 600 }}>
            {formatSimClock(gpsSecUi)}
          </span>
        </div>
      ) : (
      /* 平行未来推演滑块 */
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)', fontSize: 11 }}>
        <span style={{ color: 'var(--mneme)', fontWeight: 600 }}>✦ 平行未来推演</span>
        <span style={{ fontSize: 9.5, padding: '0 5px', borderRadius: 4, background: 'rgba(167,139,250,0.14)', color: '#c4b5fd' }}>双世界实跑</span>
        <input type="range" min={0} max={30} step={5} value={horizonMin} onChange={(e) => handleHorizonChange(+e.target.value)} style={{ flex: 1 }} />
        <span className="num" style={{ width: 62, textAlign: 'right', color: horizonMin ? 'var(--mneme)' : 'var(--muted)', fontWeight: horizonMin ? 600 : 400 }}>
          {horizonMin ? `未来 +${horizonMin}分` : '此刻实况'}
        </span>
      </div>
      )}

      {/* 平行未来真反事实对比卡片（克隆两份仿真世界快进实跑统计） */}
      {horizonMin > 0 && cfResult && (
        <div style={{ padding: '8px 12px', background: 'rgba(167,139,250,0.07)', borderBottom: '1px solid var(--border)', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, fontSize: 11 }}>
          <div style={{ padding: '6px 8px', borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)' }}>
            <div style={{ color: 'var(--muted)', fontSize: 10 }}>
              重点站兑现（实跑 n={cfResult.aiArrivals}/{cfResult.rawArrivals}）
            </div>
            <div className="num" style={{ marginTop: 3, display: 'flex', alignItems: 'baseline', gap: 5 }}>
              <b style={{ color: 'var(--success)', fontSize: 13 }}>{cfResult.aiOnTimePct.toFixed(1)}%</b>
              <span style={{ color: 'var(--muted)', fontSize: 10 }}>vs</span>
              <span style={{ color: 'var(--error)', textDecoration: 'line-through', fontSize: 11 }}>{cfResult.rawOnTimePct.toFixed(1)}%</span>
            </div>
          </div>
          <div style={{ padding: '6px 8px', borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)' }}>
            <div style={{ color: 'var(--muted)', fontSize: 10 }}>峰值站台积压（AI vs 无干预）</div>
            <div className="num" style={{ marginTop: 3, display: 'flex', alignItems: 'baseline', gap: 5 }}>
              <b style={{ color: 'var(--primary)', fontSize: 13 }}>{cfResult.aiMaxWait}人</b>
              <span style={{ color: 'var(--muted)', fontSize: 10 }}>vs</span>
              <span style={{ color: 'var(--warning)', fontSize: 11 }}>{cfResult.rawMaxWait}人</span>
            </div>
          </div>
          <div style={{ padding: '6px 8px', borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)' }}>
            <div style={{ color: 'var(--muted)', fontSize: 10 }}>聚焦车偏差（AI vs 无干预）</div>
            <div className="num" style={{ marginTop: 3, display: 'flex', alignItems: 'baseline', gap: 5 }}>
              <b style={{ color: 'var(--success)', fontSize: 13 }}>{cfResult.aiFocusDevSec >= 0 ? '+' : ''}{cfResult.aiFocusDevSec}s</b>
              <span style={{ color: 'var(--muted)', fontSize: 10 }}>vs</span>
              <span style={{ color: 'var(--error)', fontSize: 11 }}>{cfResult.rawFocusDevSec >= 0 ? '+' : ''}{cfResult.rawFocusDevSec}s</span>
            </div>
          </div>
        </div>
      )}

      {/* 18段可交互串联条 */}
      <div style={{ position: 'relative', height: 102, flexShrink: 0, borderBottom: '1px solid var(--border)', padding: '2px 6px' }}>
        <canvas
          ref={ribRef}
          onPointerMove={handleRibbonMove}
          onPointerLeave={handleRibbonLeave}
          onClick={handleRibbonClick}
          style={{ width: '100%', height: '100%', display: 'block', cursor: hoverInfo ? 'pointer' : 'default' }}
        />
        {hoverInfo && (
          <div
            style={{
              position: 'absolute',
              top: 4,
              left: clamp(hoverInfo.x - 110, 8, 220),
              pointerEvents: 'none',
              background: 'rgba(7,13,25,0.94)',
              border: '1px solid var(--primary)',
              borderRadius: 6,
              padding: '2px 8px',
              fontSize: 10.5,
              whiteSpace: 'nowrap',
              color: 'var(--fg)',
              zIndex: 5,
            }}
          >
            {hoverInfo.text}
          </div>
        )}
        <div style={{ position: 'absolute', left: 10, bottom: 3, fontSize: 9.5, color: 'var(--muted)', pointerEvents: 'none' }}>
          点击车辆胶囊切换视角 · 点击站段查看 Mneme 档案 · 下方柱条=候车积压
        </div>
      </div>

      {/* 下半屏双栏驾驶舱：左=Elena实时决策流（零滚动首屏可见），右=车队/候车到站/站段开关 */}
      <div className="twin-cockpit" style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '1.15fr 1fr', gap: 10, padding: 10, overflow: 'hidden' }}>
        {/* 左栏：Elena 实时决策流 */}
        <div style={{ overflow: 'auto', minHeight: 0, paddingRight: 2 }}>
          <AiDecisionFeed
            decisions={decisions}
            autopilot={autopilot}
            balanceScore={balanceScore}
            onToggleAutopilot={() => setAutopilot((a) => !a)}
            onAdopt={handleAdopt}
            onDismiss={(id) => updateDecision(id, 'dismissed')}
            onFocusBus={(idx) => { setFocusIdx(idx); setSelectedSegIdx(null); }}
          />
        </div>

        {/* 右栏：紧凑三标签运营检视器（在途车队 / 候车与到站 / 站段与演练） */}
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, borderRadius: 10, background: 'var(--card)', border: '1px solid var(--border)', overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 8px', borderBottom: '1px solid var(--border)', background: 'var(--bg)', flexShrink: 0 }}>
            {([
              ['fleet', `在途车队 (${busesUi.length})`],
              ['stops', `候车与到站 (${arrivalsUi.length})`],
              ['controls', '站段与控制'],
            ] as const).map(([tid, label]) => (
              <button
                key={tid}
                onClick={() => setDeckTab(tid)}
                style={{
                  padding: '3px 8px',
                  borderRadius: 6,
                  border: 'none',
                  fontSize: 11,
                  fontWeight: deckTab === tid ? 600 : 400,
                  background: deckTab === tid ? 'var(--accent)' : 'transparent',
                  color: deckTab === tid ? 'var(--primary)' : 'var(--muted)',
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div style={{ flex: 1, overflow: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {deckTab === 'fleet' && (
              <>
                {busesUi.map((b, idx) => {
                  const bad = b.style !== 'good';
                  return (
                    <div
                      key={b.vehicleId}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '6px 8px',
                        borderRadius: 8,
                        background: idx === focusIdx ? 'var(--accent)' : 'var(--bg)',
                        border: `1px solid ${bad ? 'rgba(239,68,68,0.5)' : 'var(--border)'}`,
                      }}
                    >
                      <button
                        onClick={() => {
                          setFocusIdx(idx);
                          setSelectedSegIdx(null);
                        }}
                        style={{ background: 'none', border: 'none', textAlign: 'left', flex: 1, display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}
                      >
                        <span style={{ color: bad ? 'var(--error)' : 'var(--success)', fontWeight: 700 }}>{bad ? '⚠' : '✓'}</span>
                        <b>{b.driverName}</b>
                        <span className="num" style={{ color: 'var(--muted)', fontSize: 11 }}>
                          {b.vehicleId} · {Math.round(b.speedKmh)}km/h · {b.onboardPax}人
                        </span>
                        <span
                          className="num"
                          style={{
                            fontSize: 9.5,
                            padding: '0 4px',
                            borderRadius: 4,
                            background: (b.socPct ?? 80) <= 28 ? 'rgba(239,68,68,0.2)' : 'rgba(52,211,153,0.12)',
                            color: (b.socPct ?? 80) <= 28 ? '#fca5a5' : '#6ee7b7',
                          }}
                        >
                          🔋{Math.round(b.socPct ?? 80)}%
                        </span>
                        {weather !== 'clear' && (
                          <span
                            className="num"
                            style={{
                              fontSize: 9.5,
                              padding: '0px 5px',
                              borderRadius: 4,
                              background:
                                (b.waterCm ?? 0) >= 15
                                  ? 'rgba(239,68,68,0.2)'
                                  : (b.waterCm ?? 0) >= 8
                                    ? 'rgba(245,158,11,0.2)'
                                    : 'rgba(56,189,248,0.14)',
                              color:
                                (b.waterCm ?? 0) >= 15
                                  ? '#fca5a5'
                                  : (b.waterCm ?? 0) >= 8
                                    ? '#fcd34d'
                                    : '#7dd3fc',
                            }}
                          >
                            {(b.waterCm ?? 0) <= 0.1
                              ? '隧道干路'
                              : `${(b.waterCm ?? 0) >= 15 ? '🌊' : '💧'}${(b.waterCm ?? 0).toFixed(0)}cm (-${b.waterPenaltyPct ?? 0}%)`}
                          </span>
                        )}
                      </button>
                      {bad ? (
                        <button
                          onClick={() => {
                            const realBus = stateRef.current.buses[idx];
                            realBus.style = 'good';
                            realBus.paceBias = 0;
                            realBus.complyScore = 92;
                            onRemindDriver(realBus);
                          }}
                          style={{ background: 'var(--error)', color: '#fff', border: 'none', borderRadius: 6, padding: '2px 8px', fontSize: 11, fontWeight: 600 }}
                        >
                          群里提醒
                        </button>
                      ) : (
                        <span className="num" style={{ color: 'var(--success)', fontSize: 11, fontWeight: 600 }}>遵循 {b.complyScore}%</span>
                      )}
                    </div>
                  );
                })}
                <div style={{ padding: 7, borderRadius: 8, background: 'var(--bg)', border: `1px solid ${selectedSegIdx !== null ? 'var(--primary)' : 'var(--border)'}`, marginTop: 2 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10.5, marginBottom: 2 }}>
                    <span style={{ fontWeight: 600 }}>
                      {selectedSegIdx !== null ? `选定站段 #${inspectedSeg.seq}` : '聚焦站段'} · {inspectedSeg.fromStop} → {inspectedSeg.toStop}
                    </span>
                    {selectedSegIdx !== null && (
                      <button
                        onClick={() => setSelectedSegIdx(null)}
                        style={{ background: 'rgba(56,189,248,0.16)', color: 'var(--primary)', border: 'none', borderRadius: 4, padding: '1px 5px', fontSize: 9.5 }}
                      >
                        跟随车辆
                      </button>
                    )}
                  </div>
                  <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>主导：{inspectedSeg.dominantFactor} · <span style={{ color: 'var(--success)' }}>杠杆：{inspectedSeg.controlLever}</span></div>
                </div>
              </>
            )}

            {deckTab === 'stops' && (
              <>
                <div style={{ padding: 8, borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)' }}>
                  <div style={{ fontWeight: 600, fontSize: 11, marginBottom: 4 }}>候车积压 Top 3（179 实测刷卡客流权重）</div>
                  {topStops.map((s) => (
                    <div key={s.index} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, padding: '2px 0' }}>
                      <span>{s.isKey ? '★ ' : ''}{s.name}</span>
                      <b className="num" style={{ color: s.waitingPax >= 14 ? 'var(--warning)' : 'var(--primary)' }}>{Math.round(s.waitingPax)}人</b>
                    </div>
                  ))}
                </div>
                <div style={{ padding: 8, borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ fontWeight: 600, fontSize: 11 }}>📋 重点站真实到站记录（实统口径）</div>
                  {arrivalsUi.length === 0 ? (
                    <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>等待车辆抵达下一重点站（可点左下 4x 加速积累样本）。</div>
                  ) : (
                    arrivalsUi.map((rec, i) => (
                      <div
                        key={`${rec.simSec}-${rec.vehicleId}-${i}`}
                        className="num"
                        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10.5, padding: '3px 6px', borderRadius: 6, background: 'var(--card)' }}
                      >
                        <span>
                          <span style={{ color: 'var(--muted)', marginRight: 5 }}>{formatSimClock(rec.simSec).slice(0, 5)}</span>
                          <b>{rec.vehicleId}</b> → ★{rec.stopName}
                        </span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span>{rec.devSec >= 0 ? `+${rec.devSec}s` : `${rec.devSec}s`}</span>
                          <span style={{ fontWeight: 700, color: rec.onTime ? 'var(--success)' : 'var(--error)' }}>
                            {rec.onTime ? '✓ 兑现' : '✕ 越窗'}
                          </span>
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}

            {deckTab === 'controls' && (
              <>
                <div style={{ padding: 8, borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)' }}>
                  <div style={{ fontWeight: 600, fontSize: 11, marginBottom: 6 }}>AI 策略开关与图层</div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {[
                      ['建议车速', paceOn, () => setPaceOn(!paceOn), '#38bdf8'],
                      ['对比GPS', showGps, () => setShowGps(!showGps), '#f59e0b'],
                      ['防早到驻站', holdOn, () => setHoldOn(!holdOn), '#22c55e'],
                      ['AI感知', aiPerception, () => setAiPerception(!aiPerception), '#a78bfa'],
                    ].map(([label, on, fn, col]) => (
                      <button
                        key={label as string}
                        onClick={fn as () => void}
                        style={{
                          padding: '3px 9px',
                          borderRadius: 99,
                          fontSize: 11,
                          border: `1px solid ${on ? (col as string) : 'var(--border)'}`,
                          background: on ? 'rgba(56,189,248,0.12)' : 'var(--card)',
                        }}
                      >
                        ● {label as string}
                      </button>
                    ))}
                  </div>
                </div>
                <div style={{ padding: 8, borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)' }}>
                  <div style={{ fontWeight: 600, fontSize: 11, marginBottom: 6 }}>⚡ 单项站段工况注入</div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button onClick={() => injectIncident('blocked_lane')} style={{ padding: '3px 8px', borderRadius: 6, border: '1px solid rgba(245,158,11,0.45)', background: 'rgba(245,158,11,0.1)', color: '#fcd34d', fontSize: 10.5 }}>🚧 违停占道</button>
                    <button onClick={() => injectIncident('pax_surge')} style={{ padding: '3px 8px', borderRadius: 6, border: '1px solid rgba(167,139,250,0.45)', background: 'rgba(167,139,250,0.1)', color: '#ddd6fe', fontSize: 10.5 }}>🚇 轨道大客流</button>
                    <button onClick={() => injectIncident('accident')} style={{ padding: '3px 8px', borderRadius: 6, border: '1px solid rgba(239,68,68,0.45)', background: 'rgba(239,68,68,0.1)', color: '#fca5a5', fontSize: 10.5 }}>🚨 事故缓行</button>
                    {incidentsUi.length > 0 && (
                      <button onClick={clearIncidents} style={{ padding: '3px 8px', borderRadius: 6, border: '1px solid var(--border)', background: 'transparent', color: 'var(--muted)', fontSize: 10.5 }}>↺ 清空 ({incidentsUi.length})</button>
                    )}
                  </div>
                </div>
                <div style={{ padding: 8, borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)' }}>
                  <div style={{ fontWeight: 600, fontSize: 11, marginBottom: 3 }}>
                    Mneme 站段档案 ({mnemeVersion === 'v2.1' ? 'v2.1' : inspectedSeg.version}) · {inspectedSeg.fromStop} → {inspectedSeg.toStop}
                  </div>
                  <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>主导：{inspectedSeg.dominantFactor}</div>
                  <div style={{ fontSize: 10.5, color: 'var(--success)', marginTop: 2 }}>杠杆：{inspectedSeg.controlLever}</div>
                  {weather !== 'clear' && (
                    <div className="num" style={{ fontSize: 10.5, color: inspectedWater.depthCm >= 15 ? '#fca5a5' : '#7dd3fc', marginTop: 3 }}>
                      水情(假设)：{inspectedSeg.tunnel ? '隧道无积水' : `${inspectedWater.depthCm.toFixed(1)}cm（降速 -${inspectedWater.penaltyPct}%）`} · {inspectedSeg.waterNote}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});
