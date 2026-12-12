/**
 * 值班 Tab(设计 v2.3 §2.2 + 排班×纪念日双向打通 + 月度壁纸 + 系统日历导出)
 * 今日状态卡 + 月历(含重要日子角标) + 本月家里的日子联动条 + 本月统计条
 * + 主按钮批量排班 + 轻量双工具(存成手机壁纸 / 导入手机日历)
 */
const { ensureLogin } = require('../../utils/request')
const dutyApi = require('../../utils/api-duty')
const { listDays } = require('../../utils/api-days')
const {
  SHIFT_META,
  isWorkShift,
  daysInMonth,
  describeDayShift,
  consumeDutyJumpTarget,
} = require('../../utils/duty-days-link')
const phoneCal = require('../../utils/phone-calendar')

/** 5 预设规则(单行选项):name 主文案 + seq 循环序列可视化预览(色块点)。 */
const RULES = [
  { type: 'daily', name: '每天早班', seq: ['early'], desc: '天天都是早班' },
  { type: 'on1off1', name: '做一休一', seq: ['early', 'rest'], desc: '上一天休一天' },
  { type: 'on2off2', name: '做二休二', seq: ['early', 'early', 'rest', 'rest'], desc: '上两天休两天' },
  { type: 'emnr', name: '早中夜休轮着来', seq: ['early', 'mid', 'night', 'rest'], desc: '四班三运转' },
  { type: 'weekday', name: '每周五值班', seq: [], desc: '每周固定一天早班' },
]

/** 提醒时机选项(默认 advance_1d) */
const TIMINGS = [
  { value: 'advance_1d', name: '提前 1 天', desc: '中午 12:00 提醒您' },
  { value: 'same_day_08', name: '当天 8 点', desc: '上班早上提醒您' },
  { value: 'advance_2h', name: '提前 2 小时', desc: '临上班前提醒您' },
]

/** 排班时长快捷 chip */
const SPAN_CHIPS = [
  { days: 7, label: '排一周' },
  { days: 14, label: '排两周' },
  { days: 30, label: '排一个月' },
  { days: 90, label: '排三个月' },
]

/** 系统日历导出提醒选项 */
const CAL_ALARMS = [
  { value: 7200, label: '提前 2 小时' },
  { value: 3600, label: '提前 1 小时' },
  { value: -1, label: '不设闹钟' },
]

const WEEK_HEADS = ['一', '二', '三', '四', '五', '六', '日']

/** Date → '2026-11-05' */
function fmtDate(d) {
  const y = d.getFullYear()
  const m = d.getMonth() + 1
  const day = d.getDate()
  return y + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day)
}

/** Date → '2026-11' */
function fmtMonth(d) {
  const y = d.getFullYear()
  const m = d.getMonth() + 1
  return y + '-' + (m < 10 ? '0' + m : m)
}

/** '2026-11' → 标题「2026年11月」 */
function monthTitle(month) {
  const parts = month.split('-')
  return parts[0] + '年' + Number(parts[1]) + '月'
}

/**
 * 月历矩阵(周一首日):每格叠加当月重要日子角标(hasDay / dayConflict)与跨 Tab 跳转聚焦态(isFocus)
 */
function buildGrid(month, shiftMap, dayByDate, focusDate) {
  const parts = month.split('-').map(Number)
  const first = new Date(parts[0], parts[1] - 1, 1)
  const offset = (first.getDay() + 6) % 7
  const gridStart = new Date(first)
  gridStart.setDate(first.getDate() - offset)
  const today = fmtDate(new Date())
  const daysMap = dayByDate || {}
  const cells = []
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart)
    d.setDate(gridStart.getDate() + i)
    const date = fmtDate(d)
    const inMonth = fmtMonth(d) === month
    const shift = inMonth ? shiftMap[date] : ''
    const meta = shift ? SHIFT_META[shift] : null
    const dayHits = inMonth && daysMap[date] ? daysMap[date] : []
    const hasDay = dayHits.length > 0
    cells.push({
      date,
      inMonth,
      day: d.getDate(),
      shift: shift || '',
      tagLabel: meta ? meta.label : '',
      tagClass: meta ? meta.tagClass : '',
      isToday: date === today,
      hasDay,
      dayConflict: hasDay && isWorkShift(shift),
      isFocus: !!(focusDate && date === focusDate && inMonth),
    })
  }
  return cells.length === 42 && !cells[35].inMonth ? cells.slice(0, 35) : cells
}

