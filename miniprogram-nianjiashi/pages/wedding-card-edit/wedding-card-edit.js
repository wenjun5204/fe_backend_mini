/**
 * 结婚纪念日卡(双模式保证零门槛可用):
 * - 模式一(saved):从已记下的带年份纪念日里直选(支持日子详情 ?dayId= 预选);
 * - 模式二(custom):没有记过纪念日也能直接选称呼 + 结婚日期,实时算出第 N 周年与婚龄称谓,
 *   可选「顺便记进我的纪念日」自动沉淀并接入后续周年提醒。
 * 出图链路:优先走服务端 POST /api/cards(WEDDING_CARD) + share 归档取扫码参数;
 * 若用户不存日子或远端暂未发版该模板接口,无缝回落本地直绘 750×1200 同款高清海报,保证 100% 可用。
 */
const api = require('../../utils/api-cards')
const { listDays, createDay } = require('../../utils/api-days')
const { ensureLogin } = require('../../utils/request')
const { EMOJI } = require('../../utils/days-data')
const {
  WEDDING_BLESSINGS,
  WEDDING_RELATIONS,
  pad2,
  todayStr,
  anniversaryTitleOf,
  calcAnniversaryYears,
  markMadeToday,
} = require('../../utils/cards-data')
const { posterPageShare } = require('../../utils/share')

function defaultWeddingDate() {
  const now = new Date()
  return now.getFullYear() - 5 + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate())
}

function parseDateParts(dateStr) {
  const p = String(dateStr || '').split('-')
  if (p.length !== 3) return null
  const year = Number(p[0])
  const month = Number(p[1])
  const day = Number(p[2])
  if (!year || !month || !day) return null
  return { year, month, day }
}

function buildCustomPreview(relation, dateStr) {
  const parts = parseDateParts(dateStr)
  const rel = (relation || '').trim() || '老伴'
  if (!parts) {
    return {
      relation: rel,
      years: 1,
      title: anniversaryTitleOf(1),
      dateText: '',
    }
  }
  const years = calcAnniversaryYears(parts.year, parts.month, parts.day)
  return {
    relation: rel,
    years,
    title: anniversaryTitleOf(years),
    dateText: parts.year + '年' + parts.month + '月' + parts.day + '日',
  }
}

