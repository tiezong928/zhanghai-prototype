import assert from 'node:assert/strict';
import test from 'node:test';
import { getRoute179Data } from '../../data/route179.ts';
import { detectProactiveTasks, generateSelfReflections, runMultiAgentNegotiation } from '../agenticEngine.ts';
import { computeGlosa, computeHeadways, headwayBalanceScore, predictNextKeyStop } from '../aiEngine.ts';
import { parseChatCommand, parseChatCommands } from '../chatRouter.ts';
import { createInitialBuses, runCounterfactualComparison, stepRealGpsReplay, stepTwinSim, type SegObservation } from '../twinSimEngine.ts';
import { REAL_GPS_REPLAY_META, REAL_GPS_TRACKS } from '../../data/realGpsReplay.ts';
import { lightState, type TwinSimState } from '../twinRenderer.ts';

function makeSimState(overrides: Partial<TwinSimState> = {}): TwinSimState {
  const dir = overrides.direction ?? 'up';
  const data = getRoute179Data(dir);
  return {
    simSec: 7 * 3600 + 45 * 60,
    animT: 0,
    buses: createInitialBuses(dir),
    stops: data.stops.map((s) => ({ ...s })),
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
    direction: dir,
    originDiscipline: true,
    aiPerception: true,
    glosaByBus: [],
    headways: [],
    incidents: [],
    ...overrides,
  };
}

test('route179 up/down data integrity (18 up + 20 real down segments)', () => {
  const up = getRoute179Data('up');
  const down = getRoute179Data('down');
  assert.equal(up.segments.length, 18);
  assert.equal(up.stops.length, 19);
  assert.equal(down.segments.length, 20);
  assert.equal(down.stops.length, 21);
  assert.equal(down.stops[0].name, '明月沱');
  assert.equal(down.stops[4].name, '港口大道');
  assert.equal(REAL_GPS_TRACKS.length, 5);
});

test('computeGlosa returns valid speed or coast advice before traffic light', () => {
  const st = makeSimState();
  st.buses[0].pos = 0.05; // 江南枢纽→轨道长生桥，前方有灯1/灯2
  const gl = computeGlosa(st.buses[0], st);
  assert.ok(gl !== null);
  assert.ok(gl.advisedKmh >= 8 && gl.advisedKmh <= 45);
  assert.ok(gl.mode === 'pass' || gl.mode === 'coast');
});

test('predictNextKeyStop returns bounded probabilities and reflects storm water delay', () => {
  const clearSt = makeSimState({ weather: 'clear' });
  const stormSt = makeSimState({ weather: 'storm' });
  const pClear = predictNextKeyStop(clearSt.buses[0], clearSt);
  const pStorm = predictNextKeyStop(stormSt.buses[0], stormSt);
  assert.ok(pClear && pStorm);
  assert.ok(pClear.onTimeProb >= 0 && pClear.onTimeProb <= 1);
  assert.ok(pStorm.waterDelay > pClear.waterDelay);
});

test('computeHeadways detects bunching when two buses are close', () => {
  const st = makeSimState();
  st.buses[0].pos = 2.1;
  st.buses[1].pos = 2.05; // 紧跟形成串车
  const hws = computeHeadways(st.buses, 'up');
  assert.ok(hws.some((h) => h.status === 'bunch'));
  assert.ok(headwayBalanceScore(hws) < 90);
});

test('runCounterfactualComparison runs two real worlds and produces valid metrics', () => {
  const st = makeSimState({ weather: 'rain' });
  const res = runCounterfactualComparison(st, 20, 'v2.0');
  assert.equal(res.horizonMin, 20);
  assert.ok(res.aiOnTimePct >= 0 && res.aiOnTimePct <= 100);
  assert.ok(res.rawOnTimePct >= 0 && res.rawOnTimePct <= 100);
  assert.ok(res.aiArrivals > 0 && res.rawArrivals > 0);
  assert.ok(res.aiOnTimePct >= res.rawOnTimePct);
});

test('stepTwinSim records real key-stop arrivals and Mneme segment observations over time', () => {
  const st = makeSimState();
  const arrivals: import('../../types/zhanghai.ts').KeyArrivalRecord[] = [];
  const obsMap = new Map<string, SegObservation>();
  const enterSec = [st.simSec, st.simSec, st.simSec, st.simSec, st.simSec];
  for (let i = 0; i < 300; i++) {
    stepTwinSim(st, 0.5, 2, 'v2.0', arrivals, true, undefined, obsMap, enterSec);
  }
  assert.ok(arrivals.length > 0, 'Expected at least one key-stop arrival in 10 sim minutes');
  assert.ok(obsMap.size > 0, 'Expected Mneme segment traversal observations');
});

test('stepRealGpsReplay drives buses using real 2023-04-03 license plates and positions', () => {
  const st = makeSimState({ simSec: REAL_GPS_REPLAY_META.startSec });
  stepRealGpsReplay(st, 60);
  assert.equal(st.buses[0].vehicleId, REAL_GPS_TRACKS[0].license);
  assert.ok(st.buses[0].pos >= 0 && st.buses[0].pos < 18);
  assert.ok(st.buses[0].intentText.includes('2023-04-03'));
});

