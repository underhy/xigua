const CDP = require('chrome-remote-interface');
const fs = require('fs');

const PAGE_PATH = '/devtools/34379D3B624E303FAEA8B9B2534CE3BC';

async function run() {
  const client = await CDP({ port: 9222, path: PAGE_PATH });
  
  const { Page, Runtime } = client;
  await Promise.all([Page.enable(), Runtime.enable()]);
  console.log('✅ 连接成功');

  // 点击函数（增加异常捕获，避免定位失败直接崩溃）
  async function click(selector) {
    try {
      await Runtime.evaluate({ expression: `document.querySelector('${selector}').click()` });
      console.log(`👉 成功点击元素：${selector}`);
    } catch (err) {
      console.error(`❌ 点击失败，元素未找到：${selector}`);
      throw err; // 抛出错误，中断流程便于排查
    }
  }

  // 输入账号（正常）
  async function type(selector, text) {
    await Runtime.evaluate({
      expression: `
        const el = document.querySelector('${selector}');
        el.focus();
        el.value = '${text}';
        el.dispatchEvent(new Event('input',{bubbles:true}));
        el.blur();
      `
    });
    console.log(`⌨️ 成功输入：${selector} = ${text}`);
  }

  // 专门解决密码框不显示的问题
  async function typePassword(text) {
    console.log('🔐 强制输入密码');
    await Runtime.evaluate({
      expression: `
        const allInputs = document.querySelectorAll('input');
        for(let el of allInputs) {
          if(el.placeholder.includes('密码') || el.type=='password') {
            el.focus();
            el.value = '${text}';
            el.dispatchEvent(new Event('input',{bubbles:true}));
            el.dispatchEvent(new Event('change',{bubbles:true}));
          }
        }
      `
    });
  }

  // 🔧 修复后的waitFor函数（增加日志、超时提示、元素存在性校验）
  async function waitFor(selector, timeout = 10000) {
    const start = Date.now();
    let count = 0;
    while (Date.now() - start < timeout) {
      try {
        // 不仅判断元素存在，还判断元素可见（避免隐藏元素导致误判）
        const res = await Runtime.evaluate({ 
          expression: `
            const el = document.querySelector('${selector}');
            el && !el.hidden && el.offsetParent !== null
          ` 
        });
        if (res.result.value) {
          console.log(`✅ 找到目标元素：${selector}`);
          return; // 找到元素，退出等待
        }
      } catch (err) {
        // 捕获元素未找到的异常，不中断循环
      }
      count++;
      if (count % 5 === 0) { // 每5次打印一次等待日志，避免刷屏
        console.log(`⏳ 等待元素出现（已等待${((Date.now() - start)/1000).toFixed(1)}s）：${selector}`);
      }
      await new Promise(r=>setTimeout(r, 200));
    }
    // 超时未找到，抛出明确错误
    throw new Error(`❌ 超时${timeout/1000}s，未找到元素：${selector}`);
  }

  // ==========================
  // 登录流程（增加截图排查）
  // ==========================
  try {
    // 第一步：等待并点击目标元素（修复选择器问题）
    const targetSelector = '#root > div > div > div > div.sider-Q0hqJ > div.sideMenu-1vybN > div:nth-child(2) > div:nth-child(2)';
    await waitFor(targetSelector);
    await click(targetSelector);

    // （可选）截图验证，确认点击后页面状态
    const img = await Page.captureScreenshot({ format: 'png' });
    fs.writeFileSync('after_click.png', Buffer.from(img.data, 'base64'));
    console.log('📸 点击后截图已保存：after_click.png');

    // 后续登录流程（按需解开注释）
    // await waitFor('input[placeholder="请输入你的学号"]');
    // await type('input[placeholder="请输入你的学号"]', '276000092');

    // await waitFor('input[placeholder*="密码"]');
    // await typePassword('123456');

    console.log('🎉 流程执行完成！');
  } catch (e) {
    console.error('❌ 流程执行错误：', e.message);
    // 错误时截图，便于排查页面状态
    const img = await Page.captureScreenshot({ format: 'png' });
    fs.writeFileSync('error_screenshot.png', Buffer.from(img.data, 'base64'));
    console.log('📸 错误截图已保存：error_screenshot.png');
  } finally {
    // 可选：关闭连接（调试阶段可注释，方便后续操作）
    // await client.close();
  }
}

run();