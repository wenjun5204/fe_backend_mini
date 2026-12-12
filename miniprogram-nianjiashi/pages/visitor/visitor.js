/**
 * 访客落地页(免登录!整页零 ensureLogin——visitor 组 3 端点 noAuth,无 token 也能开)
 *
 * 双入口 onLoad:
 * - options.scene:分享 path(pages/visitor/visitor?scene=xx)带参直达
 * - options.q:扫普通二维码进入,decodeURIComponent 后从 URL 里取 scene 参数
 *   (utils/cards-data QR_LINK_MODE='url' 发布态,QR 内容 https://{QR_HOST}/p/{scene})
 * 无 scene / 格式不合法 → 空态引导去模板馆
 *
 * GET /api/visitor/cards/{scene} 展示公开部分(VisitorCardView,按 kind 组装渐变封面);
 * 隐藏内容区打码(渐隐 + 「🔒 点亮 3 颗心解锁」);点心 POST .../hearts(deviceId 取自
 * utils/device.js,逐颗点亮弹跳 + 「还差 N 颗 ❤️」提示;42900 点太快由网络层 toast);
 * hearts≥3 后 GET .../content 揭示(pop 去打码),深色转化 CTA(reLaunch 首页)。
 *
 * onShareAppMessage 恒返回不带 scene 的纯首页路径——防访客转发扩散他人 scene。
 */
const api = require('../../utils/api-cards')
const { getDeviceId } = require('../../utils/device')
const { fmtDot } = require('../../utils/cards-data')

/** scene 合法形态(与后端 SCENE_PATTERN 一致,前端先挡一层省一次网络) */
const SCENE_RE = /^[0-9a-zA-Z]{8,12}$/

