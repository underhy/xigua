const CDP = require('chrome-remote-interface');
const { startAppAndGetPage } = require('./utils/appManager');
const logger = require('./utils/logger');
const config = require('./config');
const Actions = require('./core/actions');
const loginTask = require('./tasks/login');
const { cleanAllEnvCache } = require('./utils/cacheCleaner');

async function main() {
    let client = null;
    try {
        const command = process.argv[2] || 'info';

        // 1. 启动APP并获取page
        const page = await startAppAndGetPage();

        // 2. 连接CDP（直接用获取到的page）
        logger.info('正在连接CDP...');
        client = await CDP({
            port: 9222,
            target: page
        });
        const { Page, Runtime, Network } = client;
        await Promise.all([Page.enable(), Runtime.enable(), Network.enable()]);
        logger.success('✅ CDP连接成功！');

        // 3. 测试：打印当前页面URL，验证连接是否有效
        const urlResult = await Runtime.evaluate({
            expression: 'window.location.href'
        });
        logger.info(`当前页面: ${urlResult.result.value}`);

        const actions = new Actions(client);

        if (config.env.autoSwitchEnv || config.env.autoClearToken) {
            await cleanAllEnvCache(client);
        }

        if (config.env.autoSwitchEnv) {
            await actions.switchToTestEnv(config.env.testEnvUrl);
        }

        if (command === 'login') {
            await loginTask.run(client, actions);
        } else {
            logger.info('可以开始执行后续自动化操作了');
        }

    } catch (err) {
        logger.error('执行失败:', err.message);
    } finally {
        if (client) await client.close();
    }
}

main();
