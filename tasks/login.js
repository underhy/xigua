const config = require('../config');
const logger = require('../utils/logger');

async function run(client, actions) {
  try {
    logger.info('=== 开始执行登录任务 ===');

    // 1. 切换到学号密码登录标签
    await actions.click('#root > div > div.front-ground-1pVVj > div.login-u8lW3 > div.loginBlock-RI-zd > div > div.tabs-2pdMh.fancy-3VFjf > section:nth-child(2) > span');

    // 2. 等待并输入账号
    await actions.waitFor('#normal_login_account');
    await actions.type('#normal_login_account', config.account.username);

    // 3. 输入密码
    await actions.waitFor('input[placeholder*="密码"]');
    await actions.typePassword(config.account.password);

    // 4. 勾选协议
    await actions.click('#root > div > div.front-ground-1pVVj > div.login-u8lW3 > div.loginBlock-RI-zd > div > div.loginBody-4LkPN.loginAccount-3fFRH > div.formWrap-2R-ix > div.agreements-28HPW.agreements-1Mrov > label > span > input');

    // 5. 点击登录
    await actions.click('#normal_login > div:nth-child(3) > button > span');

    // 6. 等待登录成功
    await actions.waitFor('#root > div > div > div > div.sider-Q0hqJ > div.sideMenu-1vybN > div.menuLevel1-2GaWk.selected-8o5-L > div:nth-child(2)', config.timeout.pageLoad);
    
    logger.success('🎉 登录任务执行完成！');
    await actions.screenshot('登录成功');

  } catch (err) {
    logger.error('登录任务失败:', err.message);
    await actions.screenshot('登录失败');
    throw err;
  }
}

module.exports = { run };