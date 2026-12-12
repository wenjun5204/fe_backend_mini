/**
 * 卡片引擎前端常量与展示视图组装
 * 与后端 TemplateCatalog/LetterTextLib 的可选项双端各持一份
 * (契约枚举为准:TemplateKey/TemplateCategory/StoryKey/LetterTone/CapsuleType/CapsuleOpenRule/styleKey)。
 */

/**
 * 海报扫码配置：
 * - 'path'(默认)：不把 pagePath 文本伪装成二维码，海报保留品牌落版，主链路走微信好友转发；
 * - 'url'(运营配置完成后切换)：公众平台「扫普通二维码进入小程序」配置 https://{QR_HOST}/p/ 前缀
 *   → pages/visitor/visitor，QR 内容为 https://{QR_HOST}/p/{scene}，options.q 带参进入。
 */
const QR_LINK_MODE = 'path'
const QR_HOST = ''

/** 感恩信 · 写给谁(点选为主,「自定义」走弹窗输入兜底;契约 recipient 1-12 字) */
const RECIPIENT_CHIPS = ['妈妈', '奶奶', '外婆', '婆婆']

/** 5 个固定故事素材(与契约 StoryKey 枚举逐一对应,不可增删改字) */
const STORIES = [
  '她总给我留饭',
  '送我上学那些年',
  '她爱唠叨但都是好意',
  '她一个人把我带大',
  '我离家后她学会视频',
]

/** 语气三选(契约 LetterTone) */
const TONES = [
  { key: 'TEAR', emoji: '🥹', name: '戳泪点', desc: '看到会哭' },
  { key: 'FUN', emoji: '😄', name: '幽默', desc: '笑着笑着哭了' },
  { key: 'CALM', emoji: '🕊️', name: '平淡', desc: '克制的深情' },
]

/** 天数卡 · 关系(契约 relation 1-12 字,含 emoji) */
const DAY_RELATION_CHIPS = ['恋人 ❤️', '结婚 💍', '闺蜜 🌸', '好友 🤝']

/** 天数卡样式三选(契约 styleKey;霞橘/深夜星河/薄荷清晨,对齐原型) */
const CARD_STYLES = [
  { key: 'SUNSET', name: '霞橘渐变 🌅', gradClass: 'bg-sunset' },
  { key: 'NIGHT', name: '深夜星河 🌌', gradClass: 'bg-night' },
  { key: 'MINT', name: '薄荷清晨 🌿', gradClass: 'bg-mint' },
]

/** 胶囊类型(契约 CapsuleType) */
const CAPSULE_TYPES = [
  { key: 'SELF', name: '给未来的自己', desc: '一年后自己开' },
  { key: 'PARTNER', name: '给未来的 TA', desc: 'TA 扫码开箱' },
]

/** 开箱规则(契约 CapsuleOpenRule;ONE_YEAR_LATER 服务端算,其余前端选未来日期) */
const CAPSULE_OPEN_RULES = [
  { key: 'ONE_YEAR_LATER', name: '一年后', needDate: false },
  { key: 'GAOKAO_SCORE_DAY', name: '高考出分日', needDate: true },
  { key: 'WEDDING_ANNIVERSARY', name: '结婚纪念日', needDate: true },
  { key: 'BABY_18', name: '宝宝 18 岁', needDate: true },
]

/** 封面提示语预置(开箱人第一眼;契约 coverHint 1-40 字,可自定义) */
const COVER_HINTS = ['"一年不见，你还挺想我吧"', '"立个 flag 在这儿了"', '"到日子了，回来开箱"']

const KIND_LABEL = {
  LETTER: '给妈妈的感恩信',
  DAYS_CARD: '相伴天数卡',
  CAPSULE: '时光胶囊邀请函',
  BIRTHDAY_CARD: '生日福卡',
  HARD_FOR_DAD: '给爸爸的一句硬话',
  WEDDING_CARD: '结婚纪念日卡',
}

/** 给爸爸的一句硬话 · 爸爸的样子(契约 DadStoryKey 枚举,与服务端 DadTextLib 同源) */
const DAD_STORIES = [
  '他总说家里都好不用惦记',
  '送我上车他一句话不说',
  '好东西他从来舍不得用',
  '我打电话他只问钱够不够',
  '他偷偷学会用手机看我的动态',
]

