/**
 * 给爸爸的一句硬话第一步:选「爸爸的样子」(契约 DadStoryKey,1-3 个多选)+ 语气三选
 * → 存 storage njs_dad_req,进 letter-preview?mode=dad(生成接口 POST /api/templates/dad/generate 在那边调用)
 */
const { DAD_STORIES, TONES } = require('../../utils/cards-data')

const DRAFT_KEY = 'njs_dad_req'
const MAX_STORIES = 3

Page({
  data: {
    stories: DAD_STORIES.map((text) => ({ text, on: false })),
    tones: TONES,
    tone: 'TEAR',
  },

  onLoad() {
    // 默认勾选前两条
    const stories = this.data.stories.map((s, i) => ({ ...s, on: i < 2 }))
    this.setData({ stories })
  },

  /** 爸爸的样子多选(1-3 条) */
  toggleStory(e) {
    const idx = e.currentTarget.dataset.idx
    const stories = this.data.stories
    const next = !stories[idx].on
    if (next && stories.filter((s) => s.on).length >= MAX_STORIES) {
      wx.showToast({ title: '最多选 ' + MAX_STORIES + ' 条', icon: 'none' })
      return
    }
    this.setData({ ['stories[' + idx + '].on']: next })
  },

  pickTone(e) {
    this.setData({ tone: e.currentTarget.dataset.key })
  },

  generate() {
    const stories = this.data.stories.filter((s) => s.on).map((s) => s.text)
    if (!stories.length) {
      wx.showToast({ title: '先点一个爸爸的样子', icon: 'none' })
      return
    }
    try {
      wx.setStorageSync(DRAFT_KEY, { stories, tone: this.data.tone })
    } catch (e) {
      // 存储失败不阻断,预览页用默认参数兜底
    }
    wx.navigateTo({ url: '/pages/letter-preview/letter-preview?mode=dad' })
  },
})
