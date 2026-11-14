/**
 * 统一网络层:自动携带 token,统一处理业务错误码(契约错误码 40000/40100/40300/40400/40900)
 * 错误 toast 文案已过合规词表(.agents/docs/conventions.md)
 *
 * 三通道(发版前按部署形态检查 API_MODE 这一行):
 * - cloud:wx.cloud.callContainer 走微信云托管(无需配置合法域名,
 *   平台自动注入 X-WX-OPENID,后端据此识别用户身份)
 * - https:wx.request 直连自部署服务器(需 HTTPS+已备案域名,
 *   配进小程序 request 合法域名);登录走 wx.login → code → 后端 code2Session
 * - local:wx.request 直连本地后端(开发者工具需勾选「不校验合法域名」)
 * 云托管环境 ID:控制台「环境信息」页获取
 * 注意:备案通过前若需发体验/正式版,请临时把 API_MODE 改回 'auto'(走云托管通道)
 */
const API_MODE = 'https' // 'auto' | 'local' | 'https' | 'cloud'(auto:develop→local,否则→cloud)
const CLOUD_ENV = 'prod-d5g1qs6gjdabafaf6'
const SERVICE_NAME = 'reganmini'
const SELFDEPLOY_BASE_URL = 'https://nianjiashi.chaofa.fun'
const ENV_VERSION = (() => {
  try {
    const info = wx.getAccountInfoSync()
    return (info && info.miniProgram && info.miniProgram.envVersion) || 'release'
  } catch (e) {
    return 'release'
  }
})()
const CHANNEL = API_MODE !== 'auto' ? API_MODE : (ENV_VERSION === 'develop' ? 'local' : 'cloud')
/** 兼容既有消费方:cloud 通道为真 */
const USE_CLOUD = CHANNEL === 'cloud'
const BASE_URL = CHANNEL === 'https' ? SELFDEPLOY_BASE_URL : 'http://127.0.0.1:8080'
const TOKEN_KEY = 'qjf_token'
const USER_KEY = 'qjf_user'

function getToken() {
  return wx.getStorageSync(TOKEN_KEY) || ''
}

function setToken(token) {
  wx.setStorageSync(TOKEN_KEY, token)
}

/** 当前用户信息(v1.5:「家」页个人卡片/成员列表中定位自己;仅登录成功时写入) */
function getUser() {
  try {
    return wx.getStorageSync(USER_KEY) || null
  } catch (e) {
    return null
  }
}

function setUser(user) {
  try {
    wx.setStorageSync(USER_KEY, user)
  } catch (e) {
    // 存储失败不阻塞登录
  }
}

/**
 * 登录:
 * - 云托管通道:callContainer 自动注入 X-WX-OPENID(不可伪造),body 无需 code;
 * - https 通道:wx.login 取 code → 后端 code2Session(code 5 分钟有效单次使用,不缓存);
 * - local 通道:MVP 用设备稳定标识作为 code(后端 dev-code-enabled 视为 openid)。
 */
function wxLoginCode() {
  return new Promise((resolve, reject) => {
    wx.login({
      success: (res) => (res.code ? resolve(res.code) : reject(new Error('no code'))),
      fail: () => reject(new Error('wx.login failed')),
    })
  })
}
function ensureLogin() {
  if (getToken()) {
    return Promise.resolve(getToken())
  }
  if (CHANNEL === 'https') {
    return wxLoginCode()
      .then((code) => request('/api/auth/login', { method: 'POST', data: { code } }))
      .then((data) => {
        setToken(data.token)
        setUser({
          userId: data.userId,
          nickname: data.nickname || '',
          avatarUrl: data.avatarUrl || '',
        })
        return data.token
      })
  }
  const options = { method: 'POST', data: {} }
  if (CHANNEL === 'local') {
    const OPENID_KEY = 'qjf_openid'
    let openid = wx.getStorageSync(OPENID_KEY)
    if (!openid) {
      openid = 'dev-' + Math.random().toString(36).slice(2, 10)
      wx.setStorageSync(OPENID_KEY, openid)
    }
    options.data = { code: openid }
  }
  return request('/api/auth/login', options)
    .then((data) => {
      setToken(data.token)
      setUser({
        userId: data.userId,
        nickname: data.nickname || '',
        avatarUrl: data.avatarUrl || '',
      })
      return data.token
    })
}

function request(path, options = {}) {
  options = options || {}
  if (USE_CLOUD) {
    return requestViaCloud(path, options)
  }
  return requestViaHttp(path, options)
}

/** 云托管通道 */
function requestViaCloud(path, options) {
  return new Promise((resolve, reject) => {
    const header = { 'content-type': 'application/json' }
    const token = options.token || getToken()
    if (token) {
      header['Authorization'] = 'Bearer ' + token
    }
    wx.cloud.callContainer({
      config: { env: CLOUD_ENV },
      service: SERVICE_NAME,
      path: path,
      method: options.method || 'GET',
      data: options.data,
      header,
      success: (res) => handleResponse(res, path, resolve, reject),
      fail: () => {
        toastError('网络不太好,请您稍后再试')
        reject(new Error('network error'))
      },
    })
  })
}

/** 本地直连通道 */
function requestViaHttp(path, options) {
  return new Promise((resolve, reject) => {
    const header = { 'content-type': 'application/json' }
    const token = options.token || getToken()
    if (token) {
      header['Authorization'] = 'Bearer ' + token
    }
    wx.request({
      url: BASE_URL + path,
      method: options.method || 'GET',
      data: options.data,
      header,
      success: (res) => handleResponse(res, path, resolve, reject),
      fail: () => {
        toastError('网络不太好,请您稍后再试')
        reject(new Error('network error'))
      },
    })
  })
}

/** 两个通道的响应结构一致(wx.request 与 callContainer 均返回 statusCode/data) */
function handleResponse(res, path, resolve, reject) {
  if (res.statusCode >= 200 && res.statusCode < 300) {
    const body = res.data
    // 统一错误结构 {code, message}
    if (body && body.code && body.code !== '0' && parseInt(body.code, 10) >= 40000) {
      toastError(body.message || '服务开小差了,请您稍后再试')
      reject(new Error(body.message))
      return
    }
    resolve(body)
  } else {
    // 排查云托管 404/502 时,响应体通常包含网关或后端的明确错误信息
    console.error('[request] HTTP ' + res.statusCode, {
      path,
      service: USE_CLOUD ? SERVICE_NAME : undefined,
      body: res.data,
    })
    toastError('服务开小差了,请您稍后再试')
    reject(new Error('HTTP ' + res.statusCode))
  }
}

function toastError(message) {
  wx.showToast({ title: message, icon: 'none', duration: 2200 })
}

module.exports = { request, ensureLogin, getToken, setToken, getUser, setUser, BASE_URL, USE_CLOUD }
