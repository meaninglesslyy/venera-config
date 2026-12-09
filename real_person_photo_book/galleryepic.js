const DEFAULT_BASE = "https://galleryepic.com"
const IMG_BASE = "https://static.galleryepic.xyz/image/"
const SITE_ICON = DEFAULT_BASE + "/icons/icon-192x192.png"
const UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

// ============ 分类数据（2026-12 从 parodies/cosers 表筛选）============
// 主题：parodies.csv 作品数 ≥ 20（55 个），id 是顺序数字
const THEME_NAMES = [ "碧蓝航线", "Fate", "蔚蓝档案", "原神", "胜利女神：妮姬", "崩坏", "舰队Collection", "明日方舟", "Re:从零开始的异世界生活", "少女前线", "更衣人偶坠入爱河", "Hololive", "鸣潮", "绝区零", "死或生", "路人女主的养成方法", "-", "Vocaloid", "新世纪福音战士", "最终幻想", "东方Project", "葬送的芙莉莲", "间谍过家家", "约会大作战", "偶像大师", "宝可梦", "电锯人", "鬼灭之刃", "缘之空", "英雄联盟", "青春猪头少年", "刀剑神域", "黑兽", "碧蓝幻想", "Love Live", "街头霸王", "出包王女", "Nitro+", "幻想金瓶梅", "永劫无间", "梦想成为魔法少女", "Darling in the Franxx", "海贼王", "一拳超人", "我的妹妹哪有这么可爱", "公主连结Re:Dive", "美少女万华镜", "生化危机", "【我推的孩子】", "王者荣耀", "Overlord", "守望先锋", "狂赌之渊", "精灵村", "交错战线" ]
const THEME_IDS = [ 5, 1, 72, 10, 303, 4, 85, 15, 34, 8, 62, 112, 360, 350, 9, 39, 368, 2, 12, 11, 6, 330, 250, 17, 58, 149, 192, 67, 41, 50, 16, 91, 47, 142, 63, 121, 35, 22, 56, 75, 331, 18, 108, 150, 21, 7, 74, 155, 324, 40, 45, 82, 14, 49, 332 ]

// Coser：cosers.csv 作品数 ≥ 24（100 个），id 是顺序数字
const COSER_NAMES = [ "あつき", "星之迟迟", "Byoru", "水淼Aqua", "二佐Nisa", "G44不会受伤", "KuukoW", "Umeko J", "习呆呆", "ZinieQ", "沖田凜花", "サク", "ElyEE子", "瓜希酱", "小丁", "咬一口兔娘", "Hana Bunny", "霜月", "亞緹 Arty", "蠢沫沫", "天使みゅ", "半半子", "麻花麻花酱", "Puypuy", "KaYa 萱", "rioko凉凉子", "小仓千代", "阿雪雪", "日奈娇", "Azami", "Sayo Momo", "封疆疆", "洛璃LoLiSAMA", "面饼仙儿", "鳗鱼霏儿", "月姫Himee", "Natsuko夏夏子", "Ping Ping", "屿鱼Yukako", "nonsummerjack", "桜桃喵", "焖焖碳", "是一只熊仔吗", "Messie 黄", "九曲jean", "Shika小鹿鹿", "九柒喵", "Megumi Koneko", "lunana", "月雪ミケ", "南桃Momoko", "unknown", "Momoko葵葵", "さくらえま", "seya-狮砸", "神楽坂真冬", "雪晴Astra", "Hachi小芭", "花铃", "清水由乃", "Shiraga Yanko", "りずな", "纸悦Etsu ko", "三度 69", "宫本樱樱饼", "KANEKO 咔喵", "Miinmeow", "弥美", "爆机少女喵小吉", "Tomoyo酱", "Shiro Kitsune", "Sameki", "爱老师", "阿薰kaOri", "樱落酱", "矢量鱼", "Bangni邦尼", "弥音音", "蜜汁猫裘", "绮太郎", "うさぉ", "九言", "XIAOYUKIKO", "黑川", "Hatori 紀奈奈", "艾西Aiwest", "Quan冉有点饿", "絞肉姬Walküre", "前羽", "eliza喵喵", "HIKO", "疯猫ss", "铁板烧鬼舞", "抱走莫子", "大大卷卷小卷", "Chihiro千寻", "MiMi Chan", "虎森森", "Joyce", "soso嗖嗖" ]
const COSER_IDS = [ 228, 26, 200, 235, 181, 17, 214, 337, 92, 296, 207, 229, 203, 19, 223, 298, 205, 226, 123, 14, 231, 3, 55, 340, 122, 23, 95, 332, 77, 199, 302, 301, 53, 8, 11, 121, 312, 150, 321, 209, 24, 20, 237, 139, 18, 156, 318, 133, 341, 222, 65, 1, 22, 173, 317, 234, 106, 204, 288, 75, 159, 153, 367, 82, 281, 309, 416, 59, 233, 252, 160, 259, 2, 51, 195, 344, 356, 61, 62, 72, 128, 267, 369, 187, 291, 299, 322, 330, 98, 120, 458, 25, 227, 13, 28, 130, 141, 280, 336, 453 ]

