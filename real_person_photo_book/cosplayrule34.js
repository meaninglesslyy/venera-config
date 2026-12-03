const DEFAULT_BASE = "https://cosplayrule34.com"
const SITE_ICON = DEFAULT_BASE + "/favicon-32x32.png"
const UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

const CATEGORIES = [
    ["Cosplay", "cosplay"],
    ["Asian", "asian"],
    ["OnIyfans", "thots"],
    ["TikTok", "tiktok"],
    ["Art", "art"],
    ["Celebs", "celebs"],
    ["Erotic", "erotic"],
    ["Tattoo", "tattoo"],
    ["Dark", "dark"],
    ["Fitness", "fitness"],
]

// ============ 基础工具 ============

function requestHeaders(referer) {
    return {
        "User-Agent": UA,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Referer": referer || DEFAULT_BASE + "/",
    }
}

function sleep(ms) {
    return new Promise(function (r) {
        setTimeout(r, ms)
    })
}

function isChallenge(body) {
    return !body || body.indexOf("Just a moment") >= 0 || body.indexOf("Enable JavaScript and cookies") >= 0
}

// GET HTML：CF 挑战 / 瞬时 reset 重试；status 非 200 抛错。挑战页抛专属错误供上层识别
async function fetchHtml(url) {
    let last = ""
    for (let attempt = 0; attempt < 4; attempt++) {
        try {
            let res = await Network.get(url, requestHeaders())
            if (res.status === 200) {
                let body = res.body || ""
                if (!isChallenge(body)) return body
                last = "Cloudflare challenge"
            } else {
                last = `status=${res.status}`
            }
        } catch (e) {
            last = String(e && e.message ? e.message : e)
        }
        if (attempt < 3) await sleep(700 * (attempt + 1))
    }
    throw "请求失败：" + url + " (" + last + ")"
}

// 解码 HTML 实体（标题里常见的 &#8211; / &amp; / &quot;）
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

