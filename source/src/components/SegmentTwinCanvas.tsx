import {createPortal} from 'react-dom';
import {DecisionStudio} from './DecisionStudio';
import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { AutonomyLevel } from './AiDecisionFeed';
import { detectProactiveTasks, generateSelfReflections, type ProactiveTask, type SelfReflection } from './agenticEngine';
import { CorridorNeuralCanvas } from './CorridorNeuralCanvas';
import { DriverHudView } from './DriverHudView';
import { ElenaBrainCanvas } from './ElenaBrainCanvas';
import { PassengerBoardView } from './PassengerBoardView';
import { TimeSpaceView, type TrajectoryPoint } from './TimeSpaceView';
import {
  computeGlosa,
  computeHeadways,
  generateDecisions,
  headwayBalanceScore,
  predictNextKeyStop,
  type AiDecision,
  type GlosaAdvice,
  type Headway,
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

export type PlaybookId = 'normal' | 'blocked' | 'surge' | 'storm' | 'gps';

interface Props {
  dock?: HTMLDivElement|null;
  mnemeVersion?: 'v2.0' | 'v2.1';
  liveP50Overrides?: Record<string, number>;
  onRemindDriver: (bus: TwinVehicleFrame) => void;
  onAiDecision?: (text: string, themis: string) => void;
  onMetrics?: (m: LiveKpiMetrics) => void;
  onObservations?: (obs: MnemeLiveObs[]) => void;
  onAskElena?: (question: string) => void;
  onTriggerCrisis?: () => void;
  onOpenPanel?: (tab: 'chat' | 'themis' | 'mneme') => void;
  externalPulse?: { zone: 'thought' | 'brake' | 'memory'; label: string; nonce: number } | null;
  crisisMode?: boolean;
  activePlaybook?: PlaybookId;
  tourRunning?: boolean;
  tourLabel?: string;
  voiceOn?: boolean;
  narratorLine?: string | null;
  onSelectPlaybook?: (id: PlaybookId) => void;
  onToggleTour?: () => void;
  onToggleVoice?: () => void;
  onDismissNarrator?: () => void;
  onApplyReflection?: (segmentId: string, newP50: number, summary: string) => void;
}

export const SegmentTwinCanvas = forwardRef<TwinControlHandle, Props>(({ dock, mnemeVersion = 'v2.0', liveP50Overrides, onRemindDriver, onAiDecision, onMetrics, onObservations, onAskElena, onTriggerCrisis, onOpenPanel, externalPulse, crisisMode = false, activePlaybook = 'normal', tourRunning = false, tourLabel, voiceOn = false, narratorLine = null, onSelectPlaybook, onToggleTour, onToggleVoice, onDismissNarrator, onApplyReflection }, ref) => {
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
  const [viewMode, setViewMode] = useState<'tri' | 'brain' | 'corridor' | 'fsd' | 'driver' | 'stop' | 'timespace'>('tri');
  const [headwaysUi, setHeadwaysUi] = useState<Headway[]>([]);
  const [gpsReplay, setGpsReplay] = useState(false);
  const [simClock, setSimClock] = useState('07:45:00');
  const [simSecUi, setSimSecUi] = useState(7 * 3600 + 45 * 60);
  const [busesUi, setBusesUi] = useState<TwinVehicleFrame[]>(() => createInitialBuses());
  const [stopsUi, setStopsUi] = useState<StopState[]>(() => ROUTE_179_STOPS.map((s) => ({ ...s })));
  const [aiPerception, setAiPerception] = useState(true);
  const [autonomyLevel, setAutonomyLevel] = useState<AutonomyLevel>('L4');
  const [decisions, setDecisions] = useState<AiDecision[]>([]);
  const [glosaUi, setGlosaUi] = useState<Array<GlosaAdvice | null>>([]);
  const [balanceScore, setBalanceScore] = useState(100);
  const [incidentsUi, setIncidentsUi] = useState<SegmentIncident[]>([]);
  const [cfResult, setCfResult] = useState<CounterfactualResult | null>(null);
  const [arrivalsUi, setArrivalsUi] = useState<KeyArrivalRecord[]>([]);
  const [gpsSecUi, setGpsSecUi] = useState(REAL_GPS_REPLAY_META.startSec);
  const [deckTab, setDeckTab] = useState<'ai' | 'fleet' | 'stops' | 'controls'>('ai');
  const [dismissedProactive, setDismissedProactive] = useState<string[]>([]);
  const [autoProactiveLog, setAutoProactiveLog] = useState<Array<{ id: string; title: string; detail: string; receipt: string; actionType: ProactiveTask['actionType']; busIdx?: number }>>([]);
  const [appliedReflections, setAppliedReflections] = useState<string[]>([]);
  const [obsUi, setObsUi] = useState<MnemeLiveObs[]>([]);
  const [localPulse, setLocalPulse] = useState<{ zone: 'thought' | 'brake' | 'memory'; label: string; nonce: number } | null>(null);
  const activeBrainPulse =
    localPulse && externalPulse
      ? localPulse.nonce >= externalPulse.nonce
        ? localPulse
        : externalPulse
      : localPulse ?? externalPulse ?? null;
  const triggerLocalPulse = (zone: 'thought' | 'brake' | 'memory', label: string) => {
    setLocalPulse({ zone, label, nonce: Date.now() + Math.random() });
  };

  const seedTrajectories = (buses: TwinVehicleFrame[], simSec: number, dir: RouteDirection) => {
    const segs = getRoute179Data(dir).segments;
    const out: Record<string, TrajectoryPoint[]> = {};
    buses.forEach((b) => {
      const pts: TrajectoryPoint[] = [];
      let p = b.pos;
      // 反向生成过去 6 分钟基线轨迹，打开时空图即刻可读
      for (let dt = 0; dt <= 360; dt += 30) {
        pts.unshift({ simSec: simSec - dt, pos: Math.max(0, p) });
        const seg = segs[Math.min(segs.length - 1, Math.max(0, Math.floor(p)))];
        const mul = b.style === 'fast' ? 1.15 : b.style === 'slow' ? 0.85 : 1.0;
        p -= ((seg.lengthM / seg.p50Sec) * mul * 30) / seg.lengthM;
        if (p < 0) break;
      }
      out[b.vehicleId] = pts;
    });
    return out;
  };

  const trajRef = useRef<Record<string, TrajectoryPoint[]>>({});
  if (Object.keys(trajRef.current).length === 0) {
    trajRef.current = seedTrajectories(createInitialBuses('up'), 7 * 3600 + 45 * 60, 'up');
  }
  const [trajUi, setTrajUi] = useState<Record<string, TrajectoryPoint[]>>(() => trajRef.current);

  const arrivalsRef = useRef<KeyArrivalRecord[]>([]);
  const segObsRef = useRef<Map<string, SegObservation>>(new Map());
  const segEnterRef = useRef<number[]>([0, 0, 0, 0, 0]);
  const gpsReplayRef = useRef(false);
  gpsReplayRef.current = gpsReplay;
  const overridesRef = useRef(liveP50Overrides);
  overridesRef.current = liveP50Overrides;
  const decisionsRef = useRef<AiDecision[]>([]);
  const cooldownRef = useRef(new Map<string, number>());
  const autonomyRef = useRef<AutonomyLevel>('L4');
  const cbRef = useRef({ onRemindDriver, onAiDecision, onMetrics, onObservations });
  cbRef.current = { onRemindDriver, onAiDecision, onMetrics, onObservations };
  const mnemeRef = useRef(mnemeVersion);
  mnemeRef.current = mnemeVersion;
  autonomyRef.current = autonomyLevel;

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
    resetDecisions();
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
    trajRef.current = seedTrajectories(st.buses, st.simSec, dir);
    setTrajUi({ ...trajRef.current });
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

  const resetDecisions = () => {
    decisionsRef.current = [];
    setDecisions([]);
    cooldownRef.current.clear();
    handleHorizonChange(0);
  };

  const toggleGpsReplay = () => {
    resetDecisions();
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

  const handleAdoptAll = () => {
    const pendings = decisionsRef.current.filter((x) => x.status === 'pending');
    pendings.forEach((d) => executeDecision(d, false));
    if (pendings.length) {
      decisionsRef.current = decisionsRef.current.map((x) => (x.status === 'pending' ? { ...x, status: 'adopted' } : x));
      setDecisions(decisionsRef.current);
    }
    return pendings.length;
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
      const { segments: segs } = getRoute179Data(st.direction);
      const fb = st.buses[st.focusIdx] ?? st.buses[0];
      const fSeg = segs[Math.min(segs.length - 1, Math.max(0, Math.floor(fb.pos)))];
      const fWater = getSegmentWaterInfo(fSeg, st.weather);
      return {
        weather: st.weather,
        balanceScore: headwayBalanceScore(st.headways.length ? st.headways : computeHeadways(st.buses, st.direction)),
        warnDrivers,
        avgSpeedKmh,
        maxWaterCm: Math.round(maxWaterCm * 10) / 10,
        topStop: { name: top?.name ?? '轨道长生桥', pax: Math.round(top?.waitingPax ?? 0) },
        activeIncidents: st.incidents.length,
        autopilot: autonomyRef.current === 'L4',
        focusSummary: {
          vehicleId: fb.vehicleId,
          driverName: fb.driverName,
          speedKmh: Math.round(fb.speedKmh),
          recMin: fb.recMin,
          recMax: fb.recMax,
          socPct: Math.round(fb.socPct ?? 80),
          complyScore: fb.complyScore,
          segmentLabel: `${fSeg.fromStop}→${fSeg.toStop}`,
          dominantFactor: fSeg.dominantFactor,
          controlLever: fSeg.controlLever,
          waterCm: Math.round(fWater.depthCm * 10) / 10,
          waterPenaltyPct: fWater.penaltyPct,
        },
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
      setAutonomyLevel(on ? 'L4' : 'L2');
    },
    adoptAllPending: () => handleAdoptAll(),
    setAutonomyLevel: (lv) => setAutonomyLevel(lv),
    dispatchBackupSwap: () => {
      const target = [...stateRef.current.buses].sort((a, b) => (a.socPct ?? 80) - (b.socPct ?? 80))[0];
      if (!target) return null;
      target.socPct = 95;
      target.intentText = '🔋 已由备车 B-02 顶班接驳（SOC 95%）';
      setBusesUi(stateRef.current.buses.map((x) => ({ ...x })));
      return `${target.vehicleId}（${target.driverName}）`;
    },
    runWhatIf: (horizonMin, weatherOverride) => {
      const simCopy: TwinSimState = {
        ...stateRef.current,
        weather: weatherOverride ?? stateRef.current.weather,
        buses: stateRef.current.buses.map((b) => ({ ...b })),
        stops: stateRef.current.stops.map((s) => ({ ...s })),
        incidents: stateRef.current.incidents.map((inc) => ({ ...inc })),
      };
      return runCounterfactualComparison(simCopy, horizonMin, mnemeRef.current);
    },
    injectScenario: (type) => {
      injectIncident(type);
    },
    clearScenarios: () => {
      resetDecisions();
      clearIncidents();
    },
    setDirection: (dir) => {
      if (gpsReplayRef.current) toggleGpsReplay();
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
        stateRef.current.focusIdx = idx;
        stateRef.current.selectedSegIdx = null;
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
      if (decAcc > 1.2 && !st.paused && !gpsReplayRef.current) {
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
          const lv = autonomyRef.current;
          fresh.forEach((d) => {
            const isLowRisk = d.kind === 'pace' || d.kind === 'water' || d.kind === 'glosa';
            const shouldAuto =
              d.status === 'pending' &&
              ((lv === 'L4' && d.confidence >= 0.8) || (lv === 'L3' && isLowRisk && d.action.type !== 'notify' && d.confidence >= 0.85));
            if (shouldAuto) {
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
          const topObs = obsList.sort((a, b) => b.count - a.count).slice(0, 5);
          setObsUi(topObs);
          cbRef.current.onObservations?.(topObs);
        }
      }

      uiAcc += dt;
      if (uiAcc > 0.35) {
        uiAcc = 0;
        setSimClock(formatSimClock(st.simSec));
        setSimSecUi(st.simSec);
        // 记录各车时空轨迹点（每 10s 仿真时间采一点，保留近 12 分钟）
        st.buses.forEach((b) => {
          const arr = trajRef.current[b.vehicleId] ?? (trajRef.current[b.vehicleId] = []);
          const lastPt = arr[arr.length - 1];
          if (!lastPt || st.simSec - lastPt.simSec >= 8) {
            arr.push({ simSec: st.simSec, pos: b.pos });
            if (arr.length > 90) arr.shift();
          }
        });
        setTrajUi({ ...trajRef.current });
        setBusesUi(st.buses.map((x) => ({ ...x })));
        setStopsUi(st.stops.map((x) => ({ ...x })));
        setGlosaUi([...st.glosaByBus]);
        setHeadwaysUi([...st.headways]);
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

  const allProactiveTasks = detectProactiveTasks(
    busesUi,
    stopsUi,
    headwaysUi.length ? headwaysUi : computeHeadways(busesUi, direction),
    weather,
    direction,
  ).filter((t) => !dismissedProactive.includes(t.id));

  // 判断当前自治等级下某项 S1 主动任务是否可由 Elena 零干预自主闭环
  const canAutoHandleProactive = (task: ProactiveTask, lv: AutonomyLevel) =>
    lv === 'L4' || (lv === 'L3' && task.actionType !== 'swap_backup');

  // 仅将超出当前自治权限的任务留给人工审批（L4 默认全自动，零人工打扰！）
  const proactiveTasks = allProactiveTasks.filter((t) => !canAutoHandleProactive(t, autonomyLevel));

  const reflections = generateSelfReflections(arrivalsUi, obsUi, weather, direction);

  const runProactiveTask = (task: ProactiveTask, auto: boolean) => {
    setDismissedProactive((prev) => (prev.includes(task.id) ? prev : [...prev, task.id]));
    if (task.actionType === 'swap_backup') {
      const target =
        (task.busIdx !== undefined ? stateRef.current.buses[task.busIdx] : null) ??
        [...stateRef.current.buses].sort((a, b) => (a.socPct ?? 80) - (b.socPct ?? 80))[0];
      if (target) {
        target.socPct = 95;
        target.intentText = '🔋 Elena 主动预调备车 B-02 顶班完成（SOC 95%）';
        setBusesUi(stateRef.current.buses.map((x) => ({ ...x })));
      }
    } else if (task.actionType === 'pace_balance') {
      const b = task.busIdx !== undefined ? stateRef.current.buses[task.busIdx] : stateRef.current.buses[0];
      if (b) {
        b.holdLeftSec = 25;
        b.style = 'good';
        b.paceBias = 0;
        b.intentText = '✦ 响应 Elena 主动预平抑：驻站吸收 25s 防串车';
      }
    } else if (task.actionType === 'surge_relief') {
      const back = stateRef.current.buses[1] ?? stateRef.current.buses[0];
      if (back) {
        back.devSec = Math.max(back.devSec, 30);
        back.intentText = '✦ 响应 Elena 主动补位：加速接驳大客流站台';
      }
    }
    if (auto) {
      setAutoProactiveLog((prev) =>
        [{ id: task.id, title: task.title.replace(/^(主动预警|防串车预警|大客流预警)：/, ''), detail: task.draftPlan, receipt: task.dispatchReceipt, actionType: task.actionType, busIdx: task.busIdx }, ...prev.filter((x) => x.id !== task.id)].slice(0, 3),
      );
    }
    triggerLocalPulse('memory', `Mneme · ${auto ? `${autonomyLevel} 自主闭环` : '已批准闭环'} (${task.actionLabel})`);
    cbRef.current.onAiDecision?.(
      `✦ ${auto ? `Elena (${autonomyLevel}) 已自主发起并办妥` : '管理者已批准 Elena 主动任务'}：${task.title}。${task.draftPlan}`,
      `${auto ? `${autonomyLevel} 零干预自治` : '人工批准'}经 Themis 校验放行 ✓`,
    );
  };

  // L4（及 L3 零成本调度）下，Elena 自动执行可解决的 S1 主动任务，绝不弹窗要人点确认
  useEffect(() => {
    if (gpsReplay || paused) return;
    const autoList = allProactiveTasks.filter((t) => canAutoHandleProactive(t, autonomyLevel));
    if (autoList.length === 0) return;
    const timer = window.setTimeout(() => {
      autoList.forEach((task) => runProactiveTask(task, true));
    }, 650);
    return () => window.clearTimeout(timer);
  }, [allProactiveTasks.map((t) => t.id).join(','), autonomyLevel, gpsReplay, paused]);

  const handleApproveProactive = (task: ProactiveTask) => runProactiveTask(task, false);

  const handleUndoAutoProactive = (id: string) => {
    setAutoProactiveLog((prev) => prev.filter((x) => x.id !== id));
    triggerLocalPulse('brake', 'Themis · 管理者已撤回主动调度');
  };

  const handleApplyReflection = (refItem: SelfReflection) => {
    setAppliedReflections((prev) => [...prev, refItem.id]);
    triggerLocalPulse('memory', `Mneme · 自我反思修正 ${refItem.segmentId}`);
    onApplyReflection?.(
      refItem.segmentId,
      refItem.newP50,
      `🔍 AI 自我反思已修正模型：${refItem.stopOrSeg}（${refItem.errorDeltaText}），${refItem.correctionLabel}。原因：${refItem.failureCause}`,
    );
  };

  return (
    <div className="stage" style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', background: 'var(--bg)' }}>
      {dock && createPortal(<DecisionStudio key={activePlaybook+gpsReplay+direction} items={decisions} proactiveTasks={proactiveTasks} autoProactiveLog={autoProactiveLog} reflections={reflections} appliedReflections={appliedReflections} gps={gpsReplay} clock={simClock} level={autonomyLevel}
        count={busesUi.length} balance={headwayBalanceScore(headwaysUi.length ? headwaysUi : computeHeadways(busesUi,direction))} scene={activePlaybook}
        simulate={()=>{ triggerLocalPulse('thought', 'Elena · 20分钟双世界推演'); return runCounterfactualComparison(stateRef.current,20,mnemeVersion); }}
        focus={i=>{setFocusIdx(i);setSelectedSegIdx(null)}}
        adopt={(id)=>{ handleAdopt(id); triggerLocalPulse('memory', 'Mneme · 决策采纳复盘'); }}
        skip={id=>updateDecision(id,'dismissed')}
        onApproveProactive={handleApproveProactive}
        onDismissProactive={(id)=>setDismissedProactive(prev=>[...prev,id])}
        onUndoAutoProactive={handleUndoAutoProactive}
        onApplyReflection={handleApplyReflection}/>,dock)}
      {/* 精简单一顶栏：三视角 + 上下行 + 天气 + 实测GPS */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', padding: '6px 12px', borderBottom: '1px solid var(--border)', background: 'var(--card)', fontSize: 11, flexShrink: 0 }}>
        <div style={{ display: 'flex', borderRadius: 7, overflow: 'hidden', border: '1px solid var(--border)' }}>
          {([
            ['tri', '三屏联动'],
            ['brain', '神经投影'],
            ['corridor', '全线走廊'],
            ['fsd', '3D 路面'],
            ['driver', '司机屏'],
            ['stop', '电子站牌'],
            ['timespace', '时空图'],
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
                if (gpsReplay) toggleGpsReplay();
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

      {/* 极简三屏场景联动条：一键演活 5 大业务场景 + 自动串联巡演（绝不遮挡主画布） */}
      {onSelectPlaybook && (
        <div className="scene-bar"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            padding: '5px 12px',
            background: 'rgba(7, 13, 25, 0.92)',
            borderBottom: '1px solid var(--border)',
            fontSize: 10.5,
            flexShrink: 0,
            overflowX: 'auto',
          }}
        >
          <span style={{ color: 'var(--muted)', fontWeight: 600, flexShrink: 0, marginRight: 2 }}>演示场景</span>
          {([
            ['normal', '01 常态运营', '#38bdf8'],
            ['blocked', '02 违停借道', '#f59e0b'],
            ['surge', '03 客流补位', '#c084fc'],
            ['storm', '04 暴雨决策', '#ef4444'],
            ['gps', '05 GPS 复盘', '#4ade80'],
          ] as const).map(([pid, label, col]) => {
            const on = activePlaybook === pid;
            return (
              <button
                key={pid} aria-pressed={on}
                onClick={() => onSelectPlaybook(pid)}
                style={{
                  padding: '2px 9px',
                  borderRadius: 99,
                  border: `1px solid ${on ? col : 'var(--border)'}`,
                  background: on ? `${col}22` : 'rgba(15,23,42,0.55)',
                  color: on ? '#f8fafc' : 'var(--muted)',
                  fontWeight: on ? 700 : 500,
                  fontSize: 10.5,
                  flexShrink: 0,
                }}
              >
                {label}
              </button>
            );
          })}
          {onToggleVoice && (
            <button
              onClick={onToggleVoice}
              title={voiceOn ? '关闭 Elena 中文语音解说' : '开启 Elena 中文语音解说（适合路演演示）'}
              style={{
                marginLeft: 'auto',
                padding: '2px 8px',
                borderRadius: 99,
                border: `1px solid ${voiceOn ? '#38bdf8' : 'var(--border)'}`,
                background: voiceOn ? 'rgba(56,189,248,0.16)' : 'rgba(15,23,42,0.55)',
                color: voiceOn ? '#7dd3fc' : 'var(--muted)',
                fontWeight: voiceOn ? 700 : 500,
                fontSize: 10.5,
                flexShrink: 0,
              }}
            >
              {voiceOn ? '语音开' : '静音'}
            </button>
          )}
          {onToggleTour && (
            <button
              onClick={onToggleTour} title="自动演示五幕，暂停仅停止换幕；点击场景可手动接管"
              style={{
                marginLeft: onToggleVoice ? 0 : 'auto',
                padding: '2px 10px',
                borderRadius: 99,
                border: `1px solid ${tourRunning ? '#4ade80' : 'rgba(167,139,250,0.45)'}`,
                background: tourRunning ? 'rgba(34,197,94,0.18)' : 'rgba(139,92,246,0.16)',
                color: tourRunning ? '#86efac' : '#ddd6fe',
                fontWeight: 700,
                fontSize: 10.5,
                flexShrink: 0,
              }}
            >
              {tourRunning ? 'Ⅱ ' : '▶ '}{tourLabel}
            </button>
          )}
        </div>
      )}

      {/* ✦ Elena 语义播报条（三屏联动与神经投影模式下保持极简，不再重复文字念稿） */}
      {viewMode !== 'brain' && viewMode !== 'tri' && (() => {
        const pendingCnt = decisions.filter((d) => d.status === 'pending').length;
        const maxW = Math.max(0, ...busesUi.map((b) => b.waterCm ?? 0));
        const lowSocBus = busesUi.find((b) => (b.socPct ?? 80) <= 28);
        const warnBuses = busesUi.filter((b) => b.style !== 'good');
        const narrative = gpsReplay
          ? `正在回放 2023-04-03 周一早高峰真实 10s GPS 轨迹（5 台实测车牌），可拖动绿色时间轴复盘任意时刻。`
          : incidentsUi.length > 0
            ? `群体感知捕获「${incidentsUi[0].label}」，已规划绕行并同步全线后车 ETA${pendingCnt ? `，下方有 ${pendingCnt} 项待审批建议` : ''}。`
            : maxW >= 15
              ? `暴雨触发低洼深积水（最高 ${maxW.toFixed(0)}cm），Themis 安全红线已自动涉水限速，重点站承诺窗口动态护航中。`
              : lowSocBus
                ? `${lowSocBus.vehicleId} 纯电余量降至 ${Math.round(lowSocBus.socPct ?? 26)}%，Elena 已准备联动机务派备车 B-02（SOC 95%）顶班。`
                : warnBuses.length > 0
                  ? `检测到 ${warnBuses.map((b) => b.driverName.slice(0, 3)).join('、')} 偏离建议车速（当前 ${autonomyLevel} 托管），可一键纠偏稳住下游重点站兑现。`
                  : `全线 5 台车控速平稳，车距均衡度 ${balanceScore} 分，${autonomyLevel} 自治托管正常运行中。`;
        return (
          <div style={{ padding: '6px 12px', background: 'linear-gradient(90deg, rgba(56,189,248,0.1), rgba(167,139,250,0.1))', borderBottom: '1px solid rgba(167,139,250,0.28)', display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5, flexShrink: 0 }}>
            <span style={{ color: '#c4b5fd', fontWeight: 700, flexShrink: 0 }}>✦ Elena 洞察</span>
            <span style={{ color: '#e2e8f0', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{narrative}</span>
            <button
              onClick={() =>
                onAskElena?.(
                  lowSocBus
                    ? `为什么 ${lowSocBus.vehicleId} 电量这么低？请做因果归因`
                    : `请对当前聚焦车 ${curBus.vehicleId} 做实时物理因果归因`,
                )
              }
              style={{ background: 'rgba(139,92,246,0.2)', color: '#e9d5ff', border: '1px solid rgba(167,139,250,0.45)', borderRadius: 6, padding: '2px 8px', fontSize: 10.5, fontWeight: 600, flexShrink: 0 }}
            >
              ✦ 追问原因
            </button>
            {pendingCnt > 0 && (
              <button
                onClick={handleAdoptAll}
                style={{ background: 'var(--primary)', color: '#04101c', border: 'none', borderRadius: 6, padding: '2px 9px', fontSize: 10.5, fontWeight: 700, flexShrink: 0 }}
              >
                ✦ 一键闭环 ({pendingCnt})
              </button>
            )}
          </div>
        );
      })()}

      {/* 七视角主视口：三屏联动（思维+现场+全线同频共振） / 单独沉浸视角 */}
      {viewMode === 'tri' ? (
        <div className="panes"
          style={{
            height: 'clamp(352px, 48vh, 680px)',
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 1,
            background: 'var(--border)',
            borderBottom: '1px solid var(--border)',
          }}
        >
          {/* 上排双屏：左=Elena 神经投影（思维） | 右=3D 物理路面（微观现场） */}
          <div style={{ flex: 1.32, minHeight: 0, display: 'grid', gridTemplateColumns: '1.08fr 1fr', gap: 1, background: 'var(--border)' }}>
            <div style={{ position: 'relative', minHeight: 0, overflow: 'hidden', background: '#030914' }}>
              <ElenaBrainCanvas
                direction={direction}
                weather={weather}
                buses={busesUi}
                stops={stopsUi}
                headways={headwaysUi}
                incidents={incidentsUi}
                decisions={decisions}
                focusIdx={focusIdx}
                crisisMode={crisisMode}
                autonomyLevel={autonomyLevel}
                mnemeVersion={mnemeVersion}
                arrivalSamples={arrivalsUi.length}
                balanceScore={balanceScore}
                onSelectBus={(idx) => {
                  setFocusIdx(idx);
                  setSelectedSegIdx(null);
                }}
                onOpenView={(m) => setViewMode(m)}
                onAskElena={onAskElena}
                onTriggerCrisis={onTriggerCrisis}
                onOpenPanel={onOpenPanel}
                externalPulse={activeBrainPulse}
                compact
              />
              <span style={{ position: 'absolute', left: 10, top: 8, fontSize: 10, color: '#93c5fd', background: 'rgba(6,12,24,0.72)', padding: '2px 7px', borderRadius: 99, pointerEvents: 'none' }}>
                ✦ Elena 思维投影
              </span>
              <button
                onClick={() => setViewMode('brain')}
                title="放大神经投影"
                style={{ position: 'absolute', right: 8, top: 6, padding: '2px 6px', borderRadius: 6, background: 'rgba(6,12,24,0.72)', border: '1px solid rgba(148,163,184,0.22)', color: '#cbd5e1', fontSize: 10 }}
              >
                ⤢
              </button>
            </div>

            <div style={{ position: 'relative', minHeight: 0, overflow: 'hidden', background: '#070d19' }}>
              <canvas ref={fsdRef} style={{ width: '100%', height: '100%', display: 'block' }} />
              {/* 极简左上悬浮物理状态 */}
              <div style={{ position: 'absolute', left: 10, top: 8, background: 'rgba(6,12,24,0.75)', backdropFilter: 'blur(6px)', border: '1px solid rgba(148,163,184,0.18)', borderRadius: 8, padding: '4px 9px', pointerEvents: 'none' }}>
                <div className="num" style={{ fontSize: 11, fontWeight: 700, color: '#f8fafc' }}>
                  {curBus.isAutonomous ? `🤖 ${curBus.vehicleId}` : curBus.vehicleId} · {Math.round(curBus.speedKmh)} km/h
                  <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 500, color: curBus.oddStatus === 'out_of_odd' ? '#fcd34d' : curBus.style !== 'good' ? '#fca5a5' : curBus.isAutonomous ? '#d8b4fe' : '#4ade80' }}>
                    {curBus.oddStatus === 'out_of_odd' ? '⚠ 超出ODD' : curBus.isAutonomous ? 'L4规划直写' : curBus.style !== 'good' ? '偏离' : '优良'}
                  </span>
                </div>
                <div style={{ fontSize: 10, color: '#94a3b8' }}>
                  {curBusSeg.fromStop} → {curBusSeg.toStop}
                </div>
              </div>
              {/* 右下角：三屏同频场景微标识（让 3D 现场与左脑思维、下方走廊一眼对上号） */}
              {(gpsReplay || weather === 'storm' || incidentsUi.length > 0) && (
                <div
                  style={{
                    position: 'absolute',
                    right: 10,
                    bottom: 8,
                    padding: '2px 8px',
                    borderRadius: 99,
                    background: 'rgba(6,12,24,0.8)',
                    border: `1px solid ${
                      gpsReplay ? '#4ade80' : weather === 'storm' ? '#f59e0b' : '#c084fc'
                    }66`,
                    color: gpsReplay ? '#86efac' : weather === 'storm' ? '#fcd34d' : '#e9d5ff',
                    fontSize: 10,
                    fontWeight: 600,
                    pointerEvents: 'none',
                  }}
                >
                  {gpsReplay
                    ? '📡 2023-04-03 实测 GPS 轨迹'
                    : curBus.isAutonomous && curBus.oddStatus === 'out_of_odd'
                      ? `⚠ ${curBus.vehicleId} 超出 ODD · 已靠边待${curBus.remoteOperator ?? '远程安全员'}接管`
                      : weather === 'storm'
                        ? `🌊 涉水限速令已下发 (-${curWater.penaltyPct}% · ${curWater.depthCm.toFixed(0)}cm)`
                        : incidentsUi[0].type === 'blocked_lane'
                          ? '🚧 车载占道提醒已下发 · 建议缓行借道'
                          : `🚇 ${incidentsUi[0].label} · 补位中`}
                </div>
              )}
              <button
                onClick={() => setViewMode('fsd')}
                title="放大 3D 路面"
                style={{ position: 'absolute', right: 8, top: 6, padding: '2px 6px', borderRadius: 6, background: 'rgba(6,12,24,0.72)', border: '1px solid rgba(148,163,184,0.22)', color: '#cbd5e1', fontSize: 10 }}
              >
                ⤢
              </button>
            </div>
          </div>

          {/* 下排通栏：全线活体走廊（宏观全局，点击任意车辆实时驱动上方 3D 路面与神经投影！） */}
          <div style={{ flex: 0.96, minHeight: 155, position: 'relative', overflow: 'hidden', background: '#050a14' }}>
            <CorridorNeuralCanvas
              direction={direction}
              weather={weather}
              buses={busesUi}
              stops={stopsUi}
              headways={headwaysUi}
              incidents={incidentsUi}
              decisions={decisions}
              focusIdx={focusIdx}
              selectedSegIdx={selectedSegIdx}
              crisisMode={crisisMode}
              autonomyLevel={autonomyLevel}
              onSelectBus={(idx) => {
                setFocusIdx(idx);
                setSelectedSegIdx(null);
              }}
              onSelectSeg={(segIdx) => setSelectedSegIdx(segIdx)}
              onOpenPip={(m) => setViewMode(m)}
              compact
            />
            <span style={{ position: 'absolute', left: 10, top: 6, fontSize: 10, color: '#7dd3fc', background: 'rgba(6,12,24,0.72)', padding: '2px 7px', borderRadius: 99, pointerEvents: 'none' }}>
              🌐 179 全线活体走廊（点车三屏联动）
            </span>
            <button
              onClick={() => setViewMode('corridor')}
              title="放大全线走廊"
              style={{ position: 'absolute', right: 8, top: 6, padding: '2px 6px', borderRadius: 6, background: 'rgba(6,12,24,0.72)', border: '1px solid rgba(148,163,184,0.22)', color: '#cbd5e1', fontSize: 10 }}
            >
              ⤢
            </button>
          </div>
          {/* 电影级单行实况解说字幕（场景切换或串联演示时轻盈浮现，不遮挡主画布） */}
          {narratorLine && (
            <div
              style={{
                padding: '5px 12px',
                background: 'linear-gradient(90deg, rgba(15,23,42,0.96), rgba(30,27,75,0.88), rgba(15,23,42,0.96))',
                borderTop: '1px solid rgba(167,139,250,0.3)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 11,
                flexShrink: 0,
              }}
            >
              <span style={{ color: '#c4b5fd', fontWeight: 700, flexShrink: 0 }}>
                {voiceOn ? '🔊 Elena 解说' : '✦ Elena 旁白'}
              </span>
              <span style={{ color: '#f1f5f9', flex: 1, fontSize: 14, lineHeight: 1.55 }}>
                {narratorLine}
              </span>
              {onDismissNarrator && (
                <button
                  onClick={onDismissNarrator}
                  title="隐藏旁白"
                  style={{ background: 'none', border: 'none', color: '#94a3b8', fontSize: 12, padding: '0 4px', flexShrink: 0 }}
                >
                  ×
                </button>
              )}
            </div>
          )}
        </div>
      ) : viewMode === 'brain' ? (
        <div style={{ position: 'relative', height: 'clamp(360px, 50vh, 470px)', flexShrink: 0, borderBottom: '1px solid var(--border)' }}>
          <ElenaBrainCanvas
            direction={direction}
            weather={weather}
            buses={busesUi}
            stops={stopsUi}
            headways={headwaysUi}
            incidents={incidentsUi}
            decisions={decisions}
            focusIdx={focusIdx}
            crisisMode={crisisMode}
            autonomyLevel={autonomyLevel}
            mnemeVersion={mnemeVersion}
            arrivalSamples={arrivalsUi.length}
            balanceScore={balanceScore}
            onSelectBus={(idx) => {
              setFocusIdx(idx);
              setSelectedSegIdx(null);
            }}
            onOpenView={(m) => setViewMode(m)}
            onAskElena={onAskElena}
            onTriggerCrisis={onTriggerCrisis}
            onOpenPanel={onOpenPanel}
            externalPulse={activeBrainPulse}
          />
        </div>
      ) : viewMode === 'corridor' ? (
        <div style={{ position: 'relative', height: 'clamp(285px, 41vh, 380px)', flexShrink: 0, borderBottom: '1px solid var(--border)' }}>
          <CorridorNeuralCanvas
            direction={direction}
            weather={weather}
            buses={busesUi}
            stops={stopsUi}
            headways={headwaysUi}
            incidents={incidentsUi}
            decisions={decisions}
            focusIdx={focusIdx}
            selectedSegIdx={selectedSegIdx}
            crisisMode={crisisMode}
            autonomyLevel={autonomyLevel}
            onSelectBus={(idx) => {
              setFocusIdx(idx);
              setSelectedSegIdx(null);
            }}
            onSelectSeg={(segIdx) => setSelectedSegIdx(segIdx)}
            onOpenPip={(m) => setViewMode(m)}
          />
        </div>
      ) : viewMode === 'driver' ? (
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
      ) : viewMode === 'timespace' ? (
        <TimeSpaceView
          stops={stopsUi}
          segments={curSegments}
          buses={busesUi}
          trajectories={trajUi}
          simSec={simSecUi}
          weather={weather}
          focusIdx={focusIdx}
          onFocusBus={(idx) => {
            setFocusIdx(idx);
            setSelectedSegIdx(null);
          }}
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
        <span style={{ color: 'var(--mneme)', fontWeight: 600 }}>推演时长</span>
        <span style={{ fontSize: 9.5, padding: '0 5px', borderRadius: 4, background: 'rgba(167,139,250,0.14)', color: '#c4b5fd' }}>AI / 无干预</span>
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

      {/* 18段可交互串联条（三屏联动、大脑投影与全线走廊模式下不再重复占用空间） */}
      {viewMode !== 'corridor' && viewMode !== 'brain' && viewMode !== 'tri' && (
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
      )}

      {/* 下半屏极简双栏驾驶舱：左=自治托管态势（零重复卡片，详情交右侧AI决策主台），右=焦点诊断与按需明细 */}
      <div className="twin-cockpit" style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '0.88fr 1.22fr', gap: 10, padding: 10, overflow: 'hidden' }}>
        {/* 左栏：紧凑 Elena 分级自治托管中枢（消除与右侧 AI 决策台的重复卡片，释放 1440×900 首屏高度） */}
        {(() => {
          const pendingCnt = decisions.filter((d) => d.status === 'pending').length;
          const autoClosed = decisions.filter((d) => d.status === 'auto' || d.status === 'adopted').length;
          const savedSec = decisions
            .filter((d) => d.status === 'auto' || d.status === 'adopted')
            .reduce((sum, d) => sum + (d.kind === 'water' ? 65 : d.kind === 'bunch' ? 50 : 35), 0);
          const latestClosed = decisions.find((d) => d.status === 'auto' || d.status === 'adopted');
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 10, borderRadius: 10, background: 'var(--card)', border: '1px solid var(--border)', minHeight: 0, overflow: 'auto' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontWeight: 700, fontSize: 12, color: '#eef5ff' }}>Elena 分级自治</span>
                  {pendingCnt > 0 && (
                    <span className="num" style={{ fontSize: 10, padding: '1px 6px', borderRadius: 99, background: 'rgba(245,158,11,0.18)', color: '#fcd34d', fontWeight: 600 }}>
                      {pendingCnt} 待审
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', borderRadius: 7, overflow: 'hidden', border: '1px solid var(--border)', background: 'var(--bg)' }}>
                  {(['L2', 'L3', 'L4'] as const).map((lv) => (
                    <button
                      key={lv}
                      onClick={() => setAutonomyLevel(lv)}
                      style={{
                        padding: '2px 8px',
                        border: 'none',
                        fontSize: 10.5,
                        fontWeight: autonomyLevel === lv ? 700 : 500,
                        background: autonomyLevel === lv ? 'var(--primary)' : 'transparent',
                        color: autonomyLevel === lv ? '#041a1d' : 'var(--muted)',
                      }}
                    >
                      {lv}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ fontSize: 10.5, color: 'var(--muted)', lineHeight: 1.45 }}>
                {autonomyLevel === 'L2'
                  ? 'L2 人工审批：全部调度建议呈报右侧「AI 决策」台确认执行。'
                  : autonomyLevel === 'L3'
                    ? 'L3 常规托管：控速与常规水情静默闭环，高风险/跨部门交右侧拍板。'
                    : 'L4 全托管：Themis 安全红线内高置信度建议全部自主闭环。'}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                <div style={{ padding: '6px 8px', borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 10, color: 'var(--muted)' }}>车距均衡</div>
                  <div className="num" style={{ fontSize: 15, fontWeight: 700, color: balanceScore >= 85 ? 'var(--success)' : '#fcd34d', marginTop: 2 }}>{balanceScore}</div>
                </div>
                <div style={{ padding: '6px 8px', borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 10, color: 'var(--muted)' }}>AI 自主闭环</div>
                  <div className="num" style={{ fontSize: 15, fontWeight: 700, color: 'var(--primary)', marginTop: 2 }}>{autoClosed} 次</div>
                </div>
                <div style={{ padding: '6px 8px', borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 10, color: 'var(--muted)' }}>估算减延误</div>
                  <div className="num" style={{ fontSize: 15, fontWeight: 700, color: '#66e6af', marginTop: 2 }}>{savedSec}s</div>
                </div>
              </div>

              {pendingCnt > 0 ? (
                <button
                  onClick={() => {
                    handleAdoptAll();
                    triggerLocalPulse('memory', `Mneme · 批量闭环 ${pendingCnt} 项决策`);
                  }}
                  style={{
                    marginTop: 'auto',
                    padding: '6px 10px',
                    borderRadius: 8,
                    border: 'none',
                    background: '#60e0ce',
                    color: '#062529',
                    fontSize: 11.5,
                    fontWeight: 700,
                  }}
                >
                  ✦ 一键闭环全部 {pendingCnt} 项待审批建议
                </button>
              ) : (
                <div style={{ marginTop: 'auto', padding: '6px 8px', borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)', fontSize: 10.5, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {latestClosed ? `✓ 最近闭环：${latestClosed.title}` : '✓ 当前无待审批事项，详细推理链见右侧「AI 决策」台'}
                </div>
              )}
            </div>
          );
        })()}

        {/* 右栏：AI 原生「Elena 聚焦诊断与根因推演」（默认） + 克制按需展开的原始明细 */}
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, borderRadius: 10, background: 'var(--card)', border: '1px solid var(--border)', overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, padding: '6px 8px', borderBottom: '1px solid var(--border)', background: 'var(--bg)', flexShrink: 0 }}>
            <button
              onClick={() => setDeckTab('ai')}
              style={{
                padding: '3px 9px',
                borderRadius: 6,
                border: deckTab === 'ai' ? '1px solid rgba(167,139,250,0.45)' : '1px solid transparent',
                fontSize: 11,
                fontWeight: deckTab === 'ai' ? 700 : 500,
                background: deckTab === 'ai' ? 'rgba(139,92,246,0.18)' : 'transparent',
                color: deckTab === 'ai' ? '#ddd6fe' : 'var(--muted)',
              }}
            >
              ✦ Elena 聚焦诊断
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <span style={{ fontSize: 10, color: 'var(--muted)', marginRight: 2 }}>明细:</span>
              {([
                ['fleet', `车队(${busesUi.length})`],
                ['stops', `站台(${arrivalsUi.length})`],
                ['controls', '控制'],
              ] as const).map(([tid, label]) => (
                <button
                  key={tid}
                  onClick={() => setDeckTab(tid)}
                  style={{
                    padding: '2px 6px',
                    borderRadius: 5,
                    border: 'none',
                    fontSize: 10.5,
                    fontWeight: deckTab === tid ? 600 : 400,
                    background: deckTab === tid ? 'var(--accent)' : 'transparent',
                    color: deckTab === tid ? 'var(--primary)' : 'var(--muted)',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ flex: 1, overflow: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 7 }}>
            {deckTab === 'ai' && (() => {
              const soc = Math.round(curBus.socPct ?? 80);
              const badPace = curBus.style !== 'good';
              const waterPct = curWater.penaltyPct;
              const segInc = incidentsUi.find((inc) => inc.segIdx === curBusSegIdx);
              // 动态计算三维度实时归因权重
              const sigWeight = curBusSeg.lights.length > 0 ? Math.min(85, 42 + curBusSeg.lights.length * 14) : 28;
              const waterWeight = weather === 'clear' ? (segInc ? 58 : 8) : Math.min(88, Math.round(waterPct * 1.45 + (segInc ? 25 : 0)));
              const paceWeight = badPace ? 72 : soc <= 28 ? 82 : Math.round(curBusSeg.driverVarianceShare * 100);

              const diagSummary =
                curBus.isAutonomous && curBus.oddStatus === 'out_of_odd'
                  ? `无人车 ${curBus.vehicleId} 前方积水超 ODD 阈值，已自动安全靠边降级；已向「${curBus.remoteOperator ?? '远程安全员·林涛'}」发起接管排队，同时调后方人工车补位。`
                  : soc <= 28
                    ? `${curBus.vehicleId}（${curBus.driverName}）纯电余量已降至 ${soc}%，按当前站段能耗推算剩余里程紧张，建议派备车 B-02（95%）顶班并安排原车回江南枢纽 3 号快充桩补电。`
                  : segInc
                    ? `前方「${curBusSeg.fromStop}→${curBusSeg.toStop}」检测到 ${segInc.label}，Elena 已为 ${curBus.vehicleId} 规划避让策略并广播后车修正 ETA。`
                    : weather !== 'clear' && curWater.depthCm >= 15
                      ? `当前正通过低洼深积水段（${curWater.depthCm.toFixed(1)}cm），Themis 涉水红线已生效限速 -${waterPct}%，预计增加通行耗时 +${Math.round(curBusSeg.p50Sec * (waterPct / 100))}s。`
                      : badPace
                        ? `${curBus.driverName} 当前车速 ${Math.round(curBus.speedKmh)} km/h 偏离建议区间（${curBus.recMin}–${curBus.recMax} km/h），可能引发下游串车或越窗。`
                        : curGlosa
                          ? `前方 ${curGlosa.lightLabel} 处于${curGlosa.mode === 'pass' ? '绿波通行' : '红灯缓行'}窗口，建议保持 ${curGlosa.advisedKmh} km/h，预计准点率 ${eta ? Math.round(eta.onTimeProb * 100) : 95}%。`
                          : `${curBus.vehicleId} 当前平稳行驶（${Math.round(curBus.speedKmh)} km/h · 遵循度 ${curBus.complyScore}%），站段主因「${curBusSeg.dominantFactor}」处于受控态。`;

              return (
                <>
                  {/* 顶部：极简车号点阵速切（异常自动亮红/黄点，告别 5 行表格） */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                      {busesUi.map((b, idx) => {
                        const isFocus = idx === focusIdx;
                        const hasAlert = b.style !== 'good' || (b.socPct ?? 80) <= 28;
                        return (
                          <button
                            key={b.vehicleId}
                            onClick={() => { setFocusIdx(idx); setSelectedSegIdx(null); }}
                            title={`${b.vehicleId} ${b.driverName}`}
                            className="num"
                            style={{
                              padding: '2px 7px',
                              borderRadius: 99,
                              fontSize: 10.5,
                              fontWeight: isFocus ? 700 : 500,
                              border: `1px solid ${isFocus ? 'var(--primary)' : hasAlert ? 'rgba(239,68,68,0.45)' : 'var(--border)'}`,
                              background: isFocus ? 'rgba(89,223,211,0.16)' : 'var(--bg)',
                              color: isFocus ? '#eef5ff' : hasAlert ? '#fca5a5' : 'var(--muted)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            {hasAlert && <span style={{ width: 5, height: 5, borderRadius: 99, background: '#ef4444' }} />}
                            {b.vehicleId.replace('179-', '')}
                          </button>
                        );
                      })}
                    </div>
                    <span className="num" style={{ fontSize: 10, color: 'var(--muted)' }}>
                      {curBus.isAutonomous ? '🤖 规划直写 (100%)' : `${curBus.driverName} · 车载回执`} · {Math.round(curBus.speedKmh)}km/h · 🔋{soc}%
                    </span>
                  </div>

                  {/* 一句话 AI 专家结论 */}
                  <div
                    style={{
                      padding: '7px 10px',
                      borderRadius: 8,
                      background: 'linear-gradient(135deg, rgba(89,223,211,0.1), rgba(15,34,54,0.85))',
                      border: '1px solid rgba(89,223,211,0.28)',
                      fontSize: 11.5,
                      lineHeight: 1.48,
                      color: '#e2e8f0',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                      <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--primary)' }}>
                        ✦ {curBus.vehicleId} 实时语义诊断
                      </span>
                      <span style={{ fontSize: 10, color: 'var(--muted)' }}>
                        #{curBusSeg.seq} {curBusSeg.fromStop}→{curBusSeg.toStop}
                      </span>
                    </div>
                    {diagSummary}
                  </div>

                  {/* 三维度物理因果归因条 */}
                  <div style={{ padding: '7px 9px', borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, fontWeight: 600 }}>
                      <span>实时物理归因权重</span>
                      <span style={{ color: 'var(--success)', fontWeight: 500 }}>杠杆：{curBusSeg.controlLever}</span>
                    </div>
                    {[
                      { label: `🚦 信号与站段 (${curBusSeg.dominantFactor})`, pct: sigWeight, col: '#38bdf8' },
                      { label: `🌊 水情与突发 (${weather === 'clear' ? (segInc ? segInc.label : '晴天畅通') : `${curWater.depthCm.toFixed(0)}cm 积水`})`, pct: waterWeight, col: waterWeight >= 50 ? '#f59e0b' : '#22c55e' },
                      { label: `🎯 驾驶与能耗 (遵循${curBus.complyScore}% · 电量${soc}%)`, pct: paceWeight, col: badPace || soc <= 28 ? '#ef4444' : '#a78bfa' },
                    ].map((row) => (
                      <div key={row.label} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--muted)' }}>
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '82%' }}>{row.label}</span>
                          <span className="num" style={{ color: row.col, fontWeight: 600 }}>{row.pct}%</span>
                        </div>
                        <div style={{ height: 4, borderRadius: 99, background: 'rgba(148,163,184,0.16)', overflow: 'hidden' }}>
                          <div style={{ width: `${Math.max(6, Math.min(100, row.pct))}%`, height: '100%', background: row.col, borderRadius: 99 }} />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* 点哪儿问哪儿：一键上下文追问 + 针对性处置 */}
                  <div style={{ display: 'flex', gap: 6, marginTop: 'auto' }}>
                    <button
                      onClick={() =>
                        onAskElena?.(
                          `请对 ${curBus.vehicleId}（${curBus.driverName}）在「${curBusSeg.fromStop}→${curBusSeg.toStop}」做物理因果归因：为什么当前车速 ${Math.round(curBus.speedKmh)} km/h、电量 ${soc}%？`,
                        )
                      }
                      style={{
                        flex: 1,
                        padding: '5px 8px',
                        borderRadius: 7,
                        border: '1px solid rgba(89,223,211,0.4)',
                        background: 'rgba(89,223,211,0.12)',
                        color: '#9ee3df',
                        fontSize: 11,
                        fontWeight: 600,
                      }}
                    >
                      ✦ 追问 Elena 因果归因
                    </button>
                    {badPace ? (
                      <button
                        onClick={() => {
                          const realBus = stateRef.current.buses[focusIdx];
                          realBus.style = 'good';
                          realBus.paceBias = 0;
                          realBus.complyScore = 92;
                          onRemindDriver(realBus);
                        }}
                        style={{ padding: '5px 10px', borderRadius: 7, border: 'none', background: 'var(--error)', color: '#fff', fontSize: 11, fontWeight: 600 }}
                      >
                        🎙 一键纠偏
                      </button>
                    ) : (
                      <button
                        onClick={() => setViewMode(viewMode === 'driver' ? 'fsd' : 'driver')}
                        style={{ padding: '5px 10px', borderRadius: 7, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--fg)', fontSize: 11 }}
                      >
                        {viewMode === 'driver' ? '回 FSD 视角' : '🚌 看司机屏'}
                      </button>
                    )}
                  </div>
                </>
              );
            })()}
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
                    <button onClick={() => injectIncident('pax_surge')} style={{ padding: '3px 8px', borderRadius: 6, border: '1px solid rgba(167,139,250,0.45)', background: 'rgba(167,139,250,0.1)', color: '#ddd6fe', fontSize: 10.5 }}>03 客流补位</button>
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
