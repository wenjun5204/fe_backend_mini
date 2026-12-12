const { ensureLogin } = require('../../utils/request')
const { getDay, deleteDay, updateDayReminder } = require('../../utils/api-days')
const { getDutyCalendar } = require('../../utils/api-duty')
const { viewOf, WISHES, KIND_LABEL } = require('../../utils/days-data')
const { describeDayShift, setDutyJumpTarget } = require('../../utils/duty-days-link')
const phoneCal = require('../../utils/phone-calendar')

Page({
  data: {
    id: null,
    r: null,
    wishes: [],
    reminderOptions: [
      { value: 7, label: '提前 7 天' },
      { value: 3, label: '提前 3 天' },
      { value: 0, label: '当天提醒' },
    ],
    reminderOn: { 7: false, 3: false, 0: false },
    remText: '未设提醒',
    dutyShift: '',
    dutyInfo: null,
  },

  onLoad(options) {
    this.setData({ id: Number(options.id) })
    this.load()
  },

  /** 邀请家人使用产品；私人日子 ID 不进入分享路径，接收者不会落到无权详情页。 */
  onShareAppMessage() {
    return {
      title: '重要的日子，值得一起记在心上',
      path: '/pages/days/days?from=day_invite',
    }
  },

  onShareTimeline() {
    return {
      title: '念家时 · 把家人的生日和纪念日，都记在心上',
      query: 'from=timeline',
    }
  },

  load() {
    ensureLogin()
      .catch(() => {})
      .then(() => getDay(this.data.id))
      .then((record) => {
        const v = viewOf(record)
        const on = { 7: false, 3: false, 0: false }
        const rems = record.reminders || []
        rems.forEach((x) => {
          on[x] = true
        })
        this.setData({
          r: v,
          wishes: WISHES[record.kind] || WISHES.BIRTHDAY,
          reminderOn: on,
          remText: rems.length ? '提醒 ' + rems.length + ' 个' : '未设提醒',
          dutyShift: '',
          dutyInfo: !v.isTogether && v.nextDate ? describeDayShift('') : null,
        })
        if (!v.isTogether && v.nextDate) {
          this.loadDutyForDate(v.nextDate)
        }
      })
      .catch(() => {
        // 40400(不存在/不可见)错误提示由网络层统一 toast;返回上一页
        setTimeout(() => this.backHome(), 1200)
      })
  },

  /* 祝福语点选复制 */
  copyWish(e) {
    const text = e.currentTarget.dataset.text
    wx.setClipboardData({
      data: text,
      success: () => {
        wx.showToast({ title: '已复制，到时候粘贴发送', icon: 'none' })
      },
    })
  },

  /* 做卡片:按 kind 分流——BIRTHDAY→生日福卡、ANNIVERSARY→结婚纪念日卡、TOGETHER→相伴天数卡 */
  makeCard() {
    const r = this.data.r
    if (!r) return
    if (r.isBirthday) {
      wx.navigateTo({ url: '/pages/birthday-card-edit/birthday-card-edit?dayId=' + r.id })
      return
    }
    if (r.isAnniversary) {
      wx.navigateTo({ url: '/pages/wedding-card-edit/wedding-card-edit?dayId=' + r.id })
      return
    }
    if (r.isTogether) {
      wx.navigateTo({ url: '/pages/days-card-edit/days-card-edit' })
      return
    }
    wx.navigateTo({ url: '/pages/tpl/tpl' })
  },

  /** 查该日子当天的排班情况(失败静默降级为未排班引导) */
  loadDutyForDate(dateStr) {
    getDutyCalendar(dateStr.substring(0, 7))
      .then((cal) => {
        const shifts = (cal && cal.shifts) || []
        const hit = shifts.find((x) => x.date === dateStr)
        const sh = hit ? hit.shift : ''
        this.setData({
          dutyShift: sh,
          dutyInfo: describeDayShift(sh),
        })
      })
      .catch(() => {})
  },

  /** 去值班日历查看或调整当天班次 */
  goDutyCalendar() {
    const r = this.data.r
    if (!r || !r.nextDate) return
    setDutyJumpTarget(r.nextDate.substring(0, 7), r.nextDate)
    wx.switchTab({ url: '/pages/duty/duty' })
  },

  /** 一键添加到手机系统日历(附带当天排班备注) */
  addToPhoneCalendar() {
    const r = this.data.r
    if (!r || r.isTogether || !r.nextDate) {
      wx.showToast({ title: '这个日子不需要写入具体日历日期', icon: 'none' })
      return
    }
    const ev = phoneCal.buildDayEvent(r, this.data.dutyShift)
    if (!ev) return
    phoneCal.ensureCalendarAuth().then((auth) => {
      if (!auth.ok) {
        if (auth.reason === 'unsupported') {
          wx.showToast({ title: '当前微信版本暂不支持系统日历', icon: 'none' })
        }
        return
      }
      phoneCal.addSingleEvent(ev).then((res) => {
        if (res.ok) {
          wx.showToast({ title: '已添加到手机日历 ✓', icon: 'none' })
        } else if (res.unsupported) {
          wx.showToast({ title: '当前环境不支持写入系统日历', icon: 'none' })
        } else if (!res.cancelled) {
          wx.showToast({ title: '未能写入系统日历，请检查日历权限', icon: 'none' })
        }
      })
    })
  },

  /* 编辑 */
  editDay() {
    wx.navigateTo({ url: '/pages/day-edit/day-edit?id=' + this.data.id })
  },

  /* 提醒开关(PUT /api/days/{id}/reminder,幂等覆盖,空数组=关闭) */
  toggleReminder(e) {
    const value = Number(e.currentTarget.dataset.value)
    const on = {}
    Object.keys(this.data.reminderOn).forEach((k) => {
      on[k] = this.data.reminderOn[k]
    })
    if (on[value]) {
      on[value] = false
      this.pushReminder(on)
      return
    }
    const noneOn = !on[7] && !on[3] && !on[0]
    if (noneOn) {
      // 从全关到开启:先说明内容与频率(合规:订阅前说明)
      wx.showModal({
        title: '开启日子提醒',
        content: '到了您选的时间，我们发一条消息提醒您。每人每天最多 3 条，家人看不到，也不会打扰您。',
        confirmText: '同意并开启',
        cancelText: '暂不开启',
        success: (res) => {
          if (res.confirm) {
            on[value] = true
            this.pushReminder(on)
            this.trySubscribe()
          } else {
            wx.showToast({ title: '提醒保持关闭', icon: 'none' })
          }
        },
      })
    } else {
      on[value] = true
      this.pushReminder(on)
    }
  },

  pushReminder(on) {
    const reminders = []
    Object.keys(on).forEach((k) => {
      if (on[k]) reminders.push(Number(k))
    })
    const prev = this.data.reminderOn
    this.syncFromMap(on)
    updateDayReminder(this.data.id, reminders)
      .then((res) => {
        const echo = (res && res.reminders) || []
        const echoOn = { 7: false, 3: false, 0: false }
        echo.forEach((x) => {
          echoOn[x] = true
        })
        this.syncFromMap(echoOn)
        wx.showToast({ title: reminders.length ? '提醒已更新' : '提醒已关闭', icon: 'none' })
      })
      .catch(() => {
        // 失败回滚到服务端回显前的状态
        this.syncFromMap(prev)
      })
  },

  syncFromMap(on) {
    const count = Object.keys(on).filter((k) => on[k]).length
    this.setData({
      reminderOn: on,
      remText: count ? '提醒 ' + count + ' 个' : '未设提醒',
    })
  },

  /** 订阅消息授权(模板 ID 占位;拒绝/失败均静默降级) */
  trySubscribe() {
    try {
      wx.requestSubscribeMessage({
        tmplIds: ['PLACEHOLDER_DAYS_TEMPLATE_ID'],
        success: () => {},
        fail: () => {},
      })
    } catch (e) {
      // 静默降级
    }
  },

  /* 删除(二次确认,提示提醒也会停止) */
  removeDay() {
    const r = this.data.r
    if (!r) return
    wx.showModal({
      title: '删除这个日子',
      content: '确定删除「' + (r.isTogether ? KIND_LABEL.TOGETHER : r.name) + '」吗？提醒也会一并停止。',
      confirmText: '删除',
      confirmColor: '#c0564a',
      cancelText: '再想想',
      success: (res) => {
        if (!res.confirm) return
        deleteDay(this.data.id)
          .then(() => {
            wx.showToast({ title: '已删除', icon: 'none' })
            setTimeout(() => this.backHome(), 600)
          })
          .catch(() => {})
      },
    })
  },

  backHome() {
    const pages = getCurrentPages()
    if (pages.length > 1) {
      wx.navigateBack()
    } else {
      wx.switchTab({ url: '/pages/days/days' })
    }
  },
})