// ============ 基础工具 ============

function requestHeaders(referer) {
    return {
        "User-Agent": UA,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
        "Referer": referer || DEFAULT_BASE + "/zh",
    }
}

function sleep(ms) {
    return new Promise(function (r) {
        setTimeout(r, ms)
    })
}

function isGate(body) {
    // 网关页：太小的发布页 / 401 页
    if (!body || body.length < 30000) return true
    return body.indexOf("网址发布页") >= 0 || body.indexOf("401") >= 0 && body.indexOf("permission") >= 0
}

async function fetchHtml(url) {
    let last = ""
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            let res = await Network.get(url, requestHeaders())
            if (res.status === 200) {
                let body = res.body || ""
                if (!isGate(body)) return body
                last = "gate-page"
            } else {
                last = "status=" + res.status
            }
        } catch (e) {
            last = String(e && e.message ? e.message : e)
        }
        if (attempt < 2) await sleep(1500 * (attempt + 1))
    }
    throw "请求失败：" + url + " (" + last + ")"
}

// 解码 HTML 实体
function decodeEntities(s) {
    return String(s == null ? "" : s)
        .replace(/&#8211;/g, "–").replace(/&#8212;/g, "—")
        .replace(/&#8216;/g, "‘").replace(/&#8217;/g, "’")
        .replace(/&#8220;/g, "“").replace(/&#8221;/g, "”")
        .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
        .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
        .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) {
            let cp = parseInt(h, 16)
            return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m
        })
        .replace(/&#(\d+);/g, function (m, d) {
            let cp = parseInt(d, 10)
            return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m
        })
        .replace(/&amp;/g, "&")
}

