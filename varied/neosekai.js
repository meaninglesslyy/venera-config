
class NeoSekai extends ComicSource {
    name = "NeoSekai"
    key = "neosekai"
    version = "1.3.2"
    minAppVersion = "1.6.0"
    url = "https://cdn.jsdelivr.net/gh/meaninglesslyy/venera-config@main/varied/neosekai.js"

    base = "https://neosek.ai"

    SITE_ICON = "https://storage2.hentai.wiki/image/xbmkqvfc7ydjel5estu6pwd2jq/thumb.webp"

    DEAD_HOSTS = ["up6755ae-c.hentai.wiki:2096", "up6755ae-c.hentai.wiki"]

    init() {
        this.base = String(this.base || "").replace(/\/+$/, "")
    }

    async headers() {
        let h = {
            "Accept": "application/json",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        }
        try {
            let cookies = await Network.getCookies(this.base)
            if (Array.isArray(cookies) && cookies.length) {
                h["Cookie"] = cookies.map(c => c.name + "=" + c.value).join("; ")
            }
        } catch (e) {}
        return h
    }

    async api(path, params) {
        let url = this.base + path
        if (params) {
            let qs = []
            for (let k in params) {
                let v = params[k]
                if (v === null || v === undefined || v === "") continue
                qs.push(encodeURIComponent(k) + "=" + encodeURIComponent(String(v)))
            }
            if (qs.length) url += (url.indexOf("?") >= 0 ? "&" : "?") + qs.join("&")
        }
        let res = await Network.get(url, await this.headers())
        if (res.status !== 200) {
            throw "NeoSekai HTTP " + res.status + " @ " + path
        }
        let json
        try {
            json = JSON.parse(res.body)
        } catch (e) {
            throw "NeoSekai 返回不是 JSON @ " + path
        }
        if (json.code !== 0) {
            throw "NeoSekai 接口错误 " + json.code + ": " + (json.message || "")
        }
        return json.data
    }

    pickFile(file) {
        if (!file) return ""
        let url = file.url || ""
        if (url) return url
        return ""
    }

    pickStyleFile(obj, prefer) {
        if (!obj) return null
        let styles = obj.styles || []
        let order = prefer ? [prefer, "medium", "large", "thumb"] : ["medium", "large", "thumb"]
        for (let name of order) {
            for (let s of styles) {
                if (s && s.name === name && s.file) return s.file
            }
        }
        if (obj.original && obj.original.file) return obj.original.file
        if (obj.file) return obj.file
        return null
    }

    coverUrl(coverObj) {
        let f = this.pickStyleFile(coverObj, "medium")
        let u = f ? this.pickFile(f) : ""
        return u || this.SITE_ICON
    }