/** 前一月/后一月的 month key */
function shiftMonth(month, delta) {
  const parts = month.split('-').map(Number)
  const d = new Date(parts[0], parts[1] - 1 + delta, 1)
  return fmtMonth(d)
}

/** 批量排班默认区间 */
function defaultBatchBounds(month) {
  const now = new Date()
  const today = fmtDate(now)
  const current = fmtMonth(now)
  const next = shiftMonth(current, 1)
  let target = month && month >= current ? month : next
  if (target === current) {
    const monthEnd = fmtDate(new Date(now.getFullYear(), now.getMonth() + 1, 0))
    if (dateSpanDays(today, monthEnd) < 7) target = next
  }
  const parts = target.split('-').map(Number)
  const end = fmtDate(new Date(parts[0], parts[1], 0))
  const start = target === current ? today : target + '-01'
  return { start, end }
}

Page({
  data: {
    loading: true,
    // —— 今日状态卡 ——
    todayText: '',
    todaySub: '',
    nextDutyText: '',
    remindOn: false,
    sharePreparing: true,
    // —— 月历 ——
    month: '',
    monthTitle: '',
    today: fmtDate(new Date()),
    weekHeads: WEEK_HEADS,
    cells: [],
    stats: { early: 0, mid: 0, night: 0, rest: 0 },
    hasAnyShift: false,
    monthHours: 0,
    monthLoading: false,
    // —— 本月重要日子联动 ——
    monthDays: [],
    conflictCount: 0,
    // —— 单日编辑弹层 ——
    daySheet: null,
    // —— 批量排班弹层 ——
    batchSheet: null,
    // —— 提醒弹层 ——
    remindSheet: null,
    // —— 导入手机系统日历弹层 ——
    calSheet: null,
    calAlarms: CAL_ALARMS,
    rules: RULES,
    timings: TIMINGS,
    spanChips: SPAN_CHIPS,
    shiftLabel: { early: '早', mid: '中', night: '夜', rest: '休' },
  },

  /** 月历缓存:{monthKey: {map:{date:shift}, stats}} */
  monthCache: {},
  /** 全量重要日子原始列表(静默同步,用于月历角标与冲突联动) */
  allDays: [],
  /** 跨 Tab 跳转聚焦日期 */
  focusDate: '',

  onLoad() {
    const jump = consumeDutyJumpTarget()
    if (jump && jump.month) {
      this._initialMonth = jump.month
      this.focusDate = jump.date || ''
    }
    ensureLogin()
      .catch(() => null)
      .then(() => {
        this.prepareShare()
        return this.refreshAll()
      })
  },

  onShow() {
    const jump = consumeDutyJumpTarget()
    if (jump && jump.month) {
      this.focusDate = jump.date || ''
      if (!this.data.loading) {
        this.gotoMonth(jump.month)
      } else {
        this._initialMonth = jump.month
      }
    }
    if (!this.data.loading) {
      this.loadToday()
      this.loadDays()
      if (!this.sharePath) this.prepareShare()
    }
  },

  /** 进页预取只读 scene */
  prepareShare() {
    if (this.sharePath || this._sharePromise) return this._sharePromise || Promise.resolve()
    this.setData({ sharePreparing: true })
    this._sharePromise = dutyApi
      .getDutyShareScene()
      .then((r) => {
        this.sharePath = r && r.pagePath ? r.pagePath : ''
      })
      .catch(() => {
        this.sharePath = ''
      })
      .then(() => {
        this._sharePromise = null
        this.setData({ sharePreparing: false })
      })
    return this._sharePromise
  },

  /** 转发给微信好友 */
  onShareAppMessage() {
    const month = this.data.month || fmtMonth(new Date())
    const m = Number(month.split('-')[1])
    let path = '/pages/duty/duty'
    if (this.sharePath) {
      path = this.sharePath + (this.sharePath.indexOf('?') >= 0 ? '&' : '?') + 'month=' + month
    }
    return {
      title: '我' + m + '月的值班表',
      path,
    }
  },

  /** 分享到朋友圈:公域工具介绍,不外泄个人排班 scene */
  onShareTimeline() {
    return {
      title: '念家时 · 倒班人的值班日历，排班和休息一目了然',
      query: 'from=timeline',
    }
  },

  /** 首屏:状态卡 + 重要日子 + 目标月/前月/后月并发 */
  refreshAll() {
    const now = new Date()
    const month = this._initialMonth || fmtMonth(now)
    this._initialMonth = ''
    this.setData({ loading: true, month, monthTitle: monthTitle(month) })
    Promise.all([
      this.loadToday().catch(() => null),
      this.loadDays().catch(() => null),
      this.loadMonth(month).catch(() => null),
      this.loadMonth(shiftMonth(month, -1)).catch(() => null),
      this.loadMonth(shiftMonth(month, 1)).catch(() => null),
    ]).then(() => {
      this.renderMonth(this.data.month)
      this.setData({ loading: false })
    })
  },

  /** 拉取全量重要日子(失败静默降级,不阻塞排班主流程) */
  loadDays() {
    return listDays()
      .then((res) => {
        this.allDays = (res && res.items) || []
        if (this.data.month) {
          this.renderMonth(this.data.month)
        }
      })
      .catch(() => {})
  },

  /** 状态卡:今日班次 + 下次值班 + 提醒状态 */
  loadToday() {
    return dutyApi.getDutyToday().then((t) => {
      const meta = t.todayShift ? SHIFT_META[t.todayShift] : null
      const todayText = meta ? '今日' + meta.name : '今日无排班'
      const todaySub = meta ? meta.range : '点日历记一天班'
      let nextDutyText = '近期暂无值班安排'
      if (t.nextDuty) {
        const nextMeta = SHIFT_META[t.nextDuty.shift] || {}
        const parts = t.nextDuty.date.split('-')
        nextDutyText =
          '距下次值班还有 ' + t.nextDuty.daysUntil + ' 天 · ' +
          Number(parts[1]) + '月' + Number(parts[2]) + '日 ' + nextMeta.name
      }
      this.setData({
        todayText,
        todaySub,
        nextDutyText,
        remindOn: !!(t.remind && t.remind.enabled),
      })
    }).catch(() => {
      this.setData({
        todayText: '今日班次没读到',
        todaySub: '稍后再进值班页试试',
        nextDutyText: '',
      })
    })
  },

  /** 拉单月月历 */
  loadMonth(month) {
    const cached = this.monthCache[month]
    if (cached) {
      if (month === this.data.month) this.renderMonth(month)
      return Promise.resolve()
    }
    if (month === this.data.month) this.setData({ monthLoading: true })
    return dutyApi.getDutyCalendar(month)
      .then((cal) => {
        const map = {}
        ;(cal.shifts || []).forEach((s) => { map[s.date] = s.shift })
        this.monthCache[month] = { map, stats: cal.stats || { early: 0, mid: 0, night: 0, rest: 0 } }
        if (month === this.data.month) this.renderMonth(month)
      })
      .catch(() => {
        if (month === this.data.month) this.setData({ monthLoading: true })
      })
  },

  /** 渲染当前 data.month 的格子、统计与本月重要日子联动条 */
  renderMonth(month) {
    const cached = this.monthCache[month] || { map: {}, stats: { early: 0, mid: 0, night: 0, rest: 0 } }
    const stats = cached.stats
    const shiftMap = cached.map || {}
    const { byDate, list } = daysInMonth(this.allDays, month)
    let conflictCount = 0
    const monthDays = list.map((d) => {
      const sh = shiftMap[d.date] || ''
      const info = describeDayShift(sh)
      if (info.status === 'busy') conflictCount += 1
      return Object.assign({}, d, {
        shift: sh,
        shiftStatus: info.status,
        badgeText: info.badgeText,
        badgeClass: info.status === 'busy'
          ? 'md-badge-busy'
          : info.status === 'rest'
          ? 'md-badge-rest'
          : 'md-badge-none',
      })
    })
    this._currentDayByDate = byDate
    this.setData({
      cells: buildGrid(month, shiftMap, byDate, this.focusDate),
      stats,
      hasAnyShift: stats.early + stats.mid + stats.night + stats.rest > 0,
      monthHours: estimateHours(stats),
      monthDays,
      conflictCount,
      monthLoading: false,
    })
  },

  /** ‹ 翻上月 */
  prevMonth() {
    this.focusDate = ''
    this.gotoMonth(shiftMonth(this.data.month, -1))
  },

  /** › 翻下月 */
  nextMonth() {
    this.focusDate = ''
    this.gotoMonth(shiftMonth(this.data.month, 1))
  },

  /** 翻月 */
  gotoMonth(month) {
    this.setData({ month, monthTitle: monthTitle(month) })
    if (this.monthCache[month]) {
      this.renderMonth(month)
      return
    }
    this.setData({ cells: [], monthLoading: true })
    this.loadMonth(month)
  },

  /** 重试加载月历 */
  retryMonth() {
    const month = this.data.month
    delete this.monthCache[month]
    this.setData({ monthLoading: true })
    this.loadMonth(month)
  },

  /** 联动条/弹层点击 → 直达重要日子详情页 */
  openDayDetail(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    this.closeDaySheet()
    wx.navigateTo({ url: '/pages/day-detail/day-detail?id=' + id })
  },

  // ================= 单日编辑弹层 =================

  onCellTap(e) {
    const cell = e.currentTarget.dataset.cell
    if (!cell || !cell.inMonth) return
    const options = Object.keys(SHIFT_META).map((key) => ({
      key,
      name: SHIFT_META[key].name,
      range: SHIFT_META[key].range,
      tagClass: SHIFT_META[key].tagClass,
      active: cell.shift === key,
    }))
    const parts = cell.date.split('-')
    const daysOnDate = (this._currentDayByDate && this._currentDayByDate[cell.date]) || []
    this.setData({
      daySheet: {
        date: cell.date,
        label: Number(parts[1]) + '月' + Number(parts[2]) + '日',
        shift: cell.shift || '',
        hasShift: !!cell.shift,
        daysOnDate,
        options,
      },
    })
  },

  closeDaySheet() {
    this.setData({ daySheet: null })
  },

  onShiftPick(e) {
    const key = e.currentTarget.dataset.key
    const sheet = this.data.daySheet
    if (!sheet || !key) return
    dutyApi.setDutyShift(sheet.date, key).then(() => {
      const meta = SHIFT_META[key]
      wx.showToast({ title: '已设 ' + meta.name, icon: 'none' })
      this.closeDaySheet()
      this.afterShiftChanged(sheet.date)
    })
  },

  onClearDay() {
    const sheet = this.data.daySheet
    if (!sheet) return
    dutyApi.clearDutyShift(sheet.date).then(() => {
      wx.showToast({ title: '已清除', icon: 'none' })
      this.closeDaySheet()
      this.afterShiftChanged(sheet.date)
    })
  },

  /** 单日快速写入手机系统日历 */
  onAddSingleDayToCal() {
    const sheet = this.data.daySheet
    if (!sheet || !sheet.shift) return
    const ev = phoneCal.buildShiftEvent(sheet.date, sheet.shift, sheet.daysOnDate, 7200)
    if (!ev) return
    phoneCal.ensureCalendarAuth().then((auth) => {
      if (!auth.ok) {
        if (auth.reason === 'unsupported') {
          wx.showToast({ title: '当前微信版本暂不支持系统日历', icon: 'none' })
        }
        return
      }
      phoneCal.addSingleEvent(ev).then((r) => {
        if (r.ok) {
          wx.showToast({ title: '已添加到手机日历 ✓', icon: 'none' })
        } else if (r.unsupported) {
          wx.showToast({ title: '当前环境不支持写入系统日历', icon: 'none' })
        } else if (!r.cancelled) {
          wx.showToast({ title: '未能写入系统日历，请检查日历权限', icon: 'none' })
        }
      })
    })
  },

  afterShiftChanged(date) {
    const month = date.substring(0, 7)
    delete this.monthCache[month]
    this.loadMonth(month)
    this.loadToday()
  },

  // ================= 导出月度排班锁屏壁纸 =================

  openWallpaper() {
    const cached = this.monthCache[this.data.month] || { map: {}, stats: { early: 0, mid: 0, night: 0, rest: 0 } }
    if (!this.data.hasAnyShift && !this.data.monthDays.length) {
      wx.showToast({ title: '这个月还没记班，先排好班再存壁纸吧', icon: 'none' })
      return
    }
    const wp = this.selectComponent('#wallpaper')
    if (!wp) return
    wp.open({
      month: this.data.month,
      monthTitle: this.data.monthTitle,
      cells: this.data.cells,
      stats: cached.stats,
      monthHours: this.data.monthHours,
      monthDays: this.data.monthDays,
      shiftMap: cached.map || {},
    })
  },

  // ================= 批量导入手机系统日历 =================

  openCalSheet() {
    const wp = this.selectComponent('#wallpaper')
    if (wp) wp.close()
    const month = this.data.month
    const today = fmtDate(new Date())
    const currentMonth = fmtMonth(new Date())
    const scope = month < currentMonth ? 'all' : 'future'
    const includeDays = this.data.monthDays.length > 0
    const sheet = {
      scope, // future=今天及以后 | all=整月
      shiftMode: 'work', // work=仅值班日 | all=含休班
      includeDays,
      alarmOffset: 7200,
      exporting: false,
      progressText: '',
      shiftCount: 0,
      dayCount: 0,
      totalCount: 0,
    }
    this._stopCalExport = false
    this.syncCalPreview(sheet, today)
  },

  closeCalSheet() {
    this._stopCalExport = true
    this.setData({ calSheet: null })
  },

  syncCalPreview(sheet, todayOpt) {
    const today = todayOpt || fmtDate(new Date())
    const built = this.collectCalEvents(sheet, today)
    const next = Object.assign({}, sheet, {
      shiftCount: built.shiftCount,
      dayCount: built.dayCount,
      totalCount: built.events.length,
    })
    this.setData({ calSheet: next })
  },

  collectCalEvents(sheet, today) {
    const cached = this.monthCache[this.data.month] || { map: {} }
    const shiftMap = cached.map || {}
    const dayByDate = this._currentDayByDate || {}
    const events = []
    let shiftCount = 0
    let dayCount = 0

    Object.keys(shiftMap)
      .sort()
      .forEach((date) => {
        if (sheet.scope === 'future' && date < today) return
        const sh = shiftMap[date]
        if (sheet.shiftMode === 'work' && !isWorkShift(sh)) return
        const ev = phoneCal.buildShiftEvent(date, sh, dayByDate[date], sheet.alarmOffset)
        if (ev) {
          events.push(ev)
          shiftCount += 1
        }
      })

    if (sheet.includeDays && this.data.monthDays.length) {
      this.data.monthDays.forEach((d) => {
        if (sheet.scope === 'future' && d.date < today) return
        const ev = phoneCal.buildDayEvent(d, shiftMap[d.date])
        if (ev) {
          events.push(ev)
          dayCount += 1
        }
      })
    }

    return { events, shiftCount, dayCount }
  },

  onCalScopePick(e) {
    const sheet = this.data.calSheet
    if (!sheet || sheet.exporting) return
    sheet.scope = e.currentTarget.dataset.scope
    this.syncCalPreview(sheet)
  },

  onCalShiftModePick(e) {
    const sheet = this.data.calSheet
    if (!sheet || sheet.exporting) return
    sheet.shiftMode = e.currentTarget.dataset.mode
    this.syncCalPreview(sheet)
  },

  onCalAlarmPick(e) {
    const sheet = this.data.calSheet
    if (!sheet || sheet.exporting) return
    sheet.alarmOffset = Number(e.currentTarget.dataset.value)
    this.syncCalPreview(sheet)
  },

  onCalIncludeDaysToggle(e) {
    const sheet = this.data.calSheet
    if (!sheet || sheet.exporting) return
    sheet.includeDays = !!e.detail.value
    this.syncCalPreview(sheet)
  },

  onStartCalExport() {
    const sheet = this.data.calSheet
    if (!sheet || sheet.exporting) return
    const today = fmtDate(new Date())
    const { events } = this.collectCalEvents(sheet, today)
    if (!events.length) {
      wx.showToast({ title: '所选范围内没有可导入的日程', icon: 'none' })
      return
    }
    phoneCal.ensureCalendarAuth().then((auth) => {
      if (!auth.ok) {
        if (auth.reason === 'unsupported') {
          wx.showToast({ title: '当前环境不支持系统日历，可点下方复制文字表', icon: 'none', duration: 2400 })
        }
        return
      }
      this._stopCalExport = false
      this.setData({
        'calSheet.exporting': true,
        'calSheet.progressText': '正在导入 0 / ' + events.length + '…',
      })
      phoneCal
        .batchAddEvents(
          events,
          (p) => {
            if (this.data.calSheet) {
              this.setData({
                'calSheet.progressText': '正在导入 ' + p.done + ' / ' + p.total + '…',
              })
            }
          },
          () => !!this._stopCalExport
        )
        .then((res) => {
          if (this.data.calSheet) {
            this.setData({ 'calSheet.exporting': false, 'calSheet.progressText': '' })
          }
          if (res.unsupported) {
            wx.showToast({ title: '当前环境不支持系统日历，可复制文字表', icon: 'none', duration: 2400 })
            return
          }
          if (res.denied) {
            wx.showToast({ title: '未获得日历权限，已取消导入', icon: 'none' })
            return
          }
          if (res.added > 0) {
            const msg = res.cancelled
              ? '已导入 ' + res.added + ' 条日程（已提前停止）'
              : '已导入 ' + res.added + ' 条到手机日历 ✓'
            wx.showToast({ title: msg, icon: 'none', duration: 2400 })
            if (!res.cancelled) this.closeCalSheet()
          } else if (res.cancelled) {
            wx.showToast({ title: '已取消导入', icon: 'none' })
          } else {
            wx.showToast({ title: '写入未成功，可点下方复制文字排班表', icon: 'none', duration: 2400 })
          }
        })
    })
  },

  onStopCalExport() {
    this._stopCalExport = true
  },

  onCopyMonthText() {
    const cached = this.monthCache[this.data.month] || { map: {} }
    const text = phoneCal.formatMonthTextSummary(this.data.monthTitle, cached.map || {}, this.data.monthDays)
    wx.setClipboardData({
      data: text,
      success: () => {
        wx.showToast({ title: '已复制本月排班文字表', icon: 'none' })
      },
    })
  },

  // ================= 批量排班弹层 =================

  openBatchSheet() {
    const bounds = defaultBatchBounds(this.data.month)
    this.setData({
      batchSheet: {
        startDate: bounds.start,
        endDate: bounds.end,
        pickedRule: 'on1off1',
        pickedSpan: 0,
      },
    })
  },

  closeBatchSheet() {
    this.setData({ batchSheet: null })
  },

  onStartDateChange(e) {
    const sheet = this.data.batchSheet
    if (!sheet) return
    const days = dateSpanDays(sheet.startDate, sheet.endDate)
    const start = e.detail.value
    const end = days > 0 ? addDays(start, days) : sheet.endDate
    this.setData({
      'batchSheet.startDate': start,
      'batchSheet.endDate': end,
      'batchSheet.pickedSpan': 0,
    })
  },

  onEndDateChange(e) {
    this.setData({ 'batchSheet.endDate': e.detail.value, 'batchSheet.pickedSpan': 0 })
  },

  onSpanPick(e) {
    const sheet = this.data.batchSheet
    const days = Number(e.currentTarget.dataset.days)
    if (!sheet || !days) return
    this.setData({
      'batchSheet.pickedSpan': days,
      'batchSheet.endDate': addDays(sheet.startDate, days - 1),
    })
  },

  onRulePick(e) {
    this.setData({ 'batchSheet.pickedRule': e.currentTarget.dataset.type })
  },

  onApplyRule() {
    const sheet = this.data.batchSheet
    if (!sheet) return
    if (sheet.endDate < sheet.startDate) {
      wx.showToast({ title: '截止日期不能早于开始日期', icon: 'none' })
      return
    }
    this.confirmOverwriteIfNeeded(sheet).then(() => this.doApplyRule(sheet))
  },

  confirmOverwriteIfNeeded(sheet) {
    const cached = this.monthCache
    let hasExisting = false
    let cursor = sheet.startDate
    while (cursor <= sheet.endDate) {
      const map = (cached[cursor.substring(0, 7)] || {}).map || {}
      if (map[cursor]) {
        hasExisting = true
        break
      }
      cursor = nextDate(cursor)
    }
    if (!hasExisting) return Promise.resolve()
    return new Promise((resolve) => {
      wx.showModal({
        title: '覆盖已有排班?',
        content: '这个日期范围内已经记过班,应用新规则会把这些天的班全部替换掉。',
        confirmText: '覆盖',
        cancelText: '再想想',
        success: (res) => {
          if (res.confirm) resolve()
        },
      })
    })
  },

  doApplyRule(sheet) {
    dutyApi.applyDutyRule(sheet.pickedRule, sheet.startDate, sheet.endDate).then((r) => {
      const ruleName = (RULES.find((x) => x.type === r.ruleType) || {}).name || ''
      wx.showToast({
        title: r.truncated
          ? '跨度太长,已按一年上限排 ' + r.appliedDays + ' 天'
          : '已按「' + ruleName + '」排 ' + r.appliedDays + ' 天 ✓',
        icon: 'none',
        duration: 2500,
      })
      this.closeBatchSheet()
      this.invalidateMonthRange(sheet.startDate, r.endDate)
      this.loadMonth(this.data.month)
      this.loadToday()
    })
  },

  onClearRange() {
    const sheet = this.data.batchSheet
    if (!sheet) return
    if (sheet.endDate < sheet.startDate) {
      wx.showToast({ title: '截止日期不能早于开始日期', icon: 'none' })
      return
    }
    wx.showModal({
      title: '清空这段排班?',
      content: '从 ' + sheet.startDate + ' 到 ' + sheet.endDate + ' 已记的班会全部清掉。',
      confirmText: '清空',
      confirmColor: '#c2413a',
      cancelText: '再想想',
      success: (res) => {
        if (!res.confirm) return
        dutyApi.clearDutyShiftRange(sheet.startDate, sheet.endDate).then((r) => {
          wx.showToast({ title: '已清空 ' + r.clearedDays + ' 天', icon: 'none' })
          this.closeBatchSheet()
          this.invalidateMonthRange(sheet.startDate, r.to || sheet.endDate)
          this.loadMonth(this.data.month)
          this.loadToday()
        })
      },
    })
  },

  invalidateMonthRange(startDate, endDate) {
    let month = startDate.substring(0, 7)
    const last = (endDate || startDate).substring(0, 7)
    while (month <= last) {
      delete this.monthCache[month]
      month = shiftMonth(month, 1)
    }
  },

  // ================= 提醒设置弹层 =================

  openRemindSheet() {
    this.setData({
      remindSheet: {
        timing: 'advance_1d',
        enabled: true,
        nightHint: false,
      },
    })
  },

  closeRemindSheet() {
    this.setData({ remindSheet: null })
  },

  onTimingPick(e) {
    const value = e.currentTarget.dataset.value
    this.setData({
      'remindSheet.timing': value,
      'remindSheet.nightHint': value === 'same_day_08' && this.hasNightShift(),
    })
  },

  onRemindToggle(e) {
    this.setData({ 'remindSheet.enabled': e.detail.value })
  },

  hasNightShift() {
    return this.data.todayText.indexOf('夜班') >= 0 || this.data.stats.night > 0
  },

  onRemindSave() {
    const sheet = this.data.remindSheet
    if (!sheet) return
    dutyApi.updateDutyRemindConfig(sheet.timing, sheet.enabled).then(() => {
      if (sheet.enabled) {
        this.trySubscribe()
      }
      wx.showToast({ title: sheet.enabled ? '提醒已开启' : '已关闭提醒', icon: 'none' })
      this.closeRemindSheet()
      this.setData({ remindOn: sheet.enabled })
    })
  },

  trySubscribe() {
    try {
      wx.requestSubscribeMessage({
        tmplIds: ['PLACEHOLDER_DUTY_TEMPLATE_ID'],
        success: () => {},
        fail: () => {},
      })
    } catch (e) {
      // 静默降级
    }
  },
})

function nextDate(date) {
  const parts = date.split('-').map(Number)
  const d = new Date(parts[0], parts[1] - 1, parts[2] + 1)
  return fmtDate(d)
}

function addDays(date, n) {
  const parts = date.split('-').map(Number)
  const d = new Date(parts[0], parts[1] - 1, parts[2] + n)
  return fmtDate(d)
}

function dateSpanDays(start, end) {
  const a = start.split('-').map(Number)
  const b = end.split('-').map(Number)
  const days = Math.round((new Date(b[0], b[1] - 1, b[2]) - new Date(a[0], a[1] - 1, a[2])) / 86400000) + 1
  return days > 0 ? days : 0
}

function estimateHours(stats) {
  return stats.early * 9 + stats.mid * 12 + stats.night * 12
}
