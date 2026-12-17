export interface SignalLight {
  atRatio: number;
  greenSec: number;
  redSec: number;
  phaseSec: number;
  qMax: number;
  label: string;
  morningPeak?: { greenSec: number; redSec: number; qMax: number; label: string }; // calib_signal_applied.json 早高峰 07:00–09:30 分时段配时
}

export interface SegmentProfile {
  segmentId: string;
  seq: number;
  fromStop: string;
  toStop: string;
  isKeyDest: boolean;
  lengthM: number;
  grade: 1 | 2 | 3;
  p50Sec: number;
  sdSec: number;
  lanes: number;
  hasBusLane: boolean;
  tunnel?: boolean;
  curve?: number;
  waterRisk?: number; // 0-1 低洼积水敏感度（0=隧道/高坡排水极佳，1=低洼严重易积水）
  waterNote?: string;
  driverVarianceShare: number;
  dominantFactor: string;
  controlLever: string;
  lights: SignalLight[];
  version: string;
}

export interface StopState {
  index: number;
  name: string;
  isKey: boolean;
  peakUpBoardings: number; // 来自 board_by_stop_peak.csv 实测上行刷卡量
  waitingPax: number;
  avgWaitSec: number;
}

export interface TwinVehicleFrame {
  vehicleId: string;
  driverId: string;
  driverName: string;
  style: 'good' | 'fast' | 'slow';
  complyScore: number;
  paceBias: number;
  pos: number;
  speedKmh: number;
  recMin: number;
  recMax: number;
  complyStatus: 'ok' | 'warn';
  paceDiff: number;
  devSec: number;
  state: 'cruise' | 'queue' | 'dwell' | 'hold';
  holdLeftSec: number;
  dwellLeftSec?: number;
  dwellBoarded?: number;
  dwellAlighted?: number;
  overflowPax?: number;
  laneShift?: number; // 0=公交道，-1=借道左移绕行
  onboardPax: number;
  capacity: number;
  rawGpsPos: number;
  rawGpsAgeSec: number;
  intentText: string;
  frontGapM: number;
  waterCm?: number;
  waterPenaltyPct?: number;
  socPct?: number; // 纯电剩余电量 % (场景推演)
  isAutonomous?: boolean; // 是否为 L4 无人驾驶公交（混编调度）
  oddStatus?: 'in_odd' | 'near_odd' | 'out_of_odd'; // 无人车运行设计域状态
  oddReason?: string; // 超出 ODD 原因（如深积水 > 15cm）
  remoteOperator?: string; // 远程安全员（1拖3负荷）
}

export interface SegmentIncident {
  id: string;
  type: 'blocked_lane' | 'pax_surge' | 'accident';
  segIdx: number;
  atRatio: number; // 0-1 站段内位置
  label: string;
  severity: number; // 0-1
  ttlSec: number; // 剩余持续仿真秒数
  reportedBy?: string; // 前车群体感知共享来源
}

export interface ApprovalCard {
  title: string;
  summary: string;
  actionId: 'storm_plan' | 'fix_all_pace' | 'backup_dispatch' | 'surge_relief' | 'soc_swap';
  status: 'pending' | 'approved' | 'rejected';
}

export interface MessageQuickAction {
  label: string;
  prompt: string;
  tone?: 'primary' | 'warn' | 'success';
}

export type MessageWidget =
  | {
      kind: 'whatif';
      title: string;
      subtitle: string;
      rows: Array<{ label: string; leftVal: string; rightVal: string; leftPct: number; rightPct: number; delta: string; better: 'left' | 'right' }>;
      leftLabel: string;
      rightLabel: string;
    }
  | {
      kind: 'attribution';
      vehicleId: string;
      driverName: string;
      segmentLabel: string;
      lever: string;
      bars: Array<{ label: string; pct: number; color: string }>;
    };

