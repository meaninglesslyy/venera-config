class Wnacg extends ComicSource {
    // Note: The fields which are marked as [Optional] should be removed if not used

    // name of the source
    name = "紳士漫畫"

    // unique id of the source
    key = "wnacg"

    version = "1.1.0"

    minAppVersion = "1.0.0"

    // update url
    url = "https://cdn.jsdelivr.net/gh/meaninglesslyy/venera-config@main/fixed&enhanced/wnacg-fixed.js"

    static domains = [];

    // Primary release page (auto speed-probes its lines) and its backup mirror
    static releasePages = ["https://wnacglink.com/", "https://wnacglink.net/"]

    // Last-known good lines, used only when the release page is unreachable
    static fallbackDomains = ["www.westnote.shop", "www.wnacgfan.shop", "www.wncomics.shop", "www.wngallery.shop"]

    get baseUrl() {
        let selection = this.loadSetting('domainSelection')
        if (selection === undefined || selection === null) selection = 0
        selection = parseInt(selection)

        if (selection === 0) {
            // 选择自定义域名
            let domain0 = this.loadSetting('domain0')
            if (!domain0 || domain0.trim() === '') {
                throw 'Custom domain is not set'
            }
            return `https://${domain0.trim()}`
        } else {
            // 选择获取的域名 (Domain 1-3)
            let index = selection - 1
            if (!Wnacg.domains[index]) Wnacg.domains = Wnacg.fallbackDomains.slice()
            if (index >= Wnacg.domains.length) {
                throw 'Selected domain is unavailable'
            }
            return `https://${Wnacg.domains[index]}`
        }
    }

    overwriteDomains(domains) {
        if (domains.length != 0) Wnacg.domains = domains
    }

    // [Optional] account related
    account = {
        // Password login intentionally NOT implemented. The site now requires a
        // slider captcha before /users-check_login.html accepts a form POST, and a
        // script POST cannot pass it. Keeping `login` out makes the app grey out
        // the account/password fields instead of showing a button that always fails.
        // Use loginWithWebview below: WebView passes the captcha manually, then the
        // cookies are shared with Network requests.

        /**
         * Login inside the in-app WebView: the site's slider captcha runs in a
         * real page, cookies land in the shared cookie jar, and we treat
         * "back on the site, not on the login page" as success.
         * @type {{url: string, checkStatus: function(string, string): boolean, onLoginSuccess: function(): void}}
         */
        loginWithWebview: {
            url: "https://www.wncomics.shop/users-login.html",
            checkStatus: (url, title) => {
                // opened straight from the login page: the slider captcha can bounce
                // the page around without the user being logged in yet, so the only
                // reliable signal is leaving the login/register flow.
                if (!url) return false
                if (/users-(login|reg|check_login)/.test(url)) return false
                if (/login|登錄|登录|注册|註冊|password|找回/i.test(title || "")) return false
                // back on the site itself (home, category, comic, …) → login done
                return /^https?:\/\//.test(url) && !/wnacglink\.(com|net)/.test(url)
            },
            onLoginSuccess: () => {
                // Cookies from the WebView are already in the shared cookie jar.
                // Nothing else to do; kept explicit for clarity.
            },
        },

        /**
         * logout function, clear account related data
         */
        logout: () => {
            Network.deleteCookies(this.baseUrl)
        },

        // {string?} - register url
        registerWebsite: null
    }

    async init() {
        if (this.loadSetting('refreshDomainsOnStart')) await this.refreshDomains(false)
    }

    /**
     * 刷新域名列表
     * The release page already probes every line and marks the fastest one
     * ("立即進入最快線路：備用線路三（1032 ms）" + .site-row.best). We read that
     * verdict straight from the page; the other lines stay as backups.
     * @param showConfirmDialog {boolean}
     */
    async refreshDomains(showConfirmDialog) {
        let self = this
        let title = ""
        let message = ""
        let domains = []
        let source = ""
        let unverified = false
        let pending = []

        let config = null
        for (let page of Wnacg.releasePages) {
            try {
                // noCache bypasses the request cache, otherwise the line list
                // would stay frozen at whatever the release page looked like on day one
                let res = await Network.get(page, {}, { noCache: 'true' })
                if (!res || res.status !== 200) continue
                let html = res.body
                let parsed = Wnacg.parseReleaseSites(html)
                if (parsed && parsed.length > 0) {
                    config = parsed
                    source = page
                    break
                }
            } catch (e) {
                // try next release page
            }
        }

        if (config && config.length > 0) {
            let seen = new Set()
            let ranked = []   // host, in the release page's own ranking order
            for (let site of config) {
                let host = Wnacg.hostOf(site.url)
                if (!host || seen.has(host)) continue
                seen.add(host)
                ranked.push(host)
            }
            domains = ranked
            let fastest = config.find((e) => e.best)
            title = "Update Success"
            message = `Source: ${source}\n`
            if (fastest) {
                let ms = fastest.ms === null ? "?" : fastest.ms
                // put the line the page ranked fastest first, keep the rest as backups
                let bestHost = Wnacg.hostOf(fastest.url)
                domains = [bestHost].concat(domains.filter((h) => h !== bestHost))
                message = message + `Fastest: ${fastest.name || bestHost} (${ms} ms)\n`
            } else {
                // Raw fetch does not run the page's JS, so the verdict fields are
                // still blank (the ranking is written by the page's own JS at runtime).
                // Handled below by a single short local probe for the primary line.
                unverified = true
                message = message + "Fastest line not pre-rendered, probing locally\n"
            }
        }

        if (domains.length == 0) {
            // release page unreachable → keep last known lines, or fall back
            title = "Update Failed"
            message = "Using last known lines: \n\n"
            domains = (Wnacg.domains.length > 0 ? Wnacg.domains : Wnacg.fallbackDomains).slice()
        } else if (unverified) {
            // refreshDomains runs once per init, before any user visit: only the
            // fastest line is promoted, the rest keep the page's own order
            let hardProbe = (host) => {
                let t0 = Date.now()
                return Network.get(`https://${host}/favicon.ico`, {}, { noCache: 'true' })
                    .then((r) => r && r.status === 200 ? Date.now() - t0 : null)
                    .catch(() => null)
            }
            let total = (await Promise.all(domains.map(hardProbe))).find((t) => t) || 0
            if (total > 0 && total < 30000) {
                // second round runs concurrently: serialising would let DNS/TLS
                // warm-up skew the order (first host pays the setup cost)
                let times = await Promise.all(domains.map(hardProbe))
                pending = domains.map((h, i) => ({ host: h, ms: times[i] }))
                let best = null
                times.forEach((t, i) => { if (t !== null && (best === null || t < times[best])) best = i })
                if (best !== null) {
                    let pick = domains[best]
                    domains = [pick].concat(domains.filter((h) => h !== pick))
                }
            } else {
                // timeout or all dead → don't wait, keep page order
                unverified = false
            }
        }

        for (let i = 0; i < domains.length; i++) {
            let row = pending.find((e) => e.host === domains[i])
            let tag = ""
            if (i === 0 && unverified) tag = " (local probe)"
            else if (i === 0) tag = " (release page)"
            else if (row && row.ms === null) tag = " (unreachable)"
            message = message + `URL ${i + 1}: ${domains[i]}${tag}\n`
        }
        message = message + `\n Total: ${domains.length} URLs\n\n Re-enter page to refresh`

        if (showConfirmDialog) {
            UI.showDialog(
                title,
                message,
                [
                    {
                        text: "Cancel",
                        callback: () => { }
                    },
                    {
                        text: "Apply",
                        callback: () => self.overwriteDomains(domains)
                    }
                ]
            )
        } else {
            self.overwriteDomains(domains)
        }
    }

    /**
     * Extract the line list and the page's own speed ranking from the release page.
     *
     * The page probes every line itself and, when done, writes the verdict into:
     *   - the fastest button: "立即進入最快線路：備用線路三（1032 ms）" + its href
     *   - each row: <div class="site-row best" data-idx="2"> … <span class="pill …">可用 1032 ms</span>
     * Those values are produced by PHP/JS at serve time, so reading them is the
     * only way to know which line the page considers fastest.
     *
     * @param html {string}
     * @returns {{name: (string|null), url: string, ms: (number|null), best: boolean}[] | null}
     */
    /**
     * Pull the `sites` array out of `window.__INITIAL_CONFIG__`.
     * JSON first; lenient object-literal regex if the page ever switches syntax.
     * @param html {string}
     * @returns {{name: (string|null), url: string, probePath: string}[] | null}
     */
    static parseReleaseConfig(html) {
        let start = html.indexOf("__INITIAL_CONFIG__")
        if (start < 0) return null
        let open = html.indexOf("{", start)
        if (open < 0) return null
        let depth = 0, inStr = false, esc = false, end = -1
        for (let i = open; i < html.length; i++) {
            let c = html[i]
            if (inStr) {
                if (esc) { esc = false }
                else if (c === '\\') { esc = true }
                else if (c === '"') { inStr = false }
                continue
            }
            if (c === '"') { inStr = true }
            else if (c === '{') { depth++ }
            else if (c === '}') { depth--; if (depth === 0) { end = i + 1; break } }
        }
        if (end < 0) return null
        let raw = html.substring(open, end)
        try {
            let cfg = JSON.parse(raw)
            return Array.isArray(cfg.sites) ? cfg.sites : null
        } catch (e) {
            // release page switched to JS object literals → parse loosely
            let sites = []
            let sitesStart = raw.indexOf("sites")
            if (sitesStart < 0) return null
            let arrStart = raw.indexOf("[", sitesStart)
            let match
            let re = /\{\s*name\s*:\s*['"]([^'"]*)['"]\s*,\s*url\s*:\s*['"]([^'"]*)['"]\s*(?:,\s*probePath\s*:\s*['"]([^'"]*)['"])?/g
            while ((match = re.exec(raw.substring(arrStart))) !== null) {
                sites.push({ name: match[1], url: match[2], probePath: match[3] || "/favicon.ico" })
            }
            return sites.length > 0 ? sites : null
        }
    }

    static parseReleaseSites(html) {
        let base = Wnacg.parseReleaseConfig(html)
        if (!base) return null
        let result = base.map((s) => ({ name: s.name || null, url: s.url, ms: null, best: false }))

        let byHost = new Map()
        result.forEach((s, i) => {
            let h = Wnacg.hostOf(s.url)
            if (h && !byHost.has(h)) byHost.set(h, i)
        })

        // The "fastest" button carries both the line name and its latency.
        // Its href is rewritten by JS; if still "#", fall back to the name match.
        let btn = html.match(/<a\b[^>]*id="fastestEnterBtn"[^>]*>/)
        let label = html.match(/id="fastestEnterLabel"[^>]*>([^<]*)</)
        let bestIdx = -1
        if (btn) {
            let href = (btn[0].match(/href="([^"]*)"/) || [])[1] || ""
            let host = Wnacg.hostOf(href)
            if (host && byHost.has(host)) bestIdx = byHost.get(host)
        }
        if (bestIdx < 0 && label) {
            let text = label[1]
            let ms = text.match(/[（(]\s*(\d+)\s*ms\s*[）)]/)
            let hit = result.findIndex((s) => s.name && text.includes(s.name))
            if (hit >= 0) {
                bestIdx = hit
                if (ms) result[hit].ms = Number(ms[1])
            }
        }
        if (bestIdx >= 0) result[bestIdx].best = true

        // Per-row latency pills, matched back by data-idx → the k-th site in config order.
        // Each row is cut at the *next* row start (not at </div>) so adjacent rows
        // can never bleed into each other.
        let rowStarts = []
        for (let m of html.matchAll(/data-idx="(\d+)"/g)) rowStarts.push({ idx: Number(m[1]), at: m.index })
        for (let r = 0; r < rowStarts.length; r++) {
            let idx = rowStarts[r].idx
            if (!(idx >= 0 && idx < result.length)) continue
            let start = rowStarts[r].at
            let end = r + 1 < rowStarts.length ? rowStarts[r + 1].at : Math.min(start + 6000, html.length)
            let rowHtml = html.substring(start, end)
            let pill = rowHtml.match(/pill[^"]*"[^>]*>([^<]*)</)
            if (pill && /無法連線/.test(pill[1])) {
                result[idx].ms = null
            } else {
                let tm = rowHtml.match(/[（(]?\s*(\d+)\s*ms/)
                if (tm) result[idx].ms = Number(tm[1])
            }
        }

        // Sort by the page's ranking: best first, then the rest as backups.
        return result.sort((a, b) => (a.best === b.best ? 0 : a.best ? -1 : 1))
    }

    /**
     * Reduce a URL to its host, or null if it is not a usable http(s) URL.
     * @param url {string}
     * @returns {string | null}
     */
    static hostOf(url) {
        // relative hrefs ("/" after trimSlash) mean "no host", not "match anything"
        let match = String(url || "").match(/https?:\/\/([^\/\s]+)/)
        if (!match) return null
        let host = match[1].trim()
        if (!host.includes(".") || host.includes("wnacglink") || host === "localhost") return null
        return host
    }

    parseComic(c) {
        let link = c.querySelector("div.pic_box > a").attributes["href"];
        let id = RegExp("(?<=-aid-)[0-9]+").exec(link)[0];
        let image =
            c.querySelector("div.pic_box > a > img").attributes["src"];
        image = `https:${image}`;
        let name = c.querySelector("div.info > div.title > a").text;
        let info = c.querySelector("div.info > div.info_col").text.trim();
        info = info.replaceAll('\n', '');
        info = info.replaceAll('\t', '');
        return new Comic({
            id: id,
            title: name,
            cover: image,
            description: info,
        })
    }

    // explore page list
    explore = [
        {
            // title of the page.
            // title is used to identify the page, it should be unique
            title: "紳士漫畫",

            /// multiPartPage or multiPageComicList or mixed
            type: "multiPartPage",

            /**
             * load function
             * @param page {number | null} - page number, null for `singlePageWithMultiPart` type
             * @returns {{}}
             * - for `multiPartPage` type, return [{title: string, comics: Comic[], viewMore: string?}]
             * - for `multiPageComicList` type, for each page(1-based), return {comics: Comic[], maxPage: number}
             * - for `mixed` type, use param `page` as index. for each index(0-based), return {data: [], maxPage: number?}, data is an array contains Comic[] or {title: string, comics: Comic[], viewMore: string?}
             */
            load: async (page) => {
                let res = await Network.get(this.baseUrl, {})
                if (res.status !== 200) {
                    throw `Invalid Status Code ${res.status}`
                }
                let document = new HtmlDocument(res.body)
                let titleBlocks = document.querySelectorAll("div.title_sort");
                let comicBlocks = document.querySelectorAll("div.bodywrap");
                if (titleBlocks.length !== comicBlocks.length) {
                    throw "Invalid Page"
                }
                let result = []
                for (let i = 0; i < titleBlocks.length; i++) {
                    let title = titleBlocks[i].querySelector("div.title_h2").text.replaceAll(/\s+/g, '')
                    let link = titleBlocks[i].querySelector("div.r > a").attributes["href"]
                    let comics = []
                    let comicBlock = comicBlocks[i]
                    let comicElements = comicBlock.querySelectorAll("div.gallary_wrap > ul.cc > li")
                    for (let comicElement of comicElements) {
                        comics.push(this.parseComic(comicElement))
                    }
                    result.push({
                        title: title,
                        comics: comics,
                        viewMore: `category:${title}@${link}`
                    })
                }
                document.dispose()
                return result
            }
        }
    ]

    // categories
    category = {
        /// title of the category page, used to identify the page, it should be unique
        title: "紳士漫畫",
        parts: [
            {
                // title of the part
                name: "最新",

                // fixed or random
                // if random, need to provide `randomNumber` field, which indicates the number of comics to display at the same time
                type: "fixed",

                // number of comics to display at the same time
                // randomNumber: 5,

                categories: ["最新"],

                // category or search
                // if `category`, use categoryComics.load to load comics
                // if `search`, use search.load to load comics
                itemType: "category",

                // [Optional] {string[]?} must have same length as categories, used to provide loading param for each category
                categoryParams: ["/albums.html"],

                // [Optional] {string} cannot be used with `categoryParams`, set all category params to this value
                groupParam: null,
            },
            {
                // title of the part
                name: "同人誌",

                // fixed or random
                // if random, need to provide `randomNumber` field, which indicates the number of comics to display at the same time
                type: "fixed",

                // number of comics to display at the same time
                // randomNumber: 5,

                categories: ["同人誌", "漢化", "日語", "English", "CG畫集", "3D漫畫", "寫真Cosplay"],

                // category or search
                // if `category`, use categoryComics.load to load comics
                // if `search`, use search.load to load comics
                itemType: "category",

                // [Optional] {string[]?} must have same length as categories, used to provide loading param for each category
                categoryParams: [
                    "/albums-index-cate-5.html",
                    "/albums-index-cate-1.html",
                    "/albums-index-cate-12.html",
                    "/albums-index-cate-16.html",
                    "/albums-index-cate-2.html",
                    "/albums-index-cate-22.html",
                    "/albums-index-cate-3.html",
                ],

                // [Optional] {string} cannot be used with `categoryParams`, set all category params to this value
                groupParam: null,
            },
            {
                // title of the part
                name: "單行本",

                // fixed or random
                // if random, need to provide `randomNumber` field, which indicates the number of comics to display at the same time
                type: "fixed",

                // number of comics to display at the same time
                // randomNumber: 5,

                categories: ["單行本", "漢化", "日語", "English",],

                // category or search
                // if `category`, use categoryComics.load to load comics
                // if `search`, use search.load to load comics
                itemType: "category",

                // [Optional] {string[]?} must have same length as categories, used to provide loading param for each category
                categoryParams: [
                    "/albums-index-cate-6.html",
                    "/albums-index-cate-9.html",
                    "/albums-index-cate-13.html",
                    "/albums-index-cate-17.html",
                ],

                // [Optional] {string} cannot be used with `categoryParams`, set all category params to this value
                groupParam: null,
            },
            {
                // title of the part
                name: "雜誌短篇",

                // fixed or random
                // if random, need to provide `randomNumber` field, which indicates the number of comics to display at the same time
                type: "fixed",

                // number of comics to display at the same time
                // randomNumber: 5,

                categories: ["雜誌短篇", "漢化", "日語", "English",],

                // category or search
                // if `category`, use categoryComics.load to load comics
                // if `search`, use search.load to load comics
                itemType: "category",

                // [Optional] {string[]?} must have same length as categories, used to provide loading param for each category
                categoryParams: [
                    "/albums-index-cate-7.html",
                    "/albums-index-cate-10.html",
                    "/albums-index-cate-14.html",
                    "/albums-index-cate-18.html",
                ],

                // [Optional] {string} cannot be used with `categoryParams`, set all category params to this value
                groupParam: null,
            },
            {
                // title of the part
                name: "韓漫",

                // fixed or random
                // if random, need to provide `randomNumber` field, which indicates the number of comics to display at the same time
                type: "fixed",

                // number of comics to display at the same time
                // randomNumber: 5,

                categories: ["韓漫", "漢化", "生肉",],

                // category or search
                // if `category`, use categoryComics.load to load comics
                // if `search`, use search.load to load comics
                itemType: "category",

                // [Optional] {string[]?} must have same length as categories, used to provide loading param for each category
                categoryParams: [
                    "/albums-index-cate-19.html",
                    "/albums-index-cate-20.html",
                    "/albums-index-cate-21.html",
                ],

                // [Optional] {string} cannot be used with `categoryParams`, set all category params to this value
                groupParam: null,
            },
            {
                // title of the part
                name: "AI & Cosplay",

                // fixed or random
                // if random, need to provide `randomNumber` field, which indicates the number of comics to display at the same time
                type: "fixed",

                // number of comics to display at the same time
                // randomNumber: 5,

                categories: ["AI圖集", "寫真Cosplay",],

                // category or search
                // if `category`, use categoryComics.load to load comics
                // if `search`, use search.load to load comics
                itemType: "category",

                // [Optional] {string[]?} must have same length as categories, used to provide loading param for each category
                categoryParams: [
                    "/albums-index-cate-37.html",
                    "/albums-index-cate-3.html",
                ],

                // [Optional] {string} cannot be used with `categoryParams`, set all category params to this value
                groupParam: null,
            },
        ],
        // enable ranking page
        enableRankingPage: true,
    }

    /// category comic loading related
    categoryComics = {
        /**
         * load comics of a category
         * @param category {string} - category name
         * @param param {string?} - category param
         * @param options {string[]} - options from optionList
         * @param page {number} - page number
         * @returns {Promise<{comics: Comic[], maxPage: number}>}
         */
        load: async (category, param, options, page) => {
            let url = this.baseUrl + param
            if (page !== 0) {
                if (!url.includes("-")) {
                    url = url.replaceAll(".html", "-.html");
                }
                url = url.replaceAll("index", "");
                let lr = url.split("albums-");
                lr[1] = `index-page-${page}${lr[1]}`;
                url = `${lr[0]}albums-${lr[1]}`;
            }

            let res = await Network.get(url, {})
            if (res.status !== 200) {
                throw `Invalid Status Code ${res.status}`
            }
            let document = new HtmlDocument(res.body)
            let comicElements = document.querySelectorAll("div.grid div.gallary_wrap > ul.cc > li")
            let comics = []
            for (let comicElement of comicElements) {
                comics.push(this.parseComic(comicElement))
            }
            let pagesLink = document.querySelectorAll("div.f_left.paginator > a");
            let pages = Number(pagesLink[pagesLink.length - 1].text)
            document.dispose()
            return {
                comics: comics,
                maxPage: pages,
            }
        },
        ranking: {
            options: [
                "day-Day",
                "week-Week",
                "month-Month",
            ],
            load: async (option, page) => {
                let url = `${this.baseUrl}/albums-favorite_ranking-type-${option}.html`
                if (page !== 0) {
                    url = `${this.baseUrl}/albums-favorite_ranking-page-${page}-type-${option}.html`
                }

                let res = await Network.get(url, {})
                if (res.status !== 200) {
                    throw `Invalid Status Code ${res.status}`
                }

                let document = new HtmlDocument(res.body)
                let comicElements = document.querySelectorAll("div.grid div.gallary_wrap > ul.cc > li")
                let comics = []
                for (let comicElement of comicElements) {
                    comics.push(this.parseComic(comicElement))
                }

                let pagesLink = document.querySelectorAll("div.f_left.paginator > a")
                let pages = 1
                if (pagesLink.length > 0) {
                    pages = Number(pagesLink[pagesLink.length - 1].text)
                }

                document.dispose()
                return {
                    comics: comics,
                    maxPage: pages,
                }
            }
        }
    }

    /// search related
    search = {
        /**
         * load search result
         * @param keyword {string}
         * @param options {string[]} - options from optionList
         * @param page {number}
         * @returns {Promise<{comics: Comic[], maxPage: number}>}
         */
        load: async (keyword, options, page) => {
            let url = `${this.baseUrl}/search/?q=${encodeURIComponent(keyword)}&f=_all&s=create_time_DESC&syn=yes`
            if (page !== 0) {
                url += `&p=${page}`
            }
            let res = await Network.get(url, {})
            if (res.status !== 200) {
                throw `Invalid Status Code ${res.status}`
            }
            let document = new HtmlDocument(res.body)
            let comicElements = document.querySelectorAll("div.grid div.gallary_wrap > ul.cc > li")
            let comics = []
            for (let comicElement of comicElements) {
                comics.push(this.parseComic(comicElement))
            }
            let total = document.querySelectorAll("p.result > b")[0].text.replaceAll(',', '')
            const comicsPerPage = 24
            let pages = Math.ceil(Number(total) / comicsPerPage)
            document.dispose()
            return {
                comics: comics,
                maxPage: pages,
            }
        },
    }

    // favorite related
    favorites = {
        // whether support multi folders
        multiFolder: true,
        isOldToNewSort: true,
        /**
         * add or delete favorite.
         * throw `Login expired` to indicate login expired, App will automatically re-login and re-add/delete favorite
         * @param comicId {string}
         * @param folderId {string}
         * @param isAdding {boolean} - true for add, false for delete
         * @param favoriteId {string?} - [Comic.favoriteId]
         * @returns {Promise<any>} - return any value to indicate success
         */
        addOrDelFavorite: async (comicId, folderId, isAdding, favoriteId) => {
            if (!isAdding) {
                let res = await Network.get(`${this.baseUrl}/users-fav_del-id-${favoriteId}.html?ajax=true&_t=${randomDouble(0, 1)}`, {})
                if (res.status !== 200) {
                    throw 'Delete failed'
                }
            } else {
                let res = await Network.post(`${this.baseUrl}/users-save_fav-id-${comicId}.html`, {
                    'content-type': 'application/x-www-form-urlencoded'
                }, `favc_id=${folderId}`)
                if (res.status !== 200) {
                    throw 'Delete failed'
                }
            }
            return 'ok'
        },
        /**
         * load favorite folders.
         * throw `Login expired` to indicate login expired, App will automatically re-login retry.
         * if comicId is not null, return favorite folders which contains the comic.
         * @param comicId {string?}
         * @returns {Promise<{folders: {[p: string]: string}, favorited: string[]}>} - `folders` is a map of folder id to folder name, `favorited` is a list of folder id which contains the comic
         */
        loadFolders: async (comicId) => {
            let res = await Network.get(`${this.baseUrl}/users-addfav-id-210814.html`, {})
            if (res.status !== 200) {
                throw 'Load failed'
            }
            let document = new HtmlDocument(res.body)
            let data = {}
            document.querySelectorAll("option").forEach((option => {
                if (option.attributes["value"] === "") return
                data[option.attributes["value"]] = option.text
            }))
            return {
                folders: data,
                favorited: []
            }
        },
        /**
         * add a folder
         * @param name {string}
         * @returns {Promise<any>} - return any value to indicate success
         */
        addFolder: async (name) => {
            let res = await Network.post(`${this.baseUrl}/users-favc_save-id.html`, {
                'content-type': 'application/x-www-form-urlencoded'
            }, `favc_name=${encodeURIComponent(name)}`)
            if (res.status !== 200) {
                throw 'Add failed'
            }
            return 'ok'
        },
        /**
         * delete a folder
         * @param folderId {string}
         * @returns {Promise<void>} - return any value to indicate success
         */
        deleteFolder: async (folderId) => {
            let res = await Network.get(`${this.baseUrl}/users-favclass_del-id-${folderId}.html?ajax=true&_t=${randomDouble()}`, {})
            if (res.status !== 200) {
                throw 'Delete failed'
            }
            return 'ok'
        },
        /**
         * load comics in a folder
         * throw `Login expired` to indicate login expired, App will automatically re-login retry.
         * @param page {number}
         * @param folder {string?} - folder id, null for non-multi-folder
         * @returns {Promise<{comics: Comic[], maxPage: number}>}
         */
        loadComics: async (page, folder) => {
            let url = `${this.baseUrl}/users-users_fav-page-${page}-c-${folder}.html.html`
            let res = await Network.get(url, {})
            if (res.status !== 200) {
                throw `Invalid Status Code ${res.status}`
            }
            let document = new HtmlDocument(res.body)
            let comicBlocks = document.querySelectorAll("div.asTB")
            let comics = comicBlocks.map((comic) => {
                let cover = comic.querySelector("div.asTBcell.thumb > div > img").attributes["src"]
                cover = 'https:' + cover
                let time = comic.querySelector("div.box_cel.u_listcon > p.l_catg > span").text.replaceAll("創建時間：", "")
                let name = comic.querySelector("div.box_cel.u_listcon > p.l_title > a").text;
                let link = comic.querySelector("div.box_cel.u_listcon > p.l_title > a").attributes["href"];
                let id = RegExp("(?<=-aid-)[0-9]+").exec(link)[0];
                let delUrl = comic.querySelector("div.box_cel.u_listcon > p.alopt > a").attributes["onclick"];
                let favoriteId = RegExp("(?<=del-id-)[0-9]+").exec(delUrl)[0];
                return new Comic({
                    id: id,
                    title: name,
                    subtitle: time,
                    cover: cover,
                    favoriteId: favoriteId,
                })
            })
            let pages = 1
            let pagesLink = document.querySelectorAll("div.f_left.paginator > a")
            if (pagesLink.length > 0) {
                pages = Number(pagesLink[pagesLink.length - 1].text)
            }
            document.dispose()
            return {
                comics: comics,
                maxPage: pages,
            }
        }
    }

    /// single comic related
    comic = {
        /**
         * load comic info
         * @param id {string}
         * @returns {Promise<ComicDetails>}
         */
        loadInfo: async (id) => {
            // Force a stable chapter order/layout instead of using the website's saved preference.
            let res = await Network.get(`${this.baseUrl}/photos-index-page-1-aid-${id}.html?order=asc&mode=list`, {})
            if (res.status !== 200) {
                throw `Invalid Status Code ${res.status}`
            }
            let document = new HtmlDocument(res.body)
            let title = document.querySelector("div.userwrap > h2").text
            let cover = document.querySelector("div.userwrap > div.asTB > div.asTBcell.uwthumb > img").attributes["src"]
            cover = 'https:' + cover
            cover = cover.substring(0, 6) + cover.substring(8)
            let labels = document.querySelectorAll("div.asTBcell.uwconn > label")
            let category = labels[0].text.split("：")[1]
            let isSeries = document.querySelector("#sr_pub") !== null
            let tagsDom = document.querySelectorAll("div.asTBcell.uwconn a.tagshow");
            let tags = new Map()
            tags.set(isSeries ? "章節" : "頁數", [labels[1].text.split("：")[1]])
            tags.set("分類", [category])
            if (tagsDom.length > 0) {
                tags.set("標籤", tagsDom.map((e) => e.text))
            }
            let description = document.querySelector("div.asTBcell.uwconn > p").text;
            let uploader = document.querySelector("div.asTBcell.uwuinfo > a > p").text;

            let chapters
            if (isSeries) {
                chapters = new Map()
                let page = 1
                let maxPage = 1
                try {
                    while (true) {
                        for (let chapter of document.querySelectorAll("a[data-chid]")) {
                            chapters.set(chapter.attributes["data-chid"], chapter.text.trim())
                        }
                        // Paginator links use two shapes:
                        //   page >= 2: /photos-index-aid-{id}-page-N.html
                        //   page == 1: /photos-index-aid-{id}.html  or  bare <a>N</a>
                        for (let link of document.querySelectorAll("div.f_left.paginator a[href]")) {
                            let href = link.attributes["href"] || ''
                            let match = href.match(/photos-index-aid-\d+-page-(\d+)\.html/) ||
                                        href.match(/photos-index-page-(\d+)-aid-\d+\.html/)
                            if (match) maxPage = Math.max(maxPage, Number(match[1]))
                        }
                        if (page >= maxPage) break
                        page++
                        document.dispose()
                        document = null
                        let chapterRes = await Network.get(`${this.baseUrl}/photos-index-page-${page}-aid-${id}.html?order=asc&mode=list`, {})
                        if (chapterRes.status !== 200) {
                            throw `Invalid Status Code ${chapterRes.status}`
                        }
                        document = new HtmlDocument(chapterRes.body)
                    }
                } finally {
                    if (document) document.dispose()
                }
                if (chapters.size === 0) throw 'Invalid chapter directory'
            } else {
                document.dispose()
            }

            return new ComicDetails({
                id: id,
                title: title,
                cover: cover,
                chapters: chapters,
                tags: tags,
                description: description,
                uploader: uploader,
            })
        },
        /**
         * [Optional] load thumbnails of a comic
         * @param id {string}
         * @param next {string | null | undefined} - next page token, null for first page
         * @returns {Promise<{thumbnails: string[], next: string?}>} - `next` is next page token, null for no more
         */
        loadThumbnails: async (id, next) => {
            next = next || '1'
            let res = await Network.get(`${this.baseUrl}/photos-index-page-${next}-aid-${id}.html`, {});
            if (res.status !== 200) {
                throw `Invalid Status Code ${res.status}`
            }
            let document = new HtmlDocument(res.body)
            if (document.querySelector("#sr_pub")) {
                document.dispose()
                return { thumbnails: [], next: null }
            }
            let thumbnails = document.querySelectorAll("div.pic_box.tb > a > img").map((e) => {
                return 'https:' + e.attributes["src"]
            })
            next = (Number(next) + 1).toString()
            let paginator = document.querySelector("div.f_left.paginator")
            let pagesLink = paginator ? paginator.children : []
            if (pagesLink.length === 0 || pagesLink[pagesLink.length - 1].classNames.includes("thispage")) {
                next = null
            }
            document.dispose()
            return {
                thumbnails: thumbnails,
                next: next
            }
        },
        /**
         * load images of a chapter
         * @param comicId {string}
         * @param epId {string?}
         * @returns {Promise<{images: string[]}>}
         */
        loadEp: async (comicId, epId) => {
            let res = await Network.get(`${this.baseUrl}/photos-gallery-aid-${epId || comicId}.html`, {})
            if (res.status !== 200) {
                throw `Invalid Status Code ${res.status}`
            }
            const regex = RegExp(String.raw`//[^"]+/[^"]+\.[^"]+`, 'g');
            const matches = Array.from(res.body.matchAll(regex));
            return {
                images: matches.map((e) => 'https:' + e[0].substring(0, e[0].length - 1))
            }
        },
        /**
         * [Optional] Handle tag click event
         * @param namespace {string}
         * @param tag {string}
         * @returns {{action: string, keyword: string, param: string?}}
         */
        onClickTag: (namespace, tag) => {
            return {
                action: 'search',
                keyword: tag,
            }
        },
    }

    get settings() {
        // 动态生成选项，总是保留 Custom Domain (0)，然后根据 Wnacg.domains 数量添加选项
        let domainOptions = [{ value: '0', text: 'Custom Domain' }]
        for (let i = 0; i < Wnacg.domains.length; i++) {
            domainOptions.push({
                value: String(i + 1),
                text: Wnacg.domains[i]
            })
        }

        return {
            refreshDomains: {
                title: "Refresh Domain List",
                type: "callback",
                buttonText: "Refresh",
                callback: () => this.refreshDomains(true)
            },
            refreshDomainsOnStart: {
                title: "Refresh Domain List on Startup",
                type: "switch",
                default: true,
            },
            domainSelection: {
                title: "Domain Selection",
                type: "select",
                options: domainOptions,
                default: "0",
            },
            domain0: {
                title: "Custom Domain",
                type: "input",
                validator: String.raw`^(?!:\/\/)(?=.{1,253})([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$`,
                default: 'wnacg.com',
            },
        }
    }

    translation = {
        'zh_CN': {
            'Refresh Domain List': '刷新域名列表',
            'Refresh': '刷新',
            'Refresh Domain List on Startup': '启动时刷新域名列表',
            'Domain Selection': '域名选择',
            'Custom Domain': '自定义域名',
            'Custom domain is not set': '未设置自定义域名',
            'Selected domain is unavailable': '所选域名不可用，请先刷新域名列表',
            'Day': '日',
            'Week': '周',
            'Month': '月',
        },
        'zh_TW': {
            'Refresh Domain List': '刷新域名列表',
            'Refresh': '刷新',
            'Refresh Domain List on Startup': '啟動時刷新域名列表',
            'Domain Selection': '域名選擇',
            'Custom Domain': '自定義域名',
            'Custom domain is not set': '未設置自定義域名',
            'Selected domain is unavailable': '所選域名不可用，請先刷新域名列表',
            'Day': '日',
            'Week': '周',
            'Month': '月',
        },
    }
}
