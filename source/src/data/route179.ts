import type { MnemeIterationDraft, SegmentProfile, StopState } from '../types/zhanghai';

export type RouteDirection = 'up' | 'down';

/**
 * 重庆 179 路上行实测站段数据（直接取自 segment_grading_up.md + calib_signal_applied.json + board_by_stop_peak.csv）
 */
export const ROUTE_179_STOPS: StopState[] = [
  { index: 0, name: '江南枢纽', isKey: false, peakUpBoardings: 393, waitingPax: 11, avgWaitSec: 120 },
  { index: 1, name: '轨道长生桥', isKey: true, peakUpBoardings: 7080, waitingPax: 18, avgWaitSec: 165 },
  { index: 2, name: '茶涪路', isKey: false, peakUpBoardings: 420, waitingPax: 5, avgWaitSec: 95 },
  { index: 3, name: '金科博翠园', isKey: false, peakUpBoardings: 380, waitingPax: 4, avgWaitSec: 80 },
  { index: 4, name: '茶涪路梨子湾', isKey: false, peakUpBoardings: 1790, waitingPax: 9, avgWaitSec: 130 },
  { index: 5, name: '茶涪路口', isKey: false, peakUpBoardings: 1005, waitingPax: 7, avgWaitSec: 110 },
  { index: 6, name: '迎龙隧道', isKey: false, peakUpBoardings: 160, waitingPax: 2, avgWaitSec: 60 },
  { index: 7, name: '双谷社区', isKey: true, peakUpBoardings: 1539, waitingPax: 12, avgWaitSec: 150 },
  { index: 8, name: '木洞路口', isKey: false, peakUpBoardings: 310, waitingPax: 4, avgWaitSec: 85 },
  { index: 9, name: '面粉厂', isKey: false, peakUpBoardings: 280, waitingPax: 3, avgWaitSec: 75 },
  { index: 10, name: '大佛社区', isKey: false, peakUpBoardings: 450, waitingPax: 5, avgWaitSec: 95 },
  { index: 11, name: '肥料厂', isKey: true, peakUpBoardings: 1167, waitingPax: 10, avgWaitSec: 140 },
  { index: 12, name: '广阳小学', isKey: false, peakUpBoardings: 1831, waitingPax: 11, avgWaitSec: 135 },
  { index: 13, name: '垭口', isKey: false, peakUpBoardings: 778, waitingPax: 6, avgWaitSec: 100 },
  { index: 14, name: '广阳垭口', isKey: false, peakUpBoardings: 1730, waitingPax: 9, avgWaitSec: 125 },
  { index: 15, name: '新六村', isKey: false, peakUpBoardings: 410, waitingPax: 4, avgWaitSec: 90 },
  { index: 16, name: '广阳政府', isKey: true, peakUpBoardings: 296, waitingPax: 8, avgWaitSec: 115 },
  { index: 17, name: '东港医院', isKey: false, peakUpBoardings: 173, waitingPax: 3, avgWaitSec: 70 },
  { index: 18, name: '明月沱', isKey: false, peakUpBoardings: 0, waitingPax: 0, avgWaitSec: 0 },
];

