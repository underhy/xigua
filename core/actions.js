const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');
const config = require('../config');

// 确保截图目录存在
const screenshotDir = path.join(__dirname, '../screenshots');
if (!fs.existsSync(screenshotDir)) {
    fs.mkdirSync(screenshotDir, { recursive: true });
}

class Actions {
    constructor(client) {
        this.client = client;
        this.Runtime = client.Runtime;
        this.Page = client.Page;
        this.Network = client.Network;
    }

    // 点击
    async click(selector) {
        logger.info(`👉 点击: ${selector}`);
        await this.Runtime.evaluate({
            expression: `document.querySelector('${selector}').click()`
        });
    }

    // 输入文本
    async type(selector, text) {
        logger.info(`⌨️ 输入: ${selector} = ${text}`);
        const res = await this.Runtime.evaluate({
            expression: `(() => {
        const selector = ${JSON.stringify(selector)};
        const text = ${JSON.stringify(String(text))};

        const collectCandidates = () => {
          const direct = Array.from(document.querySelectorAll(selector));
          const expanded = [];
          for (const node of direct) {
            if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) {
              expanded.push(node);
              continue;
            }
            if (node && node.querySelectorAll) {
              expanded.push(...Array.from(node.querySelectorAll('input,textarea')));
            }
          }
          return expanded.length ? expanded : direct;
        };

        const isUsable = (el) => {
          if (!el) return false;
          if (el.disabled) return false;
          const style = window.getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') return false;
          if (el.offsetParent === null && style.position !== 'fixed') return false;
          return true;
        };

        const candidates = collectCandidates().filter(isUsable);
        const el = candidates[0];
        if (!el) return { ok: false, error: '找不到可输入元素' };

        el.scrollIntoView({ block: 'center', inline: 'center' });
        el.focus();

        const proto = el instanceof HTMLTextAreaElement ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) setter.call(el, '');
        else el.value = '';

        if (setter) setter.call(el, text);
        else el.value = text;

        if (typeof InputEvent !== 'undefined') {
          el.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
        } else {
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
        el.dispatchEvent(new Event('change', { bubbles: true }));

        el.blur();
        return { ok: true, value: el.value };
      })()`,
            returnByValue: true,
            awaitPromise: true
        });
        const value = res?.result?.value;
        if (!value?.ok) throw new Error(value?.error || '输入失败');
        await this.sleep(300);
    }

    // 专门处理密码框（兼容双层密码框）
    async typePassword(text) {
        logger.info(`🔐 输入密码`);
        const res = await this.Runtime.evaluate({
            expression: `(() => {
        const text = ${JSON.stringify(String(text))};
        const isUsable = (el) => {
          if (!el) return false;
          if (el.disabled) return false;
          const style = window.getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') return false;
          if (el.offsetParent === null && style.position !== 'fixed') return false;
          return true;
        };

        const inputs = Array.from(document.querySelectorAll('input')).filter(isUsable);
        const candidates = inputs.filter(el => el.type === 'password' || (el.placeholder && el.placeholder.includes('密码')));
        const el = candidates[0] || inputs[0];
        if (!el) return { ok: false, error: '找不到密码输入框' };

        el.scrollIntoView({ block: 'center', inline: 'center' });
        el.focus();

        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
        if (setter) setter.call(el, text);
        else el.value = text;

        if (typeof InputEvent !== 'undefined') {
          el.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
        } else {
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
        el.dispatchEvent(new Event('change', { bubbles: true }));
        el.blur();
        return { ok: true };
      })()`,
            returnByValue: true,
            awaitPromise: true
        });
        const value = res?.result?.value;
        if (!value?.ok) throw new Error(value?.error || '输入密码失败');
        await this.sleep(300);
    }

    // 等待元素
    async waitFor(selector, timeout = config.timeout.elementWait) {
        logger.info(`⏳ 等待元素: ${selector}`);
        const start = Date.now();
        while (Date.now() - start < timeout) {
            const res = await this.Runtime.evaluate({
                expression: `!!document.querySelector('${selector}')`
            });
            if (res.result.value) return true;
            await this.sleep(200);
        }
        throw new Error(`超时未找到元素: ${selector}`);
    }

