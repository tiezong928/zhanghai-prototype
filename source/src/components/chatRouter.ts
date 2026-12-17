/**
 * 群聊与全局 ⌘K 自然语言复合指令解析器：
 * 支持单句话拆解多个并发意图（例如：“提醒偏离车速的师傅，然后切到时空图看看”），
 * 替代传统信息化逐个找菜单点按钮的操作方式。
 */
export type ChatCommand =
  | { type: 'switch_direction'; dir: 'up' | 'down' }
  | { type: 'switch_view'; mode: 'fsd' | 'driver' | 'stop' | 'timespace' }
  | { type: 'toggle_gps'; on: boolean }
  | { type: 'switch_tab'; tab: 'twin' | 'themis' | 'mneme' }
  | { type: 'playback'; paused?: boolean; speed?: 1 | 2 | 4 }
  | { type: 'focus_bus'; query: string }
  | { type: 'set_weather'; weather: 'clear' | 'rain' | 'storm' }
  | { type: 'fix_pace' }
  | { type: 'adopt_all' }
  | { type: 'set_autonomy'; level: 'L2' | 'L3' | 'L4' }
  | { type: 'open_fleet' }
  | { type: 'open_report' }
  | { type: 'diagnose'; target?: string }
  | { type: 'swap_backup' }
  | { type: 'what_if'; horizonMin: number; weather?: 'clear' | 'rain' | 'storm' }
  | { type: 'rollback_mneme' };

export function parseChatCommands(raw: string): ChatCommand[] {
  const t = raw.trim();
  if (!t) return [];
  const cmds: ChatCommand[] = [];

  if (/回滚/.test(t)) cmds.push({ type: 'rollback_mneme' });
  if (/(如果|假如|假设|推演|沙盘|反事实|会怎样|差多少|what.?if)/i.test(t)) {
    const minMatch = t.match(/(\d+)\s*分钟/);
    const horizonMin = minMatch ? Math.max(5, Math.min(30, Number(minMatch[1]))) : 20;
    const weather = /暴雨/.test(t) ? 'storm' : /中雨|下雨/.test(t) ? 'rain' : undefined;
    cmds.push({ type: 'what_if', horizonMin, weather });
    return cmds;
  }
  if (/(为什么|因果归因|归因|根因|最大风险|哪台车.*(慢|串车|低|风险))/.test(t)) {
    const tgt = t.match(/(179-0[1-9]|张建国|李大伟|陈志强|王秀英|刘强)/)?.[1];
    cmds.push({ type: 'diagnose', target: tgt });
  }
  if (/(全部采纳|采纳全部|一键采纳|一键闭环|一键处理|全都采纳|自动处理待办)/.test(t)) cmds.push({ type: 'adopt_all' });
  if (/(派.*备车|B-02|顶班|换车)/i.test(t)) cmds.push({ type: 'swap_backup' });
  if (/(提醒.*车速|纠正.*车速|处理.*偏离|偏离.*处理)/.test(t)) cmds.push({ type: 'fix_pace' });
  if (/(全网|分公司|多线路|总览)/.test(t)) cmds.push({ type: 'open_fleet' });
  if (/(交接|复盘报告|班次简报|导出报告)/.test(t)) cmds.push({ type: 'open_report' });

  if (/(L4|全自动托管|全托管)/i.test(t)) cmds.push({ type: 'set_autonomy', level: 'L4' });
  else if (/(L3|常规托管|半自动)/i.test(t)) cmds.push({ type: 'set_autonomy', level: 'L3' });
  else if (/(L2|人工审批|手动确认)/i.test(t)) cmds.push({ type: 'set_autonomy', level: 'L2' });

  if (/(打开|切到|看看|查看).*(themis|执衡|策略|审计)/i.test(t)) cmds.push({ type: 'switch_tab', tab: 'themis' });
  if (/(打开|切到|看看|查看).*(mneme|迭代|发车策略)/i.test(t)) cmds.push({ type: 'switch_tab', tab: 'mneme' });

  if (/(切|换|看|转).*(下行|明月沱)/.test(t)) cmds.push({ type: 'switch_direction', dir: 'down' });
  else if (/(切|换|看|转).*(上行|江南枢纽)/.test(t)) cmds.push({ type: 'switch_direction', dir: 'up' });

  if (/(司机屏|车载屏|驾驶室)/.test(t)) cmds.push({ type: 'switch_view', mode: 'driver' });
  else if (/(电子站牌|乘客视角|站牌)/.test(t)) cmds.push({ type: 'switch_view', mode: 'stop' });
  else if (/(时空图|串车图|轨迹图)/.test(t)) cmds.push({ type: 'switch_view', mode: 'timespace' });
  else if (/(fsd|3d|调度视角)/i.test(t)) cmds.push({ type: 'switch_view', mode: 'fsd' });

  if (/(关闭|退出|停止).*(gps|实测回放)/i.test(t)) cmds.push({ type: 'toggle_gps', on: false });
  else if (/(开启|打开|切到|看|跑).*(gps|实测回放|04-03)/i.test(t)) cmds.push({ type: 'toggle_gps', on: true });

  if (/^(暂停|停一下|定格)/.test(t)) cmds.push({ type: 'playback', paused: true });
  else if (/^(继续|恢复播放|播放)/.test(t)) cmds.push({ type: 'playback', paused: false });
  if (/(4倍|4x)/i.test(t)) cmds.push({ type: 'playback', speed: 4 });
  else if (/(2倍|2x)/i.test(t)) cmds.push({ type: 'playback', speed: 2 });
  else if (/(1倍|1x|原速)/i.test(t)) cmds.push({ type: 'playback', speed: 1 });

  if (/(晴天|切.*晴|恢复晴)/.test(t)) cmds.push({ type: 'set_weather', weather: 'clear' });
  else if (/(中雨|小雨)/.test(t)) cmds.push({ type: 'set_weather', weather: 'rain' });
  else if (/(切.*暴雨|开启暴雨)/.test(t)) cmds.push({ type: 'set_weather', weather: 'storm' });

  const busMatch = t.match(/(?:聚焦|看下|看看|切到|盯紧)\s*(张建国|李大伟|陈志强|王秀英|刘强|179-0[1-9]|渝B[A-Z0-9]+)/i);
  if (busMatch) cmds.push({ type: 'focus_bus', query: busMatch[1] });

  return cmds;
}

/** 兼容单意图调用 */
export function parseChatCommand(raw: string): ChatCommand | null {
  return parseChatCommands(raw)[0] ?? null;
}