export interface BotMessage {
  id: string;
  roomId: string;
  fromId: string;
  fromName: string;
  fromAv: string;
  fromCol: string;
  isBot: boolean;
  time: string;
  text: string;
  mneme?: string;
  themis?: string;
  approval?: ApprovalCard;
  actions?: MessageQuickAction[];
  widget?: MessageWidget;
}

export interface TwinSnapshot {
  weather: 'clear' | 'rain' | 'storm';
  balanceScore: number;
  warnDrivers: string[];
  avgSpeedKmh: number;
  maxWaterCm: number;
  topStop: { name: string; pax: number };
  activeIncidents: number;
  autopilot: boolean;
  focusSummary?: {
    vehicleId: string;
    driverName: string;
    speedKmh: number;
    recMin: number;
    recMax: number;
    socPct: number;
    complyScore: number;
    segmentLabel: string;
    dominantFactor: string;
    controlLever: string;
    waterCm: number;
    waterPenaltyPct: number;
  };
}

export interface TwinControlHandle {
  getSnapshot: () => TwinSnapshot;
  fixAllWarnDrivers: () => string[];
  setWeather: (w: 'clear' | 'rain' | 'storm') => void;
  setAutopilot: (on: boolean) => void;
  injectScenario: (type: SegmentIncident['type']) => void;
  clearScenarios: () => void;
  setDirection: (dir: 'up' | 'down') => void;
  setViewMode: (mode: 'tri' | 'brain' | 'corridor' | 'fsd' | 'driver' | 'stop' | 'timespace') => void;
  setGpsReplay: (on: boolean) => void;
  setPaused: (paused: boolean) => void;
  setSimSpeed: (sp: 1 | 2 | 4) => void;
  focusBusByQuery: (query: string) => string | null;
  adoptAllPending: () => number;
  setAutonomyLevel: (level: 'L2' | 'L3' | 'L4') => void;
  dispatchBackupSwap: () => string | null;
  runWhatIf: (horizonMin: number, weatherOverride?: 'clear' | 'rain' | 'storm') => CounterfactualResult;
}

export interface LiveKpiMetrics {
  onTimeRate: number;
  onTimeSamples: number;
  balanceScore: number;
  complyRate: number;
  weather: 'clear' | 'rain' | 'storm';
  maxWaterCm: number;
  busCount: number;
  direction: 'up' | 'down';
}

export interface KeyArrivalRecord {
  simSec: number;
  vehicleId: string;
  stopName: string;
  devSec: number; // 正=晚到，负=早到
  windowSec: number;
  onTime: boolean;
}

export interface CounterfactualResult {
  horizonMin: number;
  aiOnTimePct: number;
  rawOnTimePct: number;
  aiArrivals: number;
  rawArrivals: number;
  aiMaxWait: number;
  rawMaxWait: number;
  aiFocusDevSec: number;
  rawFocusDevSec: number;
  aiBalance: number;
  rawBalance: number;
}

export interface ThemisPolicy {
  id: string;
  name: string;
  desc: string;
  level: 'hard' | 'guard'; // hard=安全红线不可关闭, guard=运营护栏可切换
  enabled: boolean;
  hitCount: number;
}

export interface ThemisAuditEntry {
  id: string;
  time: string;
  source: 'Elena' | 'Mneme' | '管理者' | 'Themis';
  action: string;
  verdict: 'pass' | 'blocked' | 'rollback';
  rollbackKey?: 'mneme_v21' | 'storm_plan';
  rolledBack?: boolean;
}

export interface MnemeIterationDraft {
  lineId: string;
  fromVersion: string;
  targetVersion: string;
  dataSummary: string;
  segmentDiffs: Array<{ segment: string; field: string; oldVal: string; newVal: string; reason: string }>;
  timetableDiffs: Array<{ band: string; oldPlan: string; newPlan: string; note: string }>;
  commitmentDiffs: Array<{ stop: string; oldWin: string; newWin: string; oldRate: string; predRate: string }>;
}
