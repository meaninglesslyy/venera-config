

class Asuratoons extends ComicSource {
    name = "Asuratoons"
    key = "asuratoons"
    version = "1.1.0"
    minAppVersion = "1.6.0"
    url = "https://cdn.jsdelivr.net/gh/meaninglesslyy/venera-config@main/raw_comic/asuratoons.js"

    base = "https://www.asuratoons.info"

    authPaths = {
        csrf: "/api/auth/csrf",
        login: "/api/auth/callback/credentials",
        session: "/api/auth/session",
        signout: "/api/auth/signout",
        register: "/api/register",
    }

    actions = {
        getUserFavoriteSlugs: "00a001bb39bfa1c02d75419ec2ebdcf6474a3c87b9",
        toggleFavorite: "4023843944b87f9fea033ba3288618bb9a230c9091",
        setBookmarkStatus: "60264bd51ca460ded7c863bf2a6d405eb795a90c6f",
        removeBookmark: "40348c479dc64c04f09617102d3e7ccc7ba59c3f07",
    }

    sessionCookieName = "__Secure-authjs.session-token"

    perPage = 24

    EXPLORE_LIMIT = 10

    exploreSections = [
        { title: "最近更新", path: "/updates" },
        { title: "热门漫画", path: "/trending?sort=popular&period=today&genreMode=or" },
        { title: "生肉漫画", path: "/browse?genre=Raw" },
    ]

    genrePart = [
        "Girls' Love", "Horror", "Office Workers", "Sci-Fi", "Sports",
        "Thriller", "Psychological", "School Life", "Harem", "Mystery",
        "Romance", "Slice Of Life", "Supernatural", "Boys' Love", "Historical",
    ]

    rankingPart = [
        ["日榜", "/trending?sort=popular&period=today&genreMode=or"],
        ["周榜", "/trending?sort=popular&period=week&genreMode=or"],
        ["月榜", "/trending?sort=popular&period=month&genreMode=or"],
        ["ALL", "/trending?sort=popular&period=all&genreMode=or"],
    ]

    ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36"

    headers(extra) {
        let h = {
            "User-Agent": this.ua,
            "Accept": "*/*",
            "Accept-Language": "en-US,en;q=0.9",
            "Referer": this.base + "/",
        }
        if (extra) {
            for (let k in extra) h[k] = extra[k]
        }
        return h
    }

    async fetchRsc(path, extra) {
        let url = this.base + path
        let h = this.headers({ "RSC": "1" })
        if (extra) {
            for (let k in extra) h[k] = extra[k]
        }
        let res = await Network.get(url, h)
        if (res.status !== 200) {
            throw `Invalid status code: ${res.status} for ${url}`
        }
        return res.body
    }

    async getSessionUser() {
        try {
            let res = await Network.get(this.base + this.authPaths.session, this.headers({ "Accept": "application/json" }))
            if (res.status !== 200) return null
            let body = String(res.body == null ? "" : res.body).trim()
            if (!body || body === "null") return null
            let data = JSON.parse(body)
            if (!data || !data.user) return null
            return data.user
        } catch (e) {
            return null
        }
    }

    async isLoggedIn() {
        let cookies = await Network.getCookies(this.base)
        let hasToken = Array.isArray(cookies) && cookies.some((c) => c.name === this.sessionCookieName || /session-token/i.test(String(c.name)))
        if (!hasToken) return false
        let user = await this.getSessionUser()
        if (!user) return false
        this._lastUser = user
        return true
    }

    async authLogin(email, password) {
        if (!email || !password) throw "请输入邮箱和密码"

        let csrfRes = await Network.get(this.base + this.authPaths.csrf, this.headers({ "Accept": "application/json" }))
        if (csrfRes.status !== 200) throw `获取登录令牌失败 (${csrfRes.status})`
        let csrfJson = null
        try { csrfJson = JSON.parse(csrfRes.body) } catch (e) { throw "登录令牌解析失败" }
        let csrfToken = csrfJson && csrfJson.csrfToken
        if (!csrfToken) throw "登录令牌为空"

        let form = "csrfToken=" + encodeURIComponent(csrfToken) +
            "&email=" + encodeURIComponent(email) +
            "&password=" + encodeURIComponent(password) +
            "&callbackUrl=" + encodeURIComponent(this.base + "/profile")
        let res = await Network.post(this.base + this.authPaths.login, this.headers({
            "Content-Type": "application/x-www-form-urlencoded",
            "X-Auth-Return-Redirect": "1",
            "Accept": "application/json",
            "Origin": this.base,
            "Referer": this.base + "/login",
        }), form)
        if (res.status !== 200 && res.status !== 302) {
            throw `登录失败 (${res.status})`
        }
        let out = null
        try { out = JSON.parse(res.body) } catch (e) { out = null }
        if (!out || !out.url) throw "登录失败：返回数据异常"

        if (String(out.url).indexOf("error=") >= 0) {
            throw "邮箱或密码不正确"
        }

        let user = await this.getSessionUser()
        if (!user) throw "登录失败：会话未建立"
        this._lastUser = user
        return user
    }

