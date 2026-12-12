/**
 * 模板馆 Tab(GET /api/templates 驱动,零硬编码模板文案):
 * 顶部节日卡横滑由 GET /api/festivals/due 驱动(0-7 天到期清单,服务端算 daysUntil;
 * 拉取失败回落模板 festivalDate 本地计算)→ 分类过滤 chips → 两列模板网格
 * → live 项点击弹半屏预览弹层(迷你成品卡按 kind 渐变渲染 + 特性标签)
 * 「🔔 上线提醒我」真实预约链路(v1.8.0):POST /api/festivals/reservations,
 * 再点 DELETE 取消(按钮态已预约/未预约);已预约态由 GET /api/festivals/reservations
 * 恢复;BIRTHDAY_CARD(live 无 makerPage)主按钮引导至日子 Tab(福卡唯一入口=日子详情)。
 * 模板缓存 storage njs_templates 10 分钟,列表秒开;预约/到期清单每次 onShow 实时拉。
 */
const { ensureLogin } = require('../../utils/request')
const { listTemplates } = require('../../utils/api-cards')
const fam = require('../../utils/api-family')
const {
  CATEGORY_TABS,
  BG_CLASS,
  LOCAL_LIVE_MAKERS,
  TPL_DEFAULT_CATALOG,
  TPL_CACHE_KEY,
  readTplFavMap,
  toggleTplFav,
} = require('../../utils/cards-data')

const LEGACY_CACHE_KEY = 'njs_templates'
const CACHE_KEY = TPL_CACHE_KEY
const CACHE_TTL = 10 * 60 * 1000

const DEFAULT_BY_KEY = {}
TPL_DEFAULT_CATALOG.forEach((item) => {
  DEFAULT_BY_KEY[item.key] = item
})

/** 距节日天数(负数=已过;仅 due 拉取失败时的本地回落算法) */
function daysTo(dateStr) {
  if (!dateStr) return -1
  const d = new Date(dateStr + 'T12:00:00')
  const t = new Date()
  t.setHours(12, 0, 0, 0)
  return Math.round((d - t) / 86400000)
}

/** 合并服务端清单与前端内置上线模板(防止旧版后端/旧缓存把已发布模板显示成未上线预约态) */
function normalizeCatalog(items) {
  const list = Array.isArray(items) && items.length ? items.slice() : []
  const seen = {}
  list.forEach((t) => {
    if (t && t.key) seen[t.key] = true
  })
  TPL_DEFAULT_CATALOG.forEach((def) => {
    if (!seen[def.key]) {
      list.push(def)
    }
  })
  return list.sort((a, b) => (Number(a.sort) || 999) - (Number(b.sort) || 999))
}

/** TemplateInfo → 展示视图(若前端已内置对应制作页,自动升级为已上线可用态) */
function tplView(t) {
  const def = DEFAULT_BY_KEY[t.key] || {}
  const defMeta = def.previewMeta || {}
  const rawMeta = t.previewMeta || {}
  const localMaker = LOCAL_LIVE_MAKERS[t.key] || ''
  const locallyLive = !!localMaker || t.key === 'BIRTHDAY_CARD'
  const upgradedFromStale = !t.live && locallyLive
  const m = upgradedFromStale
    ? Object.assign({}, rawMeta, defMeta)
    : Object.assign({}, defMeta, rawMeta)
  const live = locallyLive ? true : !!t.live
  const makerPage = t.makerPage || localMaker || ''
  const festivalLabel = t.festivalLabel || def.festivalLabel || ''
  return {
    key: t.key,
    name: t.name || def.name || '',
    category: t.category || def.category || 'FAMILY',
    live,
    makerPage,
    festivalDate: t.festivalDate || def.festivalDate || '',
    festivalLabel,
    festivalName: stripEmoji(festivalLabel),
    countText: '',
    bgClass: BG_CLASS[m.backgroundKey] || 'bg-night',
    emoji: m.emoji || '💌',
    sub: m.sub || '',
    usedLabel: m.usedLabel || '',
    kicker: m.kicker || '',
    sampleText: m.sampleText || '',
    feats: m.feats || [],
    stats: [m.usedLabel, m.durationLabel, m.freeLabel].filter(Boolean).join('  ·  '),
    hint: m.hint || '',
    /** 网格角标(预留字段;最终值按预约态在 applyItems/setReserved 里算) */
    badge: '',
  }
}

function stripEmoji(text) {
  const pure = String(text).replace(/[^一-龥A-Za-z0-9·]/g, '').trim()
  return pure || text
}

