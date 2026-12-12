/**
 * 手机系统日历同步封装(wx.addPhoneCalendar)
 * - 统一把毫秒转为微信 API 要求的秒级 Unix 时间戳;
 * - 授权前检查 scope.addPhoneCalendar,拒绝后引导前往设置页开启;
 * - 批量写入采用串行 + 短间隔,遇到用户主动取消立即中止并回报已写入条数;
 * - 提供纯文本月度排班清单生成(作为不支持或未授权时的免权限兜底)。
 */
const { SHIFT_META, isWorkShift } = require('./duty-days-link')

function isCalendarSupported() {
  return typeof wx !== 'undefined' && typeof wx.addPhoneCalendar === 'function'
}

/** 将 'YYYY-MM-DD' + 时/分 转成秒级 Unix 时间戳 */
function toUnixSec(dateStr, hour, minute, addDays) {
  const parts = dateStr.split('-').map(Number)
  const d = new Date(parts[0], parts[1] - 1, parts[2] + (addDays || 0), hour || 0, minute || 0, 0, 0)
  return Math.floor(d.getTime() / 1000)
}

/**
 * 构造单日排班的系统日历事件
 * @param {string} dateStr 'YYYY-MM-DD'
 * @param {string} shift early|mid|night|rest
 * @param {Array} daysOnDate 当天命中的重要日子摘要列表
 * @param {number} alarmOffset 提醒提前秒数(-1 表示不设提醒)
 */
function buildShiftEvent(dateStr, shift, daysOnDate, alarmOffset) {
  const meta = SHIFT_META[shift]
  if (!meta) return null
  const startTime = toUnixSec(dateStr, meta.startH, meta.startM, 0)
  const endTime = toUnixSec(dateStr, meta.endH, meta.endM, meta.overnight ? 1 : 0)
  const notes = ['班次时段：' + meta.range]
  if (daysOnDate && daysOnDate.length) {
    const names = daysOnDate.map((x) => x.shortName).join('、')
    notes.push('★ 当天是重要日子：' + names + (isWorkShift(shift) ? '（有值班，记得提前安排）' : ''))
  }
  notes.push('由「念家时」同步')
  const useAlarm = !meta.allDay && typeof alarmOffset === 'number' && alarmOffset >= 0
  return {
    title: '念家时 · ' + meta.name,
    startTime,
    endTime,
    allDay: !!meta.allDay,
    description: notes.join('\n'),
    alarm: useAlarm,
    alarmOffset: useAlarm ? alarmOffset : 0,
  }
}

/**
 * 构造重要日子的系统日历事件
 * @param {object} dayView days-data viewOf 或 daysInMonth 项
 * @param {string} shift 当天排班(可为空)
 */
function buildDayEvent(dayView, shift) {
  const dateStr = dayView && (dayView.date || dayView.nextDate)
  if (!dateStr) return null
  // 定在当天上午 09:00 ~ 10:00,既清晰提醒又兼容各手机日历闹钟触发
  const startTime = toUnixSec(dateStr, 9, 0, 0)
  const endTime = toUnixSec(dateStr, 10, 0, 0)
  const notes = []
  if (dayView.dateText) notes.push(dayView.dateText)
  if (dayView.anniversaryText) notes.push(dayView.anniversaryText)
  if (shift && SHIFT_META[shift]) {
    const meta = SHIFT_META[shift]
    if (isWorkShift(shift)) {
      notes.push('当天排班：' + meta.name + '（' + meta.range + '），记得提前调班或备好祝福')
    } else {
      notes.push('当天排班：休班，可以安心陪伴家人')
    }
  }
  notes.push('由「念家时」同步')
  return {
    title: '念家时 · ' + (dayView.shortName || '重要日子'),
    startTime,
    endTime,
    allDay: false,
    description: notes.join('\n'),
    alarm: true,
    alarmOffset: 3600, // 上午 08:00 提醒
  }
}

/** 检查并在曾被拒绝时引导去设置页开启日历权限 */
function ensureCalendarAuth() {
  if (!isCalendarSupported()) {
    return Promise.resolve({ ok: false, reason: 'unsupported' })
  }
  return new Promise((resolve) => {
    wx.getSetting({
      success: (res) => {
        const setting = (res && res.authSetting) || {}
        if (setting['scope.addPhoneCalendar'] === false) {
          wx.showModal({
            title: '需要开启日历权限',
            content: '您之前拒绝了添加到手机日历的权限，前往设置打开后就能一键同步排班和纪念日。',
            confirmText: '去开启',
            cancelText: '暂不开启',
            success: (m) => {
              if (!m.confirm) {
                resolve({ ok: false, reason: 'denied' })
                return
              }
              wx.openSetting({
                success: (s) => {
                  const granted = !!(s && s.authSetting && s.authSetting['scope.addPhoneCalendar'])
                  resolve({ ok: granted, reason: granted ? '' : 'denied' })
                },
                fail: () => resolve({ ok: false, reason: 'denied' }),
              })
            },
          })
          return
        }
        resolve({ ok: true, reason: '' })
      },
      fail: () => resolve({ ok: true, reason: '' }),
    })
  })
}

