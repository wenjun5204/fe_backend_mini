const { ensureLogin, getUser } = require('../../utils/request')
const { listDays } = require('../../utils/api-days')
const { getDutyCalendar } = require('../../utils/api-duty')
const { viewOf } = require('../../utils/days-data')
const { describeDayShift, setDutyJumpTarget } = require('../../utils/duty-days-link')
const { getMyFamily } = require('../../utils/api-family')

function greetingOf() {
  const h = new Date().getHours()
  if (h >= 5 && h < 11) return '早上好'
  if (h >= 11 && h < 13) return '中午好'
  if (h >= 13 && h < 18) return '下午好'
  return '晚上好'
}

Page({
  data: {
    greeting: '',
    nickname: '您',
    todayText: '',
    hero: null,
    rows: [],
    totalCount: 0,
    isEmpty: true,
    loading: true,
    // 家人们入口(家人页降级二级页):成员首字头像排+摘要
    familyJoined: false,
    familyAvatars: [],
    familySummary: '',
    familyName: '',
    memberCount: 0,
    inviteCode: '',
  },

  onShow() {
    // 每次进入重拉:记下第一个日子返回后空状态即时消失(设计 §2.3)
    this.load()
    this.loadFamilyEntry()
  },

  /** 已建家时直达进家确认；未建家时只邀请使用产品，不携带任何私人日子 ID。 */
  onShareAppMessage() {
    const d = this.data
    if (d.familyJoined && d.inviteCode && d.memberCount < 8) {
      return {
        title: '「' + (d.familyName || '我的家') + '」喊你进家，一起记重要的日子',
        path: '/pages/family/family?inviteCode=' + d.inviteCode,
      }
    }
    return {
      title: '重要的日子，值得一起记在心上',
      path: '/pages/days/days?from=family_invite',
    }
  },

  /** 分享到朋友圈:公域口吻,不携带私人家庭邀请码或日子数据 */
  onShareTimeline() {
    return {
      title: '念家时 · 把家人的生日和纪念日，都记在心上',
      query: 'from=timeline',
    }
  },

  /** 家人们横幅:成员首字头像(最多 5 个)+人数摘要;未加入显示邀请引导 */
  loadFamilyEntry() {
    getMyFamily()
      .then((f) => {
        if (!f || f.notJoined) {
          this.setData({
            familyJoined: false,
            familyAvatars: [],
            familySummary: '',
            familyName: '',
            memberCount: 0,
            inviteCode: '',
          })
          return
        }
        const members = f.members || []
        this.setData({
          familyJoined: true,
          familyAvatars: members.slice(0, 5).map((m) => (m.nickname || '家').substring(0, 1)),
          familySummary: members.length + ' 位家人 · 互相看得见重要的日子',
          familyName: f.familyName || '我的家',
          memberCount: members.length,
          inviteCode: f.inviteCode || '',
        })
      })
      .catch(() => {}) // 家人接口失败不阻塞首页
  },

  goFamily() {
    wx.navigateTo({ url: '/pages/family/family' })
  },

  onPullDownRefresh() {
    this.load()
  },

  load() {
    const user = getUser()
    const now = new Date()
    const week = ['日', '一', '二', '三', '四', '五', '六'][now.getDay()]
    this.setData({
      greeting: greetingOf(),
      nickname: user && user.nickname ? user.nickname : '您',
      todayText: now.getMonth() + 1 + '月' + now.getDate() + '日 · 周' + week,
    })
    ensureLogin()
      .catch(() => {})
      .then(() => listDays())
      .then((res) => {
        const items = (res && res.items) || []
        const views = items.map(viewOf)
        const hero = views.find((v) => !v.isTogether) || null
        const rows = hero ? views.filter((v) => v.id !== hero.id) : views
        this.setData({
          rows,
          hero,
          totalCount: items.length,
          isEmpty: items.length === 0,
          loading: false,
        })
        wx.stopPullDownRefresh()
        this.attachDutyInfo(hero, rows)
      })
      .catch(() => {
        wx.stopPullDownRefresh()
        this.setData({ loading: false })
      })
  },

  goAdd() {
    wx.navigateTo({ url: '/pages/day-edit/day-edit' })
  },

  goTpl() {
    wx.navigateTo({ url: '/pages/tpl/tpl' })
  },

  goAllDays() {
    wx.navigateTo({ url: '/pages/days-list/days-list' })
  },

  /** 为首页重要日子叠加对应日期的排班状态(按月去重并发拉取,失败静默降级) */
  attachDutyInfo(hero, rows) {
    const all = (hero ? [hero] : []).concat(rows || [])
    const months = []
    all.forEach((v) => {
      if (!v || v.isTogether || !v.nextDate) return
      const m = v.nextDate.substring(0, 7)
      if (months.indexOf(m) < 0 && months.length < 6) months.push(m)
    })
    if (!months.length) return
    Promise.all(
      months.map((m) =>
        getDutyCalendar(m).catch(() => null)
      )
    ).then((cals) => {
      const shiftMap = {}
      cals.forEach((cal) => {
        if (!cal || !Array.isArray(cal.shifts)) return
        cal.shifts.forEach((item) => {
          shiftMap[item.date] = item.shift
        })
      })
      const decorate = (v) => {
        if (!v || v.isTogether || !v.nextDate) return v
        const sh = shiftMap[v.nextDate] || ''
        const info = describeDayShift(sh)
        return Object.assign({}, v, {
          dutyShift: sh,
          dutyStatus: info.status,
          dutyBadge: info.shortBadge,
          dutyTagClass: info.tagClass,
          dutyHeroText: info.heroText,
        })
      }
      this.setData({
        hero: hero ? decorate(hero) : null,
        rows: (rows || []).map(decorate),
      })
    })
  },

  /** 点击主卡排班提示 → 跳到值班 Tab 对应月份 */
  goDutyForDay(e) {
    const date = e.currentTarget.dataset.date
    if (!date) return
    setDutyJumpTarget(date.substring(0, 7), date)
    wx.switchTab({ url: '/pages/duty/duty' })
  },

  openDetail(e) {
    wx.navigateTo({ url: '/pages/day-detail/day-detail?id=' + e.currentTarget.dataset.id })
  },
})