test('lightState switches light2 between morningPeak (G60/R210) and off-peak (G50/R125)', () => {
  const seg1 = getRoute179Data('up').segments[0];
  const light2 = seg1.lights[1];
  const peak = lightState(light2, 7 * 3600 + 45 * 60, 1.0);
  const offPeak = lightState(light2, 12 * 3600, 1.0);
  assert.equal(peak.isPeakBand, true);
  assert.ok(peak.activeLabel.includes('G60/R210'));
  assert.equal(offPeak.isPeakBand, false);
  assert.ok(offPeak.activeLabel.includes('G50/R125'));
});

test('parseChatCommand parses natural Chinese operational commands accurately', () => {
  assert.deepEqual(parseChatCommand('切到下行看看'), { type: 'switch_direction', dir: 'down' });
  assert.deepEqual(parseChatCommand('打开乘客电子站牌'), { type: 'switch_view', mode: 'stop' });
  assert.deepEqual(parseChatCommand('开启实测GPS回放'), { type: 'toggle_gps', on: true });
  assert.deepEqual(parseChatCommand('聚焦陈志强'), { type: 'focus_bus', query: '陈志强' });
  assert.deepEqual(parseChatCommand('4倍速'), { type: 'playback', speed: 4 });
  assert.deepEqual(parseChatCommand('回滚v2.0'), { type: 'rollback_mneme' });
});

test('parseChatCommands extracts multiple compound intents from a single sentence', () => {
  const c1 = parseChatCommands('处理偏离车速的师傅，然后切到时空图看看');
  assert.deepEqual(c1, [
    { type: 'fix_pace' },
    { type: 'switch_view', mode: 'timespace' },
  ]);

  const c2 = parseChatCommands('切到 L4 全自动托管并开启暴雨');
  assert.deepEqual(c2, [
    { type: 'set_autonomy', level: 'L4' },
    { type: 'set_weather', weather: 'storm' },
  ]);

  const c3 = parseChatCommands('一键采纳全部建议并生成交接复盘');
  assert.deepEqual(c3, [
    { type: 'adopt_all' },
    { type: 'open_report' },
  ]);

  const c4 = parseChatCommands('为什么 179-09 电量这么低？请做因果归因');
  assert.deepEqual(c4, [{ type: 'diagnose', target: '179-09' }]);

  const c5 = parseChatCommands('立即派备车 B-02 顶班换车');
  assert.deepEqual(c5, [{ type: 'swap_backup' }]);

  const c6 = parseChatCommands('如果现在突然下暴雨，未来 20 分钟会怎样？');
  assert.deepEqual(c6, [{ type: 'what_if', horizonMin: 20, weather: 'storm' }]);
});

test('S1/S2/S3 agenticEngine generates proactive tasks, Pareto negotiation, and self-reflections', () => {
  const st = makeSimState({ weather: 'storm' });
  st.buses[4].socPct = 26;
  const tasks = detectProactiveTasks(st.buses, st.stops, computeHeadways(st.buses, 'up'), 'storm', 'up');
  assert.ok(tasks.some((t) => t.category === 'soc' && t.actionType === 'swap_backup'));

  const neg = runMultiAgentNegotiation(null, 'storm', 32, 26);
  assert.equal(neg.rounds.length, 3);
  assert.equal(neg.recommendedId, 'plan_c');
  const consensus = neg.proposals.find((p) => p.agentId === 'consensus');
  const maxOther = Math.max(...neg.proposals.filter((p) => p.agentId !== 'consensus').map((p) => p.scores.total));
  assert.ok(consensus && consensus.scores.total > maxOther);

  const refs = generateSelfReflections(
    [{ simSec: 28000, vehicleId: '179-03', stopName: '双谷社区', devSec: 215, windowSec: 180, onTime: false }],
    [],
    'storm',
    'up',
  );
  assert.ok(refs.length >= 1 && refs[0].isLiveSample === true && refs[0].newP50 > refs[0].oldP50);
});

test('mixed-fleet autonomous bus 179-A1 enters out_of_odd in storm and slows for remote takeover', () => {
  const st = makeSimState({ weather: 'storm' });
  const autoBus = st.buses.find((b) => b.isAutonomous);
  assert.ok(autoBus && autoBus.vehicleId === '179-A1');
  const arrivals: import('../../types/zhanghai.ts').KeyArrivalRecord[] = [];
  for (let i = 0; i < 40; i++) {
    stepTwinSim(st, 0.2, 1, 'v2.0', arrivals, true);
  }
  assert.equal(autoBus.oddStatus, 'out_of_odd');
  assert.ok(autoBus.speedKmh <= 8, `Expected 179-A1 to slow for safe pull-over, got ${autoBus.speedKmh}`);
});