/** 结婚纪念日卡 · 祝福语预选(1-40 字;也可自己写) */
const WEDDING_BLESSINGS = [
  '往后每一年，都一起慢慢走。',
  '柴米油盐这么多年，还好身边是你。',
  '下一个周年，还想和你一起过。',
]

/** 结婚纪念日卡 · 称呼快选(1-12 字) */
const WEDDING_RELATIONS = ['老伴', '爱人', '老公', '老婆', '爸妈']

/** 结婚周年称谓库(25 条,与后端 AnniversaryTitleLib 1:1 同源) */
const ANNIVERSARY_TITLES = {
  1: '纸婚',
  2: '棉婚',
  3: '皮婚',
  4: '花果婚',
  5: '木婚',
  6: '铁婚',
  7: '铜婚',
  8: '陶婚',
  9: '柳婚',
  10: '锡婚',
  11: '钢婚',
  12: '丝婚',
  13: '花边婚',
  14: '象牙婚',
  15: '水晶婚',
  20: '瓷婚',
  25: '银婚',
  30: '珍珠婚',
  35: '珊瑚婚',
  40: '红宝石婚',
  45: '蓝宝石婚',
  50: '金婚',
  55: '翡翠婚',
  60: '钻石婚',
  70: '白金婚',
}

function anniversaryTitleOf(years) {
  return ANNIVERSARY_TITLES[Number(years)] || ''
}

/**
 * 计算结婚纪念日卡展示的周年数:
 * - 当年尚未到/就是今天/当年已过 → 当年周年数 (ty - y,至少 1),符合直觉(如 1986.10.18 在 2026 年展示 40 周年·红宝石婚);
 * - 若跨年且下一个纪念日在 30 天内(如 12 月为来年 1 月纪念日提前做卡)→ 展示即将迎来的下一年周年数 (ty + 1 - y)。
 */
function calcAnniversaryYears(year, month, day, now) {
  const y = Number(year)
  const m = Number(month)
  const d = Number(day)
  if (!y || !m || !d) return 1
  const today = now ? new Date(now.getTime()) : new Date()
  today.setHours(12, 0, 0, 0)
  const ty = today.getFullYear()
  const nextYearDate = new Date(ty + 1, m - 1, d, 12, 0, 0, 0)
  const daysToNextYear = Math.round((nextYearDate - today) / 86400000)
  if (daysToNextYear >= 0 && daysToNextYear <= 30) {
    return Math.max(1, ty + 1 - y)
  }
  return Math.max(1, ty - y)
}

/** 已随小程序前端发布的全部上线模板制作页(防止远端旧版接口或旧缓存把已上线模板误判为预约态) */
const LOCAL_LIVE_MAKERS = {
  LETTER: 'pages/letter-edit/letter-edit',
  DAYS_CARD: 'pages/days-card-edit/days-card-edit',
  CAPSULE: 'pages/capsule-edit/capsule-edit',
  HARD_FOR_DAD: 'pages/dad-card-edit/dad-card-edit',
  WEDDING_CARD: 'pages/wedding-card-edit/wedding-card-edit',
}