    async authLogout() {
        try {
            let csrfRes = await Network.get(this.base + this.authPaths.csrf, this.headers({ "Accept": "application/json" }))
            let csrfJson = csrfRes.status === 200 ? JSON.parse(csrfRes.body) : {}
            let csrfToken = (csrfJson && csrfJson.csrfToken) || ""
            await Network.post(this.base + this.authPaths.signout, this.headers({
                "Content-Type": "application/x-www-form-urlencoded",
                "X-Auth-Return-Redirect": "1",
                "Accept": "application/json",
            }), "csrfToken=" + encodeURIComponent(csrfToken) + "&callbackUrl=" + encodeURIComponent(this.base))
        } catch (e) {

        }
        Network.deleteCookies(this.base)
        this._lastUser = null
        return "ok"
    }

    async callAction(actionId, args, path) {
        let url = this.base + (path || "/")
        let body = JSON.stringify(args == null ? [] : args)
        let res = await Network.post(url, this.headers({
            "Next-Action": actionId,
            "Accept": "text/x-component",
            "Content-Type": "text/plain;charset=UTF-8",
            "Origin": this.base,
            "Referer": this.base + "/",
        }), body)
        if (res.status !== 200) throw `Action 调用失败 (${res.status})`
        let text = String(res.body == null ? "" : res.body)

        let lines = text.split("\n")
        let payload = null
        for (let i = 0; i < lines.length; i++) {
            let m = /^1:(.*)$/.exec(lines[i].trim())
            if (m) { payload = m[1]; break }
        }
        if (payload === null) throw "Action 返回为空"
        if (payload.indexOf("E{") === 0) {

            throw "Action 执行失败（可能未登录）"
        }
        if (payload === "$undefined" || payload === "null") return null
        try {
            return JSON.parse(payload)
        } catch (e) {

            return payload
        }
    }

    async getFavoriteSlugs() {
        let res = await this.callAction(this.actions.getUserFavoriteSlugs, [])
        if (Array.isArray(res)) return res
        return []
    }

    cleanText(s) {
        return String(s == null ? "" : s).replace(/\s+/g, " ").trim()
    }

