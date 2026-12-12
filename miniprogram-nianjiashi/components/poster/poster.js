/**
 * 海报舞台组件:canvas 2d 绘制 750×1200 成品图 + 底部分享面板
 * 六套样式:LETTER 深夜星河 / DAYS_CARD 霞橘(按 styleKey) / CAPSULE 青金 /
 * BIRTHDAY_CARD 暖橘(v1.8.0,照片 1-3 张取第一张居中绘制) /
 * HARD_FOR_DAD 硬青(HARD_FOR_DAD 爸爸的话,信纸同版式) / WEDDING_CARD 砖红(N 周年大字)
 *
 * 页面用法:
 *   <poster id="poster" bindsharecfg="onShareCfg" />
 *   const poster = this.selectComponent('#poster')
 *   poster.draw(card, sceneInfo)
 *     card      = { templateKind: 'LETTER'|'DAYS_CARD'|'CAPSULE'|'BIRTHDAY_CARD'|'HARD_FOR_DAD'|'WEDDING_CARD', payload: {...} } (POST /api/cards 的回显)
 *     sceneInfo = { scene, pagePath } (POST /api/cards/{id}/share 的回显;缺失时 QR 用兜底内容)
 *   poster.saveToAlbum()  // 保存图片(按钮与外部均可调)
 * BIRTHDAY_CARD 的照片:payload 只存 momentIds,组件经 GET /api/days/{id}/moments
 * 解析首个瞬间 → photoUrl() 绝对地址 → canvas.createImage 拉图绘制(素材已删/拉取失败
 * 降级为蛋糕 emoji 占位,不阻断海报)。
 * 绘制完成后触发 sharecfg 事件({pagePath,title,imageUrl})——页面混入 utils/share.js
 * 的 posterPageShare() 后,微信好友转发卡片即带 scene 直达访客落地页。
 */
const {
  POSTER_GRADS,
  daysTogetherOf,
  daysUntilOf,
  fmtDot,
  QR_LINK_MODE,
  QR_HOST,
} = require('../../utils/cards-data')
const { SHARE_TITLES } = require('../../utils/share')
const fam = require('../../utils/api-family')
const { photoUrl } = require('../../utils/photo')
const qrcode = require('../../utils/qrcode')

/** 设计稿宽高(canvas 逻辑坐标系,wxss 侧 600rpx×960rpx 等比展示) */
const DW = 750
const DH = 1200

