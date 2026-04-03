const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const logger = require('./logger');
const config = require('../config');

const DEBUG_PORT = config?.cdp?.port || 9222;

function getAppPath() {
  if (process.platform === 'win32') return config?.app?.winPath;
  if (process.platform === 'darwin') return config?.app?.macPath;
  return config?.app?.macPath || config?.app?.winPath;
}

function getWindowsProcessName() {
  if (config?.app?.winProcessName) return config.app.winProcessName;
  const winPath = config?.app?.winPath;
  if (!winPath) return null;
  return path.win32.basename(winPath);
}

// 杀掉旧进程
async function killExistingApp() {
  logger.info('正在杀掉旧进程...');
  if (process.platform === 'win32') {
    const processName = getWindowsProcessName();
    if (processName) {
      spawn('taskkill', ['/F', '/T', '/IM', processName], { stdio: 'ignore', windowsHide: true });
    }
  } else {
    spawn('pkill', ['-9', '-f', '西瓜创客'], { stdio: 'ignore' });
  }
  await new Promise(r => setTimeout(r, 1500));
}

// 获取所有pages，不做任何过滤，直接返回第一个有效的page
async function getFirstValidPage() {
  for (let i = 0; i < 30; i++) {
    try {
      const fetchJson = (endpoint) => new Promise((resolve, reject) => {
        http.get(`http://127.0.0.1:${DEBUG_PORT}${endpoint}`, (resp) => {
          let data = '';
          resp.on('data', chunk => data += chunk);
          resp.on('end', () => {
            try {
              resolve(JSON.parse(data));
            } catch (e) {
              reject(new Error(`JSON解析失败: ${String(e.message || e)}; data=${data.slice(0, 200)}`));
            }
          });
        }).on('error', reject);
      });

      const raw = await fetchJson('/json/list').catch(() => fetchJson('/json'));
      const targets = Array.isArray(raw) ? raw : [];

      const debuggable = targets.filter(t => t && t.webSocketDebuggerUrl);
      const types = debuggable.reduce((acc, t) => {
        const key = t.type || 'unknown';
        acc[key] = (acc[key] || 0) + 1;
        return acc;
      }, {});

      const candidates = debuggable.filter(t => t.type === 'page' || t.type === 'webview').length
        ? debuggable.filter(t => t.type === 'page' || t.type === 'webview')
        : debuggable;

      const page =
        candidates.find(p => typeof p.url === 'string' && /^https?:\/\//.test(p.url)) ||
        candidates.find(p => typeof p.url === 'string' && p.url && p.url !== 'about:blank' && !p.url.startsWith('devtools://')) ||
        candidates[0];

      if (page) {
        logger.info(`✅ 找到主页面: ${page.url}`);
        return page;
      }

      logger.info(`⏳ 目标列表已获取但未命中可用页面: targets=${targets.length}, debuggable=${debuggable.length}, types=${JSON.stringify(types)}`);
    } catch (err) {
      // 端口还没起来，等待重试
    }
    logger.info(`⏳ 等待page列表加载...(${i+1}/30)`);
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error('超时未找到主渲染页面，请检查APP是否启动成功');
}

// 启动APP并等待调试服务就绪
async function startAppAndGetPage() {
  await killExistingApp();

  logger.info(`🚀 启动APP，调试端口: ${DEBUG_PORT}`);
  const appPath = getAppPath();
  if (!appPath) {
    throw new Error('未配置APP路径，请在config/index.js的app.winPath或app.macPath里填写可执行文件路径');
  }

  const args = [`--remote-debugging-port=${DEBUG_PORT}`];
  if (process.platform === 'darwin') args.push('--show');
  if (process.platform === 'linux') args.push('--no-sandbox');

  spawn(appPath, args, {
    detached: true,
    stdio: 'ignore'
  }).unref();

  // 等待调试服务就绪，再获取page
  logger.info('⏳ 等待调试服务就绪...');
  await new Promise(r => setTimeout(r, 3000));

  const page = await getFirstValidPage();
  return page;
}

module.exports = { startAppAndGetPage };