export const ROUTE_179_SEGMENTS: SegmentProfile[] = [
  {
    segmentId: '179_UP_01', seq: 1, fromStop: '江南枢纽', toStop: '轨道长生桥', isKeyDest: true,
    lengthM: 431, grade: 1, p50Sec: 134, sdSec: 84, lanes: 3, hasBusLane: true, curve: 0.14,
    waterRisk: 0.86, waterNote: '立交下穿低洼，暴雨深积水',
    driverVarianceShare: 0.01, dominantFactor: '信号灯排队（灯2早高峰跨周期）', controlLever: '发车对齐 / 驻站',
    // 实测 calib_signal_applied.json 配时：灯1 G95/R65/C160；灯2 早高峰(07:00-09:30) G60/R210/C270，平峰 G50/R125/C175
    lights: [
      { atRatio: 0.36, greenSec: 95, redSec: 65, phaseSec: 18, qMax: 5, label: '灯1 (G95/R65)' },
      {
        atRatio: 0.78,
        greenSec: 50,
        redSec: 125,
        phaseSec: 62,
        qMax: 9,
        label: '灯2 平峰(G50/R125)',
        morningPeak: { greenSec: 60, redSec: 210, qMax: 12, label: '灯2 早高峰(G60/R210)' },
      },
    ],
    version: 'v2.0',
  },
  {
    segmentId: '179_UP_02', seq: 2, fromStop: '轨道长生桥', toStop: '茶涪路', isKeyDest: false,
    lengthM: 1494, grade: 1, p50Sec: 224, sdSec: 37, lanes: 3, hasBusLane: true, curve: -0.08,
    waterRisk: 0.48, waterNote: '主干道局部低点浅积水',
    driverVarianceShare: 0.07, dominantFactor: '上客停靠时间 (sd=30s)', controlLever: '防早到驻站', lights: [], version: 'v1.2',
  },
  {
    segmentId: '179_UP_03', seq: 3, fromStop: '茶涪路', toStop: '金科博翠园', isKeyDest: false,
    lengthM: 671, grade: 3, p50Sec: 102, sdSec: 14, lanes: 2, hasBusLane: false,
    waterRisk: 0.18, waterNote: '坡道排水良好',
    driverVarianceShare: 0.06, dominantFactor: '停靠', controlLever: '经验分布', lights: [], version: 'v1.0',
  },
  {
    segmentId: '179_UP_04', seq: 4, fromStop: '金科博翠园', toStop: '茶涪路梨子湾', isKeyDest: false,
    lengthM: 1083, grade: 3, p50Sec: 141, sdSec: 10, lanes: 2, hasBusLane: false,
    waterRisk: 0.22, waterNote: '坡顶路面基本无积水',
    driverVarianceShare: 0.09, dominantFactor: '行驶', controlLever: '建议车速', lights: [], version: 'v1.0',
  },
  {
    segmentId: '179_UP_05', seq: 5, fromStop: '茶涪路梨子湾', toStop: '茶涪路口', isKeyDest: false,
    lengthM: 390, grade: 3, p50Sec: 79, sdSec: 15, lanes: 2, hasBusLane: false,
    waterRisk: 0.35, waterNote: '路口轻度漫水',
    driverVarianceShare: 0.06, dominantFactor: '停靠', controlLever: '防早到驻站', lights: [], version: 'v1.0',
  },
  {
    segmentId: '179_UP_06', seq: 6, fromStop: '茶涪路口', toStop: '迎龙隧道', isKeyDest: false,
    lengthM: 1021, grade: 3, p50Sec: 132, sdSec: 15, lanes: 2, hasBusLane: false, tunnel: true,
    waterRisk: 0.0, waterNote: '隧道内无积水（注意洞口湿滑）',
    driverVarianceShare: 0.04, dominantFactor: '隧道稳态巡航', controlLever: '经验分布', lights: [], version: 'v1.0',
  },
  {
    segmentId: '179_UP_07', seq: 7, fromStop: '迎龙隧道', toStop: '双谷社区', isKeyDest: true,
    lengthM: 1871, grade: 1, p50Sec: 237, sdSec: 23, lanes: 2, hasBusLane: false, curve: 0.16,
    waterRisk: 0.8, waterNote: '出隧道下坡弯道汇水深积水',
    driverVarianceShare: 0.03, dominantFactor: '信号 (1635m)', controlLever: '发车对齐 / 驻站',
    lights: [{ atRatio: 0.87, greenSec: 40, redSec: 55, phaseSec: 15, qMax: 5, label: '双谷口灯' }],
    version: 'v1.1',
  },
  {
    segmentId: '179_UP_08', seq: 8, fromStop: '双谷社区', toStop: '木洞路口', isKeyDest: false,
    lengthM: 2897, grade: 1, p50Sec: 409, sdSec: 37, lanes: 2, hasBusLane: false,
    waterRisk: 0.52, waterNote: '长下坡多处局部积水洼',
    driverVarianceShare: 0.10, dominantFactor: '信号 (225m)', controlLever: '发车对齐 / 驻站',
    lights: [{ atRatio: 0.08, greenSec: 42, redSec: 50, phaseSec: 28, qMax: 4, label: '木洞前灯' }],
    version: 'v1.1',
  },
  {
    segmentId: '179_UP_09', seq: 9, fromStop: '木洞路口', toStop: '面粉厂', isKeyDest: false,
    lengthM: 820, grade: 3, p50Sec: 115, sdSec: 9, lanes: 2, hasBusLane: false,
    waterRisk: 0.16, waterNote: '高坡排水快',
    driverVarianceShare: 0.21, dominantFactor: '停靠', controlLever: '防早到驻站', lights: [], version: 'v1.0',
  },
  {
    segmentId: '179_UP_10', seq: 10, fromStop: '面粉厂', toStop: '大佛社区', isKeyDest: false,
    lengthM: 2355, grade: 2, p50Sec: 249, sdSec: 21, lanes: 2, hasBusLane: false, curve: -0.15,
    waterRisk: 0.44, waterNote: '弯道外侧排水慢，中度积水',
    driverVarianceShare: 0.32, dominantFactor: '驾驶员车速 (方差占32%)', controlLever: '建议车速', lights: [], version: 'v1.2',
  },
  {
    segmentId: '179_UP_11', seq: 11, fromStop: '大佛社区', toStop: '肥料厂', isKeyDest: true,
    lengthM: 1921, grade: 1, p50Sec: 235, sdSec: 20, lanes: 2, hasBusLane: false, curve: 0.12,
    waterRisk: 0.9, waterNote: '厂区低洼排水慢，暴雨深积水',
    driverVarianceShare: 0.36, dominantFactor: '信号 + 驾驶员车速 (占36%)', controlLever: '建议车速 / 驻站',
    lights: [{ atRatio: 0.61, greenSec: 42, redSec: 48, phaseSec: 8, qMax: 4, label: '肥料厂前灯' }],
    version: 'v1.2',
  },
  {
    segmentId: '179_UP_12', seq: 12, fromStop: '肥料厂', toStop: '广阳小学', isKeyDest: false,
    lengthM: 738, grade: 3, p50Sec: 125, sdSec: 15, lanes: 2, hasBusLane: false,
    waterRisk: 0.24, waterNote: '坡面排水通畅',
    driverVarianceShare: 0.11, dominantFactor: '停靠', controlLever: '防早到驻站', lights: [], version: 'v1.0',
  },
  {
    segmentId: '179_UP_13', seq: 13, fromStop: '广阳小学', toStop: '垭口', isKeyDest: false,
    lengthM: 1030, grade: 1, p50Sec: 182, sdSec: 23, lanes: 2, hasBusLane: false,
    waterRisk: 0.56, waterNote: '校门口低点易积水',
    driverVarianceShare: 0.18, dominantFactor: '信号 (475m)', controlLever: '发车对齐 / 驻站',
    lights: [{ atRatio: 0.46, greenSec: 38, redSec: 48, phaseSec: 20, qMax: 4, label: '广阳小学灯' }],
    version: 'v1.0',
  },
  {
    segmentId: '179_UP_14', seq: 14, fromStop: '垭口', toStop: '广阳垭口', isKeyDest: false,
    lengthM: 814, grade: 3, p50Sec: 53, sdSec: 10, lanes: 2, hasBusLane: false,
    waterRisk: 0.15, waterNote: '垭口坡顶排水极佳',
    driverVarianceShare: 0.09, dominantFactor: '停靠', controlLever: '防早到驻站', lights: [], version: 'v1.0',
  },
  {
    segmentId: '179_UP_15', seq: 15, fromStop: '广阳垭口', toStop: '新六村', isKeyDest: false,
    lengthM: 1594, grade: 1, p50Sec: 221, sdSec: 36, lanes: 2, hasBusLane: false,
    waterRisk: 0.74, waterNote: '连续路口汇水漫路',
    driverVarianceShare: 0.03, dominantFactor: '连续3灯 (605/875/1075m)', controlLever: '发车对齐 / 驻站',
    lights: [
      { atRatio: 0.38, greenSec: 35, redSec: 45, phaseSec: 14, qMax: 4, label: '灯A' },
      { atRatio: 0.67, greenSec: 35, redSec: 50, phaseSec: 40, qMax: 5, label: '灯B' },
    ],
    version: 'v1.1',
  },
  {
    segmentId: '179_UP_16', seq: 16, fromStop: '新六村', toStop: '广阳政府', isKeyDest: true,
    lengthM: 1388, grade: 1, p50Sec: 222, sdSec: 93, lanes: 2, hasBusLane: false, curve: 0.22,
    waterRisk: 0.96, waterNote: '窄路低洼严重积水区',
    driverVarianceShare: 0.0, dominantFactor: '信号 + 窄路排队 (845m)', controlLever: '发车对齐 / 驻站',
    lights: [{ atRatio: 0.19, greenSec: 36, redSec: 54, phaseSec: 35, qMax: 6, label: '广阳路口灯' }],
    version: 'v0.3',
  },
  {
    segmentId: '179_UP_17', seq: 17, fromStop: '广阳政府', toStop: '东港医院', isKeyDest: false,
    lengthM: 358, grade: 2, p50Sec: 117, sdSec: 28, lanes: 2, hasBusLane: false,
    waterRisk: 0.42, waterNote: '医院门口局部积水',
    driverVarianceShare: 0.14, dominantFactor: '让行/排队 (外生)', controlLever: '外生只提醒', lights: [], version: 'v1.0',
  },
  {
    segmentId: '179_UP_18', seq: 18, fromStop: '东港医院', toStop: '明月沱', isKeyDest: false,
    lengthM: 525, grade: 3, p50Sec: 127, sdSec: 18, lanes: 2, hasBusLane: false,
    waterRisk: 0.2, waterNote: '终点路段排水正常',
    driverVarianceShare: 0.09, dominantFactor: '让行/排队 (外生)', controlLever: '外生只提醒', lights: [], version: 'v1.0',
  },
];