/** 按 kind 把卡片定稿组装为绘制视图(渐变/kicker/标题/大字/正文行/品牌 foot) */
function viewOf(card) {
  const kind = card.templateKind
  const p = card.payload || {}
  if (kind === 'DAYS_CARD') {
    return {
      grad: POSTER_GRADS[p.styleKey] || POSTER_GRADS.SUNSET,
      kicker: 'DAYS TOGETHER',
      title: '在一起的第 N 天',
      emoji: '',
      bigNum: String(daysTogetherOf(p.startDate)),
      bigUnit: ' 天',
      body: ['“从 ' + fmtDot(p.startDate) + ' 到今天”'],
      sign: '',
      foot: '做一张你们的',
    }
  }
  if (kind === 'CAPSULE') {
    return {
      grad: POSTER_GRADS.MINT,
      kicker: 'TIME CAPSULE',
      title: '一年后见',
      emoji: '🔒',
      bigNum: String(daysUntilOf(p.openDate)),
      bigUnit: ' 天后开启',
      body: p.coverHint ? [p.coverHint] : [],
      sign: '',
      foot: '亲手开启',
    }
  }
  if (kind === 'BIRTHDAY_CARD') {
    const mids = p.momentIds || []
    return {
      grad: POSTER_GRADS[p.styleKey === 'MINT' ? 'MINT' : 'WARM'],
      kicker: '🎂 HAPPY BIRTHDAY',
      title: '生日快乐',
      titleFont: 'bold 88px sans-serif',
      titleY: 250,
      sub: p.relation ? '祝' + p.relation : '',
      subY: 312,
      emoji: '🎂',
      emojiY: 600,
      bigNum: '',
      bigUnit: '',
      body: p.blessingText ? [p.blessingText] : [],
      bodyY: 915,
      sign: '',
      foot: '亲手做的生日福卡',
      photoQuery: p.dayId && mids.length ? { dayId: p.dayId, momentIds: mids } : null,
    }
  }
  if (kind === 'HARD_FOR_DAD') {
    // 爸爸的话:取前 3 句加引号,落款右下(与信纸同版式)
    const paras = p.paragraphs || []
    const shown = paras.slice(0, 3)
    const lines = shown.map((t, i) => {
      let line = t
      if (i === 0) line = '“' + line
      if (i === shown.length - 1) line = line + '”' + (paras.length > 3 ? '…' : '')
      return line
    })
    return {
      grad: POSTER_GRADS.DAD,
      kicker: 'FOR DAD',
      title: '爸，这些话我替你说了',
      titleFont: 'bold 50px sans-serif',
      emoji: '👔',
      bigNum: '',
      bigUnit: '',
      body: lines,
      bodyY: 470,
      sign: p.signText || '',
      foot: '爸爸没说出口的话',
    }
  }
  if (kind === 'WEDDING_CARD') {
    return {
      grad: POSTER_GRADS.WEDDING,
      kicker: 'ANNIVERSARY',
      title: p.anniversaryTitle || '结婚纪念日',
      titleFont: 'bold 64px sans-serif',
      sub: p.anniversaryYears ? ('和' + (p.relation || '老伴') + '的第 ' + p.anniversaryYears + ' 年') : ('和' + (p.relation || '老伴') + '的纪念日'),
      // 不放表情:沿用天数卡的「标题 → 副标题 → 大字 → 祝福」版式,避免表情与文字抢位
      emoji: '',
      bigNum: String(p.anniversaryYears || ''),
      bigUnit: ' 周年',
      body: p.blessingText ? [p.blessingText] : [],
      sign: '',
      foot: '一起走过的每一年',
    }
  }
  // LETTER(深夜星河):信文居中,取前 3 段加引号,落款右下
  const paras = p.paragraphs || []
  const shown = paras.slice(0, 3)
  const lines = shown.map((t, i) => {
    let line = t
    if (i === 0) line = '“' + line
    if (i === shown.length - 1) line = line + '”' + (paras.length > 3 ? '…' : '')
    return line
  })
  return {
    grad: POSTER_GRADS.NIGHT,
    kicker: '✉ A LETTER TO MOM',
    title: '写给' + (p.recipient || '妈妈') + '的信',
    emoji: '💌',
    bigNum: '',
    bigUnit: '',
    body: lines,
    sign: p.signText || '',
    foot: '看完这封信的结尾',
  }
}

/** 正文折行:每 22 字换行(设计 §2.3) */
function wrapText(text, max) {
  const lines = []
  let rest = String(text || '')
  // 两行能放下的文本均分成两行,避免末行只剩几个字的孤行
  if (rest.length > max && rest.length <= max * 2) {
    const half = Math.ceil(rest.length / 2)
    return [rest.slice(0, half), rest.slice(half)]
  }
  while (rest.length > max) {
    // 更长的文本按上限切分;若切完只剩 1-2 个字,把切点前移,让最后一行至少 3 个字
    let cut = max
    if (rest.length - cut <= 2 && rest.length > 3) {
      cut = rest.length - 3
    }
    lines.push(rest.slice(0, cut))
    rest = rest.slice(cut)
  }
  if (rest) lines.push(rest)
  return lines
}