/** 写入单条系统日历事件 */
function addSingleEvent(ev) {
  if (!isCalendarSupported()) {
    return Promise.resolve({ ok: false, unsupported: true })
  }
  return new Promise((resolve) => {
    wx.addPhoneCalendar({
      title: ev.title,
      startTime: ev.startTime,
      endTime: ev.endTime,
      allDay: !!ev.allDay,
      description: ev.description || '',
      alarm: !!ev.alarm,
      alarmOffset: ev.alarmOffset || 0,
      success: () => resolve({ ok: true }),
      fail: (err) => {
        const msg = String((err && err.errMsg) || '')
        const lower = msg.toLowerCase()
        if (lower.indexOf('cancel') >= 0) {
          resolve({ ok: false, cancelled: true, errMsg: msg })
        } else if (lower.indexOf('auth deny') >= 0 || lower.indexOf('auth denied') >= 0 || lower.indexOf('authorize') >= 0) {
          resolve({ ok: false, denied: true, errMsg: msg })
        } else if (lower.indexOf('not support') >= 0 || lower.indexOf('fail not implement') >= 0) {
          resolve({ ok: false, unsupported: true, errMsg: msg })
        } else {
          resolve({ ok: false, errMsg: msg })
        }
      },
    })
  })
}

/**
 * 串行批量写入系统日历
 * @param {Array} events 事件数组
 * @param {Function} onProgress ({done, total, added}) => void
 * @param {Function} shouldStop () => boolean
 */
function batchAddEvents(events, onProgress, shouldStop) {
  const total = events.length
  let added = 0
  let failed = 0
  let cancelled = false
  let denied = false
  let unsupported = false

  function step(idx) {
    if (idx >= total || (shouldStop && shouldStop())) {
      if (idx < total && shouldStop && shouldStop()) cancelled = true
      return Promise.resolve({ total, added, failed, cancelled, denied, unsupported })
    }
    return addSingleEvent(events[idx]).then((r) => {
      if (r.ok) {
        added += 1
      } else if (r.cancelled) {
        cancelled = true
      } else if (r.denied) {
        denied = true
      } else if (r.unsupported) {
        unsupported = true
      } else {
        failed += 1
      }
      if (onProgress) onProgress({ done: idx + 1, total, added })
      if (cancelled || denied || unsupported) {
        return { total, added, failed, cancelled, denied, unsupported }
      }
      return new Promise((res) => setTimeout(res, 80)).then(() => step(idx + 1))
    })
  }

  return step(0)
}

/** 纯文本月度排班 + 纪念日清单(免权限复制兜底) */
function formatMonthTextSummary(monthTitle, shiftMap, monthDays) {
  const lines = ['【念家时 · ' + monthTitle + '排班表】']
  const dates = Object.keys(shiftMap || {}).sort()
  const dayByDate = {}
  ;(monthDays || []).forEach((d) => {
    if (!dayByDate[d.date]) dayByDate[d.date] = []
    dayByDate[d.date].push(d.shortName)
  })
  const weekNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
  dates.forEach((date) => {
    const meta = SHIFT_META[shiftMap[date]]
    if (!meta) return
    const p = date.split('-').map(Number)
    const wk = weekNames[new Date(p[0], p[1] - 1, p[2]).getDay()]
    const dayTag = dayByDate[date] ? '  ★ ' + dayByDate[date].join('、') : ''
    lines.push(Number(p[1]) + '月' + Number(p[2]) + '日（' + wk + '） ' + meta.name + ' ' + meta.range + dayTag)
  })
  if (monthDays && monthDays.length) {
    const extra = monthDays.filter((d) => !shiftMap[d.date])
    if (extra.length) {
      lines.push('')
      lines.push('【本月重要日子（未排班）】')
      extra.forEach((d) => {
        lines.push(d.shortDate + ' · ' + d.shortName)
      })
    }
  }
  return lines.join('\n')
}

module.exports = {
  isCalendarSupported,
  buildShiftEvent,
  buildDayEvent,
  ensureCalendarAuth,
  addSingleEvent,
  batchAddEvents,
  formatMonthTextSummary,
}