/** 模板馆完整兜底清单(与后端 TemplateCatalog 1:1 对应,接口异常时保证 6 张模板全部可用) */
const TPL_DEFAULT_CATALOG = [
  {
    key: 'LETTER',
    name: '给妈妈的感恩信',
    category: 'FESTIVAL',
    live: true,
    sort: 10,
    festivalDate: '2027-05-09',
    festivalLabel: '母亲节 🌷',
    makerPage: 'pages/letter-edit/letter-edit',
    previewMeta: {
      kicker: 'A LETTER TO MOM',
      emoji: '💌',
      sampleText: '妈，这些年您总给我留饭，我离家以后，您学会了视频…',
      backgroundKey: 'NIGHT',
      sub: '根据你选的故事替你代笔，写完直接生成信纸海报',
      feats: ['选你们的故事', '替你代笔', '逐句可改', '一键出海报'],
      usedLabel: '12.4 万人已写',
      durationLabel: '约 3 分钟',
      freeLabel: '✅ 免费',
      hint: '母亲节前 3 天做的人最多，现在做正合适',
    },
  },
  {
    key: 'DAYS_CARD',
    name: '相伴天数卡',
    category: 'COUPLE',
    live: true,
    sort: 20,
    festivalDate: null,
    festivalLabel: null,
    makerPage: 'pages/days-card-edit/days-card-edit',
    previewMeta: {
      kicker: 'DAYS TOGETHER',
      emoji: '💕',
      sampleText: '从 2019.10.22 到今天，第 2480 天',
      backgroundKey: 'SUNSET',
      sub: '在一起的第 N 天，每天自动 +1，永不过期',
      feats: ['三种渐变样式', '数字每天 +1', '扫码可看'],
      usedLabel: '8.1 万人已做',
      durationLabel: '约 1 分钟',
      freeLabel: '✅ 免费',
      hint: '情侣和已婚的最爱，发朋友圈自带话题',
    },
  },
  {
    key: 'CAPSULE',
    name: '时光胶囊邀请函',
    category: 'FUN',
    live: true,
    sort: 30,
    festivalDate: null,
    festivalLabel: null,
    makerPage: 'pages/capsule-edit/capsule-edit',
    previewMeta: {
      kicker: 'TIME CAPSULE',
      emoji: '⏳',
      sampleText: '这里面有一句话，和一张你等着看的照片。',
      backgroundKey: 'MINT',
      sub: '写一段话 + 放一张照片，封存到指定日子，生成开箱邀请函',
      feats: ['指定开箱日', '邀请 TA 扫码', '开箱日自动提醒'],
      usedLabel: '3.6 万人埋下了',
      durationLabel: '约 2 分钟',
      freeLabel: '✅ 免费',
      hint: '埋下的那天起，TA 就有了一个盼头',
    },
  },
  {
    key: 'BIRTHDAY_CARD',
    name: '生日福卡',
    category: 'FAMILY',
    live: true,
    sort: 40,
    festivalDate: null,
    festivalLabel: null,
    makerPage: null,
    previewMeta: {
      kicker: 'HAPPY BIRTHDAY',
      emoji: '🎂',
      sampleText: '祝妈妈生日快乐，天天都有好心情。',
      backgroundKey: 'VIOLET',
      sub: '家人生日当天，自动提醒你生成专属福卡',
      feats: ['生日当天提醒', '家人可见', '收到的人可回 ❤️'],
      usedLabel: '2.9 万人已送',
      durationLabel: '约 1 分钟',
      freeLabel: '✅ 免费',
      hint: '选一个记下的生日，随时能做专属福卡',
    },
  },
  {
    key: 'HARD_FOR_DAD',
    name: '给爸爸的一句硬话',
    category: 'FAMILY',
    live: true,
    sort: 50,
    festivalDate: '2027-06-20',
    festivalLabel: '父亲节 👔',
    makerPage: 'pages/dad-card-edit/dad-card-edit',
    previewMeta: {
      kicker: 'FOR DAD',
      emoji: '👔',
      sampleText: '爸，这些话我替你说了。',
      backgroundKey: 'DAD',
      sub: '父爱无言，帮你把他没说出口的翻译出来',
      feats: ['父亲节限定', '替你代笔', '一键出海报'],
      usedLabel: '2.3 万人已写',
      durationLabel: '约 2 分钟',
      freeLabel: '✅ 免费',
      hint: '替爸爸把心里的话说出来，随时能送给他',
    },
  },
  {
    key: 'WEDDING_CARD',
    name: '结婚纪念日卡',
    category: 'COUPLE',
    live: true,
    sort: 60,
    festivalDate: '2027-08-08',
    festivalLabel: '七夕 🌌',
    makerPage: 'pages/wedding-card-edit/wedding-card-edit',
    previewMeta: {
      kicker: 'ANNIVERSARY',
      emoji: '💍',
      sampleText: '红宝石婚 · 一起走过 40 年。',
      backgroundKey: 'WEDDING',
      sub: 'N 周年自动匹配称谓（银婚/金婚/红宝石婚…）',
      feats: ['周年称谓自动配', '可直选或填日期', '一键出海报'],
      usedLabel: '1.8 万人已做',
      durationLabel: '约 1 分钟',
      freeLabel: '✅ 免费',
      hint: '记住结婚日，周年当天自动提醒',
    },
  },
]