Page(
  Object.assign(
    {
      data: {
        loading: true,
        /** saved: 从我的纪念日选 | custom: 直接填日期做 */
        mode: 'custom',
        days: [],
        noYearCount: 0,
        firstNoYearId: null,
        pickedId: null,
        picked: null,
        // 直接填日期表单
        relationChips: WEDDING_RELATIONS,
        relation: WEDDING_RELATIONS[0],
        isCustomRel: false,
        customRel: '',
        weddingDate: defaultWeddingDate(),
        today: todayStr(),
        saveToDays: true,
        // 统一预览对象(saved/custom 共用同一张砖红预览卡)
        preview: buildCustomPreview(WEDDING_RELATIONS[0], defaultWeddingDate()),
        // 祝福语
        blessings: WEDDING_BLESSINGS,
        blessing: WEDDING_BLESSINGS[0],
        blessLen: WEDDING_BLESSINGS[0].length,
        submitting: false,
      },

      onLoad(options) {
        this._entryDayId = options && options.dayId ? Number(options.dayId) : null
        this._userPickedMode = false
      },

      onShow() {
        this.load()
      },

      load() {
        this.setData({ loading: true })
        ensureLogin()
          .catch(() => {})
          .then(() => listDays({ silent: true }))
          .then((res) => {
            const items = ((res && res.items) || []).filter((r) => r.kind === 'ANNIVERSARY')
            const usable = items.filter((r) => r.year)
            const noYearItems = items.filter((r) => !r.year)
            const days = usable.map((r) => {
              const years = r.anniversaryNumber || calcAnniversaryYears(r.year, r.month, r.day)
              const title = r.anniversaryTitle || anniversaryTitleOf(years)
              return {
                id: r.id,
                relation: r.relation || '老伴',
                years,
                title,
                label: r.anniversaryLabel || (title ? title + ' · ' + years + ' 周年' : '结婚 ' + years + ' 周年'),
                dateText: r.year + '年' + r.month + '月' + r.day + '日',
              }
            })

            let nextId = this.data.pickedId
            if (this._entryDayId && days.some((d) => d.id === this._entryDayId)) {
              nextId = this._entryDayId
            } else if (!days.some((d) => d.id === nextId)) {
              nextId = days.length ? days[0].id : null
            }
            const picked = days.find((d) => d.id === nextId) || null

            // 若是从无年份的纪念日详情进来的,顺手把称呼预填进直接模式,减少输入
            let relation = this.data.relation
            let isCustomRel = this.data.isCustomRel
            let customRel = this.data.customRel
            if (this._entryDayId && !picked) {
              const rawMatch = noYearItems.find((r) => r.id === this._entryDayId)
              if (rawMatch && rawMatch.relation) {
                if (WEDDING_RELATIONS.indexOf(rawMatch.relation) >= 0) {
                  relation = rawMatch.relation
                  isCustomRel = false
                  customRel = ''
                } else {
                  isCustomRel = true
                  customRel = rawMatch.relation
                }
              }
            }

            const mode = days.length
              ? this._userPickedMode
                ? this.data.mode
                : 'saved'
              : 'custom'
            const activeRel = isCustomRel ? customRel : relation
            const preview =
              mode === 'saved' && picked
                ? {
                    relation: picked.relation,
                    years: picked.years,
                    title: picked.title,
                    dateText: picked.dateText,
                  }
                : buildCustomPreview(activeRel, this.data.weddingDate)

            this.setData({
              days,
              noYearCount: noYearItems.length,
              firstNoYearId: noYearItems.length ? noYearItems[0].id : null,
              pickedId: nextId,
              picked,
              mode,
              relation,
              isCustomRel,
              customRel,
              preview,
              loading: false,
            })
          })
          .catch(() => {
            // 列表拉取失败不阻塞:直接展示「直接填日期」模式,保证随时能做卡
            this.setData({
              days: [],
              mode: 'custom',
              preview: buildCustomPreview(this.currentRelation(), this.data.weddingDate),
              loading: false,
            })
          })
      },

      currentRelation() {
        return (this.data.isCustomRel ? this.data.customRel : this.data.relation || '').trim()
      },

      syncPreview(override) {
        const st = Object.assign({}, this.data, override || {})
        if (st.mode === 'saved' && st.picked) {
          return {
            relation: st.picked.relation,
            years: st.picked.years,
            title: st.picked.title,
            dateText: st.picked.dateText,
          }
        }
        const rel = st.isCustomRel ? st.customRel : st.relation
        return buildCustomPreview(rel, st.weddingDate)
      },

      switchMode(e) {
        const mode = e.currentTarget.dataset.mode
        if (!mode || mode === this.data.mode) return
        if (mode === 'saved' && !this.data.days.length) return
        this._userPickedMode = true
        this.setData({
          mode,
          preview: this.syncPreview({ mode }),
        })
      },

      pickDay(e) {
        const id = Number(e.currentTarget.dataset.id)
        const picked = this.data.days.find((d) => d.id === id) || null
        this.setData({
          pickedId: id,
          picked,
          preview: this.syncPreview({ mode: 'saved', picked }),
        })
      },

      pickRelation(e) {
        const rel = e.currentTarget.dataset.rel
        if (rel === '__custom__') {
          this.setData({
            isCustomRel: true,
            preview: this.syncPreview({ isCustomRel: true }),
          })
          return
        }
        this.setData({
          relation: rel,
          isCustomRel: false,
          preview: this.syncPreview({ relation: rel, isCustomRel: false }),
        })
      },

      onCustomRelInput(e) {
        const val = (e.detail.value || '').slice(0, 12)
        this.setData({
          customRel: val,
          preview: this.syncPreview({ isCustomRel: true, customRel: val }),
        })
      },

      onDateChange(e) {
        const weddingDate = e.detail.value
        this.setData({
          weddingDate,
          preview: this.syncPreview({ weddingDate }),
        })
      },

      onSaveToggle(e) {
        this.setData({ saveToDays: !!e.detail.value })
      },

      pickBlessing(e) {
        const text = e.currentTarget.dataset.text
        this.setData({ blessing: text, blessLen: text.length })
      },

      onBlessInput(e) {
        const text = e.detail.value || ''
        this.setData({ blessing: text, blessLen: text.length })
      },

      /** 去给缺少起始年份的纪念日补记年份 */
      goFixYear() {
        const id = this.data.firstNoYearId
        if (id) {
          wx.navigateTo({ url: '/pages/day-edit/day-edit?id=' + id })
          return
        }
        wx.navigateTo({ url: '/pages/day-edit/day-edit?kind=ANNIVERSARY' })
      },

      make() {
        if (this.data.submitting) return
        const blessing = (this.data.blessing || '').trim()
        if (!blessing || blessing.length > 40) {
          wx.showToast({ title: '祝福语要在 1 到 40 字之间', icon: 'none' })
          return
        }

        const isSaved = this.data.mode === 'saved' && !!this.data.picked
        let relation = ''
        let years = 1
        let title = ''
        let dateParts = null

        if (isSaved) {
          relation = this.data.picked.relation || '老伴'
          years = this.data.picked.years
          title = this.data.picked.title || anniversaryTitleOf(years)
        } else {
          relation = this.currentRelation()
          if (!relation || relation.length > 12) {
            wx.showToast({ title: '先写个 1 到 12 字的称呼吧', icon: 'none' })
            return
          }
          dateParts = parseDateParts(this.data.weddingDate)
          if (!dateParts) {
            wx.showToast({ title: '请先选择结婚日期', icon: 'none' })
            return
          }
          years = calcAnniversaryYears(dateParts.year, dateParts.month, dateParts.day)
          title = anniversaryTitleOf(years)
        }

        this.setData({ submitting: true })

        const localCard = {
          templateKind: 'WEDDING_CARD',
          payload: {
            relation,
            anniversaryYears: years,
            anniversaryTitle: title,
            blessingText: blessing,
            styleKey: 'WEDDING',
          },
        }

        const drawPoster = (card, share) => {
          markMadeToday('WEDDING_CARD')
          this.setData({ submitting: false })
          const poster = this.selectComponent('#poster')
          if (poster) {
            poster.draw(card, share || null)
          }
        }

        // 解析可归档的 dayId(已有纪念日直接用;直接填日期且开启「顺便记进纪念日」则自动存一条)
        const resolveDayId = () => {
          if (isSaved) {
            return Promise.resolve(this.data.picked.id)
          }
          if (!this.data.saveToDays || !dateParts) {
            return Promise.resolve(null)
          }
          return ensureLogin()
            .catch(() => {})
            .then(() =>
              createDay(
                {
                  relation,
                  emoji: EMOJI[relation] || '💍',
                  kind: 'ANNIVERSARY',
                  calendarType: 'SOLAR',
                  year: dateParts.year,
                  month: dateParts.month,
                  day: dateParts.day,
                  visibility: 'FAMILY',
                  reminders: [],
                },
                { silent: true }
              )
            )
            .then((created) => (created && created.id ? created.id : null))
            .catch(() => null)
        }

        resolveDayId()
          .then((dayId) => {
            if (!dayId) {
              drawPoster(localCard, null)
              return
            }
            const payload = { dayId, blessingText: blessing, styleKey: 'WEDDING' }
            return api
              .createCard({ templateKind: 'WEDDING_CARD', payload }, { silent: true })
              .then((card) => {
                const full = card && card.payload ? card : localCard
                return api
                  .shareCard(card.id)
                  .catch(() => null)
                  .then((share) => drawPoster(full, share))
              })
              .catch(() => {
                // 远端尚未发版 WEDDING_CARD 接口或网络异常:无缝回落本地直绘海报
                drawPoster(localCard, null)
              })
          })
          .catch(() => {
            drawPoster(localCard, null)
          })
      },
    },
    posterPageShare()
  )
)