Component({
  data: {
    visible: false,
    drawing: false,
    shareReady: false,
    scanReady: false,
    footText: '',
  },

  lifetimes: {
    detached() {
      this._canvas = null
    },
  },

  methods: {
    noop() {},

    close() {
      this.setData({ visible: false })
    },

    /** 打开舞台并绘制(对外主入口) */
    draw(card, sceneInfo) {
      const view = viewOf(card || {})
      this._card = card || {}
      this._scene = sceneInfo || {}
      this._canvas = null
      this._tempPath = ''
      const scanReady = QR_LINK_MODE === 'url' && !!QR_HOST && !!(sceneInfo && sceneInfo.scene)
      this.setData({ visible: true, drawing: true, shareReady: false, scanReady, footText: view.foot })
      wx.nextTick(() => {
        this.render(view)
      })
    },

    /** canvas 2d 实际绘制:设计坐标 750×1200 缩放到物理像素 */
    render(view) {
      const query = this.createSelectorQuery()
      query.select('#posterCanvas').fields({ node: true, size: true }).exec((res) => {
        const hit = res && res[0]
        if (!hit || !hit.node) {
          this.setData({ drawing: false })
          this.emitShareCfg()
          return
        }
        const canvas = hit.node
        const ctx = canvas.getContext('2d')
        const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
        const dpr = (info && info.pixelRatio) || 2
        canvas.width = hit.width * dpr
        canvas.height = hit.height * dpr
        // 设计坐标 → 物理像素(600rpx:750 与 960rpx:1200 同比例);setTransform 同时重置上次绘制的变换
        ctx.setTransform(canvas.width / DW, 0, 0, canvas.height / DH, 0, 0)
        // 清画布(同一组件多次绘制)
        ctx.clearRect(0, 0, DW, DH)
        this._canvas = canvas
        // 并行预备照片与真实小程序码(任一失败均静默降级,绝不阻塞绘制)
        Promise.all([
          this.preparePhoto(canvas, view),
          this.prepareWxacode(canvas, this._scene),
        ]).then(([v, wxacodeImg]) => {
          const finalView = wxacodeImg ? Object.assign({}, v, { wxacodeImg }) : v
          const scanReady = !!(wxacodeImg || (QR_LINK_MODE === 'url' && QR_HOST && this._scene && this._scene.scene))
          this.paint(ctx, finalView)
          this.setData({ drawing: false, scanReady })
          this.emitShareCfg()
        })
      })
    },

    /**
     * BIRTHDAY_CARD 照片预备:payload.momentIds 经素材池解析首个瞬间地址,
     * canvas.createImage 拉图(3s 超时);任一环节失败 resolve 原 view(emoji 占位降级)。
     */
    preparePhoto(canvas, view) {
      const q = view.photoQuery
      if (!q) {
        return Promise.resolve(view)
      }
      return fam
        .listDayMoments(q.dayId)
        .then((res) => {
          const items = (res && res.items) || []
          const hit = items.filter((m) => q.momentIds.indexOf(m.id) >= 0)[0]
          if (!hit) {
            return view
          }
          const url = photoUrl(hit.photoUrl || hit.photoId)
          return new Promise((resolve) => {
            const img = canvas.createImage()
            const timer = setTimeout(() => resolve(view), 3000)
            img.onload = () => {
              clearTimeout(timer)
              resolve(Object.assign({}, view, { photoImg: img }))
            }
            img.onerror = () => {
              clearTimeout(timer)
              resolve(view)
            }
            img.src = url
          })
        })
        .catch(() => view)
    },

    /** 预备后端签发的真实无限小程序码(3s 超时,503/网络失败静默返回 null 降级为普通二维码或品牌落版) */
    prepareWxacode(canvas, sceneInfo) {
      const scene = sceneInfo && sceneInfo.scene
      const customUrl = sceneInfo && sceneInfo.wxacodeUrl
      if (!customUrl && !scene) {
        return Promise.resolve(null)
      }
      const url = customUrl || photoUrl('/api/visitor/cards/' + encodeURIComponent(scene) + '/wxacode')
      return new Promise((resolve) => {
        const img = canvas.createImage()
        const timer = setTimeout(() => resolve(null), 3000)
        img.onload = () => {
          clearTimeout(timer)
          resolve(img)
        }
        img.onerror = () => {
          clearTimeout(timer)
          resolve(null)
        }
        img.src = url
      })
    },

    paint(ctx, view) {
      // ===== 背景渐变(四套样式) =====
      const grad = ctx.createLinearGradient(0, 0, DW, DH)
      grad.addColorStop(0, view.grad[0])
      grad.addColorStop(1, view.grad[1])
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, DW, DH)

      ctx.textAlign = 'center'
      ctx.textBaseline = 'alphabetic'

      // ===== 顶部 kicker / 标题 =====
      ctx.fillStyle = 'rgba(255,255,255,0.75)'
      ctx.font = 'bold 26px sans-serif'
      ctx.fillText(view.kicker, DW / 2, 128)

      ctx.fillStyle = '#ffffff'
      ctx.font = view.titleFont || 'bold 54px sans-serif'
      ctx.fillText(view.title, DW / 2, view.titleY || 198)

      // ===== 副题(BIRTHDAY_CARD 关系行,如「祝妈妈」) =====
      if (view.sub) {
        ctx.font = '32px sans-serif'
        ctx.fillText(view.sub, DW / 2, view.subY || 252)
      }

      // ===== 中部内容(emoji / 照片 / 天数大字) =====
      if (view.photoImg) {
        const size = 520
        const x = (DW - size) / 2
        const y = 340
        ctx.fillStyle = 'rgba(255,255,255,0.92)'
        this.roundRect(ctx, x - 8, y - 8, size + 16, size + 16, 30)
        ctx.fill()
        ctx.save()
        this.roundRect(ctx, x, y, size, size, 24)
        ctx.clip()
        ctx.drawImage(view.photoImg, x, y, size, size)
        ctx.restore()
      } else if (view.emoji) {
        ctx.font = '100px sans-serif'
        ctx.fillText(view.emoji, DW / 2, view.emojiY || 328)
      }
      if (view.bigNum) {
        ctx.fillStyle = '#ffffff'
        ctx.font = 'bold 170px Georgia, serif'
        ctx.fillText(view.bigNum, DW / 2, view.bigNumY || (view.emoji ? 470 : 430))
        ctx.font = 'bold 44px sans-serif'
        ctx.fillText(view.bigUnit, DW / 2, view.bigUnitY || (view.emoji ? 540 : 500))
      }

      // ===== 信文/正文(每行 22 字折行,居中) =====
      ctx.fillStyle = 'rgba(255,255,255,0.92)'
      ctx.font = '30px sans-serif'
      const bodyLines = []
      ;(view.body || []).forEach((t) => {
        wrapText(t, 22).forEach((l) => bodyLines.push(l))
      })
      let y = view.bodyY || (view.bigNum ? 640 : view.emoji ? 440 : 300)
      bodyLines.forEach((line) => {
        ctx.fillText(line, DW / 2, y)
        y += 56
      })

      // ===== 落款(LETTER,右下) =====
      if (view.sign) {
        ctx.textAlign = 'right'
        ctx.fillStyle = 'rgba(255,255,255,0.85)'
        ctx.font = '28px sans-serif'
        ctx.fillText(view.sign, DW - 60, y + 28)
        ctx.textAlign = 'center'
      }

      // ===== 底部品牌位 + 二维码 =====
      ctx.strokeStyle = 'rgba(255,255,255,0.25)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(110, 985)
      ctx.lineTo(DW - 110, 985)
      ctx.stroke()

      ctx.textAlign = 'left'
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 38px sans-serif'
      ctx.fillText('念家时', 60, 1065)
      ctx.fillStyle = 'rgba(255,255,255,0.65)'
      ctx.font = '24px sans-serif'
      ctx.fillText('把重要的日子，记在心上', 60, 1110)
      // 感恩信:AI 辅助标识随成品图(深度合成合规,分享后仍可见)
      const cardKind = this._card && this._card.templateKind
      if (cardKind === 'LETTER' || cardKind === 'HARD_FOR_DAD') {
        ctx.fillStyle = 'rgba(255,255,255,0.6)'
        ctx.font = '22px sans-serif'
        ctx.fillText(cardKind === 'LETTER' ? '信内容由 AI 辅助撰写' : '话由 AI 辅助撰写', 60, 1148)
      }

      this.paintQr(ctx, view)
    },

    /** 优先绘制后端签发的真实小程序码；次选普通链接二维码；都不可用时保留干净品牌落版。 */
    paintQr(ctx, view) {
      const scene = this._scene || {}
      const boxX = 490
      const boxY = 980
      const boxSize = 200
      ctx.fillStyle = '#ffffff'
      this.roundRect(ctx, boxX, boxY, boxSize, boxSize, 16)
      ctx.fill()

      if (view && view.wxacodeImg) {
        const pad = 12
        ctx.drawImage(view.wxacodeImg, boxX + pad, boxY + pad, boxSize - pad * 2, boxSize - pad * 2)
        return
      }

      const canScan = QR_LINK_MODE === 'url' && !!QR_HOST && !!scene.scene
      if (!canScan) {
        ctx.textAlign = 'center'
        ctx.fillStyle = '#1f1b24'
        ctx.font = 'bold 30px sans-serif'
        ctx.fillText('念家时', boxX + boxSize / 2, boxY + 88)
        ctx.fillStyle = '#777780'
        ctx.font = '21px sans-serif'
        ctx.fillText('微信转发查看', boxX + boxSize / 2, boxY + 126)
        return
      }

      const text = 'https://' + QR_HOST + '/p/' + scene.scene
      try {
        qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8']
        const qr = qrcode(0, 'M')
        qr.addData(text, 'Byte')
        qr.make()
        const n = qr.getModuleCount()
        const margin = 16
        const cell = (boxSize - margin * 2) / n
        ctx.fillStyle = '#1f1b24'
        for (let r = 0; r < n; r++) {
          for (let c = 0; c < n; c++) {
            if (qr.isDark(r, c)) {
              ctx.fillRect(boxX + margin + c * cell, boxY + margin + r * cell, cell + 0.5, cell + 0.5)
            }
          }
        }
      } catch (e) {
        // 矩阵异常时保留品牌框；微信好友转发链路不受影响
        ctx.textAlign = 'center'
        ctx.fillStyle = '#1f1b24'
        ctx.font = 'bold 26px sans-serif'
        ctx.fillText('微信转发查看', boxX + boxSize / 2, boxY + 108)
      }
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

    /** 导出临时图并广播分享配置(pagePath/title/imageUrl) */
    emitShareCfg() {
      const scene = this._scene || {}
      const kind = this._card && this._card.templateKind
      const payload = {
        pagePath: scene.pagePath || '',
        title: SHARE_TITLES[kind] || '念家时 · 把重要的日子，记在心上',
        imageUrl: '',
      }
      const canvas = this._canvas
      if (!canvas) {
        this.setData({ shareReady: true })
        this.triggerEvent('sharecfg', payload)
        return
      }
      wx.canvasToTempFilePath({
        canvas,
        success: (res) => {
          this._tempPath = res.tempFilePath || ''
          this.setData({ shareReady: true })
          this.triggerEvent('sharecfg', Object.assign({}, payload, { imageUrl: this._tempPath }))
        },
        fail: () => {
          this.setData({ shareReady: true })
          this.triggerEvent('sharecfg', payload)
        },
      })
    },

    /** 保存成品图到相册(质量门要求:canvasToTempFilePath + saveImageToPhotosAlbum) */
    saveToAlbum() {
      if (this.data.drawing || !this.data.shareReady) {
        wx.showToast({ title: '海报还没生成好，请稍等', icon: 'none' })
        return
      }
      const canvas = this._canvas
      if (!canvas) {
        wx.showToast({ title: '海报还没画好，稍等一下', icon: 'none' })
        return
      }
      wx.canvasToTempFilePath({
        canvas,
        success: (res) => {
          wx.saveImageToPhotosAlbum({
            filePath: res.tempFilePath,
            success: () => {
              // 保存即结束:关闭舞台并提示,避免弹窗留在原地让用户以为没保存成功
              this.close()
              wx.showToast({ title: '已保存到相册', icon: 'success' })
            },
            fail: (err) => {
              const msg = (err && err.errMsg) || ''
              if (msg.indexOf('auth') >= 0 || msg.indexOf('deny') >= 0) {
                wx.showModal({
                  title: '需要相册权限',
                  content: '在设置里允许保存到相册，海报才能存下来',
                  confirmText: '去设置',
                  success: (r) => {
                    if (r.confirm) {
                      wx.openSetting()
                    }
                  },
                })
              } else {
                wx.showToast({ title: '保存没成功，再试一次', icon: 'none' })
              }
            },
          })
        },
        fail: () => {
          wx.showToast({ title: '导出海报没成功，再试一次', icon: 'none' })
        },
      })
    },

    /** 分享面板按钮 */
    saveAlbum() {
      this.saveToAlbum()
    },

    /** 面对面仅在真实普通链接配置完成后开放。 */
    faceToFace() {
      if (!this.data.scanReady) {
        wx.showToast({ title: '当前请用微信转发或保存图片', icon: 'none' })
        return
      }
      wx.showToast({ title: '把这张海报给对面，扫码就能看', icon: 'none', duration: 2400 })
    },
  },
})