export const ROUTE_179_MNEME_DRAFT: MnemeIterationDraft = {
  lineId: '179',
  fromVersion: 'v2.0',
  targetVersion: 'v2.1',
  dataSummary: '重庆 179 路 2023-04～05 实测：10s GPS + 刷卡 + 路单 + 沙坪坝逐小时天气（2501 趟次）',
  segmentDiffs: [
    {
      segment: '江南枢纽 → 轨道长生桥 (431m)',
      field: '灯2 早高峰排队 P50',
      oldVal: '148s',
      newVal: '134s (-14s)',
      reason: '滚动周检验捕获两个月拥堵漂移（早高峰中位 350→270s），在线参数跟踪修正',
    },
    {
      segment: '大佛社区 → 肥料厂 (1921m)',
      field: '建议车速区间',
      oldVal: '自由行驶 (方差占36%)',
      newVal: '26–30 km/h',
      reason: '畅通长段驾驶员车速习惯是头号方差源，接入建议车速显著收敛到站散布',
    },
  ],
  timetableDiffs: [
    { band: '06:45–08:15 早高峰', oldPlan: '12′ (8班)', newPlan: '10′ (9班) +1', note: '首段灯2排队收敛后单程省 3 分钟，补发 1 班加密长生桥上客' },
    { band: '09:30–15:30 平峰', oldPlan: '15′ (24班)', newPlan: '16′ (22班) -2', note: '结合刷卡断面客流削峰填谷，降低低载空驶' },
    { band: '下行明月沱始发纪律', oldPlan: '偏差 σ=110s', newPlan: 'GPS 自动核验 ±15s', note: '下行广阳政府 91% 到站波动来自始发偏差，收益最大杠杆' },
  ],
  commitmentDiffs: [
    { stop: '★ 轨道长生桥 (±3′)', oldWin: '07:33 ±3′', newWin: '07:32 ±3′', oldRate: '93.2%', predRate: '98.0%' },
    { stop: '★ 双谷社区 (±3′)', oldWin: '07:43 ±3′', newWin: '07:42 ±3′', oldRate: '91.8%', predRate: '98.0%' },
    { stop: '★ 肥料厂 (±3′)', oldWin: '07:51 ±3′', newWin: '07:50 ±3′', oldRate: '89.4%', predRate: '95.0%' },
    { stop: '★ 广阳政府 (±5′)', oldWin: '07:59 ±5′', newWin: '07:58 ±5′', oldRate: '90.1%', predRate: '96.0%' },
  ],
};