Page({
  data: {
    rail: [],
    tabs: CATEGORY_TABS,
    activeTab: '',
    grid: [],
    allItems: [],
    loading: true,
    /** templateKey → true(已预约上线提醒;GET /api/festivals/reservations 恢复) */
    reservedMap: {},
    /** templateKey → 收藏记录(前端本地 storage,「我的」页同步展示) */
    favMap: {},
    // 预览弹层
    sheetOpen: false,
    pv: null,
  },

  onLoad(options) {
    this._pendingOpenKey = options && options.open ? String(options.open) : ''
    try {
      wx.removeStorageSync(LEGACY_CACHE_KEY)
    } catch (e) {
      // 清理旧缓存失败不阻断
    }
  },

  onShow() {
    this.load()
  },

  onPullDownRefresh() {
    try {
      wx.removeStorageSync(CACHE_KEY)
      wx.removeStorageSync(LEGACY_CACHE_KEY)
    } catch (e) {
      // 清缓存失败也照常重拉
    }
    this.load()
  },

  load() {
    ensureLogin()
      .catch(() => {})
      .then(() => {
        const cached = this.readCache()
        const tplPromise = cached
          ? Promise.resolve(cached)
          : listTemplates()
              .then((res) => {
                const items = (res && res.items) || []
                if (items.length) {
                  this.writeCache(items)
                  return items
                }
                return TPL_DEFAULT_CATALOG
              })
              .catch(() => TPL_DEFAULT_CATALOG)
        // 模板走 10 分钟缓存;到期清单与我的预约每次实时(便宜且天天变)
        return Promise.all([
          tplPromise,
          fam.listDueFestivals().catch(() => null),
          fam.listMyReservations().catch(() => null),
        ]).then(([items, due, mine]) => {
          this.applyItems(normalizeCatalog(items), due, mine)
          wx.stopPullDownRefresh()
        })
      })
      .catch(() => {
        this.applyItems(TPL_DEFAULT_CATALOG, null, null)
        wx.stopPullDownRefresh()
      })
  },

  readCache() {
    try {
      const box = wx.getStorageSync(CACHE_KEY)
      if (box && box.items && Date.now() - box.t < CACHE_TTL) {
        return box.items
      }
    } catch (e) {
      // 读缓存失败走网络
    }
    return null
  },

  writeCache(items) {
    try {
      wx.setStorageSync(CACHE_KEY, { t: Date.now(), items })
    } catch (e) {
      // 写缓存失败不阻断
    }
  },

  /** 网格角标:节日名 > 已预约 > 预约 */
  badgeOf(v, reserved) {
    return v.festivalLabel || (!v.live ? (reserved ? '已预约' : '预约') : '')
  },

  /** 预览弹层主按钮文案(按 live/makerPage/预约态) */
  btnTextOf(v, reserved) {
    if (v.live) {
      return v.makerPage ? '✨ 开始制作' : '🎂 去做生日福卡'
    }
    return reserved ? '🔔 已预约 · 再点一下取消' : '🔔 上线提醒我'
  },

  /** 预览弹层次按钮文案(未收藏/已收藏双态) */
  btnLaterOf(fav) {
    return fav ? '已收藏 · 再点取消' : '先收藏'
  },

  /** 预约态 + 收藏态 → 视图(角标/主次按钮文案同步翻转) */
  withState(views, reservedMap, favMap) {
    return views.map((v) => {
      const reserved = !!reservedMap[v.key]
      const fav = !!(favMap && favMap[v.key])
      return Object.assign({}, v, {
        badge: this.badgeOf(v, reserved),
        btnText: this.btnTextOf(v, reserved),
        fav,
        btnLater: this.btnLaterOf(fav),
      })
    })
  },

  applyItems(items, due, mine) {
    const reservedMap = {}
    ;((mine && mine.items) || []).forEach((r) => {
      reservedMap[r.templateKey] = true
    })
    const favMap = readTplFavMap()
    const views = this.withState(items.map(tplView), reservedMap, favMap)
    const patch = {
      reservedMap,
      favMap,
      rail: this.railOf(views, due),
      allItems: views,
      grid: this.filterGrid(views, this.data.activeTab),
      loading: false,
    }
    if (this._pendingOpenKey) {
      const target = views.find((v) => v.key === this._pendingOpenKey)
      this._pendingOpenKey = ''
      if (target) {
        patch.sheetOpen = true
        patch.pv = target
      }
    } else if (this.data.sheetOpen && this.data.pv) {
      const cur = views.find((v) => v.key === this.data.pv.key)
      if (cur) patch.pv = cur
    }
    this.setData(patch)
  },

  /**
   * 节日横滑:GET /api/festivals/due(0-7 天,服务端 daysUntil)为准;
   * 拉取失败(due=null)回落模板 festivalDate 本地计算,保持横滑可用。
   */
  railOf(views, due) {
    const byKey = {}
    views.forEach((v) => {
      byKey[v.key] = v
    })
    if (due) {
      return (due.items || [])
        .filter((d) => byKey[d.templateKey])
        .sort((a, b) => a.daysUntil - b.daysUntil)
        .map((d) => {
          const v = byKey[d.templateKey]
          return {
            key: d.templateKey,
            bgClass: v.bgClass,
            emoji: d.emoji || v.emoji,
            festivalName: stripEmoji(d.festivalLabel || ''),
            name: v.name,
            usedLabel: v.usedLabel,
            countText: d.daysUntil === 0 ? '就是今天' : d.daysUntil + ' 天后',
          }
        })
    }
    return views
      .filter((v) => v.festivalDate && daysTo(v.festivalDate) >= 0)
      .sort((a, b) => daysTo(a.festivalDate) - daysTo(b.festivalDate))
      .map((v) => {
        const n = daysTo(v.festivalDate)
        return Object.assign({}, v, { countText: n === 0 ? '就是今天' : n + ' 天后' })
      })
  },

  filterGrid(views, cat) {
    return cat ? views.filter((v) => v.category === cat) : views
  },

  switchTab(e) {
    const key = e.currentTarget.dataset.key || ''
    this.setData({
      activeTab: key,
      grid: this.filterGrid(this.data.allItems, key),
    })
  },

  openPreview(e) {
    const key = e.currentTarget.dataset.key
    const view = this.data.allItems.find((v) => v.key === key)
    if (!view) return
    this.setData({ sheetOpen: true, pv: view })
  },

  closeSheet() {
    this.setData({ sheetOpen: false })
  },

  /**
   * 主按钮分流:
   * - live 有制作页 → 跳编辑页;
   * - live 无制作页(BIRTHDAY_CARD)→ 日子 Tab 引导(福卡唯一入口=日子详情,裁定修订);
   * - live=false → 真实预约/取消(POST / DELETE /api/festivals/reservations,幂等)
   */
  pvGo() {
    const pv = this.data.pv
    if (!pv) return
    if (pv.live) {
      if (pv.makerPage) {
        this.closeSheet()
        wx.navigateTo({
          url: '/' + pv.makerPage,
          fail: () => {
            wx.showToast({ title: '制作页马上就来，先逛逛别的', icon: 'none' })
          },
        })
        return
      }
      this.closeSheet()
      wx.switchTab({ url: '/pages/days/days' })
      wx.showToast({ title: '选一个生日日子，随时能做福卡', icon: 'none', duration: 2400 })
      return
    }
    if (this.data.reservedMap[pv.key]) {
      this.cancelReservation(pv)
    } else {
      this.reserve(pv)
    }
  },

  /** 🔔 上线提醒我:POST /api/festivals/reservations(templateKey,幂等) */
  reserve(pv) {
    if (this._busy) return
    this._busy = true
    fam
      .reserveFestival(pv.key)
      .then(() => {
        this._busy = false
        this.setReserved(pv.key, true)
        wx.showToast({ title: '已预约 · 上线时提醒你', icon: 'none' })
      })
      .catch(() => {
        // 40000/40100 文案由网络层统一 toast
        this._busy = false
      })
  },

  /** 再点取消:DELETE /api/festivals/reservations/{templateKey}(幂等) */
  cancelReservation(pv) {
    if (this._busy) return
    this._busy = true
    fam
      .cancelReservation(pv.key)
      .then(() => {
        this._busy = false
        this.setReserved(pv.key, false)
        wx.showToast({ title: '已取消预约，想约再点一下', icon: 'none' })
      })
      .catch(() => {
        this._busy = false
      })
  },

  /** 预约态翻转:reservedMap + 网格角标 + 弹层按钮文案同步更新 */
  setReserved(key, on) {
    const reservedMap = Object.assign({}, this.data.reservedMap)
    if (on) {
      reservedMap[key] = true
    } else {
      delete reservedMap[key]
    }
    const patch = (views) => this.withState(views, reservedMap, this.data.favMap)
    const pv =
      this.data.pv && this.data.pv.key === key ? patch([this.data.pv])[0] : this.data.pv
    this.setData({
      reservedMap,
      allItems: patch(this.data.allItems),
      grid: patch(this.data.grid),
      pv,
    })
  },

  /** 次按钮:收藏/取消收藏(live 与预约态都可收藏,「我的」页同步展示) */
  pvLater() {
    const pv = this.data.pv
    if (!pv) return
    const nowFav = toggleTplFav(pv)
    const favMap = readTplFavMap()
    const patch = (views) => this.withState(views, this.data.reservedMap, favMap)
    this.setData({
      favMap,
      allItems: patch(this.data.allItems),
      grid: patch(this.data.grid),
      pv: patch([pv])[0],
      sheetOpen: false,
    })
    wx.showToast({
      title: nowFav ? '已收藏，去「我的」查看' : '已取消收藏',
      icon: 'none',
    })
  },

  /** 转发模板馆给微信好友:若正打开预览弹层则直达对应模板 */
  onShareAppMessage() {
    const pv = this.data.sheetOpen && this.data.pv ? this.data.pv : null
    if (pv) {
      return {
        title: '给你看个好玩的卡片模板：「' + pv.name + '」',
        path: '/pages/tpl/tpl?open=' + encodeURIComponent(pv.key),
      }
    }
    return {
      title: '念家时模板馆 · 挑一份心意，做成卡片送给家人',
      path: '/pages/tpl/tpl',
    }
  },

  /** 分享到朋友圈(需同时实现 onShareAppMessage 才生效) */
  onShareTimeline() {
    const pv = this.data.sheetOpen && this.data.pv ? this.data.pv : null
    if (pv) {
      return {
        title: '用「念家时」做一张' + pv.name + '送给家人',
        query: 'open=' + encodeURIComponent(pv.key),
      }
    }
    return {
      title: '念家时 · 挑一份心意，做成卡片送给家人',
      query: 'from=timeline',
    }
  },
})
