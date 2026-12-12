/**
 * 排班 × 纪念日双向联动共享工具
 * 职责:
 * 1. 班次元数据单一定义(供值班页、日子页、壁纸、系统日历复用);
 * 2. 将 DayRecord 列表精准映射到指定月份(YYYY-MM)的日期格(农历用服务端 nextDate,公历同月可跨年映射);
 * 3. 计算某重要日子与当天排班的冲突/匹配提示(不制造焦虑,只给温和安排建议);
 * 4. 跨 Tab 跳转定位(日子页 → 值班 Tab 目标月份/日期)。
 */
const { viewOf } = require('./days-data')

const JUMP_KEY = 'njs_duty_jump'

/** 班次元数据:单字标签 + 配色 + 时段文案 + 预估小时(壁纸/日历/页面共用) */
const SHIFT_META = {
  early: {
    key: 'early',
    label: '早',
    name: '早班',
    range: '08:00-17:00',
    startH: 8,
    startM: 0,
    endH: 17,
    endM: 0,
    overnight: false,
    allDay: false,
    color: '#c7554e',
    softBg: '#fbe8e7',
    ink: '#9c3630',
    tagClass: 'tag-early',
  },
  mid: {
    key: 'mid',
    label: '中',
    name: '中班',
    range: '12:00-24:00',
    startH: 12,
    startM: 0,
    endH: 23,
    endM: 59,
    overnight: false,
    allDay: false,
    color: '#e8943a',
    softBg: '#fdf0df',
    ink: '#a35d12',
    tagClass: 'tag-mid',
  },
  night: {
    key: 'night',
    label: '夜',
    name: '夜班',
    range: '20:00-次日08:00',
    startH: 20,
    startM: 0,
    endH: 8,
    endM: 0,
    overnight: true,
    allDay: false,
    color: '#3d4a5c',
    softBg: '#e7ecf3',
    ink: '#2d3948',
    tagClass: 'tag-night',
  },
  rest: {
    key: 'rest',
    label: '休',
    name: '休班',
    range: '好好休息',
    startH: 0,
    startM: 0,
    endH: 23,
    endM: 59,
    overnight: false,
    allDay: true,
    color: '#8e96a0',
    softBg: '#eef0f2',
    ink: '#5b636c',
    tagClass: 'tag-rest',
  },
}

function pad2(n) {
  return (n < 10 ? '0' : '') + n
}

function isWorkShift(shift) {
  return shift === 'early' || shift === 'mid' || shift === 'night'
}

/** 校验某年某月某日是否存在(处理 2 月 29/30 日等边界) */
function isValidYmd(y, m, d) {
  const dt = new Date(y, m - 1, d)
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d
}

/**
 * 提取指定月份(YYYY-MM)内的所有重要日子(排除 TOGETHER)
 * - 优先使用服务端计算的 nextDate(涵盖农历精确落点与公历下一次落点);
 * - 若为公历(SOLAR)日子且翻到了其他年份的同月,也按 month/day 映射(便于提前看明年或回看上月)。
 * 返回: { byDate: { 'YYYY-MM-DD': [daySummary, ...] }, list: [daySummary, ...] }
 */
function daysInMonth(rawItems, month) {
  const byDate = {}
  const list = []
  if (!month || !Array.isArray(rawItems) || !rawItems.length) {
    return { byDate, list }
  }
  const parts = month.split('-').map(Number)
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { byDate, list }
  }
  const y = parts[0]
  const m = parts[1]
  const seen = {}

  rawItems.forEach((raw) => {
    if (!raw || raw.kind === 'TOGETHER') return
    const v = raw.shortName ? raw : viewOf(raw)
    let matchedDate = ''
    if (v.nextDate && v.nextDate.substring(0, 7) === month) {
      matchedDate = v.nextDate
    } else if (raw.calendarType === 'SOLAR' && Number(v.month) === m && isValidYmd(y, m, Number(v.day))) {
      matchedDate = y + '-' + pad2(m) + '-' + pad2(Number(v.day))
    }
    if (!matchedDate) return
    const dedupeKey = v.id + '@' + matchedDate
    if (seen[dedupeKey]) return
    seen[dedupeKey] = true

    const item = {
      id: v.id,
      date: matchedDate,
      dayNum: Number(matchedDate.split('-')[2]),
      shortDate: Number(matchedDate.split('-')[1]) + '月' + Number(matchedDate.split('-')[2]) + '日',
      shortName: v.shortName,
      kind: v.kind,
      tagText: v.tagText,
      emoji: v.emoji,
      calText: v.calText,
      dateText: v.dateText,
      anniversaryText: v.anniversaryText || '',
    }
    if (!byDate[matchedDate]) byDate[matchedDate] = []
    byDate[matchedDate].push(item)
    list.push(item)
  })

  list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id))
  return { byDate, list }
}

/**
 * 结合某天排班给出该重要日子的联动状态(用于日子首页/详情页/值班页联动条)
 */
function describeDayShift(shift) {
  if (isWorkShift(shift)) {
    const meta = SHIFT_META[shift]
    return {
      status: 'busy',
      shift,
      shiftName: meta.name,
      shiftRange: meta.range,
      tagClass: meta.tagClass,
      shortBadge: '值' + meta.name,
      badgeText: '当天值' + meta.name,
      heroText: '那天值' + meta.name + ' · 记得提前安排',
      detailTitle: '那天您排了' + meta.name + '（' + meta.range + '）',
      detailTip: '记得提前和同事商量调班，或早一点把祝福和心意准备好',
      actionText: '去改班 →',
    }
  }
  if (shift === 'rest') {
    return {
      status: 'rest',
      shift: 'rest',
      shiftName: '休班',
      shiftRange: '好好休息',
      tagClass: 'tag-rest',
      shortBadge: '休班',
      badgeText: '刚好休班',
      heroText: '那天刚好休班 · 可以安心陪伴',
      detailTitle: '那天您刚好休班',
      detailTip: '时间充裕，正好可以陪家人好好吃顿饭、过个节',
      actionText: '看月历 →',
    }
  }
  return {
    status: 'none',
    shift: '',
    shiftName: '',
    shiftRange: '',
    tagClass: '',
    shortBadge: '',
    badgeText: '未排班',
    heroText: '',
    detailTitle: '那天还没有排班',
    detailTip: '去值班日历提前记下休班或班次，重要日子不错过',
    actionText: '去排班 →',
  }
}

/** 写入跨 Tab 跳转目标(日子页 → 值班 Tab;wx.switchTab 不支持 query) */
function setDutyJumpTarget(month, date) {
  if (!month) return
  try {
    wx.setStorageSync(JUMP_KEY, { month, date: date || '', ts: Date.now() })
  } catch (e) {
    // 忽略存储异常
  }
}

/** 消费跨 Tab 跳转目标(30 秒内有效,消费后清除) */
function consumeDutyJumpTarget() {
  try {
    const raw = wx.getStorageSync(JUMP_KEY)
    if (!raw) return null
    wx.removeStorageSync(JUMP_KEY)
    if (!raw.month || (raw.ts && Date.now() - raw.ts > 30000)) return null
    return raw
  } catch (e) {
    return null
  }
}

module.exports = {
  SHIFT_META,
  isWorkShift,
  daysInMonth,
  describeDayShift,
  setDutyJumpTarget,
  consumeDutyJumpTarget,
}