/** 「给爸爸的一句硬话」本地兜底文案(与后端 DadTextLib 同源;仅当远端尚未发版该接口时无缝兜底) */
const DAD_LOCAL_OPENINGS = [
  '孩子，爸嘴笨，有些话一直没说出口。',
  '孩子，这些话爸在心里记了很久。',
]
const DAD_LOCAL_STORIES = {
  他总说家里都好不用惦记: [
    '爸总跟你们说家里都好，其实是怕你们分心。',
    '电话里那句「都好」，是爸不想让你们担心。',
  ],
  送我上车他一句话不说: [
    '每次送你们上车，爸不说话，是怕一开口就想留人。',
    '爸站在车窗外不说话，回去的路要走很久。',
  ],
  好东西他从来舍不得用: [
    '你们买回来的东西，爸都收着，想你们的时候拿出来看看。',
    '不是爸不爱用，是觉得你们挣钱不容易。',
  ],
  我打电话他只问钱够不够: [
    '爸只会问钱够不够，别的话翻来覆去想，也没说出口。',
    '问钱，是爸唯一学会的关心人的办法。',
  ],
  他偷偷学会用手机看我的动态: [
    '爸学着用手机，就为了看看你们最近过得怎么样。',
    '你们发的每一条，爸都看过，只是从来不点赞。',
  ],
}
const DAD_LOCAL_CLOSINGS = {
  TEAR: [
    '爸不说想你们，可每次你们回家，爸都高兴得睡不着。',
    '往后的日子，爸不催你们，只盼你们平平安安。',
  ],
  FUN: [
    '行了，就说这么多，电话费挺贵的，回家吃饭。',
    '爸的关心就到这儿，下次回来给你们做拿手菜。',
  ],
  CALM: [
    '爸没什么要求，你们把自己的日子过好就行。',
    '家里有爸在，你们在外照顾好自己。',
  ],
}

function buildLocalDadLetter(stories, tone) {
  const picked = Array.isArray(stories) && stories.length ? stories.slice(0, 3) : [DAD_STORIES[0]]
  const paragraphs = [
    { variants: DAD_LOCAL_OPENINGS, selected: DAD_LOCAL_OPENINGS[0] },
  ]
  picked.forEach((key) => {
    const vars = DAD_LOCAL_STORIES[key]
    if (vars && vars.length) {
      paragraphs.push({ variants: vars, selected: vars[0] })
    }
  })
  const closeVars = DAD_LOCAL_CLOSINGS[tone] || DAD_LOCAL_CLOSINGS.TEAR
  paragraphs.push({ variants: closeVars, selected: closeVars[0] })
  return {
    source: 'LOCAL_FALLBACK',
    paragraphs,
    signText: '—— 爸爸',
  }
}

/** 模板分类 Tab(契约 TemplateCategory) */
const CATEGORY_TABS = [
  { key: '', name: '全部' },
  { key: 'FESTIVAL', name: '节日' },
  { key: 'FAMILY', name: '家人' },
  { key: 'COUPLE', name: '情侣' },
  { key: 'FUN', name: '整活' },
]

/** previewMeta.backgroundKey → 渐变 class(TemplateCatalog 六键) */
const BG_CLASS = {
  NIGHT: 'bg-night',
  SUNSET: 'bg-sunset',
  MINT: 'bg-mint',
  VIOLET: 'bg-violet',
  DAD: 'bg-dad',
  WEDDING: 'bg-wedding',
}

/** canvas 海报渐变起止色(与 app.wxss v4.0 时光手账令牌同表;750×1200 画布) */
const POSTER_GRADS = {
  SUNSET: ['#dd7965', '#c7554e'],
  NIGHT: ['#365f52', '#1d362f'],
  MINT: ['#5e9c8c', '#357466'],
  WARM: ['#e39652', '#c86043'],
  DAD: ['#3c5458', '#24373b'],
  WEDDING: ['#b86759', '#8c443c'],
}

