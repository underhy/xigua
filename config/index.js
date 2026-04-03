module.exports = {
  // CDP 配置
  cdp: {
    port: 9222,
    // 替换成你的页面 WS 路径
    pagePath: '127.0.0.1:9222/devtools/page/8D6D349FBDD38DD009893302464BC15D'
  },
  // 账号配置
  account: {
    username: '276000092',
    password: '123456'
  },
  // 超时配置
  timeout: {
    elementWait: 15000,
    pageLoad: 30000
  },
  app: {
    macPath: '/Applications/西瓜创客.app/Contents/MacOS/西瓜创客',
    winPath: '',
    winProcessName: ''
  },
  env: {
    // 👇 这里改成你自己的测试环境域名！！！
    testEnvUrl: 'https://stable.fe-study-login.nt.qa.xiguacity.cn/login',
    autoSwitchEnv: true, // 自动开启环境切换
    autoClearToken: true
  }
};
