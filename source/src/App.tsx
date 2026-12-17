import React, { useEffect, useRef, useState } from 'react';
import { parseChatCommands } from './components/chatRouter';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { CrisisWarRoom, type CrisisPlanChoice } from './components/CrisisWarRoom';
import { FleetOverviewModal } from './components/FleetOverviewModal';
import { MnemeIterPanel } from './components/MnemeIterPanel';
import { SegmentTwinCanvas, type MnemeLiveObs } from './components/SegmentTwinCanvas';
import { ShiftReportModal } from './components/ShiftReportModal';
import { ThemisPanel } from './components/ThemisPanel';
import { VirtualGroupChat } from './components/VirtualGroupChat';
import type { BotMessage, CounterfactualResult, LiveKpiMetrics, ThemisAuditEntry, ThemisPolicy, TwinControlHandle, TwinVehicleFrame } from './types/zhanghai';

type RoomId = 'elena' | 'g_179' | 'p_plan' | 'p_safe' | 'p_mech' | 'p_yard';

interface RoomDef {
  id: RoomId;
  name: string;
  sub: string;
  av: string;
  col: string;
  allowDriver?: boolean;
  chips: string[];
}

const ROOMS: RoomDef[] = [
  {
    id: 'elena',
    name: 'E · Elena 总调度',
    sub: '全网推理总控 · 跨角色协同与应急预案编排',
    av: 'E',
    col: '#a78bfa',
    chips: ['汇总 179 路全局态势', '启动暴雨应急预案', '演练违停占道群体协同'],
  },
  {
    id: 'g_179',
    name: '179线车队群（实测）',
    sub: '179线调度 + 驾驶员 + 营运计划员/机务/安全',
    av: '179',
    col: '#38bdf8',
    allowDriver: true,
    chips: ['汇报 179 路当前运行情况', '提醒偏离建议车速的师傅', '启动暴雨应急预案'],
  },
  {
    id: 'p_plan',
    name: '营运计划员 Bot',
    sub: '排班工时合规 · 机动顶班 · 发车间隔削峰填谷',
    av: '计',
    col: '#34d399',
    chips: ['查看今日机动司机工时余量', '长生桥早高峰是否需补发 1 班？'],
  },
  {
    id: 'p_safe',
    name: '安全员 Bot',
    sub: '涉水安全红线 · 超速急刹监护 · Themis 合规审计',
    av: '安',
    col: '#f59e0b',
    chips: ['巡检当前涉水与超速风险', '复核暴雨限速安全红线'],
  },
  {
    id: 'p_mech',
    name: '机务维保员 Bot',
    sub: '车载 CAN 遥测 · 胎压/电池 SOC · 备车接驳调度',
    av: '机',
    col: '#f472b6',
    chips: ['查看 179 路在途车辆 CAN 健康度', '备车 B-02 待命与电量状态'],
  },
  {
    id: 'p_yard',
    name: '场站管理员 Bot',
    sub: '江南枢纽/明月沱始发纪律 · 重点站台疏导',
    av: '场',
    col: '#60a5fa',
    chips: ['查看重点站台候车积压', '触发轨道长生桥换乘大客流演练'],
  },
];

const INITIAL_MSGS: BotMessage[] = [
  {
    id: 'm_elena_1',
    roomId: 'elena',
    fromId: 'elena',
    fromName: 'Elena 总调度',
    fromAv: 'E',
    fromCol: '#a78bfa',
    isBot: true,
    time: '07:38',
    text: '早安！章亥一体化协同台已接管重庆 179 路（上行 18 段 / 下行 20 段实测标定）。左侧已为您预置 5 套典型早高峰剧本，您也可直接用自然语言指挥中间的站段数字孪生。',
    mneme: '已挂载站段库 v2.0 与 2501 趟次历史基线',
    themis: '6 条最小策略集在线监护中',
  },
  {
    id: 'm1',
    roomId: 'g_179',
    fromId: 'p_yard',
    fromName: '场站管理员',
    fromAv: '场',
    fromCol: '#60a5fa',
    isBot: true,
    time: '07:41',
    text: '早高峰播报：轨道 6 号线长生桥站出站客流已开始攀升（实测早高峰上行 7080 人次），目前站台候车 18 人；首段灯2 已切入早高峰配时（G60/R210）。',
    mneme: 'calib_signal_applied.json 早高峰 07:00–09:30 分时段配时已生效',
  },
  {
    id: 'm2',
    roomId: 'g_179',
    fromId: 'L179',
    fromName: '179线调度',
    fromAv: '179',
    fromCol: '#38bdf8',
    isBot: true,
    time: '07:44',
    text: '已监测到 179-05（陈志强师傅）偏快、179-09（刘强师傅）偏慢，Elena 实时决策流已在主屏左下角生成纠偏建议；您可直接点「采纳」，或发一句“提醒偏离建议车速的师傅”一键联动纠偏。',
    themis: '提醒类动作合规放行 ✓ · 6 条策略集实时监护',
  },
  {
    id: 'm_plan_1',
    roomId: 'p_plan',
    fromId: 'p_plan',
    fromName: '营运计划员',
    fromAv: '计',
    fromCol: '#34d399',
    isBot: true,
    time: '07:35',
    text: '今日 179 路计划发车 32 班，机动司机周顺师傅（剩余合规工时 7.5h）、赵磊师傅（剩余 8.0h）均在江南枢纽待命。',
    themis: '连续驾驶 ≤ 4h / 日工时红线实时核验中',
  },
  {
    id: 'm_safe_1',
    roomId: 'p_safe',
    fromId: 'p_safe',
    fromName: '安全员',
    fromAv: '安',
    fromCol: '#f59e0b',
    isBot: true,
    time: '07:36',
    text: '已开启涉水安全与建议车速越界监测：低洼段积水 ≥ 15cm 自动下发涉水限速，严禁涉水路段提速追点。',
    themis: '安全类红线规则免审批强制生效 ✓',
  },
  {
    id: 'm_mech_1',
    roomId: 'p_mech',
    fromId: 'p_mech',
    fromName: '机务维保员',
    fromAv: '机',
    fromCol: '#f472b6',
    isBot: true,
    time: '07:37',
    text: '179 路 5 台在途车 CAN 遥测正常（平均 SOC 81%，胎压 8.2–8.5 bar）。备车 B-02（电量 95%）停靠江南枢纽 2 号位随时可接驳。',
  },
  {
    id: 'm_yard_1',
    roomId: 'p_yard',
    fromId: 'p_yard',
    fromName: '场站管理员',
    fromAv: '场',
    fromCol: '#60a5fa',
    isBot: true,
    time: '07:39',
    text: '江南枢纽始发准点率 98.4%（σ=12s）；轨道长生桥 6 号线早高峰换乘客流正在攀升，已做好站台引导准备。',
  },
];

const INITIAL_POLICIES: ThemisPolicy[] = [
  { id: 'p_water', name: '涉水安全硬限速', desc: '低洼段积水 ≥ 15cm 强制降速，严禁涉水提速追点', level: 'hard', enabled: true, hitCount: 3 },
  { id: 'p_hold', name: '驻站防早到上限', desc: '重点站单次防早到驻站 ≤ 60s，防止引发连锁串车', level: 'guard', enabled: true, hitCount: 5 },
  { id: 'p_hours', name: '连续驾驶工时合规', desc: '单班连续驾驶 ≤ 4h，请假顶班自动核验机动司机余量', level: 'hard', enabled: true, hitCount: 2 },
  { id: 'p_auto', name: 'AI 自动执行置信度门槛', desc: '仅置信度 ≥ 85% 且非全线级变更允许免审批自动执行', level: 'guard', enabled: true, hitCount: 4 },
  { id: 'p_mneme', name: 'Mneme 参数受控准入', desc: '候选站段标定与明日发车计划需人工审核写入，支持回滚', level: 'guard', enabled: true, hitCount: 1 },
  { id: 'p_pax', name: '乘客侧透明告知', desc: '满载留客或涉水晚点自动推送电子站牌下一班余座与 ETA', level: 'guard', enabled: true, hitCount: 2 },
];

const INITIAL_AUDITS: ThemisAuditEntry[] = [
  { id: 'a1', time: '07:40', source: 'Themis', action: '179 路沙盒启动：加载 6 条最小策略集，站段库基线 v2.0 校验通过', verdict: 'pass' },
  { id: 'a2', time: '07:42', source: 'Elena', action: '绿波车速引导与建议车速提醒进入常规放行白名单', verdict: 'pass' },
];

