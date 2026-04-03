const logger = require('./logger');

/**
 * 清干净Electron所有缓存：localStorage、sessionStorage、IndexedDB、cookie、session
 * 这一步必须在APP启动后、页面完全加载时执行，不能早
 */
async function cleanAllEnvCache(cdpClient) {
    const { Runtime, Page, Network, Storage, DOMStorage } = cdpClient;
    try {
        logger.info('🧹 开始清理所有环境/Token缓存...');

        // 1. 启用必要的CDP域（必须先enable，否则指令无效）
        await Page.enable();
        await Network.enable();
        if (Runtime?.enable) await Runtime.enable();
        if (Storage?.enable) await Storage.enable();
        if (DOMStorage?.enable) await DOMStorage.enable();

        // 2. 清 主进程cookie+网络缓存（最容易被忽略，导致切环境失败）
        await Network.clearBrowserCache();
        await Network.clearBrowserCookies();
        logger.info('✅ 主进程网络缓存/Cookie已清空');

        let origin = null;
        try {
            const tree = await Page.getFrameTree();
            const url = tree?.frameTree?.frame?.url;
            if (typeof url === 'string' && url) {
                origin = new URL(url).origin;
            }
        } catch (e) {
        }

        if (origin) {
            if (Storage?.clearDataForOrigin) {
                const storageTypes = [
                    'appcache',
                    'cache_storage',
                    'cookies',
                    'indexeddb',
                    'local_storage',
                    'service_workers',
                    'shader_cache',
                    'websql'
                ].join(',');
                await Storage.clearDataForOrigin({ origin, storageTypes });
            }

            if (DOMStorage?.clear) {
                await DOMStorage.clear({ storageId: { securityOrigin: origin, isLocalStorage: true } });
                await DOMStorage.clear({ storageId: { securityOrigin: origin, isLocalStorage: false } });
            }
        } else if (Runtime?.evaluate) {
            const safeEvaluate = async (expression) => {
                for (let i = 0; i < 5; i++) {
                    try {
                        return await Runtime.evaluate({ expression, awaitPromise: true });
                    } catch (e) {
                        const msg = String(e?.message || e);
                        if (!msg.includes('Execution context was destroyed')) throw e;
                        await new Promise(r => setTimeout(r, 500));
                    }
                }
                return await Runtime.evaluate({ expression, awaitPromise: true });
            };

            await safeEvaluate(`
        const envKeys = ['env', 'baseUrl', 'apiHost', 'serverUrl', 'xiguaEnv', 'token', 'userToken', 'authToken'];
        envKeys.forEach(key => localStorage.removeItem(key));
        Object.keys(localStorage).forEach(k => {
          if (k.includes('xigua') || k.includes('xiguacity')) localStorage.removeItem(k);
        });
        sessionStorage.clear();
      `);
        }

        // 3. 强制刷新页面（让APP重新读空缓存，加载新环境）
        await Page.reload({ ignoreCache: true });
        logger.success('✅ 所有缓存清理完成，页面已强制刷新');

    } catch (err) {
        logger.error('清理缓存失败:', err.message);
        throw err;
    }
}

/**
 * 强制设置测试环境（直接改localStorage的环境变量，不依赖href跳转）
 */
async function forceSetTestEnv(cdpClient, testEnvUrl) {
    const { Runtime } = cdpClient;
    try {
        logger.info(`🔧 强制设置测试环境: ${testEnvUrl}`);
        await Runtime.evaluate({
            expression: `
        // 直接写死测试环境标识，覆盖所有可能的key
        localStorage.setItem('env', 'test');
        localStorage.setItem('baseUrl', '${testEnvUrl}');
        localStorage.setItem('apiHost', '${testEnvUrl}');
        localStorage.setItem('serverUrl', '${testEnvUrl}');
        // 强制重定向到测试环境登录页（这次缓存已清，一定生效）
        window.location.replace('${testEnvUrl}/login');
        console.log('✅ 测试环境已强制设置，跳转中');
      `,
            awaitPromise: true
        });
        logger.success('✅ 测试环境设置完成');
    } catch (err) {
        logger.error('设置测试环境失败:', err.message);
        throw err;
    }
}

module.exports = { cleanAllEnvCache, forceSetTestEnv };