/**
 * 重庆 179 路下行（明月沱 → 江南枢纽）实测站段与站点：
 * 直接取自 segment_grading_down.csv（19 段实测标定 + 末段进枢纽）+ board_by_stop_peak.csv 下行实测刷卡量
 */
export const ROUTE_179_DOWN_STOPS: StopState[] = [
  { index: 0, name: '明月沱', isKey: false, peakUpBoardings: 879, waitingPax: 10, avgWaitSec: 115 },
  { index: 1, name: '东港医院', isKey: false, peakUpBoardings: 1766, waitingPax: 11, avgWaitSec: 120 },
  { index: 2, name: '广阳政府', isKey: true, peakUpBoardings: 4024, waitingPax: 17, avgWaitSec: 155 },
  { index: 3, name: '新六村', isKey: false, peakUpBoardings: 850, waitingPax: 6, avgWaitSec: 95 },
  { index: 4, name: '港口大道', isKey: false, peakUpBoardings: 2407, waitingPax: 12, avgWaitSec: 130 },
  { index: 5, name: '通源大道', isKey: false, peakUpBoardings: 551, waitingPax: 5, avgWaitSec: 85 },
  { index: 6, name: '垭口', isKey: false, peakUpBoardings: 1467, waitingPax: 9, avgWaitSec: 115 },
  { index: 7, name: '广阳小学', isKey: false, peakUpBoardings: 1545, waitingPax: 10, avgWaitSec: 120 },
  { index: 8, name: '肥料厂', isKey: true, peakUpBoardings: 3044, waitingPax: 15, avgWaitSec: 145 },
  { index: 9, name: '大佛社区', isKey: false, peakUpBoardings: 638, waitingPax: 5, avgWaitSec: 90 },
  { index: 10, name: '面粉厂', isKey: false, peakUpBoardings: 418, waitingPax: 4, avgWaitSec: 80 },
  { index: 11, name: '木洞路口', isKey: false, peakUpBoardings: 987, waitingPax: 7, avgWaitSec: 100 },
  { index: 12, name: '双谷社区', isKey: true, peakUpBoardings: 3963, waitingPax: 16, avgWaitSec: 150 },
  { index: 13, name: '迎龙隧道', isKey: false, peakUpBoardings: 898, waitingPax: 6, avgWaitSec: 95 },
  { index: 14, name: '茶园大道辅路', isKey: false, peakUpBoardings: 2241, waitingPax: 12, avgWaitSec: 130 },
  { index: 15, name: '茶涪路口', isKey: false, peakUpBoardings: 2938, waitingPax: 14, avgWaitSec: 140 },
  { index: 16, name: '茶涪路梨子湾', isKey: false, peakUpBoardings: 518, waitingPax: 5, avgWaitSec: 85 },
  { index: 17, name: '金科博翠园', isKey: false, peakUpBoardings: 99, waitingPax: 2, avgWaitSec: 65 },
  { index: 18, name: '茶涪路', isKey: false, peakUpBoardings: 157, waitingPax: 3, avgWaitSec: 70 },
  { index: 19, name: '轨道长生桥', isKey: true, peakUpBoardings: 125, waitingPax: 4, avgWaitSec: 75 },
  { index: 20, name: '江南枢纽', isKey: false, peakUpBoardings: 0, waitingPax: 0, avgWaitSec: 0 },
];

