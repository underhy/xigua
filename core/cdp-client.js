const CDP = require('chrome-remote-interface');
const config = require('../config');
const logger = require('../utils/logger');

class CDPClient {
  constructor() {
    this.client = null;
    this.Page = null;
    this.Runtime = null;
  }

  async connect() {
    try {
      logger.info('正在连接 CDP...');
      this.client = await CDP({
        port: config.cdp.port,
        path: config.cdp.pagePath
      });

      // 启用核心模块
      const { Page, Runtime } = this.client;
      await Promise.all([Page.enable(), Runtime.enable()]);
      
      this.Page = Page;
      this.Runtime = Runtime;
      logger.success('✅ CDP 连接成功！');
      return this;
    } catch (err) {
      logger.error('CDP 连接失败:', err.message);
      throw err;
    }
  }

  async close() {
    if (this.client) {
      await this.client.close();
      logger.info('CDP 连接已关闭');
    }
  }
}

module.exports = CDPClient;