// 去标签 + 压缩空白
function plainText(s) {
    return decodeEntities(String(s || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim()
}

function abs(u) {
    if (!u) return ""
    let s = String(u).trim()
    if (!s || s.indexOf("data:") === 0) return ""
    if (s.indexOf("//") === 0) return "https:" + s
    if (s.charAt(0) === "/") return DEFAULT_BASE + s
    return s
}

// ============ 列表解析 ============

// 把列表页 HTML 切成每个 grid-item 的片段；跳过广告格（无 onclick 的 grid-item）
// 起点：卡片开标签；终点：下一个卡片开标签或列表结束（spinner / footer / </body>）
function splitCards(html) {
    // 不用正则：标签里的 onclick 值用双引号包单引号，绕开转义地狱。
    // 数字右侧在 onclick 里是 `';"`，在 <a href> 里是 `"`，两种都认。
    let OPEN = '<div onclick="location.href=\'/post/'
    let hits = []
    let pos = 0
    while (true) {
        let at = html.indexOf(OPEN, pos)
        if (at < 0) break
        let j = at + OPEN.length
        let k = j
        while (k < html.length && html.charCodeAt(k) >= 48 && html.charCodeAt(k) <= 57) k++
        // 右侧必须是 `'` 或 `"`（onclick 为 `';"`，<a href> 为 `"`）
        let close = html.charAt(k)
        if (k > j && (close === "'" || close === '"')) hits.push({ id: html.slice(j, k), start: at })
        pos = at + 1
    }
    let out = []
    for (let i = 0; i < hits.length; i++) {
        let start = hits[i].start
        let end = i + 1 < hits.length ? hits[i + 1].start : html.length
        out.push({ id: hits[i].id, chunk: html.slice(start, end) })
    }
    return out
}

// 单张卡片 -> Comic；标题截断（…）时后续补全
function parseCard(id, chunk) {
    // 封面：style 的 background-image
    let cover = ""
    let cm = chunk.match(/background-image:\s*url\(([^)]+)\)/i)
    if (cm) cover = abs(cm[1].replace(/['"]/g, "").trim())

    // 标题：指向 /post/{id} 的 <a> 文本（卡片内第一个）
    let title = ""
    let tm = chunk.match(new RegExp('<a href="/post/\\d+"[^>]*>([^<]*)</a>', "i"))
    if (tm) title = plainText(tm[1])

    // 模型 / 角色（/fandom 在卡片上通常不出现，详情页才有）
    let tags = []
    let seen = {}
    let re = /<a href="\/(model|cosplay|fandom)\/[^"]*"><span class="badge[^"]*">([^<]*)<\/span>/gi
    let m
    while ((m = re.exec(chunk)) !== null) {
        let t = plainText(m[2])
        if (t && !seen[t]) {
            seen[t] = true
            tags.push(t)
        }
    }

    return new Comic({
        id: String(id),
        title: title || "Post " + id,
        subTitle: tags.join(" / "),
        cover: cover || SITE_ICON,
        tags: tags,
    })
}

const PAGE_HINT_MAX = 10000
const maxPageCache = {} // basePath -> 会话内探测到的真实末页（首次探测后缓存）

// basePath(不带 sort=updated) -> 写死的真实末页（0 = 无内容 / 未测用上限）
const KNOWN_MAX_PAGES = {
    "/top": 100, // Nono 手动实测 top 最大页 = 100（我 curl 探到 10000 满页是 CF 假象/超界填充，非真实）
    "/category/cosplay": 2762,
    "/category/asian": 1361,
    "/category/thots": 947, // OnIyfans 数据源
    "/category/erotic": 654,
    "/category/tattoo": 140,
    "/category/celebs": 119,
    "/category/art": 114,
    "/category/fitness": 8,
    "/category/tiktok": 4,
    "/category/dark": 2,
    // OnIyfans、Amateur 两分类已删（OnIyfans 原站异常无内容、Amateur 原站为空）
}

function maxPageFromHtml(html, page) {
    let re = /<a class="d-none next[^"]*"[^>]*href="([^"]+)"/g
    let m
    let pages = []
    while ((m = re.exec(html)) !== null) {
        let pm = decodeEntities(m[1]).match(/[?&]page=(\d+)/)
        if (pm) pages.push(parseInt(pm[1], 10))
    }
    let cur = page || 1
    let next = pages.length ? Math.max.apply(Math, pages) : 0
    return Math.max(PAGE_HINT_MAX, cur + (next > 0 ? 1 : 0))
}

function listUrl(basePath, p) {
    return DEFAULT_BASE + basePath + (basePath.indexOf("?") >= 0 ? "&" : "?") + "sort=updated&page=" + p
}

// 拉一页并判它是否为“钳回第 1 页”或空（即超界）
async function probePageIsPastEnd(basePath, page, anchorId) {
    let body = ""
    try {
        body = await fetchHtml(listUrl(basePath, page))
    } catch (e) {
        return true // 拉失败按超界处理
    }
    let cards = splitCards(body)
    if (!cards.length) return true // 空 = 超界
    if (anchorId && cards[0].id === anchorId) return true // 首条=锚 = 被钳回第 1 页 = 超界
    return false // 正常页，首条 id 与首页不同
}

async function detectListMaxPage(basePath, anchorId, knownMax) {
    let known = knownMax || 0
    if (!anchorId) return known || PAGE_HINT_MAX // 没有锚就不探测

    let check = Math.max(known, 1) * 2
    if (check >= PAGE_HINT_MAX) return known || PAGE_HINT_MAX // 已知已接近上限，无需探

    // 已知页本身应有效；若已知页已超界（站点收缩），收敛到已知页-1
    if (await probePageIsPastEnd(basePath, known, anchorId)) return Math.max(1, known - 1)

    // known*2 超界 → 没增长，末页=known
    if (await probePageIsPastEnd(basePath, check, anchorId)) return known

    // known*2 有内容 → 增长，二分 known..check 之间找真实末页
    let lo = known // 已知有效
    let hi = check // 已知还有内容，向上扩界
    // 先把 hi 扩到超界点
    while (hi < PAGE_HINT_MAX && !(await probePageIsPastEnd(basePath, hi, anchorId))) {
        lo = hi
        hi = Math.min(hi * 2, PAGE_HINT_MAX)
    }
    if (hi >= PAGE_HINT_MAX && !(await probePageIsPastEnd(basePath, PAGE_HINT_MAX, anchorId))) {
        return PAGE_HINT_MAX // 上限内全有效
    }
    // 二分 lo..hi
    while (hi - lo > 1) {
        let mid = Math.floor((lo + hi) / 2)
        if (await probePageIsPastEnd(basePath, mid, anchorId)) hi = mid
        else lo = mid
    }
    return lo
}

// 通用列表加载：basePath + `?sort=updated&page=N`
async function loadList(basePath, page, opts) {
    let p = page && page > 1 ? page : 1
    let html = await fetchHtml(listUrl(basePath, p))
    let split = splitCards(html)
    let comics = split.map(function (c) {
        return parseCard(c.id, c.chunk)
    })
    let o = opts || {}
    let maxPage = PAGE_HINT_MAX
    // 写死末页作会话初值；首页/第 2 页有锚就探测一次真实末页（覆盖初值），
    // 之后所有页复用探测结果，跟进站点帖子增减。
    if (comics.length && o.detect !== false) {
        let cache = maxPageCache[basePath]
        if (cache === undefined) {
            let known = KNOWN_MAX_PAGES[basePath] || 0
            if (p <= 2) {
                try {
                    cache = await detectListMaxPage(basePath, comics[0].id, known)
                } catch (e) {
                    cache = known || PAGE_HINT_MAX
                }
                maxPageCache[basePath] = cache
            } else {
                cache = known || PAGE_HINT_MAX // 没探测时用写死值
            }
        }
        if (cache > 0) maxPage = cache
    }
    return { comics: comics, maxPage: maxPage }
}

// 标题被截断（带 … 或 ...）时，去详情页补全；批量补全用有限并发
async function fillTitles(comics) {
    let pending = comics.filter(function (c) {
        return c.title.length > 2 && /(…|\.\.\.)$/.test(c.title)
    })
    if (!pending.length) return
    let i = 0
    async function worker() {
        while (i < pending.length) {
            let c = pending[i++]
            try {
                let html = await fetchHtml(DEFAULT_BASE + "/post/" + c.id)
                let h1 = html.match(/<h1 class="[^"]*"[^>]*>([\s\S]*?)<\/h1>/i)
                if (h1) {
                    let t = plainText(h1[1])
                    // h1 形如 "Model X (@y) in cosplay Z from F - 64 leaked photos ..."
                    let tm = t.match(/^Model (.+?) in cosplay (.+?) from (.+?) - \d+ leaked photos/i)
                    if (tm) t = tm[1] + " - " + tm[2]
                    else t = t.replace(/\s*-\s*\d+ leaked photos[\s\S]*$/i, "")
                    if (t) c.title = t
                }
            } catch (e) {
                // 补全失败保持截断标题，不中断列表
            }
        }
    }
    await Promise.all([worker(), worker(), worker()])
}

// 详情页标题清洗：h1 -> "Model - 角色"
function titleFromDetail(h1Text) {
    let t = plainText(h1Text || "")
    let tm = t.match(/^Model (.+?) in cosplay (.+?) from (.+?) - \d+ leaked/i)
    if (tm) return tm[1] + " - " + tm[2]
    return t.replace(/\s*-\s*\d+ leaked photos[\s\S]*$/i, "") || t
}

// ============ 详情解析 ============

// 详情页元信息：标题、简介、标签、相册参数、首屏图
function parseDetail(html) {
    let h1m = html.match(/<h1 class="[^"]*"[^>]*>([\s\S]*?)<\/h1>/i)
    let title = titleFromDetail(h1m && h1m[1])

    let desc = ""
    let dm = html.match(/<h1[\s\S]*?<\/h1>\s*<div class="container mb-1">([\s\S]*?)<\/div>/i)
    if (dm) desc = plainText(dm[1])

    let tags = {}
    let reBtn = /<a class="btn btn-sm[^"]*" href="\/(model|cosplay|fandom)\/([^"]*)">([^<]*)<\/a>/gi
    let m
    while ((m = reBtn.exec(html)) !== null) {
        let group = m[1] === "model" ? "Models" : m[1] === "cosplay" ? "Characters" : "Series"
        let val = plainText(m[3])
        if (!val) continue
        if (!tags[group]) tags[group] = []
        if (tags[group].indexOf(val) < 0) tags[group].push(val)
    }

    // 首屏图（各 photo-item 的 <a href>，即 1280 宽原图）
    let images = []

    let total = 0
    let tm = html.match(/totalPhotos\s*=\s*(\d+)/)
    if (tm) total = parseInt(tm[1], 10)
    let am = html.match(/albumId\s*=\s*"([^"]*)"/)
    let om = html.match(/ownerId\s*=\s*"([^"]*)"/)
    let tmTitle = html.match(/const title\s*=\s*"([^"]*)"/)
    let perLoad = 10
    let pm = html.match(/photosPerLoad\s*=\s*(\d+)/)
    if (pm) perLoad = parseInt(pm[1], 10)

    return {
        title: title,
        description: desc,
        tags: tags,
        total: total,
        albumId: am ? am[1] : "",
        ownerId: om ? om[1] : "",
        albumTitle: tmTitle ? tmTitle[1] : "",
        perLoad: perLoad,
        initialHtml: html,
    }
}

// 从一段 HTML 里按顺序抽 photo-item 的原图 URL（限定 /images/a/{宽}/ 目录，别名图不在此列）
function imagesFromChunk(chunk) {
    let out = []
    let re = /<a href="(https?:\/\/cosplayrule34\.com\/images\/a\/1280\/[^"]+)"/gi
    let m
    while ((m = re.exec(chunk)) !== null) {
        let u = m[1].replace(/\\\//g, "/").replace(/&amp;/g, "&")
        if (/\.(jpe?g|png|webp)(\?|$)/i.test(u) && out.indexOf(u) < 0) out.push(u)
    }
    return out
}

function coverFromMeta(meta) {
    if (meta && meta.albumId && meta.ownerId) return DEFAULT_BASE + "/images/albums/" + meta.ownerId + "/" + meta.albumId + ".webp"
    return SITE_ICON
}

async function loadMorePhotos(meta, offset, limit) {
    let url = DEFAULT_BASE + "/cms/load-more-photos.php"
    let payload = JSON.stringify({
        album_id: meta.albumId,
        owner_id: meta.ownerId,
        download: 1,
        download_id: 0,
        offset: offset,
        limit: limit,
        title: meta.albumTitle,
        counter: 3,
    })
    let headers = requestHeaders(DEFAULT_BASE + "/post/" + meta.id)
    headers["Content-Type"] = "application/json"
    headers["Accept"] = "application/json, text/plain, */*"
    headers["X-Requested-With"] = "XMLHttpRequest"

    let res = await Network.post(url, headers, payload)
    if (res.status !== 200) throw `load-more status=${res.status}`
    let data
    try {
        data = JSON.parse(res.body)
    } catch (e) {
        throw "load-more 返回非 JSON（疑似 CF 挑战）"
    }
    let list = (data && data.photos) || []
    let images = []
    for (let it of list) {
        let imgs = imagesFromChunk(it && it.html ? it.html : "")
        for (let u of imgs) images.push(u)
    }
    return images
}

// ============ 源 ============

class CosplayRule34 extends ComicSource {
    name = "CosplayRule34"

    key = "cosplayrule34"

    version = "1.0.0"

    minAppVersion = "1.6.0"

    url = "https://cdn.jsdelivr.net/gh/meaninglesslyy/venera-config@main/real_person_photo_book/cosplayrule34.js"

    // 探索页：仅一个 tab，从 /top 取图
    explore = [
        {
            title: "Cosplayrule34-Top",
            type: "multiPageComicList",
            load: async (page) => {
                let r = await loadList("/top", page)
                if (page <= 1) await fillTitles(r.comics)
                return r
            },
        },
    ]

    // 分类页：固定 11 个 tag
    category = {
        title: "CosplayRule34",
        parts: [
            {
                name: "Categories",
                type: "fixed",
                categories: CATEGORIES.map(function (it) {
                    return it[0]
                }),
                categoryParams: CATEGORIES.map(function (it) {
                    return it[1]
                }),
                itemType: "category",
            },
        ],
        enableRankingPage: false,
    }

    categoryComics = {
        load: async (category, param, options, page) => {
            let slug = String(param || "").trim()
            let known = CATEGORIES.some(function (it) {
                return it[1] === slug
            })
            if (!slug || !/^[A-Za-z0-9_-]+$/.test(slug) || !known) throw `Invalid category param: ${param}`
            let r = await loadList("/category/" + slug, page)
            if (page <= 1) await fillTitles(r.comics)
            return r
        },
    }

    search = {
        load: async (keyword, options, page) => {
            let kw = String(keyword || "").trim()
            if (!kw) return { comics: [], maxPage: 1 }
            let r = await loadList("/search/" + encodeURIComponent(kw), page)
            if (page <= 1) await fillTitles(r.comics)
            return r
        },
    }

    comic = {
        loadInfo: async (id) => {
            let nid = String(id || "").trim()
            if (!/^\d+$/.test(nid)) throw "Invalid comic id: " + id
            let html = await fetchHtml(DEFAULT_BASE + "/post/" + nid)
            let meta = parseDetail(html)
            // 封面与原站/发现页卡片保持一致：/images/albums/{ownerId}/{albumId}.webp，
            // 不再取图包内第一张（那是正文图，和原站封面本来就不是一张）。
            let cover = coverFromMeta(meta)
            // 图片是分批的，章节按每批 perLoad 张拆，方便预读
            let chapters = {}
            let total = meta.total || 0
            if (total > 0) {
                let n = Math.ceil(total / meta.perLoad)
                for (let i = 0; i < n; i++) chapters[String(i)] = "Photos " + (i * meta.perLoad + 1) + "-" + Math.min(total, (i + 1) * meta.perLoad)
            } else {
                chapters["0"] = "View All Photos"
            }
            return new ComicDetails({
                id: nid,
                title: meta.title || "Post " + nid,
                cover: cover,
                description: meta.description || (total ? total + " 张" : ""),
                tags: meta.tags,
                chapters: chapters,
                url: DEFAULT_BASE + "/post/" + nid,
            })
        },

        loadEp: async (comicId, epId) => {
            let nid = String(comicId || "").trim()
            if (!/^\d+$/.test(nid)) throw "Invalid comic id: " + comicId
            let html = await fetchHtml(DEFAULT_BASE + "/post/" + nid)
            let meta = parseDetail(html)
            meta.id = nid
            let idx = parseInt(String(epId || "0"), 10) || 0
            let total = meta.total || 0

            if (!total) {
                let imgs = imagesFromChunk(html)
                if (!imgs.length) throw "没有解析到图片"
                return { images: imgs }
            }

            let start = idx * meta.perLoad
            let end = Math.min(total, start + meta.perLoad)
            let wantCount = end - start

            let images = []
            let lastErr = ""
            let toOffset = function (absoluteIndex) {
                return absoluteIndex <= 1 ? absoluteIndex : absoluteIndex - 9
            }
            if (start === 0) {
                let head = imagesFromChunk(html)
                images = head.slice(0, wantCount)
                if (images.length < wantCount) {
                    await pull(Math.max(0, images.length - 9), wantCount - images.length)
                }
            } else {
                await pull(toOffset(start), wantCount)
                // 兼容“offset 直接等于绝对序号”的实现：不足时按绝对起点再补
                if (images.length < wantCount) await pull(start, wantCount - images.length)
            }

            async function pull(off, limit) {
                let more = await loadMorePhotos(meta, Math.max(0, off), limit)
                for (let u of more) {
                    if (images.length >= wantCount) break
                    if (images.indexOf(u) < 0) images.push(u)
                }
            }

            if (!images.length && lastErr) throw "没有解析到图片：" + lastErr

            if (!images.length) throw "没有解析到图片"
            return { images: images }
        },

        // 图床同域、无热链限制；带 Referer 与页面一致更稳
        onImageLoad: (url, comicId, epId) => {
            return { headers: { "User-Agent": UA, "Referer": DEFAULT_BASE + "/" } }
        },

        onThumbnailLoad: (url) => {
            return { headers: { "User-Agent": UA, "Referer": DEFAULT_BASE + "/" } }
        },
    }
}