export const ROUTE_179_DOWN_SEGMENTS: SegmentProfile[] = [
  {
    segmentId: '179_DN_01', seq: 1, fromStop: '明月沱', toStop: '东港医院', isKeyDest: false,
    lengthM: 258, grade: 3, p50Sec: 30, sdSec: 12, lanes: 2, hasBusLane: false,
    waterRisk: 0.2, waterNote: '场景假设：始发段排水正常',
    driverVarianceShare: 0.05, dominantFactor: '明月沱始发纪律 + 停靠(sd=86s)', controlLever: '始发 GPS 核验 ±15s', lights: [], version: 'v1.0',
  },
  {
    segmentId: '179_DN_02', seq: 2, fromStop: '东港医院', toStop: '广阳政府', isKeyDest: true,
    lengthM: 399, grade: 1, p50Sec: 112, sdSec: 34, lanes: 2, hasBusLane: false,
    waterRisk: 0.42, waterNote: '场景假设：医院门口局部积水',
    driverVarianceShare: 0.06, dominantFactor: '让行/排队(155m) + 始发波动占91%', controlLever: '始发核验 / 外生提醒', lights: [], version: 'v1.1',
  },
  {
    segmentId: '179_DN_03', seq: 3, fromStop: '广阳政府', toStop: '新六村', isKeyDest: false,
    lengthM: 1830, grade: 1, p50Sec: 327, sdSec: 133, lanes: 2, hasBusLane: false, curve: -0.22,
    waterRisk: 0.94, waterNote: '场景假设：窄路低洼严重易涝区',
    driverVarianceShare: 0.01, dominantFactor: '信号(525m) + 让行排队(1085m,34%)', controlLever: '发车对齐 / 驻站',
    lights: [{ atRatio: 0.29, greenSec: 36, redSec: 54, phaseSec: 22, qMax: 6, label: '广阳路口灯(525m)' }], version: 'v1.0',
  },
  {
    segmentId: '179_DN_04', seq: 4, fromStop: '新六村', toStop: '港口大道', isKeyDest: false,
    lengthM: 2332, grade: 1, p50Sec: 363, sdSec: 48, lanes: 2, hasBusLane: false,
    waterRisk: 0.74, waterNote: '场景假设：连续 4 灯路口汇水',
    driverVarianceShare: 0.06, dominantFactor: '连续4灯(645/805/1095/1635m)', controlLever: '发车对齐 / 驻站',
    lights: [
      { atRatio: 0.28, greenSec: 38, redSec: 48, phaseSec: 12, qMax: 5, label: '灯1(645m)' },
      { atRatio: 0.70, greenSec: 36, redSec: 50, phaseSec: 38, qMax: 5, label: '灯4(1635m)' },
    ], version: 'v1.0',
  },
  {
    segmentId: '179_DN_05', seq: 5, fromStop: '港口大道', toStop: '通源大道', isKeyDest: false,
    lengthM: 1758, grade: 2, p50Sec: 271, sdSec: 34, lanes: 2, hasBusLane: false,
    waterRisk: 0.45, waterNote: '场景假设：港区辅道中度积水',
    driverVarianceShare: 0.19, dominantFactor: '停靠(sd=86s) + 行驶(sd=79s)', controlLever: '防早到驻站', lights: [], version: 'v1.0',
  },
  {
    segmentId: '179_DN_06', seq: 6, fromStop: '通源大道', toStop: '垭口', isKeyDest: false,
    lengthM: 605, grade: 1, p50Sec: 148, sdSec: 31, lanes: 2, hasBusLane: false,
    waterRisk: 0.28, waterNote: '场景假设：坡道浅积水',
    driverVarianceShare: 0.10, dominantFactor: '信号(95m)', controlLever: '发车对齐 / 驻站',
    lights: [{ atRatio: 0.16, greenSec: 38, redSec: 48, phaseSec: 18, qMax: 4, label: '通源口灯(95m)' }], version: 'v1.0',
  },
  {
    segmentId: '179_DN_07', seq: 7, fromStop: '垭口', toStop: '广阳小学', isKeyDest: false,
    lengthM: 1008, grade: 1, p50Sec: 183, sdSec: 26, lanes: 2, hasBusLane: false,
    waterRisk: 0.56, waterNote: '场景假设：校门口低点易积水',
    driverVarianceShare: 0.10, dominantFactor: '信号(575m) + 校门口让行(945m)', controlLever: '发车对齐 / 驻站',
    lights: [{ atRatio: 0.57, greenSec: 38, redSec: 48, phaseSec: 26, qMax: 4, label: '广阳小学灯(575m)' }], version: 'v1.0',
  },
  {
    segmentId: '179_DN_08', seq: 8, fromStop: '广阳小学', toStop: '肥料厂', isKeyDest: true,
    lengthM: 745, grade: 1, p50Sec: 117, sdSec: 18, lanes: 2, hasBusLane: false,
    waterRisk: 0.30, waterNote: '场景假设：坡面排水通畅',
    driverVarianceShare: 0.08, dominantFactor: '停靠(sd=17s)', controlLever: '防早到驻站', lights: [], version: 'v1.0',
  },
  {
    segmentId: '179_DN_09', seq: 9, fromStop: '肥料厂', toStop: '大佛社区', isKeyDest: false,
    lengthM: 2353, grade: 2, p50Sec: 234, sdSec: 32, lanes: 2, hasBusLane: false, curve: -0.12,
    waterRisk: 0.88, waterNote: '场景假设：厂区低洼排水慢',
    driverVarianceShare: 0.06, dominantFactor: '停靠 + 让行排队(775m,74%)', controlLever: '防早到驻站', lights: [], version: 'v1.0',
  },
  {
    segmentId: '179_DN_10', seq: 10, fromStop: '大佛社区', toStop: '面粉厂', isKeyDest: false,
    lengthM: 2484, grade: 1, p50Sec: 224, sdSec: 21, lanes: 2, hasBusLane: false, curve: 0.15,
    waterRisk: 0.44, waterNote: '场景假设：弯道外侧中度积水',
    driverVarianceShare: 0.18, dominantFactor: '信号(1685m) + 驾驶员(18%)', controlLever: '发车对齐 / 建议车速',
    lights: [{ atRatio: 0.68, greenSec: 42, redSec: 48, phaseSec: 14, qMax: 4, label: '大佛前灯(1685m)' }], version: 'v1.0',
  },
  {
    segmentId: '179_DN_11', seq: 11, fromStop: '面粉厂', toStop: '木洞路口', isKeyDest: false,
    lengthM: 722, grade: 3, p50Sec: 101, sdSec: 12, lanes: 2, hasBusLane: false,
    waterRisk: 0.16, waterNote: '场景假设：高坡排水快',
    driverVarianceShare: 0.10, dominantFactor: '停靠(sd=12s)', controlLever: '防早到驻站', lights: [], version: 'v1.0',
  },
  {
    segmentId: '179_DN_12', seq: 12, fromStop: '木洞路口', toStop: '双谷社区', isKeyDest: true,
    lengthM: 2771, grade: 1, p50Sec: 397, sdSec: 37, lanes: 2, hasBusLane: false,
    waterRisk: 0.52, waterNote: '场景假设：长坡局部积水洼',
    driverVarianceShare: 0.14, dominantFactor: '双信号(725m, 2705m)', controlLever: '发车对齐 / 驻站',
    lights: [
      { atRatio: 0.26, greenSec: 42, redSec: 50, phaseSec: 16, qMax: 4, label: '木洞灯(725m)' },
      { atRatio: 0.96, greenSec: 40, redSec: 55, phaseSec: 34, qMax: 5, label: '双谷口灯(2705m)' },
    ], version: 'v1.0',
  },
  {
    segmentId: '179_DN_13', seq: 13, fromStop: '双谷社区', toStop: '迎龙隧道', isKeyDest: false,
    lengthM: 1898, grade: 1, p50Sec: 282, sdSec: 36, lanes: 2, hasBusLane: false, curve: -0.16,
    waterRisk: 0.78, waterNote: '场景假设：进隧道前弯道汇水',
    driverVarianceShare: 0.05, dominantFactor: '信号(405m)', controlLever: '发车对齐 / 驻站',
    lights: [{ atRatio: 0.21, greenSec: 40, redSec: 55, phaseSec: 20, qMax: 5, label: '双谷出口灯(405m)' }], version: 'v1.0',
  },
  {
    segmentId: '179_DN_14', seq: 14, fromStop: '迎龙隧道', toStop: '茶园大道辅路', isKeyDest: false,
    lengthM: 913, grade: 3, p50Sec: 116, sdSec: 13, lanes: 2, hasBusLane: false, tunnel: true,
    waterRisk: 0.0, waterNote: '隧道内无积水（注意洞口湿滑）',
    driverVarianceShare: 0.05, dominantFactor: '隧道稳态巡航 + 停靠', controlLever: '防早到驻站', lights: [], version: 'v1.0',
  },
  {
    segmentId: '179_DN_15', seq: 15, fromStop: '茶园大道辅路', toStop: '茶涪路口', isKeyDest: false,
    lengthM: 272, grade: 3, p50Sec: 60, sdSec: 13, lanes: 2, hasBusLane: false,
    waterRisk: 0.34, waterNote: '场景假设：辅路路口轻度漫水',
    driverVarianceShare: 0.06, dominantFactor: '停靠(sd=14s)', controlLever: '防早到驻站', lights: [], version: 'v1.0',
  },
  {
    segmentId: '179_DN_16', seq: 16, fromStop: '茶涪路口', toStop: '茶涪路梨子湾', isKeyDest: false,
    lengthM: 255, grade: 3, p50Sec: 64, sdSec: 18, lanes: 2, hasBusLane: false,
    waterRisk: 0.30, waterNote: '场景假设：路口轻度湿滑',
    driverVarianceShare: 0.02, dominantFactor: '停靠(sd=18s)', controlLever: '防早到驻站', lights: [], version: 'v1.0',
  },
  {
    segmentId: '179_DN_17', seq: 17, fromStop: '茶涪路梨子湾', toStop: '金科博翠园', isKeyDest: false,
    lengthM: 959, grade: 3, p50Sec: 124, sdSec: 11, lanes: 2, hasBusLane: false,
    waterRisk: 0.22, waterNote: '场景假设：坡道排水良好',
    driverVarianceShare: 0.12, dominantFactor: '停靠(sd=9s)', controlLever: '防早到驻站', lights: [], version: 'v1.0',
  },
  {
    segmentId: '179_DN_18', seq: 18, fromStop: '金科博翠园', toStop: '茶涪路', isKeyDest: false,
    lengthM: 965, grade: 3, p50Sec: 128, sdSec: 12, lanes: 2, hasBusLane: false,
    waterRisk: 0.18, waterNote: '场景假设：坡道排水良好',
    driverVarianceShare: 0.18, dominantFactor: '行驶 + 驾驶员车速(18%)', controlLever: '建议车速', lights: [], version: 'v1.0',
  },
  {
    segmentId: '179_DN_19', seq: 19, fromStop: '茶涪路', toStop: '轨道长生桥', isKeyDest: true,
    lengthM: 1827, grade: 1, p50Sec: 220, sdSec: 37, lanes: 3, hasBusLane: true, curve: 0.08,
    waterRisk: 0.50, waterNote: '场景假设：主干道局部低点浅积水',
    driverVarianceShare: 0.08, dominantFactor: '行驶(sd=36s)', controlLever: '建议车速', lights: [], version: 'v1.0',
  },
  {
    segmentId: '179_DN_20', seq: 20, fromStop: '轨道长生桥', toStop: '江南枢纽', isKeyDest: false,
    lengthM: 431, grade: 1, p50Sec: 138, sdSec: 48, lanes: 3, hasBusLane: true, curve: -0.14,
    waterRisk: 0.84, waterNote: '场景假设：枢纽立交下穿易积水',
    driverVarianceShare: 0.04, dominantFactor: '进枢纽回场信号排队', controlLever: '发车对齐',
    lights: [{ atRatio: 0.55, greenSec: 60, redSec: 95, phaseSec: 30, qMax: 6, label: '枢纽进场灯' }], version: 'v1.0',
  },
];

export function getRoute179Data(dir: RouteDirection) {
  return dir === 'down'
    ? {
        stops: ROUTE_179_DOWN_STOPS,
        segments: ROUTE_179_DOWN_SEGMENTS,
        title: '明月沱 → 江南枢纽（下行 · 20段实测）',
      }
    : {
        stops: ROUTE_179_STOPS,
        segments: ROUTE_179_SEGMENTS,
        title: '江南枢纽 → 明月沱（上行 · 18段实测）',
      };
}