/** 扫普通二维码:URL → scene 参数 */
function sceneFromQ(q) {
  let url = ''
  try {
    url = decodeURIComponent(q || '')
  } catch (e) {
    url = q || ''
  }
  const queryHit = url.match(/[?&]scene=([0-9a-zA-Z]{8,12})/)
  if (queryHit) return queryHit[1]
  const pathHit = url.match(/\/p\/([0-9a-zA-Z]{8,12})(?:[/?#]|$)/)
  return pathHit ? pathHit[1] : ''
}

/** VisitorCardView → 渐变封面视图(公开部分;渐变 class 与模板馆同表) */
function posterViewOf(view) {
  const p = view.publicPayload || {}
  if (view.templateKind === 'DAYS_CARD') {
    return {
      bg: p.styleKey === 'NIGHT' ? 'bg-night' : p.styleKey === 'MINT' ? 'bg-mint' : 'bg-sunset',
      kicker: '相伴时光',
      emoji: '',
      big: String(p.daysTogether || 1),
      unit: ' 天',
      title: '',
      sub: '“从 ' + fmtDot(p.startDate) + ' 到今天”',
      sub2: (p.relation || '朋友') + ' 想让您看看这个数字',
    }
  }
  if (view.templateKind === 'CAPSULE') {
    return {
      bg: 'bg-mint',
      kicker: '时光胶囊',
      emoji: '⏳',
      big: String(p.daysUntilOpen || 0),
      unit: ' 天后开箱',
      title: '',
      sub: p.coverHint || '',
      sub2: '开箱日 ' + fmtDot(p.openDate),
    }
  }
  if (view.templateKind === 'BIRTHDAY_CARD') {
    // 体面内容=关系+收藏的瞬间照片;祝福语点亮 3 心解锁(契约 v1.8.0)
    return {
      bg: p.styleKey === 'NIGHT' ? 'bg-night' : p.styleKey === 'MINT' ? 'bg-mint' : p.styleKey === 'WARM' ? 'bg-warm' : 'bg-sunset',
      kicker: p.kicker || '生日快乐',
      emoji: '🎂',
      big: '',
      unit: '',
      title: (p.relation || '家人') + '的生日福卡',
      sub: 'TA 把家人收藏的美好瞬间放进了这张卡',
      sub2: '',
      photos: p.photoUrls || [],
    }
  }
  if (view.templateKind === 'HARD_FOR_DAD') {
    return {
      bg: 'bg-dad',
      kicker: '替爸爸说的话',
      emoji: '👔',
      big: '',
      unit: '',
      title: '爸，这些话我替你说了',
      sub: (p.paragraphs && p.paragraphs[0]) || '',
      sub2: p.signText || '',
    }
  }
  if (view.templateKind === 'WEDDING_CARD') {
    return {
      bg: 'bg-wedding',
      kicker: '结婚纪念日',
      emoji: '💍',
      big: String(p.anniversaryYears || ''),
      unit: ' 周年',
      title: (p.anniversaryTitle ? p.anniversaryTitle + ' · ' : '') + '和' + (p.relation || '老伴') + '在一起',
      sub: '',
      sub2: '',
    }
  }
  // LETTER(深松烟夜色):标题+第一段即公开钩子,全文留作解锁
  return {
    bg: 'bg-night',
    kicker: '一封家书',
    emoji: '💌',
    big: '',
    unit: '',
    title: '写给' + (p.recipient || '妈妈') + '的信',
    sub: (p.paragraphs && p.paragraphs[0]) || '',
    sub2: p.signText || '',
  }
}

/** 根据收到的卡片拼装「记到我的日历」预填参数,把一次性访客沉淀为日历留存用户 */
function saveDayActionOf(view) {
  const p = (view && view.publicPayload) || {}
  const kind = view && view.templateKind
  if (kind === 'DAYS_CARD') {
    return {
      label: '把这个日子也记到我的日历',
      kind: 'TOGETHER',
      relation: p.relation || '老伴',
      date: p.startDate || '',
    }
  }
  if (kind === 'WEDDING_CARD') {
    return {
      label: '把这个纪念日也记到我的日历',
      kind: 'ANNIVERSARY',
      relation: p.relation || '老伴',
      date: '',
    }
  }
  if (kind === 'BIRTHDAY_CARD') {
    const rel = p.relation || '家人'
    return {
      label: '把' + rel + '的生日也记到我的日历',
      kind: 'BIRTHDAY',
      relation: rel,
      date: '',
    }
  }
  if (kind === 'CAPSULE') {
    return {
      label: '把开箱日也记到我的日历',
      kind: 'ANNIVERSARY',
      relation: '我自己',
      date: p.openDate || '',
    }
  }
  if (kind === 'HARD_FOR_DAD') {
    return {
      label: '把爸爸的生日也记到我的日历',
      kind: 'BIRTHDAY',
      relation: '爸爸',
      date: '',
    }
  }
  const target = p.recipient || '妈妈'
  return {
    label: '把' + target + '的生日也记到我的日历',
    kind: 'BIRTHDAY',
    relation: target,
    date: '',
  }
}

Page({
  data: {
    // 空态(noscene=无参数/gone=卡片不存在或已删)
    empty: false,
    emptyEmoji: '🖼️',
    emptyTitle: '',
    emptySub: '',
    // 卡片态
    scene: '',
    templateKind: '',
    teaser: '',
    pv: null,
    hearts: [
      { on: false },
      { on: false },
      { on: false },
    ],
    popIdx: 0,
    lockSub: '点亮 3 颗心即可查看 · 无需注册',
    heartPending: false,
    // 解锁态
    unlocked: false,
    hiddenParas: [],
    hiddenSign: '',
    hiddenLine: '',
    hiddenText: '',
    hiddenPhoto: '',
    hiddenBlessing: '',
    cta: null,
    saveDayAction: null,
  },

  onLoad(options) {
    options = options || {}
    let scene = options.scene || ''
    if (scene) {
      // 扫微信无限小程序码进入时 options.scene 可能带 URL 编码
      try {
        scene = decodeURIComponent(scene)
      } catch (e) {
        // 解码异常保留原值
      }
    }
    if (!scene && options.q) {
      scene = sceneFromQ(options.q)
    }
    if (!SCENE_RE.test(scene)) {
      this.showEmpty(
        '🖼️',
        '这里没有卡片',
        '从朋友的分享链接或海报二维码进来，才能看到 TA 给你的卡片'
      )
      return
    }
    this.setData({ scene })
    this.load()
  },

  load() {
    const deviceId = getDeviceId()
    this._deviceId = deviceId
    api
      .getVisitorCard(this.data.scene, deviceId)
      .then((view) => {
        const teaser = view.lockedTeaser || ''
        this.setData({
          empty: false,
          teaser,
          templateKind: view.templateKind || '',
          pv: posterViewOf(view),
          saveDayAction: saveDayActionOf(view),
        })
        if (view.unlocked) {
          // 同设备二次进入:直接进解锁态
          this.applyHearts(view.hearts)
          this.fetchContent()
        } else {
          this.applyHearts(view.hearts)
        }
      })
      .catch(() => {
        // 40400 卡片不存在/已删(网络层已 toast),落空态可去模板馆逛
        this.showEmpty('🫧', '卡片走丢了', '它可能已被删除，先去模板馆逛逛别的吧')
      })
  },

  showEmpty(emoji, title, sub) {
    this.setData({
      empty: true,
      emptyEmoji: emoji,
      emptyTitle: title,
      emptySub: sub,
    })
  },

  /** 服务端 hearts 数 → 3 颗心的点亮视图 */
  applyHearts(count) {
    const n = Math.max(0, Math.min(3, count || 0))
    this.setData({
      hearts: [1, 2, 3].map((i) => ({ on: i <= n })),
    })
  },

  /** 点心:POST hearts → 逐颗点亮弹跳 + 剩余提示;满 3 颗取隐藏内容 */
  tapHeart() {
    if (this.data.unlocked) {
      wx.showToast({ title: '已经解锁啦，往下滑看看', icon: 'none' })
      return
    }
    if (this.data.heartPending || !this.data.scene) return
    this.setData({ heartPending: true })
    api
      .lightHeart(this.data.scene, this._deviceId)
      .then((state) => {
        const n = state.hearts || 0
        this.setData({
          hearts: [1, 2, 3].map((i) => ({ on: i <= n })),
          popIdx: n,
          lockSub: state.unlocked ? '已解锁 · 无需注册，看完就好' : '还差 ' + (3 - n) + ' 颗心就能看',
        })
        setTimeout(() => {
          this.setData({ popIdx: 0 })
        }, 320)
        if (state.unlocked) {
          wx.showToast({ title: '已解锁 ✨', icon: 'none' })
          this.fetchContent()
        } else if (state.remainingHint) {
          wx.showToast({ title: state.remainingHint, icon: 'none' })
        }
      })
      .catch(() => {
        // 42900 点太快(网络层已 toast「点太快啦，歇一下再点」),静默恢复可点
      })
      .then(() => {
        this.setData({ heartPending: false })
      })
  },

  /** 满心后取隐藏内容(UnlockedContentResponse → 揭示视图 + 转化 CTA) */
  fetchContent() {
    api
      .getVisitorContent(this.data.scene, this._deviceId)
      .then((res) => {
        const h = (res && res.hiddenContent) || {}
        this.setData({
          unlocked: true,
          lockSub: '已解锁 · 无需注册，看完就好',
          hiddenParas: h.paragraphs || [],
          hiddenSign: h.signText || '',
          hiddenLine: h.hiddenLine || '',
          hiddenText: h.contentText || '',
          hiddenPhoto: h.photoUrl || '',
          hiddenBlessing: h.blessingText || '',
          cta: (res && res.ctaCopy) || null,
        })
      })
      .catch(() => {
        // 40900 等异常:网络层已 toast,下次 onShow 重进可重试
      })
  },

  /** 转化不再只回首页：按刚看过的卡片类型直达制作，生日福卡先记生日。 */
  createSimilar() {
    const routes = {
      LETTER: '/pages/letter-edit/letter-edit',
      DAYS_CARD: '/pages/days-card-edit/days-card-edit',
      CAPSULE: '/pages/capsule-edit/capsule-edit',
      BIRTHDAY_CARD: '/pages/day-edit/day-edit?kind=BIRTHDAY&from=visitor',
      HARD_FOR_DAD: '/pages/dad-card-edit/dad-card-edit',
      WEDDING_CARD: '/pages/wedding-card-edit/wedding-card-edit',
    }
    wx.navigateTo({ url: routes[this.data.templateKind] || '/pages/tpl/tpl' })
  },

  /** 次级转化:把卡片上的重要日子/人物预填进日子录入页,沉淀为留存用户 */
  saveToMyDays() {
    const act = this.data.saveDayAction
    if (!act) {
      wx.navigateTo({ url: '/pages/day-edit/day-edit?from=visitor' })
      return
    }
    const q = ['from=visitor']
    if (act.kind) q.push('kind=' + encodeURIComponent(act.kind))
    if (act.relation) q.push('relation=' + encodeURIComponent(act.relation))
    if (act.date) q.push('date=' + encodeURIComponent(act.date))
    wx.navigateTo({ url: '/pages/day-edit/day-edit?' + q.join('&') })
  },

  /** 空态 → 模板馆 */
  goTpl() {
    wx.navigateTo({ url: '/pages/tpl/tpl' })
  },

  /**
   * 访客页转发:恒纯首页路径,不带他人 scene——
   * 防止访客二次转发扩散别人卡片的解锁链路(卡片只该到收卡人手里)
   */
  onShareAppMessage() {
    return {
      title: '念家时 · 把重要的日子，记在心上',
      path: '/pages/days/days',
    }
  },
})
