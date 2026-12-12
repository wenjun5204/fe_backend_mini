/**
 * 月度排班锁屏壁纸组件(Canvas 2D, 750×1624 全面屏锁屏比例)
 * 顶部预留 360px 避让手机锁屏大时钟,中部展示清晰月历+班次+重要日子角标,
 * 底部展示本月统计与重要日子备忘,支持 3 套配色即时切换与一键存相册。
 */
const { SHIFT_META, isWorkShift } = require('../../utils/duty-days-link')

const W = 750
const H = 1624
const WEEK_HEADS = ['一', '二', '三', '四', '五', '六', '日']

const THEMES = [
  {
    key: 'pine',
    name: '松烟青',
    swatch: 'linear-gradient(135deg, #355d51, #192f29)',
    bgTop: '#2e5449',
    bgMid: '#213d35',
    bgBot: '#152722',
    glow: 'rgba(235, 198, 128, 0.16)',
    cardBg: 'rgba(255, 252, 245, 0.96)',
    cardStroke: 'rgba(255, 248, 232, 0.3)',
    titleInk: '#1c2a26',
    subInk: '#5c6b66',
    weekInk: '#7c8a85',
    dayInk: '#1d2d28',
    dimInk: 'rgba(29, 45, 40, 0.24)',
    todayBg: '#fcebe9',
    todayStroke: '#c7554e',
    noteCardBg: 'rgba(255, 255, 255, 0.15)',
    noteCardStroke: 'rgba(255, 248, 232, 0.22)',
    noteTitle: '#fff6dc',
    noteText: '#ffffff',
    noteMuted: 'rgba(255, 248, 232, 0.82)',
    watermark: 'rgba(255, 248, 232, 0.72)',
  },
  {
    key: 'paper',
    name: '暖宣纸',
    swatch: 'linear-gradient(135deg, #faf6ee, #e8dfd0)',
    bgTop: '#f9f5ec',
    bgMid: '#f3ede0',
    bgBot: '#eae1cf',
    glow: 'rgba(199, 85, 78, 0.08)',
    cardBg: 'rgba(255, 255, 255, 0.94)',
    cardStroke: 'rgba(38, 52, 46, 0.09)',
    titleInk: '#1d2b27',
    subInk: '#64706b',
    weekInk: '#85908b',
    dayInk: '#1d2b27',
    dimInk: 'rgba(29, 43, 39, 0.24)',
    todayBg: '#fcebe9',
    todayStroke: '#c7554e',
    noteCardBg: 'rgba(255, 255, 255, 0.88)',
    noteCardStroke: 'rgba(38, 52, 46, 0.1)',
    noteTitle: '#224239',
    noteText: '#1d2b27',
    noteMuted: '#586661',
    watermark: 'rgba(41, 77, 67, 0.68)',
  },
  {
    key: 'rose',
    name: '暮霞红',
    swatch: 'linear-gradient(135deg, #98433b, #4c1e1a)',
    bgTop: '#883a33',
    bgMid: '#642924',
    bgBot: '#421a17',
    glow: 'rgba(255, 224, 168, 0.16)',
    cardBg: 'rgba(255, 252, 247, 0.96)',
    cardStroke: 'rgba(255, 240, 224, 0.3)',
    titleInk: '#2a1d1c',
    subInk: '#6f5c5a',
    weekInk: '#8c7775',
    dayInk: '#2a1d1c',
    dimInk: 'rgba(42, 29, 28, 0.24)',
    todayBg: '#fcebe9',
    todayStroke: '#c7554e',
    noteCardBg: 'rgba(255, 255, 255, 0.16)',
    noteCardStroke: 'rgba(255, 240, 224, 0.24)',
    noteTitle: '#fff2cc',
    noteText: '#ffffff',
    noteMuted: 'rgba(255, 247, 234, 0.84)',
    watermark: 'rgba(255, 247, 234, 0.72)',
  },
]