// ===== 小工具 =====

function pad2(n) {
  return (n < 10 ? '0' : '') + n
}

/** '2026-10-18' → '2026.10.18'(海报/卡片内联日期) */
function fmtDot(dateStr) {
  if (!dateStr) return ''
  const p = String(dateStr).split('-')
  return p.length === 3 ? p[0] + '.' + p[1] + '.' + p[2] : String(dateStr)
}

/** 今天 yyyy-MM-dd(本地时区) */
function todayStr() {
  const d = new Date()
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
}

/** 起始日至今的天数(服务端同公式 max(1, between);预览用,定稿以服务端为准) */
function daysTogetherOf(startDate) {
  if (!startDate) return 1
  const s = new Date(startDate + 'T12:00:00')
  const t = new Date()
  t.setHours(12, 0, 0, 0)
  return Math.max(1, Math.floor((t - s) / 86400000))
}

/** 距开箱日天数(非负) */
function daysUntilOf(dateStr) {
  if (!dateStr) return 0
  const d = new Date(dateStr + 'T12:00:00')
  const t = new Date()
  t.setHours(12, 0, 0, 0)
  return Math.max(0, Math.round((d - t) / 86400000))
}

/** 节日倒计时(festivalDate → 'X 天后';已过返回 '') */
function festivalCountdown(dateStr) {
  if (!dateStr) return ''
  const n = daysUntilOf(dateStr)
  return n === 0 ? '就是今天' : n + ' 天后'
}

// ===== 当日同 kind 去重(本地 storage,服务端不去重为既定行为;对齐原型 pushMadeCard) =====

const MADE_TODAY_KEY = 'njs_made_today'

/** 记录今日已做某 kind 卡片 */
function markMadeToday(kind) {
  try {
    const map = wx.getStorageSync(MADE_TODAY_KEY) || {}
    map[kind] = todayStr()
    wx.setStorageSync(MADE_TODAY_KEY, map)
  } catch (e) {
    // 存储失败不阻断
  }
}

/** 今日是否已做过某 kind */
function isMadeToday(kind) {
  try {
    const map = wx.getStorageSync(MADE_TODAY_KEY) || {}
    return map[kind] === todayStr()
  } catch (e) {
    return false
  }
}

// ===== 模板收藏(前端本地 storage,模板馆与「我的」共用一源) =====

const TPL_FAV_KEY = 'njs_tpl_fav'
const TPL_CACHE_KEY = 'njs_templates_v2'

/** 兜底元信息:兼容历史只存了 {name, t} 的本地收藏记录 */
const TPL_FALLBACK_META = {
  LETTER: {
    name: '给妈妈的感恩信',
    emoji: '💌',
    sub: '根据你选的故事替你代笔，写完生成信纸海报',
    makerPage: 'pages/letter-edit/letter-edit',
    live: true,
  },
  DAYS_CARD: {
    name: '相伴天数卡',
    emoji: '💕',
    sub: '在一起的第 N 天，每天自动 +1',
    makerPage: 'pages/days-card-edit/days-card-edit',
    live: true,
  },
  CAPSULE: {
    name: '时光胶囊邀请函',
    emoji: '⏳',
    sub: '把今天的话封存到指定日子再开箱',
    makerPage: 'pages/capsule-edit/capsule-edit',
    live: true,
  },
  BIRTHDAY_CARD: {
    name: '生日福卡',
    emoji: '🎂',
    sub: '选一个家人生日，生成专属福卡',
    makerPage: '',
    live: true,
  },
  HARD_FOR_DAD: {
    name: '给爸爸的一句硬话',
    emoji: '👔',
    sub: '替爸爸说出他没说出口的话',
    makerPage: 'pages/dad-card-edit/dad-card-edit',
    live: true,
  },
  WEDDING_CARD: {
    name: '结婚纪念日卡',
    emoji: '💍',
    sub: '自动匹配周年称呼，生成纪念海报',
    makerPage: 'pages/wedding-card-edit/wedding-card-edit',
    live: true,
  },
}