    // 截图
    async screenshot(name) {
        const filename = `${Date.now()}_${name}.png`;
        const filepath = path.join(screenshotDir, filename);

        const img = await this.Page.captureScreenshot({ format: 'png' });
        fs.writeFileSync(filepath, Buffer.from(img.data, 'base64'));
        logger.info(`📸 截图已保存: ${filename}`);
        return filepath;
    }

    // 睡眠
    sleep(ms) {
        return new Promise(r => setTimeout(r, ms));
    }

    async switchToTestEnv(testEnvUrl) {
        logger.info(`🔄 开始切换测试环境（支持自动重试）...`);

        let retryCount = 0;
        while (retryCount < 3) {
            try {
                await this.Runtime.evaluate({
                    expression: `
          new Promise(resolve => {
            if (document.readyState === 'complete') resolve();
            else window.addEventListener('load', resolve, { once: true });
          });
        `,
                    awaitPromise: true
                });

                if (this.Network?.clearBrowserCookies) {
                    await this.Network.clearBrowserCookies();
                }

                await this.Runtime.evaluate({
                    expression: `window.location.replace('${testEnvUrl}');`
                });

                const deadline = Date.now() + 45000;
                let stableStart = null;
                while (Date.now() < deadline) {
                    const res = await this.Runtime.evaluate({
                        expression: `(() => {
              const href = window.location.href;
              const ready = document.readyState;
              const hasLogin =
                !!document.querySelector('input[placeholder="请输入你的学号"]') ||
                !!document.querySelector('input[placeholder="请输入手机号"]') ||
                !!document.querySelector('button[type="submit"]');
              return { href, ready, hasLogin };
            })()`,
                        returnByValue: true
                    });

                    const value = res?.result?.value;
                    const ok =
                        typeof value?.href === 'string' &&
                        value.href.startsWith(testEnvUrl) &&
                        value.ready === 'complete' &&
                        value.hasLogin;

                    if (ok) {
                        if (stableStart == null) stableStart = Date.now();
                        if (Date.now() - stableStart >= 1500) {
                            logger.success('✅ 测试环境切换成功！');
                            // await this.screenshot('环境切换成功');
                            return;
                        }
                    } else {
                        stableStart = null;
                    }

                    await this.sleep(500);
                }

                // 4. 未成功则重试
                retryCount++;
                logger.warn(`⚠️ 第${retryCount}次切换失败，准备重试...`);
                await this.sleep(2000);

            } catch (e) {
                retryCount++;
                logger.warn(`⚠️ 第${retryCount}次切换报错：${e.message}，准备重试...`);
                await this.sleep(2000);
            }
        }

        // 3次重试都失败，才抛出错误
        throw new Error(`3次切换测试环境都失败，请检查地址：${testEnvUrl}`);
    }

    // ================== 新增：Token清理 ==================
    async clearLocalToken() {
        logger.info(`🧹 开始彻底清理登录Token...`);

        await this.Runtime.evaluate({
            expression: `
      // 1. 清理localStorage（所有和登录相关的key）
      const loginKeys = ['token', 'accessToken', 'refreshToken', 'userInfo', 'loginStatus', 'uid'];
      loginKeys.forEach(key => {
        if (localStorage.getItem(key)) {
          localStorage.removeItem(key);
          console.log('清理localStorage：', key);
        }
      });

      // 2. 清理sessionStorage
      loginKeys.forEach(key => {
        if (sessionStorage.getItem(key)) {
          sessionStorage.removeItem(key);
          console.log('清理sessionStorage：', key);
        }
      });

      // 3. 清理Cookie（Electron中Cookie也会存登录态）
      document.cookie.split(';').forEach(cookie => {
        const name = cookie.split('=')[0].trim();
        if (name.includes('token') || name.includes('login') || name.includes('token-study-qa')) {
          document.cookie = name + '=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
          console.log('清理Cookie：', name);
        }
      });

      // 4. 强制刷新页面，让清理生效（可视化能看到登录态消失）
      window.location.reload();
    `
        });

        // 等待刷新完成
        await this.sleep(2000);
        logger.success('✅ Token清理完成（可视化窗口已刷新）！');
        await this.screenshot('Token清理完成');
    }
}

module.exports = Actions;