function plainText(s) {
    return decodeEntities(String(s || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim()
}

// ============ 列表解析 ============

// 切出每张卡片：<a href="/zh/cosplay/{id}">…</a>（cosplay 分区）
// magic 分区结构相同但列表 URL 是 /zh/magic/{page}
function splitCards(html) {
    let out = []
    let re = /<a[^>]*class="space-y-3"[^>]*href="\/zh\/cosplay\/(\d+)"[^>]*>([\s\S]*?)<\/a>/g
    let m
    while ((m = re.exec(html)) !== null) {
        out.push({ id: m[1], chunk: m[2] })
    }
    return out
}

function attr(s, name) {
    let mm = s.match(new RegExp(name + '="([^"]*)"'))
    return mm ? mm[1] : ""
}

// 单张卡片 -> Comic
function parseCard(id, chunk) {
    // 封面：<img src="static.../image/{uuid}">
    let cover = ""
    let im = chunk.match(/src="(https:\/\/static\.galleryepic\.xyz\/image\/[0-9a-f-]+)"/)
    if (im) cover = im[1]

    // 标题：优先用 img alt（"coser cosplay 角色 (作品)"），否则 h3 + p
    let title = attr(chunk, "alt")
    let h3 = plainText((chunk.match(/<h3[^>]*>([\s\S]*?)<\/h3>/) || [])[1])
    let p = plainText((chunk.match(/<p[^>]*text-muted-foreground[^>]*>([\s\S]*?)<\/p>/) || [])[1])
    let subTitle = [h3, p].filter(Boolean).join(" / ")
    if (!title || title === "logo") title = subTitle || "Cosplay " + id

    // 作品数：<p class="absolute …">…P / …S / …V</p>
    let countTxt = plainText((chunk.match(/<p class="absolute[^"]*"[^>]*>([\s\S]*?)<\/p>/) || [])[1])

    let tags = []
    if (p) tags.push(p)
    if (h3) tags.push(h3)

    return new Comic({
        id: String(id),
        title: decodeEntities(title),
        subTitle: subTitle || countTxt,
        cover: cover,
        tags: tags,
        description: countTxt,
    })
}

// 总页数：从分页链接里最大的 /zh/{section}/{N} 取
function maxPageFromHtml(html, section, cur) {
    let re = new RegExp('href="/zh/' + section + '/(\\d+)"', "g")
    let m
    let pages = []
    while ((m = re.exec(html)) !== null) pages.push(parseInt(m[1], 10))
    if (!pages.length) return (cur || 1)
    return Math.max.apply(Math, pages)
}

// 拉一页并解析
async function loadList(section, page) {
    let p = page && page > 1 ? page : 1
    let url = DEFAULT_BASE + "/zh/" + section + "/" + p
    let html = await fetchHtml(url)
    let cards = splitCards(html)
    let comics = cards.map(function (c) {
        return parseCard(c.id, c.chunk)
    })
    let maxPage = maxPageFromHtml(html, section, p)
    return { comics: comics, maxPage: maxPage }
}

// ============ 分类：Coser / Parody 专用加载 ============

// Coser 列表页：/zh/coser/{coserId}/{page}，标准图片卡片，分页 /zh/coser/{coserId}/{N}
async function loadCoserComics(coserId, page) {
    let id = String(coserId || "").trim()
    if (!/^\d+$/.test(id)) throw "Invalid coser id: " + coserId
    let p = page && page > 1 ? page : 1
    let url = DEFAULT_BASE + "/zh/coser/" + id + "/" + p
    let html = await fetchHtml(url)
    let cards = splitCards(html)
    let comics = cards.map(function (c) {
        return parseCard(c.id, c.chunk)
    })
    // coser 分页链接：/zh/coser/{id}/{N}
    let re = new RegExp('href="/zh/coser/' + id + '/(\\d+)"', "g")
    let m, pages = []
    while ((m = re.exec(html)) !== null) pages.push(parseInt(m[1], 10))
    let maxPage = pages.length ? Math.max.apply(Math, pages) : p
    return { comics: comics, maxPage: maxPage }
}

function parseParodyEntries(html) {
    let out = []
    let re = /<a href="\/zh\/cosplay\/(\d+)"[^>]*>([\s\S]*?)<\/a>/g
    let m
    while ((m = re.exec(html)) !== null) {
        let txt = plainText(m[2])
        if (txt) out.push({ id: m[1], title: txt })
    }
    return out
}

async function loadParodyComics(parodyId, page) {
    let id = String(parodyId || "").trim()
    if (!/^\d+$/.test(id)) throw "Invalid parody id: " + parodyId
    let p = page && page > 1 ? page : 1
    let url = p > 1 ? DEFAULT_BASE + "/zh/parody/" + id + "/" + p : DEFAULT_BASE + "/zh/parody/" + id
    let html = await fetchHtml(url)
    let entries = parseParodyEntries(html)
    let comics = entries.map(function (e) {
        return new Comic({
            id: String(e.id),
            title: e.title,
            subTitle: "",
            cover: SITE_ICON,
            tags: [],
        })
    })
    // parody 分页链接：/zh/parody/{id}/{N}
    let re = new RegExp('href="/zh/parody/' + id + '/(\\d+)"', "g")
    let m, pages = []
    while ((m = re.exec(html)) !== null) pages.push(parseInt(m[1], 10))
    let maxPage = pages.length ? Math.max.apply(Math, pages) : p
    return { comics: comics, maxPage: maxPage }
}

function imagesFromDetail(html) {
    let pushes = []
    let rePush = /self\.__next_f\.push\(\[1,\s*"([\s\S]*?)"\]\)/g
    let m
    while ((m = rePush.exec(html)) !== null) pushes.push(m[1])
    let joined = ""
    for (let p of pushes) {
        try {
            joined += JSON.parse('"' + p + '"')
        } catch (e) {
            joined += p
        }
    }
    // images 数组：所有照片 uuid（顺序即原图顺序）
    let im = joined.match(/"images":\["([0-9a-f-]+)"(?:,"([0-9a-f-]+)")*\]/)
    if (im) {
        let arr = []
        let re = /"images":\[((?:"[0-9a-f-]+",?)+)\]/g
        let mm = re.exec(joined)
        if (mm) {
            arr = mm[1].split(",").map(function (u) {
                return u.replace(/"/g, "").trim()
            }).filter(Boolean)
        }
        return arr
    }
    // 兜底：抓所有 static 图片 uuid（按出现顺序去重）
    let seen = {}
    let out = []
    let reImg = /static\.galleryepic\.xyz\/image\/([0-9a-f-]{36})/g
    let mm
    while ((mm = reImg.exec(html)) !== null) {
        if (!seen[mm[1]]) {
            seen[mm[1]] = true
            out.push(mm[1])
        }
    }
    return out
}

function absImg(uuid) {
    return uuid ? IMG_BASE + uuid : ""
}

// ============ 源 ============

class GalleryEpic extends ComicSource {
    name = "GalleryEpic"

    key = "galleryepic"

    version = "1.0.0"

    minAppVersion = "1.6.0"

    url = "https://cdn.jsdelivr.net/gh/meaninglesslyy/venera-config@main/real_person_photo_book/galleryepic.js"

    // [可选] 登录：Magic 分区需登录才能访问（/zh/magic/* 匿名 401）。
    // 用 webview 打开站点登录页，登录后 cookie 自动保存。
    // onLoginSuccess 把 cookie 显式设到主域，确保源的 Network.get 一定带上（对齐 ehentai/nhentai 源做法）。
    account = {
        loginWithWebview: {
            url: DEFAULT_BASE + "/zh/sign-in",
            checkStatus: (url, title) => {
                let u = String(url || "").trim()
                let t = String(title || "")
                // 空 URL（webview 尚未开始导航）→ 未登录
                if (!u) return false
                // 仍指向登录页 → 未登录
                if (u.indexOf("/sign-in") >= 0) return false
                // 已离开登录页，但要确认真的到了首页（登录成功后 302 回 /zh 首页，标题含 "Cosplay"）
                // 首页标题："Gallery Epic | Cosplay 图集与写真相册"；登录页标题："Sign In | Gallery Epic"
                if (t.indexOf("Cosplay") >= 0) return true
                // 中间态（标题不是首页特征）→ 保守判未成功，等稳定
                return false
            },
            onLoginSuccess: async () => {
                // 把 webview 登录页上拿到的 cookie 显式重设到主域，保证后续请求带上登录态
                try {
                    let cookies = await Network.getCookies(DEFAULT_BASE)
                    if (cookies && cookies.length) {
                        cookies.forEach(function (c) {
                            if (!c.domain) c.domain = DEFAULT_BASE.replace("https://", "")
                        })
                        Network.deleteCookies(DEFAULT_BASE)
                        Network.setCookies(DEFAULT_BASE, cookies)
                    }
                } catch (e) {
                    // 重设失败不致命，framework 通常已自动保存
                }
            },
        },
        logout: () => {
            Network.deleteCookies(DEFAULT_BASE)
        },
    }

    // 探索页：仅一个 tab，两个分区（Cosplay / Magic）
    explore = [
        {
            title: "Gallery-epic",
            type: "multiPartPage",
            load: async () => {
                let result = []
                // 分区一：Cosplay，从 /zh/cosplays/1 取图
                try {
                    let html = await fetchHtml(DEFAULT_BASE + "/zh/cosplays/1")
                    let cards = splitCards(html)
                    let comics = cards.map(function (c) {
                        return parseCard(c.id, c.chunk)
                    })
                    result.push({
                        title: "Cosplay",
                        comics: comics,
                        viewMore: {
                            page: "category",
                            attributes: {
                                category: "Cosplay",
                                param: "/zh/cosplays/1",
                            },
                        },
                    })
                } catch (e) {
                    result.push({ title: "Cosplay", comics: [], viewMore: null })
                }
                let magicComics = []
                let magicHtml = ""
                for (let mUrl of [DEFAULT_BASE + "/zh/magic/1", DEFAULT_BASE + "/zh/magic", DEFAULT_BASE + "/en/magic/1"]) {
                    try {
                        magicHtml = await fetchHtml(mUrl)
                        if (magicHtml) break
                    } catch (e) {
                        // 401 / 网关，试下一个
                    }
                }
                if (magicHtml) {
                    let cards = splitCards(magicHtml)
                    magicComics = cards.map(function (c) {
                        return parseCard(c.id, c.chunk)
                    })
                }
                if (!magicComics.length) {
                    // 未登录或站点未放行：给个占位，提示去源设置里登录
                    magicComics = [new Comic({
                        id: "magic-login-hint",
                        title: "Magic 分区需登录后查看",
                        subTitle: "在源设置 → 登录 用站点账号登录后即可显示",
                        cover: SITE_ICON,
                        tags: [],
                    })]
                }
                result.push({
                    title: "Magic",
                    comics: magicComics,
                    // 查看更多：跳到 Magic 完整列表（/zh/magic/{page}，原站共 29 页）
                    viewMore: {
                        page: "category",
                        attributes: {
                            category: "Magic",
                            param: "/zh/magic/1",
                        },
                    },
                })
                return result
            },
        },
    ]

    // 分类页：两个分区（主题 / Coser），各以"随机抽取"打头
    category = {
        title: "GalleryEpic",
        parts: [
            {
                name: "主题",
                type: "fixed",
                categories: ["随机抽取"].concat(THEME_NAMES),
                categoryParams: ["random-theme"].concat(THEME_IDS.map(function (id) {
                    return "parody/" + id
                })),
                itemType: "category",
            },
            {
                name: "Coser",
                type: "fixed",
                categories: ["随机抽取"].concat(COSER_NAMES),
                categoryParams: ["random-coser"].concat(COSER_IDS.map(function (id) {
                    return "coser/" + id
                })),
                itemType: "category",
            },
        ],
        enableRankingPage: false,
    }

    // 随机抽取记忆：当次选中的 tag，翻页沿用（否则翻一页换一个）
    randomPickTheme = null
    randomPickCoser = null

    // 随机抽一个有效 id：从筛选后的 id 列表里随机取（保证存在且有内容）
    pickRandomFrom(arr) {
        if (!arr || !arr.length) return null
        return arr[Math.floor(Math.random() * arr.length)]
    }

    // 随机主题：第 1 页重新抽，翻页沿用；抽到的 tag 加载 /zh/parody/{id}
    async loadRandomTheme(page) {
        let p = page || 1
        if (p > 1 && this.randomPickTheme) {
            return loadParodyComics(this.randomPickTheme, p)
        }
        let last = null
        for (let i = 0; i < 5; i++) {
            let id = this.pickRandomFrom(THEME_IDS)
            if (id == null) return { comics: [], maxPage: 1 }
            try {
                let res = await loadParodyComics(id, p)
                if (res.comics.length > 0) {
                    this.randomPickTheme = id
                    return res
                }
                last = res
            } catch (e) {
                // 这个主题空/异常，换一个
            }
        }
        return last || { comics: [], maxPage: 1 }
    }

    // 随机 Coser：第 1 页重新抽，翻页沿用；抽到的 tag 加载 /zh/coser/{id}
    async loadRandomCoser(page) {
        let p = page || 1
        if (p > 1 && this.randomPickCoser) {
            return loadCoserComics(this.randomPickCoser, p)
        }
        let last = null
        for (let i = 0; i < 5; i++) {
            let id = this.pickRandomFrom(COSER_IDS)
            if (id == null) return { comics: [], maxPage: 1 }
            try {
                let res = await loadCoserComics(id, p)
                if (res.comics.length > 0) {
                    this.randomPickCoser = id
                    return res
                }
                last = res
            } catch (e) {
                // 这个 coser 空/异常，换一个
            }
        }
        return last || { comics: [], maxPage: 1 }
    }

    categoryComics = {
        load: async (category, param, options, page) => {
            let p = String(param || "").trim()
            if (!p) return { comics: [], maxPage: 1 }
            // 随机抽取
            if (p === "random-theme") return this.loadRandomTheme(page)
            if (p === "random-coser") return this.loadRandomCoser(page)
            // 指定 tag：parody/{id} / coser/{id}
            let parts = p.split("/")
            let kind = parts[0]
            let id = parts[1]
            if (kind === "parody" && /^\d+$/.test(id)) return loadParodyComics(id, page)
            if (kind === "coser" && /^\d+$/.test(id)) return loadCoserComics(id, page)
            throw "Invalid category param: " + param
        },
    }

    search = {
        load: async (keyword, options, page) => {
            // 站点无服务端搜索路由；客户端搜索，匿名拿不到
            return { comics: [], maxPage: 1 }
        },
    }

    comic = {
        loadInfo: async (id) => {
            let nid = String(id || "").trim()
            if (!/^\d+$/.test(nid)) throw "Invalid comic id: " + id
            let html = await fetchHtml(DEFAULT_BASE + "/zh/cosplay/" + nid)
            let uuids = imagesFromDetail(html)
            // 详情页封面：列表卡片同一张 static 图（og:image）
            let cover = ""
            let om = html.match(/property="og:image"[^>]*content="([^"]+)"/)
            if (om) cover = om[1]
            if (!cover) cover = absImg(uuids[0])
            // 标题：h1 或 title
            let title = plainText((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1])
            if (!title) {
                let tm = html.match(/<title>([^<]*)<\/title>/)
                if (tm) title = plainText(tm[1].replace(/\| Gallery Epic$/, ""))
            }
            // 作品数：title 里的 N P
            let pm = html.match(/<\/title>[\s\S]*?(\d+)\s*P\b/) || html.match(/(\d+)\s*P\b/)
            let total = pm ? parseInt(pm[1], 10) : uuids.length
            // 章节：单章全量
            let chapters = {}
            if (uuids.length > 0) {
                chapters["0"] = "全部照片（" + uuids.length + " 张）"
            } else {
                chapters["0"] = "查看所有照片"
            }
            // 说明：以实际 images 数组长度为准（title 里的 "N P" 计数有时与真实不符）
            // 标签：作品（parody）、角色（character）、Coser
            let tags = {}
            let md = html.match(/<a[^>]*href="\/zh\/parody\/(\d+)"[^>]*>([\s\S]*?)<\/a>/)
            if (md) {
                let name = plainText(md[2])
                if (name) tags.Series = [name]
            }
            let cm = html.match(/<a[^>]*href="\/zh\/character\/(\d+)"[^>]*>([\s\S]*?)<\/a>/)
            if (cm) {
                let name = plainText(cm[2])
                if (name) tags.Characters = [name]
            }
            let em = html.match(/<a[^>]*href="\/zh\/coser\/(\d+)\/\d+"[^>]*>([\s\S]*?)<\/a>/)
            if (em) {
                let name = plainText(em[2])
                if (name) tags.Cosers = [name]
            }
            return new ComicDetails({
                id: nid,
                title: title || "Cosplay " + nid,
                cover: cover,
                description: uuids.length ? uuids.length + " 张" : "",
                tags: tags,
                chapters: chapters,
                url: DEFAULT_BASE + "/zh/cosplay/" + nid,
            })
        },

        loadEp: async (comicId, epId) => {
            let nid = String(comicId || "").trim()
            if (!/^\d+$/.test(nid)) throw "Invalid comic id: " + comicId
            let html = await fetchHtml(DEFAULT_BASE + "/zh/cosplay/" + nid)
            let uuids = imagesFromDetail(html)
            if (!uuids.length) throw "没有解析到图片"
            let images = uuids.map(absImg)
            return { images: images }
        },

        // 图床同域、无热链限制；带 Referer 更稳
        onImageLoad: (url, comicId, epId) => {
            return { headers: { "User-Agent": UA, "Referer": DEFAULT_BASE + "/zh/cosplay/" + comicId } }
        },

        onThumbnailLoad: (url) => {
            return { headers: { "User-Agent": UA, "Referer": DEFAULT_BASE + "/zh" } }
        },
    }
}
