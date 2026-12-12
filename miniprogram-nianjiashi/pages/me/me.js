/**
 * 「我的」Tab:基本资料卡(登录用户名)+ 三个数据格(卡片数/待开胶囊/收到的心)
 * + 列表入口:我的卡片(→mycards)/我的时光胶囊(无参列表选择:1 个直接进,
 * 多个弹 actionSheet,0 个引导去封存)/提醒设置/隐私设置/关于。
 * 数据源:GET /api/cards(total/heartsReceived)+ GET /api/capsules(dueCount)。
 */
const { ensureLogin, getUser } = require('../../utils/request')
const cardsApi = require('../../utils/api-cards')
const { listTplFavs, removeTplFav } = require('../../utils/cards-data')

Page({
  data: {
    nickname: '',
    initial: '家',
    cardCount: 0,
    capsuleDue: 0,
    heartsReceived: 0,
    favTemplates: [],
  },

  onShareAppMessage() {
    return {
      title: '重要的日子，值得一起记在心上',
      path: '/pages/days/days?from=profile_invite',
    }
  },

  onShareTimeline() {
    return {
      title: '念家时 · 记日子、看值班，把惦记做成卡片',
      query: 'from=timeline',
    }
  },

  onShow() {
    const user = getUser()
    const nickname = user && user.nickname ? user.nickname : ''
    this.setData({
      nickname: nickname || '家里人',
      initial: nickname ? nickname.substring(0, 1) : '家',
      favTemplates: listTplFavs(),
    })
    ensureLogin()
      .catch(() => {})
      .then(() => cardsApi.listMyCards())
      .then((res) => {
        const items = (res && res.items) || []
        this.setData({
          cardCount: (res && res.total) || items.length,
          heartsReceived: (res && res.heartsReceived) || 0,
        })
      })
      .catch(() => {})
    cardsApi
      .listMyCapsules()
      .then((res) => {
        this.setData({ capsuleDue: (res && res.dueCount) || 0 })
      })
      .catch(() => {})
  },

  /** 我的卡片 → 卡片墙 */
  goTpl() {
    wx.navigateTo({ url: '/pages/tpl/tpl' })
  },

  goMyCards() {
    wx.navigateTo({ url: '/pages/mycards/mycards' })
  },

  /** 点收藏模板:有制作页直达制作,无制作页(生日福卡)回日子页,未上线开预览 */
  openFavTpl(e) {
    const key = e.currentTarget.dataset.key
    const item = this.data.favTemplates.find((t) => t.key === key)
    if (!item) return
    if (item.live) {
      if (item.makerPage) {
        wx.navigateTo({
          url: '/' + item.makerPage,
          fail: () => {
            wx.navigateTo({ url: '/pages/tpl/tpl?open=' + encodeURIComponent(item.key) })
          },
        })
        return
      }
      wx.switchTab({ url: '/pages/days/days' })
      wx.showToast({ title: '选一个生日日子，随时能做福卡', icon: 'none', duration: 2400 })
      return
    }
    wx.navigateTo({ url: '/pages/tpl/tpl?open=' + encodeURIComponent(item.key) })
  },

  /** 从收藏清单移出单个模板 */
  removeFavTpl(e) {
    const key = e.currentTarget.dataset.key
    if (!key) return
    removeTplFav(key)
    this.setData({ favTemplates: listTplFavs() })
    wx.showToast({ title: '已移出收藏', icon: 'none' })
  },

  /** 我的时光胶囊:0 个引导去封存;有胶囊则弹选择列表(胶囊 + 末尾固定「再埋一个」,微信上限 6 项),
   *  保证手里有未到期胶囊时也始终能新建 */
  goCapsules() {
    cardsApi
      .listMyCapsules()
      .then((res) => {
        const items = (res && res.items) || []
        if (!items.length) {
          wx.showToast({ title: '还没有胶囊，先去埋一个', icon: 'none' })
          setTimeout(() => {
            wx.navigateTo({ url: '/pages/capsule-edit/capsule-edit' })
          }, 600)
          return
        }
        const shown = items.slice(0, 5)
        const labels = shown.map(capsuleLabel).concat(['⏳ 再埋一个'])
        wx.showActionSheet({
          itemList: labels,
          success: (r) => {
            if (r.tapIndex >= shown.length) {
              wx.navigateTo({ url: '/pages/capsule-edit/capsule-edit' })
              return
            }
            const picked = shown[r.tapIndex]
            if (picked) {
              wx.navigateTo({ url: '/pages/capsule-open/capsule-open?capsuleId=' + picked.id })
            }
          },
        })
      })
      .catch(() => {})
  },

  toastReminder() {
    wx.showModal({
      title: '提醒说明',
      content: '日子提醒只发给您，每个日子可单独选择提前 7 天、3 天或当天，每人每天最多 3 条。',
      showCancel: false,
      confirmText: '知道了',
    })
  },

  toastPrivacy() {
    const canOpenContract = typeof wx.openPrivacyContract === 'function'
    wx.showModal({
      title: '隐私说明',
      content:
        '1. 数据与分享：仅保存您主动记录的日子、排班与卡片；私人日子与排班不进入分享链接，不收集手机号、位置或通讯录。\n' +
        '2. 按需权限：仅在您主动点击「保存海报/壁纸」「加手机日历」「上传照片」或「复制」时，才申请写入相册、添加到日历、单张选图或写入剪贴板。',
      showCancel: canOpenContract,
      cancelText: '知道了',
      confirmText: canOpenContract ? '查看完整指引' : '知道了',
      success: (res) => {
        if (!canOpenContract || !res.confirm) return
        wx.openPrivacyContract({
          fail: () => {
            wx.showToast({ title: '请稍后在微信隐私设置中查看', icon: 'none' })
          },
        })
      },
    })
  },

  toastAbout() {
    wx.showModal({
      title: '关于念家时',
      content: '念家时 · 把重要的日子，记在心上。记录家庭日子与排班，也把说不出口的惦记做成一张卡片。',
      showCancel: false,
      confirmText: '知道了',
    })
  },
})

/** actionSheet 单行:封面提示 + 开箱状态(超长截断) */
function capsuleLabel(c) {
  const hint = String(c.coverHint || '时光胶囊').replace(/^"|"$/g, '')
  let state = '已开箱'
  if (c.status !== 'OPENED') {
    state = c.dueNow ? '今天可开' : (c.daysUntilOpen || 0) + ' 天后开'
  }
  const text = hint + ' · ' + state
  return text.length > 16 ? text.slice(0, 15) + '…' : text
}