Component({
  data: {
    visible: false,
    drawing: false,
    monthTitle: '',
    themeKey: 'pine',
    themes: THEMES.map((t) => ({ key: t.key, name: t.name, swatch: t.swatch })),
  },

  methods: {
    noop() {},

    close() {
      this._drawToken = (this._drawToken || 0) + 1
      this._canvas = null
      this.setData({ visible: false, drawing: false })
    },

    /**
     * 外部入口:打开壁纸预览并绘制
     * payload = { month, monthTitle, cells, stats, monthHours, monthDays, shiftMap }
     */
    open(payload) {
      this._payload = payload || {}
      this._tempPath = ''
      this._canvas = null
      this.setData(
        {
          visible: true,
          drawing: true,
          monthTitle: this._payload.monthTitle || '',
        },
        () => {
          const run = () => this.render()
          if (typeof wx.nextTick === 'function') {
            wx.nextTick(run)
          } else {
            setTimeout(run, 30)
          }
        }
      )
    },

    pickTheme(e) {
      const key = e.currentTarget.dataset.key
      if (!key || key === this.data.themeKey) return
      this._tempPath = ''
      this.setData({ themeKey: key, drawing: true }, () => {
        this.render()
      })
    },

    render() {
      const token = (this._drawToken = (this._drawToken || 0) + 1)
      const q = this.createSelectorQuery()
      q.select('#wallpaperCanvas')
        .fields({ node: true, size: true })
        .exec((res) => {
          if (token !== this._drawToken) return
          const item = res && res[0]
          if (!item || !item.node) {
            this.setData({ drawing: false })
            return
          }
          const canvas = item.node
          const ctx = canvas.getContext('2d')
          canvas.width = W
          canvas.height = H
          this._canvas = canvas
          this.paint(ctx, this._payload || {}, this.getTheme())
          this.setData({ drawing: false })
        })
    },

    getTheme() {
      const key = this.data.themeKey
      return THEMES.find((t) => t.key === key) || THEMES[0]
    },

    paint(ctx, data, theme) {
      // 1. 背景渐变 + 顶部微光(顶部 0~350 刻意留空避让手机锁屏时间)
      const bg = ctx.createLinearGradient(0, 0, 0, H)
      bg.addColorStop(0, theme.bgTop)
      bg.addColorStop(0.52, theme.bgMid)
      bg.addColorStop(1, theme.bgBot)
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, W, H)

      const glow = ctx.createRadialGradient(W * 0.82, 280, 10, W * 0.82, 280, 380)
      glow.addColorStop(0, theme.glow)
      glow.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = glow
      ctx.fillRect(0, 0, W, H)

      // 2. 中部月历大卡
      const cells = data.cells || []
      const rows = Math.max(5, Math.ceil(cells.length / 7))
      const cardX = 38
      const cardY = 368
      const cardW = W - 76
      const rowH = rows > 5 ? 104 : 118
      const gridTop = cardY + 154
      const cardH = 154 + rows * rowH + 28

      ctx.save()
      this.roundRect(ctx, cardX, cardY, cardW, cardH, 34)
      ctx.fillStyle = theme.cardBg
      ctx.fill()
      ctx.strokeStyle = theme.cardStroke
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.restore()

      // 月历标题 + 右侧副标
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      ctx.fillStyle = theme.titleInk
      ctx.font = 'bold 44px "Songti SC", "STSong", serif'
      ctx.fillText(data.monthTitle || '本月值班', cardX + 34, cardY + 56)

      ctx.textAlign = 'right'
      ctx.fillStyle = theme.subInk
      ctx.font = '600 24px sans-serif'
      ctx.fillText('值班日历', cardX + cardW - 34, cardY + 56)

      // 标题下细分割线
      ctx.strokeStyle = 'rgba(29, 45, 40, 0.08)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(cardX + 30, cardY + 98)
      ctx.lineTo(cardX + cardW - 30, cardY + 98)
      ctx.stroke()

      // 周一 ~ 周日表头
      const padX = 24
      const colW = (cardW - padX * 2) / 7
      ctx.textAlign = 'center'
      ctx.fillStyle = theme.weekInk
      ctx.font = '600 24px sans-serif'
      for (let c = 0; c < 7; c++) {
        ctx.fillText(WEEK_HEADS[c], cardX + padX + colW * (c + 0.5), cardY + 128)
      }

      // 日期矩阵
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i]
        const r = Math.floor(i / 7)
        const c = i % 7
        const cx = cardX + padX + colW * (c + 0.5)
        const cellTop = gridTop + r * rowH

        // 今日淡红圆角底框
        if (cell.isToday && cell.inMonth) {
          ctx.save()
          this.roundRect(ctx, cardX + padX + colW * c + 5, cellTop + 4, colW - 10, rowH - 10, 16)
          ctx.fillStyle = theme.todayBg
          ctx.fill()
          ctx.strokeStyle = theme.todayStroke
          ctx.lineWidth = 2
          ctx.stroke()
          ctx.restore()
        }

        // 日期数字
        ctx.textAlign = 'center'
        ctx.fillStyle = !cell.inMonth
          ? theme.dimInk
          : cell.isToday
          ? '#a63832'
          : theme.dayInk
        ctx.font = cell.isToday ? 'bold 30px sans-serif' : '600 28px sans-serif'
        ctx.fillText(String(cell.day), cx, cellTop + (rows > 5 ? 30 : 34))

        // 班次圆角标签
        if (cell.inMonth && cell.shift && SHIFT_META[cell.shift]) {
          const meta = SHIFT_META[cell.shift]
          const tagW = 54
          const tagH = 34
          const tagX = cx - tagW / 2
          const tagY = cellTop + (rows > 5 ? 54 : 62)
          ctx.save()
          this.roundRect(ctx, tagX, tagY, tagW, tagH, 10)
          ctx.fillStyle = meta.softBg
          ctx.fill()
          ctx.restore()

          ctx.fillStyle = meta.ink
          ctx.font = 'bold 23px sans-serif'
          ctx.fillText(meta.label, cx, tagY + tagH / 2 + 1)
        }

        // 重要日子右上角小角标(冲突红点 / 非冲突暖金点)
        if (cell.inMonth && cell.hasDay) {
          ctx.save()
          ctx.beginPath()
          ctx.arc(cardX + padX + colW * (c + 1) - 16, cellTop + 18, 7, 0, Math.PI * 2)
          ctx.fillStyle = cell.dayConflict ? '#d84b44' : '#e09a2b'
          ctx.fill()
          ctx.restore()
        }
      }

      // 3. 底部统计 + 本月重要日子备忘卡
      const noteY = cardY + cardH + 26
      const stats = data.stats || { early: 0, mid: 0, night: 0, rest: 0 }
      const monthDays = data.monthDays || []
      const shiftMap = data.shiftMap || {}
      const shownDays = monthDays.slice(0, 3)
      const hasMoreDays = monthDays.length > 3
      const noteH = shownDays.length
        ? 110 + shownDays.length * 40 + (hasMoreDays ? 34 : 14)
        : 144

      ctx.save()
      this.roundRect(ctx, cardX, noteY, cardW, noteH, 28)
      ctx.fillStyle = theme.noteCardBg
      ctx.fill()
      ctx.lineWidth = 1.5
      ctx.strokeStyle = theme.noteCardStroke || 'rgba(255,255,255,0.18)'
      ctx.stroke()
      ctx.restore()

      // 本月班次统计行
      const statParts = [
        '早班 ' + (stats.early || 0),
        '中班 ' + (stats.mid || 0),
        '夜班 ' + (stats.night || 0),
        '休班 ' + (stats.rest || 0),
      ]
      if (data.monthHours > 0) {
        statParts.push('约 ' + data.monthHours + ' 小时')
      }
      ctx.textAlign = 'left'
      ctx.fillStyle = theme.noteTitle
      ctx.font = 'bold 27px sans-serif'
      ctx.fillText('本月统计', cardX + 32, noteY + 42)

      ctx.fillStyle = theme.noteText
      ctx.font = '600 25px sans-serif'
      ctx.fillText(statParts.join('  ·  '), cardX + 32, noteY + 80)

      if (shownDays.length) {
        let ly = noteY + 124
        ctx.font = '600 25px sans-serif'
        shownDays.forEach((d) => {
          const sh = shiftMap[d.date]
          const meta = sh ? SHIFT_META[sh] : null
          const suffix = meta
            ? isWorkShift(sh)
              ? '（当天' + meta.name + '）'
              : '（刚好休班）'
            : ''
          const text = '★  ' + d.shortDate + ' · ' + d.shortName + suffix
          ctx.fillStyle = theme.noteText
          ctx.fillText(text.slice(0, 26), cardX + 32, ly)
          ly += 40
        })
        if (hasMoreDays) {
          ctx.fillStyle = theme.noteMuted
          ctx.font = '600 23px sans-serif'
          ctx.fillText('等共 ' + monthDays.length + ' 个本月重要日子', cardX + 32, ly)
        }
      } else {
        ctx.fillStyle = theme.noteMuted
        ctx.font = '600 24px sans-serif'
        ctx.fillText('上班有数，休息安心 · 记得好好照顾自己', cardX + 32, noteY + 116)
      }

      // 4. 底部轻水印
      ctx.textAlign = 'center'
      ctx.fillStyle = theme.watermark
      ctx.font = '600 26px "Songti SC", "STSong", serif'
      ctx.fillText('念家时 · 排班纪念日', W / 2, H - 64)
    },

    roundRect(ctx, x, y, w, h, r) {
      ctx.beginPath()
      ctx.moveTo(x + r, y)
      ctx.arcTo(x + w, y, x + w, y + h, r)
      ctx.arcTo(x + w, y + h, x, y + h, r)
      ctx.arcTo(x, y + h, x, y, r)
      ctx.arcTo(x, y, x + w, y, r)
      ctx.closePath()
    },

    exportTempFile() {
      if (this._tempPath) return Promise.resolve(this._tempPath)
      if (!this._canvas) return Promise.reject(new Error('canvas not ready'))
      return new Promise((resolve, reject) => {
        wx.canvasToTempFilePath({
          canvas: this._canvas,
          width: W,
          height: H,
          destWidth: W,
          destHeight: H,
          fileType: 'png',
          quality: 1,
          success: (res) => {
            this._tempPath = res.tempFilePath
            resolve(res.tempFilePath)
          },
          fail: reject,
        })
      })
    },

    saveAlbum() {
      if (this.data.drawing) return
      this.exportTempFile()
        .then((filePath) => {
          wx.saveImageToPhotosAlbum({
            filePath,
            success: () => {
              wx.showToast({ title: '已存到相册，可直接设为锁屏壁纸', icon: 'none', duration: 2400 })
            },
            fail: (err) => {
              const msg = String((err && err.errMsg) || '').toLowerCase()
              if (msg.indexOf('auth deny') >= 0 || msg.indexOf('auth denied') >= 0 || msg.indexOf('authorize') >= 0) {
                wx.showModal({
                  title: '需要开启相册权限',
                  content: '请允许保存到相册，才能把排班壁纸存到手机里。',
                  confirmText: '去开启',
                  cancelText: '取消',
                  success: (m) => {
                    if (m.confirm) wx.openSetting({})
                  },
                })
              } else if (msg.indexOf('cancel') < 0) {
                wx.showToast({ title: '保存失败，请点「查看大图」长按保存', icon: 'none' })
              }
            },
          })
        })
        .catch(() => {
          wx.showToast({ title: '壁纸生成中，请稍后再试', icon: 'none' })
        })
    },

    previewBig() {
      if (this.data.drawing) return
      this.exportTempFile()
        .then((filePath) => {
          wx.previewImage({ urls: [filePath], current: filePath })
        })
        .catch(() => {
          wx.showToast({ title: '暂时打不开预览，请稍后再试', icon: 'none' })
        })
    },
  },
})
