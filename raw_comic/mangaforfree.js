class MangaForFree extends ComicSource {

    name = "MangaForFree"
    key = "mangaforfree"
    version = "1.0.0"
    minAppVersion = "1.6.0"
    url = "https://cdn.jsdelivr.net/gh/meaninglesslyy/venera-config@main/raw_comic/mangaforfree.js"

    base = "https://mangaforfree.net"
    logo = "https://mangaforfree.net/wp-content/uploads/2023/02/LOGO-Mangaforfree-Net-2.jpg"

    // 前端每页显示的漫画数
    PER_PAGE = 24
    // 列表页缓存
    LIST_TTL = 10 * 60 * 1000
    // 详情页缓存
    INFO_TTL = 30 * 60 * 1000
    // 章节图缓存
    EP_TTL = 6 * 3600 * 1000

    // ================= 基础 =================

    headers() {
        return {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
            "Referer": this.base + "/",
        }
    }

    sleep(ms) {
        return new Promise(r => setTimeout(r, ms))
    }

    // 拉页面。status 200 不代表拿到有效内容 ——
    // 站点偶尔会回 200 + 空 body（日志里 `<body omitted, length: 0>`），
    // 这种情况必须重试，否则上层只能拿到一页空的 HTML，解析必然失败。
    async get(url, tries = 3) {
        let r = await this.getFull(url, tries)
        return r.body
    }

    // 同 get，但保留响应头（详情页要从 Link 头里取 post id）
    async getFull(url, tries = 3) {
        let lastErr = null
        for (let i = 1; i <= tries; i++) {
            try {
                let res = await Network.get(url, this.headers())
                let body = typeof res.body === "string" ? res.body : ""
                if (res.status === 200 && body.trim().length > 0) {
                    return { body, headers: res.headers || {} }
                }
                lastErr = res.status === 200 ? "empty body" : `HTTP ${res.status}`
            } catch (e) {
                lastErr = e
            }
            if (i < tries) await this.sleep(1500 * i)
        }
        throw `请求失败 ${url}：${lastErr}`
    }

    // 绝对化：站内相对路径补 base，其它保持原样（钩子里绝不能补）
    abs(u) {
        if (!u) return ""
        u = String(u).trim().replace(/&amp;/g, "&")
        if (!u) return ""
        if (u.startsWith("//")) return "https:" + u
        if (/^https?:\/\//i.test(u)) return u
        if (u.startsWith("/")) return this.base + u
        return this.base + "/" + u.replace(/^\.?\//, "")
    }

    slug(u) {
        return String(u || "").replace(/\/+$/, "").split("/").pop()
    }

    imgUrl(img) {
        let a = img?.attributes || {}
        return this.abs(a["data-src"] || a["data-lazy-src"] || a["data-original"] || a["src"] || "")
    }

    // 登记缓存 key，供"清除缓存"精确清理
    trackKey(k) {
        let list = []
        try { list = JSON.parse(this.loadData("cache_keys") || "[]") } catch (e) { }
        if (!Array.isArray(list)) list = []
        if (!list.includes(k)) {
            list.push(k)
            if (list.length > 800) list = list.slice(-800)
            this.saveData("cache_keys", JSON.stringify(list))
        }
    }

    // 文件名清洗：章节名 / 标题会变成下载路径，必须去掉 Windows 非法字符
    sanitize(s, maxLen = 150) {
        if (s === null || s === undefined) return ""
        const FW = {
            "<": "＜", ">": "＞", ":": "：", '"': "”",
            "/": "／", "\\": "＼", "|": "｜", "?": "？", "*": "＊",
        }
        let t = String(s)
            .replace(/[\x00-\x1f\x7f]/g, "")
            .replace(/[<>:"/\\|?*]/g, c => FW[c])
            .replace(/\s+/g, " ")
            .trim()
            .replace(/[.\s]+$/, "")
        if (t.length > maxLen) t = t.slice(0, maxLen).trim().replace(/[.\s]+$/, "")
        if (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|$)/i.test(t)) t = "_" + t
        return t
    }

    // ================= 列表解析 =================

    // 从列表页 HTML 解析条目
    parseList(html) {
        let out = [], seen = new Set()
        if (!html) return out
        let doc
        try {
            doc = new HtmlDocument(html)
            const SEL = [".page-item-detail", ".c-tabs-item__content", ".manga__item", "article.post.type-wp-manga"]
            for (let s of SEL) {
                let els = []
                try { els = doc.querySelectorAll(s) } catch (e) { }
                for (let el of els) {
                    let a = null
                    try { a = el.querySelector(".post-title a, h3 a, h4 a, .item-summary a") } catch (e) { }
                    let link = a?.attributes?.["href"] || ""
                    let title = (a?.text || "").trim()
                    if (!link || !title) continue
                    if (!/\/manga\/[^/]+\/?$/.test(link)) continue
                    let id = this.slug(link)
                    if (!id || seen.has(id)) continue
                    let cover = ""
                    try { cover = this.imgUrl(el.querySelector(".item-thumb img, .tab-thumb img, img")) } catch (e) { }
                    if (cover && this.isJunk(cover)) cover = ""
                    seen.add(id)
                    out.push({ id, title, subTitle: null, cover })
                }
            }
        } catch (e) {
        } finally {
            try { doc?.dispose() } catch (e) { }
        }
        return out
    }

    // results 总数："Results 1 to 24 of 836"
    // 读取列表页的 results 计数
    //
    // 站点真实结构（原站 DOM）：
    //   <div class="c-blog__heading style-2 font-heading">
    //     <div class="h4"><i class="icon ion-ios-star"></i> 8 results</div>
    //   </div>
    //
    // 所以优先直接查这些选择器取文本，比全文正则可靠得多 ——
    // 正文里任何带 "of" / "to" 的文案都可能把正则带偏。
    parseTotal(html) {
        if (!html) return 0

        // ① 精确选择器（站点主结构）
        try {
            let doc = new HtmlDocument(html)
            const SELS = [
                ".c-blog__heading .h4",
                ".c-blog__heading",
                ".h4",
            ]
            for (let sel of SELS) {
                let els = []
                try { els = doc.querySelectorAll(sel) } catch (e) { }
                for (let el of els) {
                    let t = (el.text || "").replace(/\s+/g, " ").trim()
                    let n = this.countFromText(t)
                    if (n > 0) { try { doc.dispose() } catch (e) { } return n }
                }
            }
            try { doc.dispose() } catch (e) { }
        } catch (e) { }

        // ② 全文兜底
        let s = String(html).replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ")
        return this.countFromText(s)
    }

    // 从一段文字里取出"共多少条"
    //
    // 兼容：
    //   "8 results"                          → 8
    //   "Results 1 to 24 of 836"              → 836
    //   "Showing 1–24 of 854 results"         → 854
    //   "1,234 results"                       → 1234
    //   "共 19 本"                            → 19
    countFromText(t) {
        if (!t) return 0
        let s = String(t).replace(/\s+/g, " ")
        let m

        // Results 1 to 24 of 836  /  Showing 1–24 of 836
        m = s.match(/[\d,]+\s*(?:to|–|—|-)\s*[\d,]+\s*(?:of|out of)\s*([\d,]+)/i)
        if (m) return parseInt(m[1].replace(/,/g, ""), 10) || 0

        // 8 results / 1,234 results（最匹配站点实际写法）
        m = s.match(/([\d,]+)\s*(?:results?|items?)\b/i)
        if (m) return parseInt(m[1].replace(/,/g, ""), 10) || 0

        // of 836 results
        m = s.match(/(?:of|out of)\s*([\d,]+)\s*(?:results?|items?)?\b/i)
        if (m) return parseInt(m[1].replace(/,/g, ""), 10) || 0

        // 共 19 本 / 个 / 条
        m = s.match(/共\s*([\d,]+)\s*(?:个|本|条)/)
        if (m) return parseInt(m[1].replace(/,/g, ""), 10) || 0

        return 0
    }

    // 页数 = ceil(总数 / 24)，至少 1 页
    pagesOf(total) {
        let t = parseInt(total, 10)
        if (!Number.isFinite(t) || t <= 0) return 1
        return Math.max(1, Math.ceil(t / this.PER_PAGE))
    }

    // 拉一个列表页（HTML），返回 { comics, maxPage }
    async loadListing(url, cacheKey) {
        if (cacheKey) {
            let raw = this.loadData(cacheKey)
            if (raw) {
                try {
                    let o = JSON.parse(raw)
                    if (o.t && (Date.now() - o.t) < this.LIST_TTL && Array.isArray(o.comics)) {
                        return { comics: o.comics, maxPage: o.maxPage }
                    }
                } catch (e) { }
            }
        }

        let html = await this.get(url)
        let comics = this.parseList(html)
        let total = this.parseTotal(html)

        // ★ maxPage 必须用【该分类自己的】总数，不能拿全站总数顶替。
        //   Completed 只有 19 本 → 1 页；用全站总数会算出几十页，完全是错的。
        //   读不到 results 就不要瞎猜：退化成"按本页条数判断还有没有下一页"，
        //   有 24 条说明后面可能还有，不满 24 条就是末页。
        let maxPage
        if (total > 0) {
            maxPage = this.pagesOf(total)
        } else {
            // 诊断：把页面里所有"像计数"的文字片段打出来，定位站点真实写法
            let plain = String(html).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")
            let hits = []
            let re = /[^.]{0,50}(?:\d[\d,]*\s*(?:of|个|本|result|Result)|result|Result)[^.]{0,50}/g
            let m
            while ((m = re.exec(plain)) !== null && hits.length < 5) {
                let t = m[0].trim()
                if (t) hits.push(t)
            }
            console.log(`[mangaforfree] 无 results 计数 url=${url} 片段=${JSON.stringify(hits)}`)
            maxPage = comics.length >= this.PER_PAGE ? 2 : 1
        }

        if (cacheKey) {
            this.trackKey(cacheKey)
            this.saveData(cacheKey, JSON.stringify({ t: Date.now(), comics, maxPage }))
        }
        return { comics, maxPage }
    }

    // ================= 排序 / 筛选 =================

    // 首页 / 标签 / 搜索用的列表 URL
    listUrl(param, page) {
        let u
        if (param === "latest") u = `${this.base}/manga/`
        else if (param === "views") u = `${this.base}/manga/?m_orderby=views`
        else if (param === "trending") u = `${this.base}/manga/?m_orderby=trending`
        else u = `${this.base}/manga-genre/${param}/`

        let hasQuery = u.includes("?")
        if (page > 1) u += (hasQuery ? "&" : "?") + `paged=${page}`
        return u
    }

    // ================= 发现页 =================

    explore = [
        {
            title: "MangaForFree",
            type: "multiPartPage",
            load: async () => {
                let latest = await this.section("latest", "LATEST")
                let trend = await this.section("trending", "TREND")
                let top = await this.section("views", "TOP VIEWS")
                let done = await this.section("completed", "COMPLETED")
                return [latest, trend, top, done]
            }
        }
    ]

    // 单个区块：列表页 + 封面补全
    async section(param, title) {
        let part = {
            title,
            comics: [],
            viewMore: { page: "category", attributes: { category: title, param } },
        }
        try {
            let r = await this.loadListing(this.listUrl(param, 1), `list_${param}_1`)
            part.comics = this.dedupe(r.comics).slice(0, 15)
        } catch (e) {
        }
        await this.enrichCovers(part.comics, 12)
        return part
    }

    dedupe(list) {
        let seen = new Set()
        return list.filter(c => c && c.id && !seen.has(c.id) && seen.add(c.id))
    }

    // ================= 封面 =================

    isJunk(u) {
        if (!u) return true
        let s = String(u).toLowerCase()
        if (!/^https?:\/\//i.test(s)) return true
        if (/\.(svg|ico)(\?|$)/i.test(s)) return true
        if (/\/(logo|avatar|gravatar|banner|placeholder|spinner)[-_.\/]/i.test(s)) return true
        if (/wp-content\/(themes|plugins)\//i.test(s)) return true
        return false
    }

    pickCover(doc, html) {
        let cands = []
        try {
            let el = doc.querySelector(".summary_image img")
            if (el) {
                ;["data-src", "data-lazy-src", "data-original", "src"].forEach(k => {
                    if (el.attributes?.[k]) cands.push(el.attributes[k])
                })
            }
            ;["meta[property='og:image']", "meta[name='og:image']"].forEach(s => {
                let v = doc.querySelector(s)?.attributes?.["content"]
                if (v) cands.push(v)
            })
        } catch (e) { }
        if (html) {
            let m = String(html).match(/<meta[^>]+(?:property|name)=["']og:image["'][^>]+content=["']([^"']+)["']/i)
            if (m) cands.push(m[1])
        }
        for (let c of cands) {
            let u = this.abs(c)
            if (!u || u === this.logo || /logo/i.test(u) || this.isJunk(u)) continue
            return u
        }
        return this.logo
    }

    // 补封面：最多 max 本，串行 + 自适应节流
    async enrichCovers(comics, max = 12) {
        let list = comics.filter(c => !c.cover).slice(0, max)
        for (let c of list) {
            let hit = this.loadData("cov_" + c.id)
            if (hit) { c.cover = hit; continue }
            try {
                let html = await this.get(`${this.base}/manga/${c.id}/`, 2)
                let doc = new HtmlDocument(html)
                let cover = this.pickCover(doc, html)
                let t = doc.querySelector(".post-title h1")?.text?.trim()
                doc.dispose()
                if (cover) { c.cover = cover; this.trackKey("cov_" + c.id); this.saveData("cov_" + c.id, cover) }
                if (t) c.title = this.sanitize(t, 200)
                await this.sleep(400)
            } catch (e) {
                await this.sleep(1000)
            }
        }
        list.forEach(c => { if (!c.cover) c.cover = this.logo })
    }

    // ================= 分类页 =================

    category = {
        title: "MangaForFree",
        parts: [
            {
                name: "排序",
                type: "fixed",
                itemType: "category",
                categories: ["LATEST", "TOP VIEWS"],
                categoryParams: ["latest", "views"],
            },
            {
                name: "标签",
                type: "fixed",
                itemType: "category",
                categories: [
                    "Action", "Adult", "Adventure", "Comedy", "Completed", "Drama",
                    "Ecchi", "Fantasy", "Harem", "Historical", "Horror", "Josei",
                    "Manga", "Manhua", "Manhwa", "Mature", "Mystery", "Psychological",
                    "Romance", "School Life", "Sci-fi", "Seinen", "Shounen", "Slice of Life",
                    "Smut", "Sports", "Supernatural", "Tragedy", "Webtoon", "Yaoi", "Yuri",
                ],
                categoryParams: [
                    "action", "adult", "adventure", "comedy", "completed", "drama",
                    "ecchi", "fantasy", "harem", "historical", "horror", "josei",
                    "manga", "manhua", "manhwa", "mature", "mystery", "psychological",
                    "romance", "school-life", "sci-fi", "seinen", "shounen", "slice-of-life",
                    "smut", "sports", "supernatural", "tragedy", "webtoon", "yaoi", "yuri",
                ],
            },
        ],
        enableRankingPage: false,
    }

    categoryComics = {
        load: async (category, param, options, page) => {
            let r = await this.loadListing(
                this.listUrl(param, page),
                `list_${param}_${page}`
            )
            let comics = this.dedupe(r.comics)
            await this.enrichCovers(comics, 12)
            return { comics, maxPage: r.maxPage }
        }
    }

    // ================= 搜索 =================
    //
    // Venera 导入时会读 search.enableTagsSuggestions，这个对象不能少。

    search = {
        load: async (keyword, options, page) => {
            let kw = encodeURIComponent(keyword)
            let url = page > 1
                ? `${this.base}/page/${page}/?s=${kw}&post_type=wp-manga`
                : `${this.base}/?s=${kw}&post_type=wp-manga`

            let html = await this.get(url)
            let comics = this.dedupe(this.parseList(html))
            // 搜索结果的 maxPage 也必须用搜索页自己的 results 计数，不能拿全站总数顶替
            let total = this.parseTotal(html)
            let maxPage = total > 0
                ? this.pagesOf(total)
                : (comics.length >= this.PER_PAGE ? 2 : 1)
            await this.enrichCovers(comics, 12)
            return { comics, maxPage }
        },
        enableTagsSuggestions: false,
    }

    // ================= 收藏 =================
    // 站点没有账号体系，用本地收藏即可（app 自带），这里声明空实现保证结构完整。

    favorites = {
        multiFolder: false,
        addOrDelFavorite: async () => { },
        loadFolders: async () => ({ folders: {}, favorited: [] }),
        loadComics: async () => ({ comics: [], maxPage: 1 }),
    }

    // ================= 设置 =================

    settings = {
        clear_cache: {
            title: "清除缓存",
            type: "callback",
            buttonText: "清除列表 / 详情 / 章节图缓存",
            callback: () => {
                // Venera 没有枚举缓存 key 的 API，所以维护一份已登记的 key 清单
                let keys = []
                try { keys = JSON.parse(this.loadData("cache_keys") || "[]") } catch (e) { }
                let n = 0
                keys.forEach(k => { try { this.deleteData(k); n++ } catch (e) { } })
                this.saveData("cache_keys", "[]")
                return `✅ 已清除 ${n} 项缓存`
            }
        }
    }

    // 从详情页 HTML 里找出 WordPress post id
    //
    // 站点会把短链接放在两个地方：
    //   · 响应头 Link: <https://site/?p=362635>; rel=shortlink
    //   · HTML 里 <link rel="shortlink" href="...?p=362635">
    // 还会内嵌 JS 变量 manga_id / post_id。
    extractPostId(html, headers) {
        // ① 响应头 Link: <https://site/?p=362635>; rel=shortlink  —— 最可靠
        if (headers) {
            let link = ""
            for (let k of Object.keys(headers)) {
                if (k.toLowerCase() === "link") { link = String(headers[k] || ""); break }
            }
            let lm = link.match(/[?&]p=(\d{1,9})\b/)
            if (lm) return lm[1]
        }

        let s = String(html || "")
        let m
        m = s.match(/<link[^>]+rel=["']shortlink["'][^>]*href=["'][^"']*[?&]p=(\d{1,9})/i)
        if (m) return m[1]
        m = s.match(/\?p=(\d{4,9})\b/)
        if (m) return m[1]
        m = s.match(/"manga_id"\s*:\s*"?(\d+)/)
        if (m) return m[1]
        m = s.match(/"post_id"\s*:\s*"?(\d+)/)
        if (m) return m[1]
        return ""
    }

    // 通过 admin-ajax 拉章节列表
    //
    // 用于详情页没内嵌章节的情况（站点改成懒加载 / 皮肤变了）。
    async fetchChaptersViaAjax(html, comicId, headers) {
        let postId = this.extractPostId(html, headers)
        let ajaxHeaders = {
            ...this.headers(),
            "X-Requested-With": "XMLHttpRequest",
            "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
            "Origin": this.base,
        }

        // 把一段响应 HTML 解析成章节 Map（新→旧反转成旧→新）
        const parseBody = (body) => {
            let chapters = new Map()
            let seen = new Set(), pairs = []
            let d
            try {
                d = new HtmlDocument(body)
                const push = (href, name) => {
                    href = String(href || "").trim()
                    name = String(name || "").trim()
                    if (!href || !name) return
                    if (!/\/manga\/[^/]+\/[^/]+\/?$/.test(href)) return
                    let ep = this.slug(href)
                    if (!ep || seen.has(ep)) return
                    seen.add(ep)
                    pairs.push([ep, this.sanitize(name, 150) || ep])
                }
                d.querySelectorAll("li.wp-manga-chapter a").forEach(a => push(a.attributes?.["href"], a.text))
            } catch (e) {
            } finally {
                try { d?.dispose() } catch (e) { }
            }
            for (let i = pairs.length - 1; i >= 0; i--) chapters.set(pairs[i][0], pairs[i][1])
            return chapters
        }

        // ② admin-ajax：action=manga_get_chapters&manga=<post id>
        if (postId) {
            try {
                let res = await Network.post(
                    `${this.base}/wp-admin/admin-ajax.php`,
                    ajaxHeaders,
                    `action=manga_get_chapters&manga=${postId}`
                )
                if (res.status === 200 && String(res.body || "").trim()) {
                    let ch = parseBody(res.body)
                    if (ch.size) {
                        console.log(`[mangaforfree] admin-ajax 兜底拿到 ${ch.size} 章 postId=${postId}`)
                        return ch
                    }
                }
                console.log(`[mangaforfree] admin-ajax ${res.status} bodyLen=${String(res.body || "").length}`)
            } catch (e) {
                console.log(`[mangaforfree] admin-ajax 异常：${String(e)}`)
            }
        } else {
            console.log(`[mangaforfree] 取不到 post id，跳过 admin-ajax id=${comicId}`)
        }

        // ③ index.php 的 manga-core 路径（用 slug，不依赖 post id）
        try {
            let res = await Network.post(
                `${this.base}/index.php`,
                ajaxHeaders,
                `manga-core=${encodeURIComponent(comicId)}&manga_ajax=1&maction=get_chapters`
            )
            if (res.status === 200 && String(res.body || "").trim()) {
                let ch = parseBody(res.body)
                if (ch.size) {
                    console.log(`[mangaforfree] manga-core 兜底拿到 ${ch.size} 章 slug=${comicId}`)
                    return ch
                }
            }
            console.log(`[mangaforfree] manga-core ${res.status} bodyLen=${String(res.body || "").length}`)
        } catch (e) {
            console.log(`[mangaforfree] manga-core 异常：${String(e)}`)
        }

        return new Map()
    }

    // ================= 详情 =================

    comic = {
        loadInfo: async (id) => {
            let cacheKey = "info_" + id
            let raw = this.loadData(cacheKey)
            if (raw) {
                try {
                    let o = JSON.parse(raw)
                    if (o.t && (Date.now() - o.t) < this.INFO_TTL && o.chapters) {
                        return new ComicDetails({
                            id, title: o.title, cover: o.cover || this.logo,
                            description: o.description, tags: o.tags, chapters: fromObj(o.chapters),
                        })
                    }
                } catch (e) { }
            }

            let detailRes = await this.getFull(`${this.base}/manga/${id}/`)
            let html = detailRes.body
            let respHeaders = detailRes.headers
            let doc = new HtmlDocument(html)

            let title = this.sanitize(doc.querySelector(".post-title h1")?.text?.trim(), 200) || id
            let cover = this.pickCover(doc, html)
            let desc = doc.querySelector(".summary__content")?.text?.trim()
                || doc.querySelector(".manga-excerpt")?.text?.trim() || ""
            let authors = safeAll(doc, ".author-content a").map(a => (a.text || "").trim())
            let genres = safeAll(doc, ".genres-content a").map(a => (a.text || "").trim())
            let status = doc.querySelector(".post-status .summary-content")?.text?.trim()

            let chapters = new Map()
            let seen = new Set()
            let pairs = []

            const pushChapter = (href, name) => {
                href = String(href || "").trim()
                name = String(name || "").trim()
                if (!href || !name) return
                // 只认 /manga/<id>/<chapter>/ 形式
                if (!/\/manga\/[^/]+\/[^/]+\/?$/.test(href)) return
                let ep = this.slug(href)
                if (!ep || ep === id || seen.has(ep)) return
                seen.add(ep)
                pairs.push([ep, this.sanitize(name, 150) || ep])
            }

            const CHAPTER_SELS = [
                "li.wp-manga-chapter a",
                "li.wp-manga-chapter > a",
                "ul.main.version-chap a",
                ".version-chap a",
            ]
            for (let sel of CHAPTER_SELS) {
                let els = safeAll(doc, sel)
                if (!els.length) continue
                els.forEach(a => pushChapter(a.attributes?.["href"], a.text))
                if (pairs.length) break
            }

            // 最后兜底：扫描所有链接，按 URL 特征认章节
            if (!pairs.length) {
                let all = []
                try { all = doc.querySelectorAll("a") || [] } catch (e) { }
                all.forEach(a => pushChapter(a.attributes?.["href"], a.text))
            }

            // 站点按新→旧排列，反转成旧→新，对齐阅读器的下一章方向
            for (let i = pairs.length - 1; i >= 0; i--) chapters.set(pairs[i][0], pairs[i][1])

            // 诊断：解析不到章节时，把关键信息全部打出来
            if (!chapters.size) {
                let sample = []
                let stats = {}
                try {
                    let all = doc.querySelectorAll("a") || []
                    let mangaLinks = []
                    all.forEach(a => {
                        let h = a.attributes?.["href"] || ""
                        if (/\/manga\//.test(h)) mangaLinks.push(h)
                    })
                    sample = mangaLinks.slice(0, 5)
                    stats = {
                        htmlLen: String(html).length,
                        anchors: all.length,
                        mangaLinks: mangaLinks.length,
                        hasVersionChap: String(html).includes("version-chap"),
                        hasWpMangaChapter: String(html).includes("wp-manga-chapter"),
                        hasAdminAjax: String(html).includes("admin-ajax"),
                        hasMangaIdVar: /"manga_id"\s*:\s*"?\d+/.test(String(html)),
                    }
                } catch (e) { }
                console.log(`[mangaforfree] 未解析到章节 id=${id} stats=${JSON.stringify(stats)} 样本=${JSON.stringify(sample)}`)
            }
            doc.dispose()

            // 详情页里没有章节 → 退回 admin-ajax 拉取
            // 站点的 post id 在响应头 Link 里（?p=362635），也可以从 HTML 里抓
            if (!chapters.size) {
                chapters = await this.fetchChaptersViaAjax(html, id, respHeaders)
            }

            if (!chapters.size) throw "未解析到章节列表"

            let tags = { "作者": authors, "状态": status ? [status] : [], "标签": genres }
            this.trackKey(cacheKey)
            this.saveData(cacheKey, JSON.stringify({
                t: Date.now(), title, cover, description: desc,
                tags, chapters: Object.fromEntries(chapters),
            }))

            return new ComicDetails({ id, title, cover, description: desc, tags, chapters })
        },

        loadEp: async (comicId, epId) => {
            let cacheKey = "ep_" + comicId + "_" + epId
            let raw = this.loadData(cacheKey)
            if (raw) {
                try {
                    let o = JSON.parse(raw)
                    if (o.t && (Date.now() - o.t) < this.EP_TTL && Array.isArray(o.images) && o.images.length) {
                        return { images: o.images }
                    }
                } catch (e) { }
            }

            let html = await this.get(`${this.base}/manga/${comicId}/${epId}/`)
            let doc = new HtmlDocument(html)
            let images = []
            let seen = new Set()
            try {
                doc.querySelectorAll("li.blocks-gallery-item img, .reading-content img").forEach(img => {
                    let u = this.imgUrl(img)
                    if (!u || seen.has(u) || this.isJunk(u)) return
                    seen.add(u)
                    images.push(u)
                })
            } catch (e) { }
            doc.dispose()
            if (!images.length) throw "未解析到图片"

            this.trackKey(cacheKey)
            this.saveData(cacheKey, JSON.stringify({ t: Date.now(), images }))
            return { images }
        },

        // 章节图带 Referer：让 CF 视作同页内嵌加载
        onImageLoad: (image, comicId, epId) => {
            let cfg = {
                headers: {
                    "User-Agent": this.headers()["User-Agent"],
                    "Referer": `${this.base}/manga/${comicId}/${epId}/`,
                },
            }
            // 只在网络地址时改写 url；本地路径原样透传
            if (/^https?:\/\//i.test(String(image || ""))) cfg.url = image
            return cfg
        },

        onThumbnailLoad: (url) => {
            // 必须同步返回；且只改写 http(s) 地址
            let cfg = { headers: { "User-Agent": this.headers()["User-Agent"], "Referer": this.base + "/" } }
            if (/^https?:\/\//i.test(String(url || ""))) cfg.url = url
            return cfg
        },
    }
}

// ================= 工具 =================

function safeAll(doc, sel) {
    try { return doc.querySelectorAll(sel) || [] } catch (e) { return [] }
}

function fromObj(o) {
    let m = new Map()
    for (let k of Object.keys(o || {})) m.set(k, o[k])
    return m
}