const route = ['normal','blocked','surge','storm','gps'] as const;
const durations = [10,12,12,24,14];
export default function App() {
  const twinRef = useRef<TwinControlHandle | null>(null);
  const [activeRoom, setActiveRoom] = useState<RoomId>('g_179');
  const [unread, setUnread] = useState<Partial<Record<RoomId, number>>>({});
  const [rightTab, setRightTab] = useState<'ai' | 'chat' | 'themis' | 'mneme'>('ai');
  const [dock,setDock] = useState<HTMLDivElement|null>(null);
  const [activePlaybook, setActivePlaybook] = useState<'normal' | 'storm' | 'surge' | 'blocked' | 'gps'>('normal');
  const [mnemeVersion, setMnemeVersion] = useState<'v2.0' | 'v2.1'>('v2.0');
  const [liveObservations, setLiveObservations] = useState<MnemeLiveObs[]>([]);
  const [liveP50Overrides, setLiveP50Overrides] = useState<Record<string, number>>({});
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [fleetOpen, setFleetOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [thinkingText, setThinkingText] = useState<string | null>(null);
  const [crisisMode, setCrisisMode] = useState(false);
  const [crisisCf, setCrisisCf] = useState<CounterfactualResult | null>(null);
  const [crisisDecision, setCrisisDecision] = useState<CrisisPlanChoice | null>(null);
  const [brainPulse, setBrainPulse] = useState<{ zone: 'thought' | 'brake' | 'memory'; label: string; nonce: number } | null>(null);
  const [tour, setTour] = useState<'idle'|'playing'|'paused'|'done'>('idle');
  const tourRunning = tour === 'playing';
  const [remaining, setRemaining] = useState(0);
  const sceneIndex = route.indexOf(activePlaybook);
  const [voiceOn, setVoiceOn] = useState(false);
  const [narratorLine, setNarratorLine] = useState<string | null>(null);
  const voiceOnRef = useRef(false);
  voiceOnRef.current = voiceOn;

  const speakNarration = (line: string) => {
    setNarratorLine(line);
    if (voiceOnRef.current && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(line);
        u.lang = 'zh-CN';
        u.rate = 1.06;
        window.speechSynthesis.speak(u);
      } catch {
        // 忽略部分无语音引擎环境异常
      }
    }
  };

  const pulseBrain = (zone: 'thought' | 'brake' | 'memory', label: string) => {
    setBrainPulse({ zone, label, nonce: Date.now() + Math.random() });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const [kpi, setKpi] = useState<LiveKpiMetrics>({
    onTimeRate: 100,
    onTimeSamples: 0,
    balanceScore: 90,
    complyRate: 60,
    weather: 'clear',
    maxWaterCm: 0,
    busCount: 5,
    direction: 'up',
  });
  const [policies, setPolicies] = useState<ThemisPolicy[]>(INITIAL_POLICIES);
  const [audits, setAudits] = useState<ThemisAuditEntry[]>(INITIAL_AUDITS);
  const [leftW, setLeftW] = useState(202);
  const [rightW, setRightW] = useState(392);
  const [treeOpen, setTreeOpen] = useState(true);
  const [msgs, setMsgs] = useState<BotMessage[]>(INITIAL_MSGS);
  const activeRoomRef = useRef<RoomId>('g_179');
  activeRoomRef.current = activeRoom;

  const nowHHMM = () => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  };

  const pushAudit = (entry: Omit<ThemisAuditEntry, 'id' | 'time'>, bumpPolicyId?: string) => {
    setAudits((prev) => [{ ...entry, id: String(Date.now() + Math.random()), time: nowHHMM() }, ...prev].slice(0, 30));
    if (bumpPolicyId) {
      setPolicies((prev) => prev.map((p) => (p.id === bumpPolicyId ? { ...p, hitCount: p.hitCount + 1 } : p)));
    }
  };

  const pushMsg = (m: Omit<BotMessage, 'id' | 'time'>) => {
    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    setMsgs((prev) => [...prev, { ...m, id: String(Date.now() + Math.random()), time }]);
    const rid = m.roomId as RoomId;
    if (rid !== activeRoomRef.current) {
      setUnread((u) => ({ ...u, [rid]: (u[rid] ?? 0) + 1 }));
    }
  };

  const selectRoom = (id: RoomId) => {
    setActiveRoom(id);
    setRightTab('chat');
    setUnread((u) => ({ ...u, [id]: 0 }));
  };

  // 一键端到端联动运营剧本：同步编排 三屏联动（思维投影 + 3D 路面 + 全线走廊）+ 右侧协同/作战室
  const triggerPlaybook = (id: 'normal' | 'storm' | 'surge' | 'blocked' | 'gps', fromTour = false) => {
    setRemaining(durations[route.indexOf(id)]);
    if (!fromTour) setTour('idle');
    setActivePlaybook(id);
    setActiveRoom('g_179');
    setRightTab(id === 'storm' ? 'chat' : 'ai');
    setUnread((u) => ({ ...u, g_179: 0 }));
    twinRef.current?.clearScenarios();
    twinRef.current?.setViewMode('tri');

    if (id === 'normal') {
      setCrisisMode(false);
      setCrisisDecision(null);
      twinRef.current?.setGpsReplay(false);
      twinRef.current?.setDirection('up');
      twinRef.current?.setWeather('clear');
      twinRef.current?.setAutonomyLevel('L4');
      twinRef.current?.focusBusByQuery('张建国');
      speakNarration('早高峰 179 路 5 台车在线平稳运行，绿波引导与微调指令由 L4 自动下发至车载终端，全线无大间隔、无串车，调度员无需介入。');
      pushMsg({
        roomId: 'g_179',
        fromId: 'elena',
        fromName: 'Elena 总调度',
        fromAv: 'E',
        fromCol: '#a78bfa',
        isBot: true,
        text: '【三屏联动 · ☀ 早高峰常态自治】179 路上行恢复晴天常态：左脑回归静息反射，右上 3D 路面顺绿波平稳前行，下方全线走廊 5 车车距均衡。',
        actions: [
          { label: '🚧 演练违停 S 形借道', prompt: '演练违停占道', tone: 'warn' },
          { label: '📈 切到时空图', prompt: '切到时空图看看', tone: 'primary' },
        ],
      });
    } else if (id === 'blocked') {
      setCrisisMode(false);
      setCrisisDecision(null);
      twinRef.current?.setGpsReplay(false);
      twinRef.current?.setDirection('up');
      twinRef.current?.setWeather('clear');
      twinRef.current?.focusBusByQuery('张建国');
      twinRef.current?.injectScenario('blocked_lane');
      pulseBrain('brake', 'Themis · 借道限速 ≤ 18 km/h');
      speakNarration('前车视觉上报前方公交道违停占道，系统已向车载终端推送缓行借道提示，Themis 守住 18 公里涉险限速底线，并同步修正后车到站预告。');
      pushMsg({
        roomId: 'g_179',
        fromId: 'elena',
        fromName: 'Elena 总调度',
        fromAv: 'E',
        fromCol: '#a78bfa',
        isBot: true,
        text: '【三屏联动 · 🚧 公交道违停 S 形借道】前车视觉捕获前方双闪违停占道！左脑前额叶已比较绕行与等待耗时并由 Themis 截断超速分支，右上 3D 路面同步生成紫色 S 形借道轨迹，下方全线走廊已向后车广播修正 ETA。',
        themis: '借道限速 ≤ 18 km/h 合规 ✓',
        actions: [
          { label: '📈 切到时空图看影响', prompt: '切到时空图看看', tone: 'primary' },
          { label: '✦ 追问因果归因', prompt: '请对 179-01 做物理因果归因', tone: 'success' },
        ],
      });
    } else if (id === 'surge') {
      setCrisisMode(false);
      setCrisisDecision(null);
      twinRef.current?.setGpsReplay(false);
      twinRef.current?.setDirection('up');
      twinRef.current?.setWeather('clear');
      twinRef.current?.focusBusByQuery('张建国');
      twinRef.current?.injectScenario('pax_surge');
      pulseBrain('thought', 'Elena · 估算后车运力与留客');
      speakNarration('轨道 6 号线早高峰出站波峰涌入长生桥站，L4 自动向后车车载端下发赶点补位提示，并在电子站牌同步预告下一班空座时间。');
      pushMsg({
        roomId: 'g_179',
        fromId: 'p_yard',
        fromName: '场站管理员',
        fromAv: '场',
        fromCol: '#60a5fa',
        isBot: true,
        text: '【三屏联动 · 🚇 轨道换乘大客流】轨道换乘客流集中到站！左脑感知节点已唤起运力推演并由 Themis 限制超载，下方全线走廊对应站台亮起紫色客流脉冲，Elena 正调度后车加速补位。',
        themis: '乘客侧透明告知与防超载红线已生效 ✓',
        actions: [
          { label: '🚏 看乘客电子站牌告知', prompt: '打开乘客电子站牌', tone: 'primary' },
          { label: '✦ 一键采纳补位建议', prompt: '一键采纳全部建议', tone: 'success' },
        ],
      });
    } else if (id === 'storm') {
      twinRef.current?.setGpsReplay(false);
      twinRef.current?.setDirection('up');
      twinRef.current?.setWeather('storm');
      twinRef.current?.focusBusByQuery('陈志强');
      twinRef.current?.injectScenario('pax_surge');
      const cf = twinRef.current?.runWhatIf(20, 'storm') ?? null;
      setCrisisCf(cf);
      setCrisisDecision(null);
      setCrisisMode(true);
      pulseBrain('brake', 'Themis · 涉水红线激活');
      speakNarration('暴雨深积水叠加大客流与 179-09 低电量三重并发，安机、成本、服务三方智能体已按车公里与滞留红线完成 3 轮博弈，收敛出高峰区间短驳方案，请值班主管最终裁决。');
    } else if (id === 'gps') {
      setCrisisMode(false);
      setCrisisDecision(null);
      twinRef.current?.setWeather('clear');
      twinRef.current?.setGpsReplay(true);
      pulseBrain('memory', 'Mneme · 载入 04-03 实测轨迹');
      speakNarration('切换至 2023 年 4 月 3 日周一早高峰实测切片，用 5 台真车牌的 10 秒 GPS 轨迹逐帧核对站段标准运行时间，反哺明日行车计划。');
      pushMsg({
        roomId: 'g_179',
        fromId: 'L179',
        fromName: '179线调度',
        fromAv: '179',
        fromCol: '#38bdf8',
        isBot: true,
        text: '【三屏联动 · 📡 04-03 实测 GPS 复盘】已载入 gps_179.sqlite 2023-04-03（周一早高峰 07:35–08:05）5 台真实车牌（渝BQ7513 等），三屏同步由 10s 真实 GPS 驱动，可拖动下方绿色时间轴逐帧复盘。',
        mneme: '100% 真实 10s GPS 轨迹驱动',
        actions: [
          { label: '⚡ 4倍速回放', prompt: '4倍速', tone: 'primary' },
          { label: '📊 生成本班次复盘', prompt: '生成交接复盘简报', tone: 'success' },
        ],
      });
    }
  };

  // 暂停只冻结换幕倒计时，保留当前交互和仿真。
  useEffect(() => {
    if (!tourRunning) return;
    if (remaining === 0) {
      if (sceneIndex === route.length - 1) setTour('done');
      else triggerPlaybook(route[sceneIndex + 1], true);
      return;
    }
    const timer = window.setTimeout(() => setRemaining(n => n - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [tourRunning, remaining, sceneIndex]);

  useEffect(() => {
    const pause = () => {
      if (document.hidden) setTour(t => t === 'playing' ? 'paused' : t);
    };
    document.addEventListener('visibilitychange', pause);
    return () => document.removeEventListener('visibilitychange', pause);
  }, []);

  const weatherCn = (w: 'clear' | 'rain' | 'storm') => (w === 'storm' ? '暴雨' : w === 'rain' ? '中雨' : '晴');

  const handleSend = (persona: 'mgr' | 'driver', text: string) => {
    const room = activeRoom;
    pushMsg({
      roomId: room,
      fromId: persona === 'mgr' ? 'mgr' : 'd1',
      fromName: persona === 'mgr' ? '我（管理者）' : '张建国师傅',
      fromAv: persona === 'mgr' ? '管' : '张',
      fromCol: '#475569',
      isBot: false,
      text,
    });

    const snap = twinRef.current?.getSnapshot();

    // 1. 驾驶员视角场景（请假 / 胎压报警 / 满载留客）→ 跨 Bot 协同生成工单并点亮左侧未读
    if (persona === 'driver' && /请假/.test(text)) {
      setTimeout(() => {
        pushMsg({
          roomId: 'g_179',
          fromId: 'L179',
          fromName: '179线调度',
          fromAv: '179',
          fromCol: '#38bdf8',
          isBot: true,
          text: '收到张师傅，家里事要紧别着急！已联动 @营运计划员 核对机动司机周顺师傅工时合规，明天上午由他顶班，您安心处理家事 👍',
          themis: '司机连续驾驶与休息间隔合规 ✓ · 自动批复并已同步营运计划员',
        });
        pushMsg({
          roomId: 'p_plan',
          fromId: 'p_plan',
          fromName: '营运计划员',
          fromAv: '计',
          fromCol: '#34d399',
          isBot: true,
          text: '【跨群协同工单】已承接 179 线张建国师傅明日上午请假单：核验机动司机周顺师傅剩余合规工时 7.5h，已自动排入明日 07:00–11:30 顶班表。',
          themis: '排班工时红线校验通过 ✓',
        });
      }, 420);
      return;
    }

    if (persona === 'driver' && /胎压|报警/.test(text)) {
      setTimeout(() => {
        pushMsg({
          roomId: 'g_179',
          fromId: 'p_mech',
          fromName: '机务维保员',
          fromAv: '机',
          fromCol: '#f472b6',
          isBot: true,
          text: '已读取 179-01 车载 CAN 右前轮胎压（6.4 bar 偏低），请张师傅就近安全停靠。已向管理者提交备车 B-02 接驳审批单！',
          themis: '安全隐患优先处置 · 需确认出车接驳',
          approval: {
            title: '备车 B-02 紧急出车接驳',
            summary: '从江南枢纽 2 号位派出备车 B-02（电量 95%）接替 179-01，预计 8 分钟抵达，同时通知下游站牌更新 ETA。',
            actionId: 'backup_dispatch',
            status: 'pending',
          },
        });
        pushMsg({
          roomId: 'p_mech',
          fromId: 'p_mech',
          fromName: '机务维保员',
          fromAv: '机',
          fromCol: '#f472b6',
          isBot: true,
          text: '【CAN 告警工单】179-01 右前轮胎压 6.4 bar 报警，已生成备车 B-02 接驳审批并推送至 179 线车队群。',
          themis: '机务安全告警自动立单 ✓',
        });
      }, 420);
      return;
    }

    if (persona === 'driver' && /满载|人太多/.test(text)) {
      twinRef.current?.injectScenario('pax_surge');
      setTimeout(() => {
        pushMsg({
          roomId: 'g_179',
          fromId: 'L179',
          fromName: '179线调度',
          fromAv: '179',
          fromCol: '#38bdf8',
          isBot: true,
          text: '收到！已在右侧孪生标记下游站台大客流脉冲，Elena 正在计算留客人数并准备调度后车加速补位，同时已同步 @场站管理员 加强现场疏导。',
          mneme: '站台瞬时客流脉冲已注入实时推演',
          themis: '满载安全优先，不强制超载 ✓',
        });
        pushMsg({
          roomId: 'p_yard',
          fromId: 'p_yard',
          fromName: '场站管理员',
          fromAv: '场',
          fromCol: '#60a5fa',
          isBot: true,
          text: '【站台疏导联动】收到 179-01 上报前方站台客流积压，已开启电子站牌“下一班空座预告”并派站务员维持秩序。',
        });
      }, 400);
      return;
    }

    const cmds = parseChatCommands(text);
    const executeCommands = (list: typeof cmds) => {
      setThinkingText(`✦ Elena 正在拆解 ${list.length} 项意图并协同 @安全员 · @调度 执行…`);
      pulseBrain('thought', 'Elena · 协同推理中');
      setTimeout(() => {
        const results: string[] = [];
        const genActions: import('./types/zhanghai').MessageQuickAction[] = [];
        let genWidget: import('./types/zhanghai').MessageWidget | undefined;
        let naturalLead: string | null = null;
        list.forEach((cmd) => {
          if (cmd.type === 'switch_direction') {
            twinRef.current?.setDirection(cmd.dir);
            results.push(cmd.dir === 'down' ? '切至 179 路下行（20段实测）' : '切回 179 路上行（18段实测）');
          } else if (cmd.type === 'switch_view') {
            twinRef.current?.setViewMode(cmd.mode);
            results.push(
              cmd.mode === 'driver' ? '切换至🚌司机车载屏' : cmd.mode === 'stop' ? '切换至🚏乘客电子站牌' : cmd.mode === 'timespace' ? '切换至📈实时时空轨迹图' : '切回 FSD 3D 调度视角',
            );
          } else if (cmd.type === 'toggle_gps') {
            twinRef.current?.setGpsReplay(cmd.on);
            results.push(cmd.on ? '开启 2023-04-03 早高峰 10s 实测 GPS 回放' : '退出 GPS 回放恢复物理仿真');
          } else if (cmd.type === 'switch_tab') {
            setRightTab(cmd.tab === 'twin' ? 'chat' : cmd.tab);
            results.push(cmd.tab === 'themis' ? '打开⚖ Themis 执衡面板' : '打开◆ Mneme 迭代面板');
          } else if (cmd.type === 'playback') {
            if (cmd.paused !== undefined) {
              twinRef.current?.setPaused(cmd.paused);
              results.push(cmd.paused ? '暂停回放' : '继续回放');
            }
            if (cmd.speed !== undefined) {
              twinRef.current?.setSimSpeed(cmd.speed);
              results.push(`倍速调为 ${cmd.speed}x`);
            }
          } else if (cmd.type === 'set_weather') {
            twinRef.current?.setWeather(cmd.weather);
            results.push(`天气切至【${weatherCn(cmd.weather)}】`);
          } else if (cmd.type === 'fix_pace') {
            const fixed = twinRef.current?.fixAllWarnDrivers() ?? [];
            results.push(fixed.length ? `已纠偏 ${fixed.join('、')}` : '全线司机均在建议车速内');
          } else if (cmd.type === 'adopt_all') {
            const cnt = twinRef.current?.adoptAllPending() ?? 0;
            results.push(cnt > 0 ? `已一键采纳并闭环 ${cnt} 项待审批建议` : '当前无待审批建议');
          } else if (cmd.type === 'set_autonomy') {
            twinRef.current?.setAutonomyLevel(cmd.level);
            results.push(`AI 自治托管等级切至 ${cmd.level}`);
          } else if (cmd.type === 'open_fleet') {
            setFleetOpen(true);
            results.push('打开分公司全网线路态势总览');
          } else if (cmd.type === 'open_report') {
            setReportOpen(true);
            results.push('生成本班次交接复盘简报');
          } else if (cmd.type === 'diagnose') {
            if (cmd.target) twinRef.current?.focusBusByQuery(cmd.target);
            const liveSnap = twinRef.current?.getSnapshot();
            const fs = liveSnap?.focusSummary;
            if (fs) {
              const reasons: string[] = [];
              reasons.push(`站段主因：${fs.segmentLabel} 受「${fs.dominantFactor}」主导`);
              if (fs.waterCm > 0.5) reasons.push(`路面水情：积水 ${fs.waterCm}cm 触发涉水限速 -${fs.waterPenaltyPct}%`);
              if (fs.socPct <= 28) {
                reasons.push(`纯电能耗：余电仅 ${fs.socPct}%，建议联动机务派备车 B-02 顶班`);
                genActions.push({ label: '🔋 立即派备车 B-02 顶班', prompt: '立即派备车 B-02 顶班换车', tone: 'warn' });
              } else if (fs.speedKmh < fs.recMin || fs.speedKmh > fs.recMax) {
                reasons.push(`驾驶执行：当前 ${fs.speedKmh} km/h 偏离建议区间 ${fs.recMin}–${fs.recMax} km/h`);
                genActions.push({ label: '🎙 一键纠偏全线车速', prompt: '处理偏离车速的师傅', tone: 'primary' });
              } else {
                reasons.push(`驾驶执行：当前 ${fs.speedKmh} km/h 在建议区间内，遵循度 ${fs.complyScore}%`);
              }
              const sigPct = 66;
              const waterPct = fs.waterCm > 0.5 ? Math.min(88, Math.round(fs.waterPenaltyPct * 1.5)) : 8;
              const pacePct = fs.socPct <= 28 ? 82 : fs.speedKmh < fs.recMin || fs.speedKmh > fs.recMax ? 72 : 12;
              genWidget = {
                kind: 'attribution',
                vehicleId: fs.vehicleId,
                driverName: fs.driverName,
                segmentLabel: fs.segmentLabel,
                lever: fs.controlLever,
                bars: [
                  { label: `🚦 站段与信号（${fs.dominantFactor}）`, pct: sigPct, color: '#38bdf8' },
                  { label: `🌊 路面水情（${fs.waterCm > 0.5 ? `${fs.waterCm}cm 积水` : '晴天畅通'}）`, pct: waterPct, color: waterPct >= 45 ? '#f59e0b' : '#22c55e' },
                  { label: `🎯 驾驶与能耗（遵循${fs.complyScore}% · 电量${fs.socPct}%）`, pct: pacePct, color: pacePct >= 60 ? '#ef4444' : '#a78bfa' },
                ],
              };
              naturalLead = `已完成 ${fs.vehicleId}（${fs.driverName}）实时物理归因：${reasons.join('；')}。`;
              genActions.push({ label: '📈 切到时空图看车距', prompt: '切到时空图看看', tone: 'primary' });
              results.push(`${fs.vehicleId}（${fs.driverName}）因果归因 → ${reasons.join('；')}。推荐杠杆：${fs.controlLever}`);
            } else {
              results.push(`当前全线均速 ${liveSnap?.avgSpeedKmh ?? 22} km/h，最大候车积压在「${liveSnap?.topStop.name ?? '轨道长生桥'}」`);
            }
          } else if (cmd.type === 'what_if') {
            const cf = twinRef.current?.runWhatIf(cmd.horizonMin, cmd.weather);
            if (cf) {
              const wName = cmd.weather ? weatherCn(cmd.weather) : weatherCn(snap?.weather ?? 'clear');
              const otDelta = Math.round(cf.aiOnTimePct - cf.rawOnTimePct);
              const balDelta = Math.round(cf.aiBalance - cf.rawBalance);
              const waitDelta = Math.round(cf.rawMaxWait - cf.aiMaxWait);
              genWidget = {
                kind: 'whatif',
                title: `双世界反事实沙盘 · 未来 ${cf.horizonMin} 分钟（${wName}）`,
                subtitle: '实时物理引擎实跑',
                leftLabel: 'Elena AI 护航',
                rightLabel: '无 AI 自由行驶',
                rows: [
                  {
                    label: '重点站准点率',
                    leftVal: `${cf.aiOnTimePct}%`,
                    rightVal: `${cf.rawOnTimePct}%`,
                    leftPct: cf.aiOnTimePct,
                    rightPct: cf.rawOnTimePct,
                    delta: otDelta >= 0 ? `+${otDelta}%` : `${otDelta}%`,
                    better: 'left',
                  },
                  {
                    label: '全线车距均衡度',
                    leftVal: `${cf.aiBalance}分`,
                    rightVal: `${cf.rawBalance}分`,
                    leftPct: cf.aiBalance,
                    rightPct: cf.rawBalance,
                    delta: balDelta >= 0 ? `+${balDelta}分` : `${balDelta}分`,
                    better: 'left',
                  },
                  {
                    label: '最大站台积压',
                    leftVal: `${cf.aiMaxWait}人`,
                    rightVal: `${cf.rawMaxWait}人`,
                    leftPct: Math.min(100, cf.aiMaxWait * 2.5),
                    rightPct: Math.min(100, cf.rawMaxWait * 2.5),
                    delta: waitDelta > 0 ? `少积压 ${waitDelta}人` : '持平',
                    better: 'left',
                  },
                ],
              };
              naturalLead = `已基于当前车队物理状态，在【${wName}】工况下并行快进推演未来 ${cf.horizonMin} 分钟双世界对比：开启 Elena 护航可稳住准点率 ${cf.aiOnTimePct}%（较无 AI ${otDelta >= 0 ? `提升 +${otDelta}%` : `${otDelta}%`}），车距均衡度提升至 ${cf.aiBalance} 分。`;
              if (cmd.weather === 'storm') {
                genActions.push({ label: '🌊 切至暴雨 + L4 全托管', prompt: '切到 L4 全自动托管并开启暴雨', tone: 'warn' });
              } else {
                genActions.push({ label: '⚡ 切至 L4 全自动托管', prompt: '切到 L4 全自动托管', tone: 'primary' });
              }
              genActions.push({ label: '📈 切到时空图验证轨迹', prompt: '切到时空图看看', tone: 'success' });
              results.push(naturalLead);
            }
          } else if (cmd.type === 'swap_backup') {
            const swapped = twinRef.current?.dispatchBackupSwap();
            if (swapped) {
              pushAudit({ source: 'Elena', action: `备车 B-02 顶班接驳 ${swapped}（SOC 补至 95%）`, verdict: 'pass' }, 'p_auto');
              naturalLead = `已联动机务派出备车 B-02 顶班接替 ${swapped}，车辆电量已即时恢复至 95%，低电量告警解除 ✓`;
              results.push(naturalLead);
              genActions.push({ label: '📊 生成本班次交接复盘', prompt: '生成交接复盘简报', tone: 'success' });
            } else {
              results.push('当前全线车辆电量充足，暂无需备车顶班');
            }
          } else if (cmd.type === 'focus_bus') {
            const hit = twinRef.current?.focusBusByQuery(cmd.query);
            results.push(hit ? `聚焦车辆 ${hit}` : `未找到车辆「${cmd.query}」`);
          } else if (cmd.type === 'rollback_mneme') {
            handleRollbackMneme();
            results.push('执行 Mneme 一键回滚至 v2.0');
          }
        });
        setThinkingText(null);
        if (genActions.length === 0) {
          genActions.push(
            { label: '✦ 一键采纳待审批', prompt: '一键采纳全部建议', tone: 'primary' },
            { label: '📊 生成交接复盘', prompt: '生成交接复盘简报', tone: 'success' },
          );
        }
        const replyText =
          results.length === 1 && naturalLead
            ? naturalLead
            : results.length === 1
              ? `✦ ${results[0]}`
              : `✦ 已为您协同完成 ${results.length} 项编排：\n${results.map((r, i) => `${i + 1}. ${r}`).join('\n')}`;
        pushMsg({
          roomId: room,
          fromId: 'elena',
          fromName: 'Elena 总调度',
          fromAv: 'E',
          fromCol: '#a78bfa',
          isBot: true,
          text: replyText,
          themis: '经 Themis 安全与运营底线策略校验放行 ✓',
          actions: genActions,
          widget: genWidget,
        });
      }, 420);
    };

    // 1.5 复合多意图、因果归因追问、What-If 沙盘推演或备车顶班优先由 Elena 编排器统一拆解执行
    if (cmds.length >= 2 || cmds.some((c) => c.type === 'diagnose' || c.type === 'swap_backup' || c.type === 'what_if')) {
      executeCommands(cmds);
      return;
    }

    // 2. 暴雨应急预案（弹出 Themis 审批卡片，批准后直接联动右侧孪生！）
    if (/暴雨|应急预案/.test(text)) {
      setTimeout(() => {
        pushMsg({
          roomId: room,
          fromId: room === 'elena' ? 'elena' : 'L179',
          fromName: room === 'elena' ? 'Elena 总调度' : '179线调度',
          fromAv: room === 'elena' ? 'E' : '179',
          fromCol: room === 'elena' ? '#a78bfa' : '#38bdf8',
          isBot: true,
          text: '已生成「重庆 179 路暴雨涉水应急预案」，涉及全线涉水限速与 AI 自动执行权限变更，请管理者审批后立即生效：',
          mneme: '低洼高风险段：长生桥下穿 / 双谷弯道 / 肥料厂 / 广阳政府窄路（预计深积水 18–24cm）',
          themis: '涉及全线策略切换，需 Themis 人工审批确认',
          approval: {
            title: '启动 179 路暴雨应急预案',
            summary: '1) 孪生切至暴雨模式并激活分路段积水限速；2) 开启 Elena AI 自动执行；3) 同步向安全员 Bot 留存审计记录。',
            actionId: 'storm_plan',
            status: 'pending',
          },
        });
      }, 360);
      return;
    }

    // 3. 提醒偏离建议车速的师傅（真正纠正右侧孪生里的违章/偏离司机！）
    if (/提醒.*车速|偏离/.test(text)) {
      const fixed = twinRef.current?.fixAllWarnDrivers() ?? [];
      setTimeout(() => {
        pushMsg({
          roomId: room,
          fromId: 'L179',
          fromName: '179线调度',
          fromAv: '179',
          fromCol: '#38bdf8',
          isBot: true,
          text:
            fixed.length > 0
              ? `已向右侧孪生中偏离建议车速的 ${fixed.length} 位师傅下发语音与群内提醒：${fixed.join('、')}。车载终端已确认采纳，现已全部回归建议车速区间 ✓`
              : '刚核查右侧孪生实时状态，全线 5 位师傅当前均在建议车速区间内平稳行驶，无需额外提醒 👍',
          mneme: '实时读取并同步更新 5 台车控速执行状态',
          themis: '友好提醒合规 ✓ · 已更新控速遵循率统计',
        });
      }, 360);
      return;
    }

    // 4. 演练违停占道 / 大客流（群聊直接触发右侧孪生工况！）
    if (/违停|占道/.test(text)) {
      twinRef.current?.injectScenario('blocked_lane');
      setTimeout(() => {
        pushMsg({
          roomId: room,
          fromId: 'elena',
          fromName: 'Elena 总调度',
          fromAv: 'E',
          fromCol: '#a78bfa',
          isBot: true,
          text: '已在右侧站段数字孪生聚焦车前方注入「违停占道」工况！请观察 FSD 视角的紫色 S 形借道轨迹、群体感知广播及下方决策流。',
          mneme: '活体站段阻抗层已实时更新',
        });
      }, 300);
      return;
    }

    if (/大客流|换乘/.test(text)) {
      twinRef.current?.injectScenario('pax_surge');
      setTimeout(() => {
        pushMsg({
          roomId: room,
          fromId: 'p_yard',
          fromName: '场站管理员',
          fromAv: '场',
          fromCol: '#60a5fa',
          isBot: true,
          text: '已在右侧孪生下游站台注入「轨道换乘大客流脉冲 (+18人)」，站台已亮起紫色脉冲环，Elena 正在评估满载留客与后车补位方案。',
          mneme: '结合轨道 6 号线长生桥出站波峰建模',
        });
      }, 300);
      return;
    }

    // 5. 实时运行态势汇报（直接读取右侧孪生真实快照！）
    if (/汇报|态势|情况|巡检|积压|健康|工时|补发|红线|备车/.test(text)) {
      setTimeout(() => {
        if (room === 'p_plan') {
          pushMsg({
            roomId: 'p_plan',
            fromId: 'p_plan',
            fromName: '营运计划员',
            fromAv: '计',
            fromCol: '#34d399',
            isBot: true,
            text: `当前机动待命：周顺（余 7.5h）、赵磊（余 8.0h）。按右侧孪生实时客流，最大积压站为「${snap?.topStop.name ?? '轨道长生桥'}（${snap?.topStop.pax ?? 18}人）」，建议早高峰 07:15–08:00 维持 10′ 间隔（较旧计划补发 1 班）。`,
            mneme: '联动站段孪生实时站台候车数据',
          });
        } else if (room === 'p_safe') {
          pushMsg({
            roomId: 'p_safe',
            fromId: 'p_safe',
            fromName: '安全员',
            fromAv: '安',
            fromCol: '#f59e0b',
            isBot: true,
            text: `安全巡检完成：\n• 当前天气：${weatherCn(snap?.weather ?? 'clear')}，全线最大路段积水 ${snap?.maxWaterCm ?? 0} cm\n• 控速偏离：${snap?.warnDrivers.length ? snap.warnDrivers.join('、') : '无（全员合规）'}\n• 涉水安全红线：${(snap?.maxWaterCm ?? 0) >= 15 ? '已触发深积水强制降速 -45%～-55%' : '正常监护中'}`,
            themis: '6 条安全与运营底线策略全部受控 ✓',
          });
        } else if (room === 'p_mech') {
          pushMsg({
            roomId: 'p_mech',
            fromId: 'p_mech',
            fromName: '机务维保员',
            fromAv: '机',
            fromCol: '#f472b6',
            isBot: true,
            text: '179 路 5 台在途纯电公交 CAN 遥测正常：电池温度 27–31°C，SOC 74%–89%，制动气压正常。备车 B-02（SOC 95%）随时可从江南枢纽出车。',
          });
        } else if (room === 'p_yard') {
          pushMsg({
            roomId: 'p_yard',
            fromId: 'p_yard',
            fromName: '场站管理员',
            fromAv: '场',
            fromCol: '#60a5fa',
            isBot: true,
            text: `当前全线最高候车积压站：「${snap?.topStop.name ?? '轨道长生桥'}」候车 ${snap?.topStop.pax ?? 18} 人，全线车距均衡度 ${snap?.balanceScore ?? 88} 分。江南枢纽与明月沱始发纪律偏差控制在 ±15s 内。`,
          });
        } else {
          const botMeta = room === 'elena'
            ? { fromId: 'elena', fromName: 'Elena 总调度', fromAv: 'E', fromCol: '#a78bfa' }
            : { fromId: 'L179', fromName: '179线调度', fromAv: '179', fromCol: '#38bdf8' };
          pushMsg({
            roomId: room,
            ...botMeta,
            isBot: true,
            text: `【179 路实时孪生快照】\n• 天气/水情：${weatherCn(snap?.weather ?? 'clear')} · 最大积水 ${snap?.maxWaterCm ?? 0}cm · 均速 ${snap?.avgSpeedKmh ?? 22} km/h\n• 车距均衡度：${snap?.balanceScore ?? 90} 分 · 突发事件：${snap?.activeIncidents ?? 0} 起\n• 控速偏离：${snap?.warnDrivers.length ? snap.warnDrivers.join('、') : '全部遵循建议车速 ✓'}\n• 最大候车积压：${snap?.topStop.name ?? '轨道长生桥'}（${snap?.topStop.pax ?? 18} 人）`,
            mneme: '实时读取站段数字孪生全量物理状态',
            themis: `AI 自动执行：${snap?.autopilot ? '已开启' : '待人工确认'}`,
          });
        }
      }, 360);
      return;
    }

    // 5.5 单意图自然语言指令路由
    if (cmds.length > 0) {
      executeCommands(cmds);
      return;
    }

    // 6. 默认兜底回复
    setTimeout(() => {
      const rDef = ROOMS.find((r) => r.id === room) ?? ROOMS[1];
      pushMsg({
        roomId: room,
        fromId: rDef.id,
        fromName: rDef.name.replace(' Bot', ''),
        fromAv: rDef.av,
        fromCol: rDef.col,
        isBot: true,
        text: `收到！已记录您的指令“${text}”。当前 179 路均速 ${snap?.avgSpeedKmh ?? 22} km/h，车距均衡度 ${snap?.balanceScore ?? 88} 分，您可以直接点上方快捷指令体验实时联动控制。`,
        mneme: '引用 179 站段沙盒实时状态',
      });
    }, 350);
  };

  // 处理交互式 Themis 审批卡片点击
  const handleApproval = (msgId: string, decision: 'approved' | 'rejected') => {
    const targetMsg = msgs.find((m) => m.id === msgId);
    if (!targetMsg?.approval || targetMsg.approval.status !== 'pending') return;

    setMsgs((prev) =>
      prev.map((m) => (m.id === msgId && m.approval ? { ...m, approval: { ...m.approval, status: decision } } : m)),
    );

    if (decision === 'rejected') {
      pushAudit({ source: '管理者', action: `驳回「${targetMsg.approval.title}」，维持人工调度`, verdict: 'blocked' }, 'p_auto');
      pushMsg({
        roomId: targetMsg.roomId,
        fromId: 'elena',
        fromName: 'Elena 总调度',
        fromAv: 'E',
        fromCol: '#a78bfa',
        isBot: true,
        text: `已驳回「${targetMsg.approval.title}」，维持当前人工调度模式，操作已写入 Themis 审计日志。`,
        themis: '人工否决留痕 ✓',
      });
      return;
    }

    if (targetMsg.approval.actionId === 'storm_plan') {
      twinRef.current?.setWeather('storm');
      twinRef.current?.setAutopilot(true);
      pushAudit(
        { source: '管理者', action: '批准启动「179 路暴雨应急预案」（暴雨涉水限速 + AI 自动执行）', verdict: 'pass', rollbackKey: 'storm_plan' },
        'p_water',
      );
      pushMsg({
        roomId: targetMsg.roomId,
        fromId: 'elena',
        fromName: 'Elena 总调度',
        fromAv: 'E',
        fromCol: '#a78bfa',
        isBot: true,
        text: '✓ 「暴雨应急预案」已批准并立即下发：右侧站段数字孪生已切换至【暴雨】涉水仿真模式，并已开启【AI 自动执行】，低洼段深积水将自动触发安全限速！',
        themis: '管理者审批通过 · 已同步留痕至安全员 Bot ✓',
      });
      pushMsg({
        roomId: 'p_safe',
        fromId: 'p_safe',
        fromName: '安全员',
        fromAv: '安',
        fromCol: '#f59e0b',
        isBot: true,
        text: '【Themis 审批留痕】管理者已批准启动「179 路暴雨应急预案」，全线深积水段涉水限速与 AI 自动执行已生效。',
        themis: '涉水安全红线最高优先级接管 ✓',
      });
    } else if (targetMsg.approval.actionId === 'backup_dispatch') {
      pushMsg({
        roomId: targetMsg.roomId,
        fromId: 'p_mech',
        fromName: '机务维保员',
        fromAv: '机',
        fromCol: '#f472b6',
        isBot: true,
        text: '✓ 备车 B-02 已批准出车！正从江南枢纽驶出接驳 179-01，预计 8 分钟到位，179-01 稍后回场检修右前轮胎压。',
        themis: '机务安全接驳工单已闭环 ✓',
      });
    }
  };

  const handleTogglePolicy = (id: string) => {
    setPolicies((prev) =>
      prev.map((p) => {
        if (p.id !== id || p.level === 'hard') return p;
        const next = !p.enabled;
        pushAudit({ source: 'Themis', action: `${next ? '启用' : '暂挂'}运营护栏「${p.name}」`, verdict: next ? 'pass' : 'blocked' });
        pulseBrain('brake', `Themis · ${p.name}`);
        return { ...p, enabled: next };
      }),
    );
  };

  const handlePublishMneme = (txt: string, overrides?: Record<string, number>) => {
    setMnemeVersion('v2.1');
    if (overrides) setLiveP50Overrides(overrides);
    pulseBrain('memory', 'Mneme · 记忆库升级至 v2.1');
    pushAudit({ source: 'Mneme', action: '审核并发布 179 路站段库 v2.1（实时观测采样反哺 + 明日发车计划与重点站承诺更新）', verdict: 'pass', rollbackKey: 'mneme_v21' }, 'p_mneme');
    pushMsg({
      roomId: 'g_179',
      fromId: 'L179',
      fromName: '179线调度',
      fromAv: '179',
      fromCol: '#38bdf8',
      isBot: true,
      text: txt,
      mneme: '站段库已由 v2.0 升级为 v2.1 并实时写入孪生',
      themis: '已通过 Themis 审核并留痕，支持随时一键回滚',
    });
  };

  const handleRollbackMneme = (auditEntryId?: string) => {
    setMnemeVersion('v2.0');
    setLiveP50Overrides({});
    pulseBrain('memory', 'Mneme · 安全回滚至 v2.0');
    setAudits((prev) =>
      prev.map((a) => (a.rollbackKey === 'mneme_v21' || a.id === auditEntryId ? { ...a, rolledBack: true } : a)),
    );
    pushAudit({ source: 'Themis', action: '执行一键回滚：179 路站段库由 v2.1 复位至基线 v2.0', verdict: 'rollback' }, 'p_mneme');
    pushMsg({
      roomId: 'g_179',
      fromId: 'L179',
      fromName: '179线调度',
      fromAv: '179',
      fromCol: '#38bdf8',
      isBot: true,
      text: '↺ Themis 已执行一键回滚：179 路站段参数与承诺窗口已安全复位至 v2.0 基线。',
      themis: '回滚操作已写入审计日志 ✓',
    });
  };

  const handleThemisRollback = (entryId: string, key: 'mneme_v21' | 'storm_plan') => {
    if (key === 'mneme_v21') {
      handleRollbackMneme(entryId);
      return;
    }
    if (key === 'storm_plan') {
      twinRef.current?.setWeather('clear');
      twinRef.current?.setAutopilot(false);
      setAudits((prev) => prev.map((a) => (a.id === entryId ? { ...a, rolledBack: true } : a)));
      pushAudit({ source: 'Themis', action: '执行一键回滚：解除「暴雨应急预案」，恢复晴天常态与人工确认模式', verdict: 'rollback' }, 'p_water');
      pushMsg({
        roomId: 'g_179',
        fromId: 'elena',
        fromName: 'Elena 总调度',
        fromAv: 'E',
        fromCol: '#a78bfa',
        isBot: true,
        text: '↺ 已通过 Themis 一键回滚解除暴雨应急预案，右侧孪生已恢复晴天常态并关闭自动执行。',
        themis: '应急预案已安全退出并留痕 ✓',
      });
    }
  };

  const handleRemind = (b: TwinVehicleFrame) => {
    pushMsg({
      roomId: 'g_179',
      fromId: 'L179',
      fromName: '179线调度',
      fromAv: '179',
      fromCol: '#38bdf8',
      isBot: true,
      text: `@${b.driverName} 站段数字孪生提示您当前偏离建议车速，建议稳在 ${b.recMin}–${b.recMax} km/h 区间，稳稳命中下游重点站承诺窗口 👍`,
      themis: '建议车速友好提醒 · 已记录采纳统计',
    });
  };

  const startDrag = (which: 'L' | 'R') => (e: React.PointerEvent) => {
    e.preventDefault();
    const sx = e.clientX;
    const init = which === 'L' ? leftW : rightW;
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - sx;
      if (which === 'L') setLeftW(Math.max(176, Math.min(280, init + dx)));
      else setRightW(Math.max(320, Math.min(540, init - dx)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const triggerCrisisCouncil = () => {
    setCrisisMode(true);
    setCrisisDecision(null);
    twinRef.current?.setGpsReplay(false);
    twinRef.current?.setWeather('storm');
    twinRef.current?.setViewMode('tri');
    twinRef.current?.injectScenario('pax_surge');
    const cf = twinRef.current?.runWhatIf(20, 'storm') ?? null;
    setCrisisCf(cf);
    setRightTab('chat');
  };

  const handleCrisisDecide = (choice: CrisisPlanChoice) => {
    setCrisisDecision(choice);
    const swapped = choice !== 'plan_a' ? twinRef.current?.dispatchBackupSwap() : null;
    twinRef.current?.fixAllWarnDrivers();
    twinRef.current?.adoptAllPending();
    if (choice === 'plan_b') {
      twinRef.current?.setAutonomyLevel('L4');
    } else {
      twinRef.current?.setAutonomyLevel('L3');
    }
    const label =
      choice === 'plan_c'
        ? '三方共识方案 C（半程 B-02 快接驳 · ¥138 · 帕累托最优）'
        : choice === 'plan_a'
          ? '偏向成本方案 A（区间抽调 · ¥95）'
          : '偏向服务方案 B（极速疏运 · ¥240 · L4 全托管）';
    pulseBrain('memory', `Mneme · 多智能体博弈裁决复盘 (${choice.toUpperCase()})`);
    pushAudit({ source: '管理者', action: `多智能体博弈室裁决执行 ${label}${swapped ? ` + B-02 顶班 ${swapped}` : ''}`, verdict: 'pass' }, 'p_storm');
    pushMsg({
      roomId: 'g_179',
      fromId: 'elena',
      fromName: 'Elena 总调度',
      fromAv: 'E',
      fromCol: '#a78bfa',
      isBot: true,
      text: `【多智能体博弈裁决已落地 · ${label}】安全 / 成本 / 服务三方博弈已收口并进入物理执行${swapped ? `（备车 B-02 已顶班 ${swapped}，电量回满 95%）` : ''}，全线处于 Themis 涉水红线受控态 ✓`,
      themis: '多智能体博弈轨迹与管理者最终裁决已全量留痕 ✓',
      actions: [
        { label: '📈 切到时空图看疏运效果', prompt: '切到时空图看看', tone: 'primary' },
        { label: '📊 生成本班次复盘', prompt: '生成交接复盘简报', tone: 'success' },
      ],
    });
  };

  const curRoom = ROOMS.find((r) => r.id === activeRoom) ?? ROOMS[1];
  const curMsgs = msgs.filter((m) => m.roomId === activeRoom);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <header className="ai-header" style={{ minHeight: 50, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 10, padding: '6px 14px', borderBottom: '1px solid var(--border)', flexWrap: 'wrap' }}>
        <button
          onClick={() => setSidebarOpen((s) => !s)}
          title={sidebarOpen ? '收起频道与剧本栏（专注视野）' : '展开角色频道与演练剧本'}
          style={{
            background: sidebarOpen ? 'var(--accent)' : 'var(--bg)',
            border: `1px solid ${sidebarOpen ? 'var(--primary)' : 'var(--border)'}`,
            color: sidebarOpen ? 'var(--primary)' : 'var(--fg)',
            borderRadius: 7,
            height: 28,
            padding: '0 9px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontSize: 11.5,
            fontWeight: 600,
          }}
        >
          <span>☰</span>
          
          {!sidebarOpen && Object.values(unread).reduce((a, b) => a + b, 0) > 0 && (
            <span className="num" style={{ fontSize: 9.5, padding: '0 5px', borderRadius: 99, background: 'var(--error)', color: '#fff' }}>
              {Object.values(unread).reduce((a, b) => a + b, 0)}
            </span>
          )}
        </button>
        <div className="ai-orb" style={{ width: 30, height: 30, borderRadius: 8, display: 'grid', placeItems: 'center', fontWeight: 700, color: '#04101c' }}><svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="3"><path d="M5 10H29L7 26H31M5 18H31"/><circle cx="6" cy="10" r="2"/><circle cx="30" cy="26" r="2"/></svg></div>
        <div>
          <div style={{ fontWeight: 600 }}>章亥　/　179 路运营协同台</div>
          <div style={{ fontSize: 11, color: 'var(--muted)' }}>
            {activePlaybook === 'gps' ? '历史回放' : '运营仿真'}　·　江南枢纽 ⇄ 明月沱
          </div>
        </div>

        {/* 全线指标 */}
        <div className="stats" style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
          {[
            {
              label: kpi.onTimeSamples > 0 ? `重点站正点 (n=${kpi.onTimeSamples})` : '正点率估算',
              val: `${kpi.onTimeRate.toFixed(1)}%`,
              col: kpi.onTimeRate >= 90 ? 'var(--success)' : kpi.onTimeRate >= 75 ? 'var(--warning)' : 'var(--error)',
            },
            {
              label: '车距均衡',
              val: `${kpi.balanceScore}分`,
              col: kpi.balanceScore >= 75 ? 'var(--success)' : kpi.balanceScore >= 55 ? 'var(--warning)' : 'var(--error)',
            },
            {
              label: '指令遵循',
              val: `${kpi.complyRate}%`,
              col: kpi.complyRate >= 80 ? 'var(--primary)' : 'var(--warning)',
            },
            {
              label: kpi.direction === 'up' ? '179上行' : '179下行',
              val:
                kpi.weather === 'storm'
                  ? `${kpi.busCount}车 · 暴雨 ${kpi.maxWaterCm}cm`
                  : kpi.weather === 'rain'
                    ? `${kpi.busCount}车 · 中雨`
                    : `${kpi.busCount}车 · 晴`,
              col: kpi.weather === 'storm' ? '#7dd3fc' : 'var(--fg)',
            },
          ].map((item) => (
            <div
              key={item.label}
              style={{
                padding: '3px 9px',
                borderRadius: 8,
                background: 'rgba(7, 11, 20, 0.72)',
                border: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'baseline',
                gap: 5,
                fontSize: 11,
              }}
            >
              <span style={{ color: 'var(--muted)', fontSize: 10 }}>{item.label}</span>
              <b className="num" style={{ color: item.col, fontSize: 12 }}>
                {item.val}
              </b>
            </div>
          ))}
          <button
            onClick={() => setCmdOpen(true)}
            title="打开全局 AI 复合指令栏（快捷键 ⌘K）"
            style={{
              padding: '4px 10px',
              borderRadius: 8,
              background: 'linear-gradient(90deg, rgba(56,189,248,0.22), rgba(167,139,250,0.24))',
              border: '1px solid rgba(167,139,250,0.55)',
              color: '#f8fafc',
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            ✦ 指挥 Elena <span style={{ opacity: 0.65, marginLeft: 3, fontSize: 10 }}>⌘K</span>
          </button>
          <button
            onClick={() => setFleetOpen(true)}
            style={{
              padding: '4px 10px',
              borderRadius: 8,
              background: 'rgba(56,189,248,0.14)',
              border: '1px solid rgba(56,189,248,0.4)',
              color: 'var(--primary)',
              fontSize: 11,
              fontWeight: 600,
            }}
          >
            全网总览
          </button>
          <button
            onClick={() => setReportOpen(true)}
            style={{
              padding: '4px 10px',
              borderRadius: 8,
              background: 'rgba(167,139,250,0.16)',
              border: '1px solid rgba(167,139,250,0.45)',
              color: '#ddd6fe',
              fontSize: 11,
              fontWeight: 600,
            }}
          >
            交接复盘
          </button>
        </div>
      </header>

      <div className="console-body" style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        {/* 左：可交互多角色树状通讯录（支持收起，适配窄屏） */}
        {sidebarOpen && (
        <nav style={{ width: leftW, flexShrink: 0, background: 'var(--sidebar)', padding: 10, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {(() => {
            const elena = ROOMS[0];
            const active = activeRoom === elena.id;
            const cnt = unread[elena.id] ?? 0;
            return (
              <button
                onClick={() => selectRoom(elena.id)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '7px 9px',
                  borderRadius: 8,
                  background: active ? 'var(--accent)' : 'transparent',
                  border: `1px solid ${active ? '#a78bfa' : 'transparent'}`,
                  fontWeight: 600,
                  marginBottom: 4,
                  textAlign: 'left',
                }}
              >
                <span>{elena.name}</span>
                {cnt > 0 && <span className="num" style={{ fontSize: 10, padding: '0 6px', borderRadius: 99, background: 'var(--error)', color: '#fff' }}>{cnt}</span>}
              </button>
            );
          })()}

          <button
            onClick={() => setTreeOpen(!treeOpen)}
            style={{ width: '100%', textAlign: 'left', background: 'none', border: 'none', color: 'var(--muted)', fontSize: 11, fontWeight: 600, padding: '4px 4px' }}
          >
            {treeOpen ? '▾' : '▸'} 沙盒样板与虚拟群
          </button>

          {treeOpen && (
            <div style={{ marginLeft: 8, paddingLeft: 8, borderLeft: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 4, marginTop: 2 }}>
              {ROOMS.slice(1).map((r) => {
                const active = activeRoom === r.id;
                const cnt = unread[r.id] ?? 0;
                return (
                  <button
                    key={r.id}
                    onClick={() => selectRoom(r.id)}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 6,
                      padding: '6px 8px',
                      borderRadius: 8,
                      background: active ? 'var(--card)' : 'transparent',
                      border: `1px solid ${active ? r.col : 'transparent'}`,
                      color: active ? 'var(--fg)' : 'var(--muted)',
                      fontWeight: active ? 600 : 400,
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <span style={{ width: 6, height: 6, borderRadius: 99, background: r.col, flexShrink: 0 }} />
                      {r.name}
                    </span>
                    {cnt > 0 && (
                      <span className="num" style={{ fontSize: 10, padding: '0 6px', borderRadius: 99, background: 'var(--error)', color: '#fff', flexShrink: 0 }}>
                        {cnt}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* 典型运营剧本一键触发：全系统联动编排 */}
          <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', padding: '0 4px 2px' }}>🎬 典型早高峰剧本</div>
            {([
              ['normal', '☀ 早高峰常态运行', '#38bdf8'],
              ['storm', '🌊 暴雨低洼涉水应急', '#60a5fa'],
              ['surge', '🚇 轨道换乘大客流', '#a78bfa'],
              ['blocked', '🚧 公交道违停占道', '#f59e0b'],
              ['gps', '📡 04-03 实测GPS复盘', '#4ade80'],
            ] as const).map(([pid, label, col]) => {
              const on = activePlaybook === pid;
              return (
                <button
                  key={pid}
                  onClick={() => triggerPlaybook(pid)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '6px 8px',
                    borderRadius: 8,
                    fontSize: 11.5,
                    fontWeight: on ? 600 : 400,
                    background: on ? 'var(--card)' : 'transparent',
                    border: `1px solid ${on ? col : 'transparent'}`,
                    color: on ? 'var(--fg)' : 'var(--muted)',
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </nav>
        )}

        {sidebarOpen && <div className="splitter-v" onPointerDown={startDrag('L')} title="拖拽调整宽度" />}

        {/* 中（主战区）：宽幅站段数字孪生 + 下半屏双栏驾驶舱（全天候常驻不被遮挡） */}
        <main style={{ flex: 1, minWidth: 520, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <SegmentTwinCanvas
            ref={twinRef}
            dock={rightTab === 'ai' ? dock : null}
            mnemeVersion={mnemeVersion}
            liveP50Overrides={liveP50Overrides}
            crisisMode={crisisMode}
            onMetrics={setKpi}
            onObservations={setLiveObservations}
            onRemindDriver={handleRemind}
            onAskElena={(q) => {
              setRightTab('chat');
              handleSend('mgr', q);
            }}
            onTriggerCrisis={triggerCrisisCouncil}
            onOpenPanel={(tab) => {
              setCrisisMode(false);
              setRightTab(tab);
            }}
            externalPulse={brainPulse}
            activePlaybook={activePlaybook}
            tourRunning={tourRunning}
            voiceOn={voiceOn}
            narratorLine={narratorLine}
            onSelectPlaybook={(pid) => triggerPlaybook(pid)}
            onToggleVoice={() => {
              setVoiceOn((v) => {
                if (v && typeof window !== 'undefined' && 'speechSynthesis' in window) {
                  window.speechSynthesis.cancel();
                }
                return !v;
              });
            }}
            onDismissNarrator={() => setNarratorLine(null)}
            onApplyReflection={(segId, newP50, summary) => {
              setLiveP50Overrides((prev) => ({ ...prev, [segId]: newP50 }));
              setMnemeVersion('v2.1');
              pulseBrain('memory', `Mneme · 反思修正 ${segId} (${newP50}s)`);
              pushAudit({ source: 'Elena', action: summary, verdict: 'pass' }, 'p_mneme');
              pushMsg({
                roomId: 'g_179',
                fromId: 'elena',
                fromName: 'Elena 总调度',
                fromAv: 'E',
                fromCol: '#a78bfa',
                isBot: true,
                text: summary,
                mneme: `站段 ${segId} 实测基准已实时修正为 ${newP50}s 并写入 Mneme v2.1`,
                themis: 'AI 自我反思与模型参数热修正已通过 Themis 审核留痕 ✓',
              });
            }}
            tourLabel={tourRunning ? '暂停 ' + remaining + 's' : tour === 'paused' ? '继续演示' : tour === 'done' ? '重新演示' : '一键演示'}
            onToggleTour={() => {
              if (tourRunning) setTour('paused');
              else {
                if (tour !== 'paused') triggerPlaybook('normal', true);
                setTour('playing');
              }
            }}
            onAiDecision={(text, themis) => {
              pushAudit({ source: 'Elena', action: text.replace(/^✦\s*/, ''), verdict: 'pass' }, 'p_auto');
              pushMsg({
                roomId: 'g_179',
                fromId: 'L179',
                fromName: '179线调度',
                fromAv: '179',
                fromCol: '#38bdf8',
                isBot: true,
                text,
                themis,
                mneme: '站段孪生实时推演 · Elena 决策流',
              });
            }}
          />
        </main>

        <div className="splitter-v" onPointerDown={startDrag('R')} title="拖拽调整宽度" />

        {/* 右（协同副驾驶）：虚拟群协同 / Themis 执衡 / Mneme 演进，与中间孪生始终同屏对照 */}
        <aside className="rail" style={{ width: rightW, flexShrink: 0, background: 'var(--card)', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div style={{ height: 44, flexShrink: 0, padding: '0 8px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 4 }}>
            {(['ai','chat','themis','mneme'] as const).map((tab,i)=>
              <button key={tab} aria-pressed={rightTab===tab} onClick={()=>setRightTab(tab)}>
              {['AI 决策',crisisMode?'联合会商':'协同群','规则审计','记忆库'][i]}</button>)}
          </div>
          <div style={{ flex: 1, minHeight: 0 }}>
            <div ref={setDock} style={{height:'100%',display:rightTab==='ai'?'block':'none'}}/>
            {rightTab === 'chat' && crisisMode && (
              <CrisisWarRoom
                cfData={crisisCf}
                weather={kpi.weather}
                decidedPlan={crisisDecision}
                onDecide={handleCrisisDecide}
                onExitCrisis={() => setCrisisMode(false)}
              />
            )}
            {rightTab === 'chat' && !crisisMode && (
              <VirtualGroupChat
                roomName={curRoom.name}
                roomSub={curRoom.sub}
                allowDriverPersona={Boolean(curRoom.allowDriver)}
                quickChips={
                  curRoom.id === 'g_179' || curRoom.id === 'elena'
                    ? kpi.weather === 'storm'
                      ? ['切到 L4 全自动托管并看电子站牌', '推演未来 20 分钟有 AI 和没 AI 差多少', '一键采纳全部建议']
                      : kpi.complyRate < 100
                        ? ['处理偏离车速的师傅，然后切到时空图看看', '如果现在突然下暴雨，未来 20 分钟会怎样？', '为什么 179-09 电量低？做因果归因']
                        : ['如果现在突然下暴雨，未来 20 分钟会怎样？', '为什么 179-09 电量低？做因果归因', '一键采纳全部建议并生成交接复盘']
                    : curRoom.chips
                }
                messages={curMsgs}
                thinkingText={thinkingText}
                onSend={handleSend}
                onApproval={handleApproval}
              />
            )}
            {rightTab === 'themis' && (
              <ThemisPanel
                policies={policies}
                audits={audits}
                mnemeVersion={mnemeVersion}
                onTogglePolicy={handleTogglePolicy}
                onRollback={handleThemisRollback}
              />
            )}
            {rightTab === 'mneme' && (
              <MnemeIterPanel
                mnemeVersion={mnemeVersion}
                liveObservations={liveObservations}
                onPublish={handlePublishMneme}
                onRollback={() => handleRollbackMneme()}
              />
            )}
          </div>
        </aside>
      </div>
      {reportOpen && (
        <ShiftReportModal
          kpi={kpi}
          mnemeVersion={mnemeVersion}
          policies={policies}
          audits={audits}
          liveObservations={liveObservations}
          onClose={() => setReportOpen(false)}
        />
      )}
      {fleetOpen && (
        <FleetOverviewModal
          kpi={kpi}
          onClose={() => setFleetOpen(false)}
          onDrill179={(mode) => {
            setFleetOpen(false);
            if (mode) twinRef.current?.setViewMode(mode);
          }}
        />
      )}
      {cmdOpen && (
        <CommandPaletteModal
          onClose={() => setCmdOpen(false)}
          onExecute={(prompt) => {
            setRightTab('chat');
            handleSend('mgr', prompt);
          }}
        />
      )}
    </div>
  );
}