    abs(u) {
        let s = String(u == null ? "" : u).trim()
        if (!s) return ""
        if (s.indexOf("//") === 0) return "https:" + s
        if (/^https?:\/\//i.test(s)) return s
        if (s.charAt(0) === "/") return this.base + s
        return this.base + "/" + s
    }

    extractJson(text, anchor, jsonStart) {
        let lines = String(text == null ? "" : text).split("\n")
        for (let i = 0; i < lines.length; i++) {
            let line = lines[i]
            let a = line.indexOf(anchor)
            if (a < 0) continue
            let start = line.indexOf(jsonStart, a)
            if (start < 0) start = a
            let depth = 0
            let inStr = false
            let esc = false
            for (let k = start; k < line.length; k++) {
                let c = line[k]
                if (inStr) {
                    if (esc) esc = false
                    else if (c === "\\") esc = true
                    else if (c === '"') inStr = false
                    continue
                }
                if (c === '"') { inStr = true; continue }
                if (c === "{") depth++
                else if (c === "}") {
                    depth--
                    if (depth === 0) {
                        let raw = line.slice(start, k + 1)
                        try {
                            return JSON.parse(raw)
                        } catch (e) {

                            break
                        }
                    }
                }
            }
        }
        return null
    }

    parseListRsc(text) {
        let obj = this.extractJson(text, '{"initialData":', '{"initialData":')
        if (!obj || !obj.initialData) return { manga: [], totalPages: 1, currentPage: 1, filters: {} }
        let d = obj.initialData
        let filters = obj.initialFilters || {}
        return {
            manga: Array.isArray(d.manga) ? d.manga : [],
            totalPages: typeof d.totalPages === "number" ? d.totalPages : 1,
            currentPage: typeof d.currentPage === "number" ? d.currentPage : 1,
            totalCount: typeof d.totalCount === "number" ? d.totalCount : 0,
            filters: filters,
        }
    }

    parseSearchRsc(text) {
        let obj = this.extractJson(text, '{"query":', '{"query":')
        if (!obj) return { manga: [], totalPages: 1, page: 1 }
        return {
            manga: Array.isArray(obj.manga) ? obj.manga : [],
            totalPages: typeof obj.totalPages === "number" ? obj.totalPages : 1,
            page: typeof obj.page === "number" ? obj.page : 1,
        }
    }

    flightTextRefs(text) {
        let refs = {}
        let lines = String(text == null ? "" : text).split("\n")
        for (let i = 0; i < lines.length; i++) {
            let line = lines[i]
            let m = /^([0-9a-f]+):T[0-9a-f]+,(.*)$/.exec(line)
            if (!m) continue
            let id = m[1]
            let raw = m[2]
            let val = raw
            if (raw.length && raw.charAt(0) === '"') {
                try {
                    let end = this.findJsonStringEnd(raw, 0)
                    if (end > 0) val = JSON.parse(raw.slice(0, end + 1))
                } catch (e) {
                    val = raw.replace(/^"|"$/g, "")
                }
            }
            if (refs[id] === undefined) refs[id] = val
        }
        return refs
    }

    findJsonStringEnd(s, quoteIndex) {
        if (s.charAt(quoteIndex) !== '"') return -1
        let esc = false
        for (let k = quoteIndex + 1; k < s.length; k++) {
            let c = s.charAt(k)
            if (esc) { esc = false; continue }
            if (c === "\\") { esc = true; continue }
            if (c === '"') return k
        }
        return -1
    }

    resolveRef(ref, refs) {
        let s = String(ref == null ? "" : ref)
        let m = /^\$@?([0-9a-f]+)$/.exec(s)
        if (m && refs[m[1]] !== undefined) return refs[m[1]]
        return s
    }

    flightRecord(text, id) {
        let lines = String(text == null ? "" : text).split("\n")
        let re = new RegExp("(^|[^0-9a-f])" + id + ":")
        for (let i = 0; i < lines.length; i++) {
            let line = lines[i]
            let m = re.exec(line)
            if (!m) continue
            let raw = line.slice(m.index + m[0].length)

            let c0 = raw.charAt(0)
            if (c0 !== "[" && c0 !== "{") continue
            let openIdx = 0
            let open = c0
            let close = open === "[" ? "]" : "}"
            let depth = 0
            let inStr = false
            let esc = false
            for (let k = openIdx; k < raw.length; k++) {
                let c = raw.charAt(k)
                if (inStr) {
                    if (esc) esc = false
                    else if (c === "\\") esc = true
                    else if (c === '"') inStr = false
                    continue
                }
                if (c === '"') { inStr = true; continue }
                if (c === open) depth++
                else if (c === close) {
                    depth--
                    if (depth === 0) {
                        try {
                            return JSON.parse(raw.slice(openIdx, k + 1))
                        } catch (e) {

                            break
                        }
                    }
                }
            }
        }
        return null
    }

    toComic(m, extraTags) {
        let title = this.cleanText(m.title) || this.cleanText(m.slug) || "Unknown"
        let slug = String(m.slug == null ? "" : m.slug)
        let cover = this.abs(m.coverImage)
        if (!cover) cover = this.base + "/icon.png"
        let desc = this.cleanText(m.description)

        desc = desc.replace(/\|/g, " ")
        let tags = []
        if (Array.isArray(m.genres)) tags = m.genres.map((g) => this.cleanText(g)).filter((g) => g)
        if (Array.isArray(extraTags)) {
            for (let t of extraTags) if (t && tags.indexOf(t) < 0) tags.push(t)
        }

        let sub = ""
        if (m.rating !== null && m.rating !== undefined && String(m.rating) !== "") {
            sub = "★ " + String(m.rating)
        }
        let latest = m.latestChapter && m.latestChapter.title ? this.cleanText(m.latestChapter.title) : ""
        if (latest) sub = sub ? sub + " · " + latest : latest
        return new Comic({
            id: slug,
            title: title,
            subTitle: sub,
            cover: cover,
            tags: tags,
            description: desc,
        })
    }

    account = {

        login: async (account, pwd) => {
            let user = await this.authLogin(account, pwd)

            try { this.saveData("user", user) } catch (e) { }
            return user
        },

        logout: async () => {
            await this.authLogout()
            try { this.deleteData("user") } catch (e) { }
        },

        loginWithWebview: {
            url: "https://www.asuratoons.info/login",

            checkStatus: (url, title) => {
                return String(url || "").indexOf("asuratoons.info/profile") >= 0 || String(url || "").indexOf("asuratoons.info") >= 0 && String(title || "").indexOf("Login") < 0
            },
        },

        registerWebsite: "https://www.asuratoons.info/register",
    }

    favorites = {
        multiFolder: false,

        addOrDelFavorite: async (comicId, folderId, isAdding, favId) => {
            let slug = String(comicId == null ? "" : comicId)
            if (!slug) throw "Invalid comic id"

            let cookies = await Network.getCookies(this.base)
            let hasToken = Array.isArray(cookies) && cookies.some((c) => /session-token/i.test(String(c.name)))
            if (!hasToken) throw "Login expired"

            let current = []
            try {
                current = await this.getFavoriteSlugs()
            } catch (e) {
                throw "Login expired"
            }
            let isFav = current.indexOf(slug) >= 0
            if (isAdding && isFav) return "ok"
            if (!isAdding && !isFav) return "ok"

            let res
            try {
                res = await this.callAction(this.actions.toggleFavorite, [slug])
            } catch (e) {
                throw "Login expired"
            }
            return "ok"
        },

        loadComics: async (page, folder) => {
            let slugs = []
            try {
                slugs = await this.getFavoriteSlugs()
            } catch (e) {
                throw "Login expired"
            }
            if (!Array.isArray(slugs) || !slugs.length) return { comics: [], maxPage: 1 }

            let comics = []
            let limit = 4
            let idx = 0
            while (idx < slugs.length) {
                let batch = slugs.slice(idx, idx + limit)
                idx += limit
                let got = await Promise.all(batch.map(async (slug) => {
                    try {
                        let text = await this.fetchRsc("/manga/" + encodeURIComponent(slug))
                        let obj = this.extractJson(text, '{"manga":', '{"manga":')
                        if (obj && obj.manga) {
                            return this.toComic({
                                slug: obj.manga.slug,
                                title: obj.manga.title,
                                coverImage: obj.manga.coverImage,
                                description: obj.manga.description,
                                genres: obj.manga.genres,
                                rating: obj.manga.rating,
                                latestChapter: null,
                            })
                        }
                    } catch (e) { }
                    return null
                }))
                for (let c of got) if (c) comics.push(c)
            }
            return { comics: comics, maxPage: 1 }
        },
    }

    bookmarks = {
        status: async (slug) => {
            let list = await this.getBookmarkList()
            return list.some((b) => String(b.slug) === String(slug))
        },

        set: async (slug, status) => {
            let s = status == null ? true : status
            return await this.callAction(this.actions.setBookmarkStatus, [String(slug), s], "/manga/" + encodeURIComponent(String(slug)))
        },

        remove: async (slug) => {
            return await this.callAction(this.actions.removeBookmark, [String(slug)], "/manga/" + encodeURIComponent(String(slug)))
        },

        list: async () => {
            try {
                let text = await this.fetchRsc("/profile")
                let obj = this.extractProfilePayload(text)
                if (!obj) return []
                let arr = obj.bookmarks
                return Array.isArray(arr) ? arr : []
            } catch (e) {
                return []
            }
        },

        extractProfilePayload: (text) => {
            let s = String(text == null ? "" : text)
            let key = '"bookmarks":'
            let i = s.indexOf(key)
            if (i < 0) return null
            let start = s.indexOf("[", i)
            if (start < 0) return null
            let depth = 0
            let inStr = false
            let esc = false
            for (let k = start; k < s.length; k++) {
                let c = s[k]
                if (inStr) {
                    if (esc) esc = false
                    else if (c === "\\") esc = true
                    else if (c === '"') inStr = false
                    continue
                }
                if (c === '"') { inStr = true; continue }
                if (c === "[") depth++
                else if (c === "]") {
                    depth--
                    if (depth === 0) {
                        try {
                            let arr = JSON.parse(s.slice(start, k + 1))
                            return { bookmarks: arr }
                        } catch (e) {
                            return null
                        }
                    }
                }
            }
            return null
        },
    }

    bookmarkStatus(slug) { return this.bookmarks.status(slug) }
    setBookmark(slug, status) { return this.bookmarks.set(slug, status) }
    removeBookmark(slug) { return this.bookmarks.remove(slug) }
    getBookmarkList() { return this.bookmarks.list() }
    extractProfilePayload(text) { return this.bookmarks.extractProfilePayload(text) }

    explore = [
        {
            title: "Asuratoons",
            type: "multiPartPage",
            load: async () => {
                let defs = this.exploreSections
                let results = await Promise.all(defs.map(async (d) => {
                    try {
                        let text = await this.fetchRsc(d.path)
                        let r = this.parseListRsc(text)
                        return r.manga.slice(0, this.EXPLORE_LIMIT).map((m) => this.toComic(m))
                    } catch (e) {
                        return null
                    }
                }))
                let parts = []
                for (let i = 0; i < defs.length; i++) {
                    let comics = results[i]
                    if (!comics || !comics.length) continue
                    parts.push({
                        title: defs[i].title,
                        comics: comics,
                        viewMore: {
                            page: "category",
                            attributes: {
                                category: defs[i].title,
                                param: defs[i].path,
                            },
                        },
                    })
                }
                return parts
            },
        },
    ]

    category = {
        title: "Asuratoons ",
        parts: [
            {
                name: "最近更新",
                type: "fixed",
                categories: [
                    {
                        label: "最近更新",
                        target: {
                            page: "category",
                            attributes: { category: "最近更新", param: "/updates" },
                        },
                    },
                ],
            },
            {
                name: "热门漫画",
                type: "fixed",
                categories: this.rankingPart.map(function (p) {
                    return {
                        label: p[0],
                        target: {
                            page: "category",
                            attributes: { category: "热门漫画 · " + p[0], param: p[1] },
                        },
                    }
                }),
            },
            {
                name: "生肉漫画",
                type: "fixed",
                categories: [
                    {
                        label: "生肉漫画",
                        target: {
                            page: "category",
                            attributes: { category: "生肉漫画", param: "/browse?genre=Raw" },
                        },
                    },
                ],
            },
            {
                name: "分类",
                type: "fixed",
                categories: [
                    "Girls' Love", "Horror", "Office Workers", "Sci-Fi", "Sports",
                    "Thriller", "Psychological", "School Life", "Harem", "Mystery",
                    "Romance", "Slice Of Life", "Supernatural", "Boys' Love", "Historical",
                ].map(function (g) {
                    return {
                        label: g,
                        target: {
                            page: "category",
                            attributes: {
                                category: "分类 · " + g,
                                param: "/browse?genre=" + encodeURIComponent(g),
                            },
                        },
                    }
                }),
            },
        ],
        enableRankingPage: false,
    }

    categoryComics = {
        load: async (category, param, options, page) => {
            let p = String(param == null ? "" : param)
            if (!p) throw "Invalid category param"

            let path = p.indexOf("/") === 0 ? p : "/" + p
            path = path + (path.indexOf("?") >= 0 ? "&" : "?") + "page=" + page
            let text = await this.fetchRsc(path)
            let r = this.parseListRsc(text)
            let comics = r.manga.map((m) => this.toComic(m))
            let mp = r.totalPages > 0 ? r.totalPages : 1
            return { comics: comics, maxPage: mp }
        },
    }

    search = {
        load: async (keyword, page) => {
            let path = "/search?q=" + encodeURIComponent(keyword) + "&page=" + page
            let text = await this.fetchRsc(path)
            let r = this.parseSearchRsc(text)
            let comics = r.manga.map((m) => this.toComic(m))
            let mp = r.totalPages > 0 ? r.totalPages : 1
            return { comics: comics, maxPage: mp }
        },
    }

    comic = {
        loadInfo: async (id) => {
            let slug = String(id == null ? "" : id)
            let text = await this.fetchRsc("/manga/" + encodeURIComponent(slug))
            let obj = this.extractJson(text, '{"manga":', '{"manga":')
            if (!obj || !obj.manga) {
                throw `Failed to parse manga: ${slug}`
            }
            let m = obj.manga

            let title = this.cleanText(m.title) || slug
            let cover = this.abs(m.coverImage)
            if (!cover) cover = this.base + "/icon.png"

            let refs = this.flightTextRefs(text)
            let description = this.resolveRef(m.description, refs)
            description = this.cleanText(description)

            let tags = {}
            if (Array.isArray(m.genres) && m.genres.length) {
                tags["Genres"] = m.genres.map((g) => this.cleanText(g)).filter((g) => g)
            }
            let alt = this.cleanText(m.alternativeName)
            if (alt) tags["Alternative Names"] = alt.split("/").map((x) => this.cleanText(x)).filter((x) => x)
            let author = this.cleanText(m.author)
            if (author) tags["Author"] = [author]
            let artist = this.cleanText(m.artist)
            if (artist) tags["Artist"] = [artist]
            let status = this.cleanText(m.status)
            if (status) tags["Status"] = [status]
            if (m.rating !== null && m.rating !== undefined && String(m.rating) !== "") {
                tags["Rating"] = [String(m.rating)]
            }
            if (m.isAdult === true) tags["Adult"] = ["Yes"]

            let pairs = []
            if (Array.isArray(m.chapters)) {
                for (let ch of m.chapters) {
                    let chSlug = this.cleanText(ch.slug)
                    if (!chSlug) continue
                    let chTitle = this.cleanText(ch.title) || chSlug
                    pairs.push([chSlug, chTitle])
                }
            }
            let chapters = {}
            for (let i = pairs.length - 1; i >= 0; i--) {
                chapters[pairs[i][0]] = pairs[i][1]
            }

            let recommend = []
            let rel = obj.relatedMangasPromise
            if (typeof rel === "string") {
                let mm = /^\$@?([0-9a-f]+)$/.exec(rel)
                if (mm) {
                    let arr = this.flightRecord(text, mm[1])
                    if (Array.isArray(arr)) {
                        recommend = arr.map((x) => this.toComic(x))
                    }
                }
            } else if (Array.isArray(rel)) {
                recommend = rel.map((x) => this.toComic(x))
            }

            return new ComicDetails({
                title: title,
                cover: cover,
                description: description,
                tags: tags,
                chapters: chapters,
                url: this.base + "/manga/" + slug,
                recommend: recommend,
            })
        },

        loadEp: async (comicId, epId) => {
            let slug = String(epId == null ? "" : epId)
            let text = await this.fetchRsc("/chapter/" + encodeURIComponent(slug))
            let obj = this.extractJson(text, '{"chapter":', '{"chapter":')
            if (!obj || !obj.chapter) {
                throw `Failed to parse chapter: ${slug}`
            }
            let ch = obj.chapter
            let images = []
            if (Array.isArray(ch.images)) {
                for (let u of ch.images) {
                    let s = this.abs(u)
                    if (s) images.push(s)
                }
            }
            return { images: images }
        },

        onClickTag: (namespace, tag) => {
            let t = this.cleanText(tag)
            if (!t) return null
            if (namespace !== "Genres") return null
            return {
                page: "category",
                attributes: {
                    category: t,
                    param: "/browse?genre=" + encodeURIComponent(t),
                },
            }
        },

        idMatch: "asuratoons\\.info/manga/([^/?#]+)",

        link: {
            domains: ["asuratoons.info", "www.asuratoons.info"],
            linkToId: (url) => {
                let m = /asuratoons\.info\/manga\/([^/?#]+)/i.exec(String(url == null ? "" : url))
                return m ? m[1] : null
            },
        },
    }

    translation = {
        "zh_CN": {
            "Asuratoons": "Asuratoons",
            "Genres": "类型",
            "最近更新": "最近更新",
            "热门漫画": "热门漫画",
            "生肉漫画": "生肉漫画",
            "分类": "分类",
        },
        "zh_TW": {
            "Asuratoons": "Asuratoons",
            "Genres": "類型",
        },
        "en": {},
    }
}
