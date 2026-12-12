/**
 * 结婚纪念日卡:从已记录的纪念日里选一个(须已补录年份)→ 服务端自动算出「N 周年」与称谓(银婚/金婚…)
 * → 写一句祝福 → POST /api/cards(kind=WEDDING_CARD) → POST share → poster 海报舞台
 * payload 仅提交 dayId/blessingText/styleKey;relation/anniversaryYears/anniversaryTitle 由服务端按纪念日填充。
 */
const api = require('../../utils/api-cards')
const { listDays } = require('../../utils/api-days')
const { ensureLogin } = require('../../utils/request')
const { WEDDING_BLESSINGS, markMadeToday } = require('../../utils/cards-data')
const { posterPageShare } = require('../../utils/share')

Page(
  Object.assign(
    {
      data: {
        loading: true,
        loadFailed: false,
        days: [],
        // 没补年份的纪念日数量(引导去补年份)
        noYearCount: 0,
        pickedId: null,
        picked: null,
        blessings: WEDDING_BLESSINGS,
        blessing: WEDDING_BLESSINGS[0],
        blessLen: WEDDING_BLESSINGS[0].length,
        submitting: false,
      },

      onShow() {
        this.load()
      },

      load() {
        this.setData({ loading: true, loadFailed: false })
        ensureLogin()
          .catch(() => {})
          .then(() => listDays())
          .then((res) => {
            const items = ((res && res.items) || []).filter((r) => r.kind === 'ANNIVERSARY')
            const usable = items.filter((r) => r.year && r.anniversaryNumber)
            const days = usable.map((r) => ({
              id: r.id,
              relation: r.relation || '老伴',
              years: r.anniversaryNumber,
              title: r.anniversaryTitle || '',
              label: r.anniversaryLabel || '结婚 ' + r.anniversaryNumber + ' 周年',
              dateText: r.year + '年' + r.month + '月' + r.day + '日',
            }))
            const pickedId = this.data.pickedId
            const stillThere = days.some((d) => d.id === pickedId)
            const next = stillThere ? pickedId : days.length ? days[0].id : null
            this.setData({
              days,
              noYearCount: items.length - usable.length,
              pickedId: next,
              picked: days.find((d) => d.id === next) || null,
              loading: false,
            })
          })
          .catch(() => {
            this.setData({ loading: false, loadFailed: true })
          })
      },

      pickDay(e) {
        const id = Number(e.currentTarget.dataset.id)
        this.setData({ pickedId: id, picked: this.data.days.find((d) => d.id === id) || null })
      },

      pickBlessing(e) {
        const text = e.currentTarget.dataset.text
        this.setData({ blessing: text, blessLen: text.length })
      },

      onBlessInput(e) {
        const text = e.detail.value || ''
        this.setData({ blessing: text, blessLen: text.length })
      },

      /** 去记一个结婚纪念日(日子页的提醒会在周年当天提醒) */
      goAdd() {
        wx.navigateTo({ url: '/pages/day-edit/day-edit' })
      },

      make() {
        if (this.data.submitting) return
        const picked = this.data.picked
        const blessing = (this.data.blessing || '').trim()
        if (!picked) {
          wx.showToast({ title: '先选一个结婚纪念日', icon: 'none' })
          return
        }
        if (!blessing || blessing.length > 40) {
          wx.showToast({ title: '祝福语要在 1 到 40 字之间', icon: 'none' })
          return
        }
        this.setData({ submitting: true })
        const payload = { dayId: picked.id, blessingText: blessing, styleKey: 'WEDDING' }
        api
          .createCard({ templateKind: 'WEDDING_CARD', payload })
          .then((card) => {
            const full = card && card.payload ? card : { templateKind: 'WEDDING_CARD', payload }
            return Promise.all([full, api.shareCard(card.id)])
          })
          .then(([card, share]) => {
            markMadeToday('WEDDING_CARD')
            this.setData({ submitting: false })
            const poster = this.selectComponent('#poster')
            if (poster) {
              poster.draw(card, share)
            }
          })
          .catch(() => {
            this.setData({ submitting: false })
          })
      },
    },
    posterPageShare()
  )
)
