/**
 * 群聊自然语言指令解析器（突破简单模板兜底，支持口语化操控数字孪生、视角、方向、GPS回放、倍速与回滚）
 */
export type ChatCommand =
  | { type: 'switch_direction'; dir: 'up' | 'down' }
  | { type: 'switch_view'; mode: 'fsd' | 'driver' | 'stop' }
  | { type: 'toggle_gps'; on: boolean }
  | { type: 'switch_tab'; tab: 'twin' | 'themis' | 'mneme' }
  | { type: 'playback'; paused?: boolean; speed?: 1 | 2 | 4 }
  | { type: 'focus_bus'; query: string }
  | { type: 'set_weather'; weather: 'clear' | 'rain' }
  | { type: 'rollback_mneme' }
  | null;

export function parseChatCommand(raw: string): ChatCommand {
  const t = raw.trim();
  if (!t) return null;

  if (/回滚/.test(t)) return { type: 'rollback_mneme' };
  if (/(打开|切到|看看|查看).*(themis|执衡|策略|审计)/i.test(t)) return { type: 'switch_tab', tab: 'themis' };
  if (/(打开|切到|看看|查看).*(mneme|迭代|发车策略)/i.test(t)) return { type: 'switch_tab', tab: 'mneme' };

  if (/(切|换|看|转).*(下行|明月沱)/.test(t)) return { type: 'switch_direction', dir: 'down' };
  if (/(切|换|看|转).*(上行|江南枢纽)/.test(t)) return { type: 'switch_direction', dir: 'up' };

  if (/(司机屏|车载屏|驾驶室)/.test(t)) return { type: 'switch_view', mode: 'driver' };
  if (/(电子站牌|乘客视角|站牌)/.test(t)) return { type: 'switch_view', mode: 'stop' };
  if (/(fsd|3d|调度视角)/i.test(t)) return { type: 'switch_view', mode: 'fsd' };

  if (/(关闭|退出|停止).*(gps|实测回放)/i.test(t)) return { type: 'toggle_gps', on: false };
  if (/(开启|打开|切到|看|跑).*(gps|实测回放|04-03)/i.test(t)) return { type: 'toggle_gps', on: true };

  if (/^(暂停|停一下|定格)/.test(t)) return { type: 'playback', paused: true };
  if (/^(继续|恢复播放|播放)/.test(t)) return { type: 'playback', paused: false };
  if (/(4倍|4x)/i.test(t)) return { type: 'playback', speed: 4 };
  if (/(2倍|2x)/i.test(t)) return { type: 'playback', speed: 2 };
  if (/(1倍|1x|原速)/i.test(t)) return { type: 'playback', speed: 1 };

  if (/(晴天|切.*晴|恢复晴)/.test(t)) return { type: 'set_weather', weather: 'clear' };
  if (/(中雨|小雨)/.test(t)) return { type: 'set_weather', weather: 'rain' };

  const busMatch = t.match(/(?:聚焦|看下|看看|切到|盯紧)\s*(张建国|李大伟|陈志强|王秀英|刘强|179-0[1-9]|渝B[A-Z0-9]+)/i);
  if (busMatch) return { type: 'focus_bus', query: busMatch[1] };

  return null;
}