/** 读取本地收藏表 { [templateKey]: { name, emoji, sub, makerPage, live, t } } */
function readTplFavMap() {
  try {
    const raw = wx.getStorageSync(TPL_FAV_KEY)
    return raw && typeof raw === 'object' ? raw : {}
  } catch (e) {
    return {}
  }
}

function writeTplFavMap(map) {
  try {
    wx.setStorageSync(TPL_FAV_KEY, map)
  } catch (e) {
    // 收藏存储失败不阻断
  }
}

/** 切换收藏状态:返回切换后是否处于已收藏态 */
function toggleTplFav(pv) {
  if (!pv || !pv.key) return false
  const map = Object.assign({}, readTplFavMap())
  if (map[pv.key]) {
    delete map[pv.key]
    writeTplFavMap(map)
    return false
  }
  map[pv.key] = {
    key: pv.key,
    name: pv.name || '',
    emoji: pv.emoji || '',
    sub: pv.sub || '',
    makerPage: pv.makerPage || '',
    live: pv.live !== false,
    t: Date.now(),
  }
  writeTplFavMap(map)
  return true
}

/** 从收藏中移除指定模板 */
function removeTplFav(key) {
  if (!key) return
  const map = Object.assign({}, readTplFavMap())
  if (map[key]) {
    delete map[key]
    writeTplFavMap(map)
  }
}

/** 收藏模板清单(按最近收藏倒序;优先合并模板缓存中的最新元信息,兼容旧格式记录) */
function listTplFavs() {
  const map = readTplFavMap()
  const cachedByKey = {}
  try {
    const box = wx.getStorageSync(TPL_CACHE_KEY)
    const items = (box && box.items) || []
    items.forEach((t) => {
      if (t && t.key) cachedByKey[t.key] = t
    })
  } catch (e) {
    // 读缓存失败走本地记录与兜底
  }
  return Object.keys(map)
    .map((key) => {
      const saved = map[key] || {}
      const cached = cachedByKey[key]
      const cm = (cached && cached.previewMeta) || {}
      const fb = TPL_FALLBACK_META[key] || {}
      const localMaker = LOCAL_LIVE_MAKERS[key] || ''
      const locallyLive = !!localMaker || key === 'BIRTHDAY_CARD'
      return {
        key,
        name: (cached && cached.name) || saved.name || fb.name || KIND_LABEL[key] || '收藏模板',
        emoji: cm.emoji || saved.emoji || fb.emoji || '💌',
        sub: cm.sub || saved.sub || fb.sub || '',
        makerPage:
          (cached && cached.makerPage) ||
          localMaker ||
          (saved.makerPage !== undefined ? saved.makerPage : fb.makerPage || ''),
        live: locallyLive
          ? true
          : cached
          ? !!cached.live
          : saved.live !== undefined
          ? !!saved.live
          : fb.live !== false,
        t: Number(saved.t) || 0,
      }
    })
    .sort((a, b) => b.t - a.t)
}

module.exports = {
  QR_LINK_MODE,
  QR_HOST,
  RECIPIENT_CHIPS,
  STORIES,
  TONES,
  DAY_RELATION_CHIPS,
  CARD_STYLES,
  CAPSULE_TYPES,
  CAPSULE_OPEN_RULES,
  COVER_HINTS,
  DAD_STORIES,
  WEDDING_BLESSINGS,
  WEDDING_RELATIONS,
  ANNIVERSARY_TITLES,
  LOCAL_LIVE_MAKERS,
  TPL_DEFAULT_CATALOG,
  KIND_LABEL,
  CATEGORY_TABS,
  BG_CLASS,
  POSTER_GRADS,
  TPL_FAV_KEY,
  TPL_CACHE_KEY,
  pad2,
  fmtDot,
  todayStr,
  daysTogetherOf,
  daysUntilOf,
  festivalCountdown,
  anniversaryTitleOf,
  calcAnniversaryYears,
  buildLocalDadLetter,
  markMadeToday,
  isMadeToday,
  readTplFavMap,
  toggleTplFav,
  removeTplFav,
  listTplFavs,
}