    fileUrls(file) {
        if (!file) return []
        let out = []
        let seen = {}
        let add = (u) => {
            if (!u) return

            let m = String(u).match(/^https?:\/\/([^\/?#]+)/i)
            if (!m) return
            let host = m[1].toLowerCase()
            if (this.DEAD_HOSTS.indexOf(host) >= 0) return
            if (seen[u]) return
            seen[u] = true
            out.push(u)
        }
        add(file.url)
        let fb = file.fallbacks || []
        for (let i = 0; i < fb.length; i++) add(fb[i])
        return out
    }

    parseComic(item) {
        if (!item || item.id === undefined || item.id === null) return null
        let title = String(item.title || "").trim()
        if (!title) title = "N/A"

        let subParts = []
        let creators = item.creators || []
        for (let c of creators) {
            if (c && c.name) subParts.push(String(c.name))
        }
        let subtitle = subParts.join(" / ")

        let tags = []
        let th = item.tag_highlights || []
        for (let t of th) {
            if (t && t.name) tags.push(String(t.name))
        }
        let descBits = []
        if (item.category && item.category.name) descBits.push(item.category.name)
        if (item.rating === "r18") descBits.push("R18")
        let description = descBits.join(" · ")
        return new Comic({
            id: String(item.id),
            title: title,
            subtitle: subtitle,
            cover: this.absCover(item.cover),
            tags: tags,
            description: description,
            language: item.language || null,
            maxPage: 1,
        })
    }

    absCover(coverObj) {
        let u = this.coverUrl(coverObj)
        if (!u) return this.SITE_ICON
        return u
    }

    async listFrom(path, params) {
        let data = await this.api(path, params)
        let items = (data && data.items) || []
        let comics = []
        for (let it of items) {
            let c = this.parseComic(it)
            if (c) comics.push(c)
        }
        return { comics: comics, next: (data && data.next_cursor) || null }
    }

    account = {
        login: async (account, pwd) => {
            if (!account || !pwd) throw "账号和密码不能为空"
            let body = JSON.stringify({ return_to: "/", login: account, password: pwd })
            let res = await Network.post(
                this.base + "/api/session/password",
                {
                    "Accept": "application/json",
                    "Content-Type": "application/json",
                    "Origin": this.base,
                    "Referer": this.base + "/login",
                    "x-acg-request": "1",
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                },
                body
            )
            if (res.status === 401 || res.status === 403) throw "账号或密码错误"
            if (res.status !== 200) throw "登录失败 (" + res.status + ")"
            let json = null
            try { json = JSON.parse(res.body) } catch (e) { throw "登录返回异常" }
            if (!json || json.code !== 0) throw "登录失败：" + ((json && json.message) || "未知错误")
            let data = json.data
            if (data && data.token) this.saveData("session_token", data.token)
            let user = (data && (data.account || data.user)) || data || null
            if (user) this.saveData("account_info", JSON.stringify(user))
            return "ok"
        },
        logout: () => {
            this.deleteData("session_token")
            this.deleteData("account_info")
            Network.deleteCookies(this.base)
        },
        registerWebsite: "https://neosek.ai/register",
    }

    explore = [
        {
            title: "NeoSekai",
            type: "multiPartPage",
            load: async () => {
                let parts = []
                let latest = await this.listFrom("/api/v1/works", { content_type: "manga", sort: "latest", limit: 24 })
                parts.push({
                    title: "最近更新",
                    comics: latest.comics.slice(0, 12),
                    viewMore: {
                        page: "category",
                        attributes: { category: "最近更新", param: "manga|latest" },
                    },
                })
                let hot = await this.listFrom("/api/v1/works", { content_type: "manga", sort: "hot", limit: 24 })
                parts.push({
                    title: "热度",
                    comics: hot.comics.slice(0, 12),
                    viewMore: {
                        page: "category",
                        attributes: { category: "热度", param: "manga|hot" },
                    },
                })
                return parts
            },
        },
        {
            title: "R15",
            type: "multiPartPage",
            load: async () => {
                let parts = []
                let latest = await this.listFrom("/api/v1/works", { content_type: "manga", sort: "latest", limit: 24, rating: "r15" })
                parts.push({
                    title: "R15 最近更新",
                    comics: latest.comics.slice(0, 12),
                    viewMore: {
                        page: "category",
                        attributes: { category: "R15 最近更新", param: "manga|latest|r15" },
                    },
                })
                let hot = await this.listFrom("/api/v1/works", { content_type: "manga", sort: "hot", limit: 24, rating: "r15" })
                parts.push({
                    title: "R15 热度",
                    comics: hot.comics.slice(0, 12),
                    viewMore: {
                        page: "category",
                        attributes: { category: "R15 热度", param: "manga|hot|r15" },
                    },
                })
                return parts
            },
        },
        {
            title: "R18",
            type: "multiPartPage",
            load: async () => {
                let parts = []
                let latest = await this.listFrom("/api/v1/works", { content_type: "manga", sort: "latest", limit: 24, rating: "r18" })
                parts.push({
                    title: "R18 最近更新",
                    comics: latest.comics.slice(0, 12),
                    viewMore: {
                        page: "category",
                        attributes: { category: "R18 最近更新", param: "manga|latest|r18" },
                    },
                })
                let hot = await this.listFrom("/api/v1/works", { content_type: "manga", sort: "hot", limit: 24, rating: "r18" })
                parts.push({
                    title: "R18 热度",
                    comics: hot.comics.slice(0, 12),
                    viewMore: {
                        page: "category",
                        attributes: { category: "R18 热度", param: "manga|hot|r18" },
                    },
                })
                return parts
            },
        },
    ]

    category = {
        title: "NeoSekai",
        parts: [
            {
                name: "ALL",
                type: "fixed",
                itemType: "category",
                categories: ["ALL"],
                categoryParams: ["all"],
            },
            {
                name: "同人志",
                type: "fixed",
                itemType: "category",
                categories: ["全彩", "NTR", "AI作画", "中文字幕", "乱伦", "无修正", "后宫", "纯爱", "内射/中出", "调教", "AI", "兽耳", "睡眠奸", "足交", "痴女", "口交", "高潮脸/阿黑颜", "催眠", "强制/硬上", "按摩", "萝莉", "强奸", "R18", "堕落", "COS", "旗袍", "猫女", "白丝", "尾巴", "崩坏：星穹铁道"],
                categoryParams: ["c1|t1724", "c1|t1723", "c1|t1725", "c1|t20269", "c1|t12598", "c1|t19795", "c1|t1258", "c1|t1527", "c1|t3068", "c1|t3099", "c1|t3423", "c1|t3459", "c1|t3688", "c1|t3851", "c1|t13719", "c1|t3146", "c1|t3166", "c1|t3457", "c1|t3543", "c1|t3628", "c1|t3659", "c1|t3668", "c1|t5093", "c1|t7105", "c1|t9726", "c1|t11214", "c1|t12211", "c1|t12331", "c1|t15330", "c1|t16986"],
            },
            {
                name: "商业漫画",
                type: "fixed",
                itemType: "category",
                categories: ["恋爱", "日本漫画", "奇幻", "搞笑", "日漫", "漫画", "校园", "战斗", "原创", "日常", "短篇", "マンガ", "少女漫画", "连载中", "小说改", "日漫BG", "青年漫画", "热血", "百合", "少女漫", "治愈", "一般向", "科幻", "异世界", "少年漫画", "少女", "轻小说改", "悬疑", "后宫", "卖肉"],
                categoryParams: ["c2|t1315", "c2|t8952", "c2|t1666", "c2|t1507", "c2|t7202", "c2|t21718", "c2|t1316", "c2|t2002", "c2|t8211", "c2|t1576", "c2|t8641", "c2|t8953", "c2|t8639", "c2|t10574", "c2|t2551", "c2|t9032", "c2|t5532", "c2|t3382", "c2|t3584", "c2|t8638", "c2|t1869", "c2|t8654", "c2|t2307", "c2|t4443", "c2|t10333", "c2|t4143", "c2|t2388", "c2|t1856", "c2|t1258", "c2|t6985"],
            },
            {
                name: "画师CG",
                type: "fixed",
                itemType: "category",
                categories: ["COS", "兄妹", "奇幻", "全彩", "制服", "兽耳", "拘束", "魔女", "过膝袜", "体操服", "原创", "圣诞", "插画", "粉红护士", "BDSM", "束缚", "哭哭", "画集", "眼镜娘"],
                categoryParams: ["c3|t9726", "c3|t1572", "c3|t1666", "c3|t1724", "c3|t3205", "c3|t3459", "c3|t3680", "c3|t4363", "c3|t4738", "c3|t4974", "c3|t8211", "c3|t11497", "c3|t11843", "c3|t13131", "c3|t13978", "c3|t13979", "c3|t17328", "c3|t19045", "c3|t19615"],
            },
            {
                name: "游戏CG",
                type: "fixed",
                itemType: "category",
                categories: ["游戏CG", "R18", "GalGame", "18禁游戏", "18禁", "CG集", "成人游戏", "恋爱", "奇幻", "女仆", "学园", "凌辱", "18禁游戏CG", "adult", "调教", "女教师", "人妻", "成人向", "eroge", "教师", "泳装", "巨乳", "Fantasy", "堕落", "天使", "ゲームCG", "game CG", "成人游戏CG", "校园", "巫女"],
                categoryParams: ["c4|t21846", "c4|t5093", "c4|t20971", "c4|t21852", "c4|t7116", "c4|t21853", "c4|t21858", "c4|t1315", "c4|t1666", "c4|t3172", "c4|t7100", "c4|t3103", "c4|t21873", "c4|t21928", "c4|t3099", "c4|t3621", "c4|t3435", "c4|t7106", "c4|t21864", "c4|t4329", "c4|t4747", "c4|t4892", "c4|t5448", "c4|t7105", "c4|t14491", "c4|t21860", "c4|t21877", "c4|t21951", "c4|t1316", "c4|t3077"],
            },
            {
                name: "图集",
                type: "fixed",
                itemType: "category",
                categories: ["图集", "纯爱", "丝袜", "AI", "单行本", "足控", "腿部特写", "足"],
                categoryParams: ["c5|t11785", "c5|t1527", "c5|t3101", "c5|t3423", "c5|t10312", "c5|t13140", "c5|t18632", "c5|t18815"],
            },
            {
                name: "Cosplay",
                type: "fixed",
                itemType: "category",
                categories: ["COS", "Cosplay", "写真", "图集", "R18", "Kuuko W", "兔女郎", "G44不会受伤", "泳装", "女仆", "桜井宁宁", "制服", "Umeko J", "水淼", "绮太郎", "旗袍", "Kitaro绮太郎", "JK", "铃木美咲", "水淼Aqua", "橙子喵酱", "封疆疆v", "圣诞", "星之迟迟", "小蔡头喵喵喵", "自拍", "爆机少女喵小吉", "沖田凜花", "黑丝", "喵小吉"],
                categoryParams: ["c6|t9726", "c6|t11212", "c6|t11279", "c6|t11785", "c6|t5093", "c6|t19328", "c6|t3160", "c6|t23477", "c6|t4747", "c6|t3172", "c6|t12180", "c6|t3205", "c6|t25550", "c6|t11237", "c6|t27322", "c6|t11214", "c6|t27325", "c6|t10572", "c6|t18279", "c6|t11213", "c6|t13880", "c6|t27743", "c6|t11497", "c6|t28065", "c6|t24049", "c6|t11285", "c6|t11758", "c6|t23905", "c6|t12204", "c6|t13136"],
            },
            {
                name: "欧美",
                type: "fixed",
                itemType: "category",
                categories: ["欧美漫画", "超级英雄", "科幻", "动作", "搞笑", "奇幻", "短篇集", "末日"],
                categoryParams: ["c7|t13201", "c7|t13203", "c7|t2307", "c7|t5220", "c7|t1507", "c7|t1666", "c7|t9037", "c7|t10612"],
            },
            {
                name: "韩漫",
                type: "fixed",
                itemType: "category",
                categories: ["爱情", "奇幻", "TL", "冒险", "长条", "穿越", "耽美", "校园", "重生", "都市", "悬疑", "恋爱", "武侠", "少年", "生活", "职场", "格斗", "惊悚", "励志", "百合", "欢乐向", "奇幻冒险", "生存", "异世界", "治愈", "搞笑", "热血", "轻小说", "恐怖", "古风"],
                categoryParams: ["c25|t4848", "c25|t1666", "c25|t11031", "c25|t4444", "c25|t27038", "c25|t4864", "c25|t7303", "c25|t1316", "c25|t1712", "c25|t1791", "c25|t1856", "c25|t1315", "c25|t6373", "c25|t8846", "c25|t10571", "c25|t1872", "c25|t3720", "c25|t1858", "c25|t2542", "c25|t3584", "c25|t10966", "c25|t27932", "c25|t6979", "c25|t4443", "c25|t1869", "c25|t1507", "c25|t3382", "c25|t4361", "c25|t1859", "c25|t13158"],
            },
            {
                name: "其他",
                type: "fixed",
                itemType: "category",
                categories: ["全彩", "AI作画", "NTR", "人妻", "黑人", "催眠", "古风", "调教", "3d", "剧情向", "AI上色", "纯爱", "玄幻", "母子", "精神控制", "微分几何", "狭义相对论", "广义相对论", "高潮脸/阿黑颜", "雌小鬼", "雌堕", "触手", "电车", "巨乳", "科普", "COS", "开大车", "图集", "崩坏：星穹铁道", "日语"],
                categoryParams: ["c8|t1724", "c8|t1725", "c8|t1723", "c8|t3435", "c8|t1753", "c8|t3457", "c8|t13158", "c8|t3099", "c8|t5077", "c8|t5095", "c8|t17056", "c8|t1527", "c8|t1707", "c8|t1759", "c8|t3095", "c8|t3139", "c8|t3140", "c8|t3141", "c8|t3166", "c8|t3425", "c8|t3548", "c8|t3852", "c8|t4615", "c8|t4892", "c8|t6978", "c8|t9726", "c8|t11362", "c8|t11785", "c8|t16986", "c8|t17493"],
            },
        ],
    }

    _facetsTotal = {}

    async getFacetTotal(contentType) {
        let key = String(contentType || "")
        if (this._facetsTotal[key] !== undefined) return this._facetsTotal[key]
        let total = 0
        try {
            let params = {}
            if (key) params.content_type = key
            let data = await this.api("/api/v1/works/facets", params)
            let langs = (data && data.languages) || []
            for (let i = 0; i < langs.length; i++) {
                total += Number(langs[i].count || 0)
            }
        } catch (e) {
            total = 0
        }
        if (total > 0) this._facetsTotal[key] = total
        return total
    }

    categoryComics = {

        optionList: [
            {
                label: "分级",
                type: "select",
                options: ["all-全部", "r15-R15", "r18-R18"],
                default: "all",
            },
        ],

        load: async (category, param, options, page) => {
            let p = String(param || "all")
            let reqPage = page && page > 1 ? page : 1
            let optVals = (options && options.length) ? options : []
            let ratingOpt = optVals.length > 0 ? String(optVals[0] || "all") : "all"
            let key = p + "|" + optVals.join(",")
            let LIMIT = 20

            let params = { limit: LIMIT }

            let totalWorks = 0
            let isTag = false

            if (p === "all") {
                params.content_type = "manga"
                params.sort = "latest"
            } else if (p.indexOf("c") === 0 && p.indexOf("|") > 0) {

                let sp = p.split("|")
                let catId = sp[0].slice(1)
                if (catId) params.category = catId
                let second = sp[1] || ""
                if (second.indexOf("t") === 0) {
                    params.tag = second.slice(1)
                    isTag = true
                }
                params.content_type = "manga"
                params.sort = "latest"
                totalWorks = 0
            } else if (p.indexOf("rating:") === 0) {

                let rp = p.split("|")
                let rating = rp[0].split(":")[1]
                params.content_type = "manga"
                params.sort = "latest"
                if (rating) params.rating = rating
                totalWorks = await this.getFacetTotal("manga")
            } else if (p.indexOf("works|") === 0) {

                let sp = p.split("|")
                params.content_type = "manga"
                params.sort = sp[1] || "latest"
                if (sp[2]) params.rating = sp[2]
                totalWorks = await this.getFacetTotal("manga")
            } else if (p.indexOf("manga|") === 0) {
                let sp = p.split("|")
                params.content_type = "manga"
                params.sort = sp[1] || "hot"
                if (sp[2]) params.rating = sp[2]
                totalWorks = await this.getFacetTotal("manga")
            } else {
                let parts = p.split("|")
                if (parts[0]) params.content_type = parts[0]
                if (parts[1]) params.category = parts[1]
                if (parts[2]) {
                    params.tag = parts[2]
                    isTag = true
                }
                params.sort = parts[3] || "latest"
                if (!isTag) totalWorks = await this.getFacetTotal(params.content_type || "")
            }

            if (p === "all") totalWorks = await this.getFacetTotal("manga")

            if (ratingOpt && ratingOpt !== "all") {
                params.rating = ratingOpt
            }

            params.content_type = "manga"

            if (!this._cursorCache) this._cursorCache = {}
            let chain = this._cursorCache[key] || [null]
            let cur = chain[0]
            let lastKnown = chain.length - 1
            if (lastKnown >= reqPage - 1) {
                cur = chain[reqPage - 1]
            } else {
                while (lastKnown < reqPage - 1) {
                    params.cursor = chain[lastKnown]
                    let data = await this.api("/api/v1/works", params)
                    let next = (data && data.next_cursor) || null
                    if (next === null) break
                    chain.push(next)
                    lastKnown++
                }
                cur = chain[Math.min(lastKnown, reqPage - 1)]
            }

            params.cursor = cur
            let data = await this.api("/api/v1/works", params)
            let items = (data && data.items) || []
            let comics = []
            for (let it of items) {
                let c = this.parseComic(it)
                if (c) comics.push(c)
            }
            let next = (data && data.next_cursor) || null
            if (next !== null && chain.length <= reqPage) chain[reqPage] = next
            this._cursorCache[key] = chain

            let maxPage
            if (next === null) {
                maxPage = reqPage
            } else if (totalWorks > 0) {
                maxPage = Math.max(reqPage, Math.ceil(totalWorks / LIMIT))
            } else {
                maxPage = reqPage
            }

            return {
                comics: comics,
                maxPage: maxPage,
            }
        },
    }

    search = {

        loadNext: async (keyword, options, next) => {
            let kw = String(keyword || "").trim()
            if (!kw) return { comics: [], next: null }
            let params = { q: kw, limit: 20 }
            if (next) params.cursor = next
            let data = await this.api("/api/v1/search", params)
            let items = (data && data.items) || []
            let comics = []
            for (let it of items) {
                let c = this.parseComic(it)
                if (c) comics.push(c)
            }
            return { comics: comics, next: (data && data.next_cursor) || null }
        },
        optionList: [],
    }

    favorites = {
        multiFolder: true,
        addOrDelFavorite: async (comicId, folderId, isAdding) => {
            let headers = await this.headers()
            headers["x-acg-request"] = "1"
            let fid = folderId != null ? String(folderId) : ""
            if (!fid) {
                let r = await Network.get(this.base + "/api/v1/me/collections", headers)
                if (r.status === 401 || r.status === 403) throw "Login expired"
                if (r.status !== 200) throw "获取收藏夹失败 (" + r.status + ")"
                let j = JSON.parse(r.body)
                let list = (j.data && j.data.items) || []
                let def = null
                for (let it of list) { if (it && it.is_default) { def = it; break } }
                if (!def && list.length) def = list[0]
                if (def && def.id != null) fid = String(def.id)
            }
            let base = this.base + "/api/v1/me/collections/" + encodeURIComponent(fid) + "/items"
            if (isAdding) {
                headers["Content-Type"] = "application/json"
                let res = await Network.post(base, headers, JSON.stringify({ work_ids: [Number(comicId)] }))
                if (res.status === 401 || res.status === 403) throw "Login expired"
                if (res.status !== 200) throw "收藏操作失败 (" + res.status + ")"
                let json = null
                try { json = JSON.parse(res.body) } catch (e) {}
                if (json && json.code !== 0) throw "收藏操作失败：" + (json.message || "")
            } else {
                let res = await Network.delete(base + "/" + encodeURIComponent(String(comicId)), headers)
                if (res.status === 401 || res.status === 403) throw "Login expired"
                if (res.status !== 200) throw "取消收藏失败 (" + res.status + ")"
                let json = null
                try { json = JSON.parse(res.body) } catch (e) {}
                if (json && json.code !== 0) throw "取消收藏失败：" + (json.message || "")
            }
            return "ok"
        },
        loadFolders: async (comicId) => {
            let headers = await this.headers()
            let res = await Network.get(this.base + "/api/v1/me/collections", headers)
            if (res.status === 401 || res.status === 403) throw "Login expired"
            if (res.status !== 200) throw "加载收藏夹失败 (" + res.status + ")"
            let json = JSON.parse(res.body)
            if (json.code !== 0) throw "加载收藏夹失败：" + (json.message || "")
            let items = (json.data && json.data.items) || []
            let folders = {}
            for (let it of items) {
                if (it && it.id != null) folders[String(it.id)] = it.name || ("收藏夹 " + it.id)
            }
            let favorited = []
            if (comicId) {
                try {
                    let d = await this.api("/api/v1/works/" + encodeURIComponent(String(comicId)))
                    let ids = (d && d.viewer && d.viewer.collection_ids) || []
                    for (let x of ids) favorited.push(String(x))
                } catch (e) {}
            }
            return { folders: folders, favorited: favorited }
        },
        addFolder: async (name) => {
            let headers = await this.headers()
            headers["Content-Type"] = "application/json"
            headers["x-acg-request"] = "1"
            let res = await Network.post(this.base + "/api/v1/me/collections", headers, JSON.stringify({ name: name }))
            if (res.status === 401 || res.status === 403) throw "Login expired"
            if (res.status !== 200) throw "新建收藏夹失败 (" + res.status + ")"
            let json = null
            try { json = JSON.parse(res.body) } catch (e) {}
            if (json && json.code !== 0) throw "新建收藏夹失败：" + (json.message || "")
            return "ok"
        },
        deleteFolder: async (folderId) => {
            let headers = await this.headers()
            headers["x-acg-request"] = "1"
            let res = await Network.delete(this.base + "/api/v1/me/collections/" + encodeURIComponent(String(folderId)), headers)
            if (res.status === 401 || res.status === 403) throw "Login expired"
            if (res.status !== 200) throw "删除收藏夹失败 (" + res.status + ")"
            let json = null
            try { json = JSON.parse(res.body) } catch (e) {}
            if (json && json.code !== 0) throw "删除收藏夹失败：" + (json.message || "")
            return "ok"
        },
        loadNext: async (next, folder) => {
            let headers = await this.headers()
            let folderId = folder || ""
            let url = this.base + "/api/v1/me/collections/" + encodeURIComponent(String(folderId)) + "/items?limit=20"
            if (next) url += "&cursor=" + encodeURIComponent(next)
            let res = await Network.get(url, headers)
            if (res.status === 401 || res.status === 403) throw "Login expired"
            if (res.status !== 200) throw "加载收藏夹失败 (" + res.status + ")"
            let json = JSON.parse(res.body)
            if (json.code !== 0) throw "加载收藏夹失败：" + (json.message || "")
            let data = json.data || {}
            let items = data.items || []
            let comics = []
            for (let it of items) {
                let w = it && it.work ? it.work : it
                let c = this.parseComic(w)
                if (c) comics.push(c)
            }
            return { comics: comics, next: data.next_cursor || null }
        },
    }

    comic = {
        loadInfo: async (id) => {
            let detail = await this.api("/api/v1/works/" + encodeURIComponent(String(id)))
            let unitsData = await this.api("/api/v1/works/" + encodeURIComponent(String(id)) + "/units")
            let units = (unitsData && unitsData.items) || []

            let title = String(detail.title || "").trim() || "N/A"
            let subParts = []
            let creators = detail.creators || []
            for (let c of creators) {
                if (c && c.name) subParts.push(String(c.name))
            }
            let subtitle = subParts.join(" / ")

            let tags = {}
            let tagGroups = detail.tags || []
            for (let g of tagGroups) {
                if (!g || !g.namespace) continue
                let nsName = g.namespace.name || g.namespace.code || "标签"
                let arr = tags[nsName] || []
                let entries = g.entries || []
                for (let e of entries) {
                    if (e && e.name) arr.push(String(e.name))
                }
                tags[nsName] = arr
            }

            if (Object.keys(tags).length === 0) {
                let th = detail.tag_highlights || []
                let arr = []
                for (let t of th) {
                    if (t && t.name) arr.push(String(t.name))
                }
                if (arr.length) tags["标签"] = arr
            }

            let chapters = {}
            for (let i = 0; i < units.length; i++) {
                let u = units[i]
                if (!u || u.id === undefined || u.id === null) continue
                let t = String(u.title || "").trim()
                if (!t) t = "第" + (i + 1) + "话"
                chapters[String(u.id)] = t
            }

            if (Object.keys(chapters).length === 0) {
                chapters["0"] = "查看全部"
            }

            let desc = String(detail.description || "")

            let statBits = []
            if (detail.content_type) statBits.push("类型: " + detail.content_type)
            if (detail.category && detail.category.name) statBits.push("分类: " + detail.category.name)
            if (detail.rating) statBits.push("分级: " + detail.rating)
            if (detail.unit_count) statBits.push("章节: " + detail.unit_count)
            if (detail.item_count) statBits.push("总页数: " + detail.item_count)
            let statLine = statBits.join(" | ")
            if (statLine) desc = desc ? desc + "\n\n" + statLine : statLine

            let uploader = null
            if (detail.uploader && detail.uploader.name) uploader = String(detail.uploader.name)

            return new ComicDetails({
                title: title,
                subtitle: subtitle,
                cover: this.absCover(detail.cover),
                description: desc,
                tags: tags,
                chapters: chapters,
                uploader: uploader,
                uploadTime: detail.published_at || null,
                updateTime: detail.updated_at || null,
                url: this.base + "/works/" + String(id),
                maxPage: 1,
            })
        },

        loadEp: async (comicId, epId) => {

            let images = []
            let start = null
            let guard = 0
            while (guard++ < 100) {
                let params = {}
                if (start !== null && start !== undefined) params.start = start
                let data = await this.api("/api/v1/units/" + encodeURIComponent(String(epId)) + "/items", params)
                let items = (data && data.items) || []
                for (let it of items) {
                    if (!it || !it.image) continue
                    let f = this.pickStyleFile(it.image, "large")
                    if (!f) continue

                    let urls = this.fileUrls(f)
                    if (!urls.length) continue
                    images.push(urls[0])
                    if (!this._imgFallback) this._imgFallback = {}
                    this._imgFallback[urls[0]] = urls
                }
                let nextStart = data ? data.next_start : null
                if (nextStart === null || nextStart === undefined) break
                if (items.length === 0) break
                start = nextStart
            }
            if (images.length === 0) throw "NeoSekai: 该章节无图片"
            return { images: images }
        },

        onImageLoad: (imageKey) => {
            let key = String(imageKey || "")
            let list = this._imgFallback && this._imgFallback[key]
            if (!list || list.length <= 1) {
                return { url: key }
            }

            let self = this
            let idx = 0
            let tryNext = () => {
                idx++
                if (idx >= list.length) return null
                return { url: list[idx], onLoadFailed: tryNext }
            }
            return { url: list[0], onLoadFailed: tryNext }
        },

        onThumbnailLoad: (imageKey) => {

            return { url: String(imageKey || "") }
        },
    }
}
