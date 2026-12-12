/** @type {import('./_venera_.js')} */

const XOR_KEYS = [
  "smkhy258", "smkd95fv", "md496952", "cdcsdwq", "vbfsa256",
  "cawf151c", "cd56cvda", "8kihnt9", "dso15tlo", "5ko6plhy",
];

function b64ToBytes(b64) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  b64 = b64.replace(/[^A-Za-z0-9+/]/g, "");
  const out = [];
  let buf = 0, bits = 0;
  for (let i = 0; i < b64.length; i++) {
    const idx = chars.indexOf(b64[i]);
    if (idx < 0) continue;
    buf = (buf << 6) | idx;
    bits += 6;
    if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 0xff); }
  }
  return out;
}

function bytesToUtf8(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  try { return decodeURIComponent(escape(s)); } catch (e) { return s; }
}

// packer 字符串表用的类 base62 数值
function base62Decode(str) {
  let v = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    let d;
    if (c <= 0x39) d = c - 0x30;
    else if (c >= 0x61) d = c - 0x57;
    else d = c - 0x1d;
    v = v * 62 + d;
  }
  return v;
}

// 从章节页脚本里解出 `var __c0rst96="..."` 的载荷文本
function unpackChapterScript(script) {
  const at = script.indexOf("eval(function(p,a,c,k,e,d)");
  if (at < 0) return null;
  const code = script.slice(at);
  // 函数体在第一个 '{' 到配对 '}' 之间
  const fb = code.indexOf("{");
  let depth = 0, end = -1;
  for (let i = fb; i < code.length; i++) {
    if (code[i] === "{") depth++;
    else if (code[i] === "}") { depth--; if (depth === 0) { end = i; break; } }
  }
  if (end < 0) return null;
  // 浏览器"查看源代码"保存的页面里引号已被 HTML 实体化，这里一并还原
  const tail = code.slice(end + 1)
    .replace(/&#39;/g, "'").replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
    .replace(/\\'/g, "'").replace(/\\"/g, '"');
  // ('payload',a,c,'k1|k2|...').split('|'),0,{}))  或   ('payload',a,c,'k1|...|var'.split('|'),0,{}))
  const m = tail.match(/\(\s*'([\s\S]*?)',(\d+),(\d+),'([\s\S]*?)'\s*\.split\('\|'\)/);
  if (!m) return null;
  const count = +m[3];
  const k = m[4].split("|");
  let p = m[1];
  // 站点有两种 packer：
  //  A. 老变体 e(c)=62进制字符，p 里是词元
  //  B. strict 变体 e(c)=String(c)，p 里是十进制下标（多包在引号内，边界宽松）
  const isStrict = /e=function\(c\)\{return c\}/.test(code.slice(0, 200));
  const enc = (n) => isStrict ? String(n)
    : (n < 62 ? "" : enc(parseInt(n / 62))) + ((n = n % 62) > 35 ? String.fromCharCode(n + 29) : n.toString(36));
  for (let n = count; n >= 0; n--) {
    if (!k[n]) continue;
    p = p.replace(new RegExp("(^|[^A-Za-z0-9])" + enc(n) + "(?![A-Za-z0-9])", "g"), (m, pre) => pre + k[n]);
  }
  // payload 只包含 base64 字符，取第一个 '="' 之后直到非 base64 字符
  const qm = p.indexOf('="');
  if (qm < 0) return null;
  let endIdx = qm + 2;
  while (endIdx < p.length && /[A-Za-z0-9+/=]/.test(p[endIdx])) endIdx++;
  return p.slice(qm + 2, endIdx);
}

function xorDecode(payload, key) {
  const keyBytes = [];
  for (let i = 0; i < key.length; i++) keyBytes.push(key.charCodeAt(i));
  const bytes = b64ToBytes(payload);
  for (let i = 0; i < bytes.length; i++) bytes[i] ^= keyBytes[i % keyBytes.length];
  return bytes;
}

function extractImages(html) {
  const scriptEl = html.match(/<script[^>]*>(?:(?!<\/script>)[\s\S])*eval\(function\(p,a,c,k,e,d\)[\s\S]*?<\/script>/);
  const script = scriptEl ? scriptEl[0] : html;
  const payload = unpackChapterScript(script);
  if (!payload) return [];

  const dataId = html.match(/readerContainer"[^>]*data-id="(\d+)"/) || html.match(/data-id="(\d+)"/);
  const idx = dataId ? parseInt(dataId[1]) : -1;

  // data-id 就是 key 下标（0 起），失败再轮询其余 key 兜底
  const order = [];
  if (idx >= 0 && idx < XOR_KEYS.length) order.push(XOR_KEYS[idx]);
  for (const k of XOR_KEYS) if (!order.includes(k)) order.push(k);

  const grabUrls = (text) =>
    (text.match(/https?:\/\/[^"'\\\s\u0000-\u001f]+?\.(?:jpe?g|png|webp|avif)(?:\?[^"'\\\s\u0000-\u001f]*)?/gi) || [])
      .map((u) => u.replace(/\\u0026/g, "&"));

  for (const key of order) {
    // 路线 A（已验证）：分段 -> XOR -> 再 base64 -> JSON / 正则
    try {
      const inner = xorSegments(payload, key);
      // inner 是 base64 文本，先解一次再解析
      const text = bytesToUtf8(b64ToBytes(inner));
      const parsed = tryParseJson(text);
      if (parsed) return parsed;
      const urls = grabUrls(text) || [];
      if (urls.length) return urls;
    } catch (e) { }

    // 路线 B：整体 base64 -> XOR -> 直接 JSON
    try {
      const once = xorDecode(payload, key);
      const parsed = tryParseJson(bytesToUtf8(once)) || tryParseJson(bytesToUtf8(b64ToBytes(bytesToLatin1(once))));
      if (parsed) return parsed;
      const urls = grabUrls(bytesToUtf8(once));
      if (urls.length) return urls;
    } catch (e) { }
  }

  // 兜底：图片直接内联在 HTML（.chapter-img-box img data-src）
  const doc = new HtmlDocument(html);
  const imgs = doc.querySelectorAll(".chapter-img-box img, .main_img img");
  return imgs.map((e) => e.attributes["data-src"] || e.attributes["src"] || "").filter((u) => u && !/load\.gif/.test(u));
}

// payload 整体是 base64（'+' 只是密文里的字符，不能当分隔符）：
// 整体 b64 解码 → 逐字节 XOR(key) → 得到 base64 文本
function xorSegments(payload, key) {
  const clean = payload.replace(/[^A-Za-z0-9+/]/g, "");
  const bytes = b64ToBytes(clean);
  const kb = [];
  for (let i = 0; i < key.length; i++) kb.push(key.charCodeAt(i));
  for (let i = 0; i < bytes.length; i++) bytes[i] ^= kb[i % kb.length];
  return bytesToLatin1(bytes);
}

// 解析成图片列表；不是合法 JSON 时返回 null
function tryParseJson(text) {
  let json;
  try { json = JSON.parse(text); } catch (e) { return null; }
  const list = Array.isArray(json) ? json : json.data || json.images || json.urls;
  if (!Array.isArray(list) || list.length === 0) return null;
  return list.map(String);
}

function bytesToLatin1(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s;
}

// ============ 源定义 ============

class Rumanhua extends ComicSource {
  name = "如漫画";
  key = "rumanhua2";
  version = "2.0.0";
  minAppVersion = "1.0.0";

  // 更新链接，请替换为你自己的托管地址
  url = "https://cdn.jsdelivr.net/gh/meaninglesslyy/venera-config@main/normal_comic/rumanhua.js";

  get baseUrl() {
    return "http://m.rumanhua2.com";
  }

  get headers() {
    return {
      "User-Agent":
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "zh-CN,zh;q=0.9",
      "Referer": this.baseUrl + "/",
    };
  }

  async getHtml(url) {
    const res = await Network.get(url, this.headers);
    if (res.status !== 200) throw `Invalid status code: ${res.status}`;
    return res.body;
  }

  // ---- 列表解析 ----

  // 首页/普通列表卡片：<a href="/XXXX/" title="标题"><img data-src><p class="card-title">…</p><p>最新话</p></a>
  parseCard(a) {
    const href = a.attributes["href"] || "";
    const m = href.match(/^\/([A-Za-z0-9]+)\/$/);
    if (!m) return null;
    const img = a.querySelector("img");
    const cover = img ? img.attributes["data-src"] || img.attributes["src"] || "" : "";
    if (!cover || /load\.gif/.test(cover)) return null;
    const title = a.attributes["title"] || (a.querySelector(".card-title")?.text.trim()) || m[1];
    const ps = a.querySelectorAll("p");
    let subTitle = "";
    if (ps.length > 1) subTitle = ps[1].text.trim();
    return { id: m[1], title: title, subTitle: subTitle, cover: cover };
  }

  // 排行榜/分类页列表项：.poster-box a[href="/XXXX/"] + img[data-src]，.simple-info h2 / p
  parseRankItem(li) {
    const a = li.querySelector(".simple-info a") || li.querySelector("a");
    if (!a) return null;
    const href = a.attributes["href"] || "";
    const m = href.match(/^\/([A-Za-z0-9]+)\/$/);
    if (!m) return null;
    const img = li.querySelector("img");
    const cover = img ? img.attributes["data-src"] || img.attributes["src"] || "" : "";
    if (!cover || /load\.gif/.test(cover)) return null;
    const h2 = li.querySelector("h2");
    const title = h2 ? h2.text.trim() : m[1];
    const ps = li.querySelectorAll(".simple-info p");
    const author = ps.length > 0 ? ps[0].text.trim() : "";
    const latest = ps.length > 1 ? ps[1].text.trim() : "";
    return { id: m[1], title: title, subTitle: author, cover: cover, description: latest };
  }

  parseItems(html, selector, parser) {
    const doc = new HtmlDocument(html);
    const list = [];
    const seen = {};
    for (const el of doc.querySelectorAll(selector)) {
      const c = parser.call(this, el);
      if (!c || seen[c.id]) continue;
      seen[c.id] = true;
      list.push(c);
    }
    return list;
  }

  // 排行榜 / 分类页（含 "加载更多" POST 接口）
  async loadRankOrSort(kind, number, page) {
    if (!page || page <= 1) {
      const html = await this.getHtml(`${this.baseUrl}/${kind}/${number}`);
      return this.parseItems(html, ".rank-list li", this.parseRankItem);
    }
    const res = await Network.post(
      `${this.baseUrl}/data/${kind}`,
      { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest", ...this.headers },
      `s=${number}&p=${page}`
    );
    if (res.status !== 200) throw `Invalid status code: ${res.status}`;
    const json = JSON.parse(res.body);
    if (String(json.code) !== "200") return [];
    return (json.data || []).map((e) => ({
      id: e.id,
      title: e.name || e.bookName || e.id,
      subTitle: e.author || e.authorName || "",
      cover: e.imgurl || e.coverPic || "",
      description: e.remarks || e.latestChapterName || "",
    }));
  }

  // ---- 探索页 ----

  explore = [
    {
      title: "如漫画-首页",
      type: "singlePageWithMultiPart",
      load: async () => {
        const html = await this.getHtml(this.baseUrl + "/");
        const doc = new HtmlDocument(html);
        const res = {};
        for (const block of doc.querySelectorAll(".mults")) {
          const head = block.querySelector(".mult-head");
          const name = head ? head.text.trim() : "推荐";
          const comics = [];
          const seen = {};
          for (const a of block.querySelectorAll(".mult-body li a")) {
            if (a.querySelector(".m-img") === null) continue;
            const c = this.parseCard(a);
            if (!c || seen[c.id]) continue;
            seen[c.id] = true;
            comics.push(c);
          }
          if (comics.length) res[name] = comics;
        }
        return res;
      },
    },
  ];

  // ---- 分类页 ----

  // 注意：排行榜与更新榜的 tag 同名但上级不同，这里用 "rank/1"、"rank/6" 与 "sort/…" 区分
  category = {
    title: "如漫画",
    parts: [
      {
        name: "排行榜",
        type: "fixed",
        itemType: "category",
        categories: ["精品榜", "人气榜", "推荐榜", "黑马榜", "最近更新", "新漫画"],
        categoryParams: ["rank/1", "rank/2", "rank/3", "rank/4", "rank/5", "rank/6"],
      },
      {
        name: "分类",
        type: "fixed",
        itemType: "category",
        categories: [
          "冒险", "热血", "都市", "玄幻", "悬疑", "耽美", "恋爱", "生活",
          "搞笑", "穿越", "修真", "后宫", "女主", "古风", "连载", "完结",
        ],
        categoryParams: [
          "sort/1", "sort/2", "sort/3", "sort/4", "sort/5", "sort/6", "sort/7", "sort/8",
          "sort/9", "sort/10", "sort/11", "sort/12", "sort/13", "sort/14", "sort/15", "sort/16",
        ],
      },
      {
        name: "更新",
        type: "fixed",
        itemType: "category",
        categories: ["精品榜", "人气榜", "推荐榜", "黑马榜", "最近更新", "新漫画"],
        // 上级是 update，不能复用排行榜的 rank/*：站点上 update 区按"最近有新话"排序
        categoryParams: ["update/1", "update/2", "update/3", "update/4", "update/5", "update/6"],
      },
    ],
    enableRankingPage: false,
  };

  categoryComics = {
    load: async (category, param, options, page) => {
      const [kind, number] = param.split("/");
      const comics = await this.loadRankOrSort(kind, number, page);
      // 站点最多加载到第 5 页
      const maxPage = page >= 5 || comics.length < 20 ? page : null;
      return { comics: comics, maxPage: maxPage };
    },
    optionList: [],
  };

  // ---- 搜索 ----

  search = {
    load: async (keyword, options, page) => {
      // 站点搜索走移动端浮层，没有独立分页页；退化为首页检索结果不可靠时返回空
      const res = await Network.get(
        `${this.baseUrl}/search?key=${encodeURIComponent(keyword)}`,
        this.headers
      );
      if (res.status !== 200) throw `Invalid status code: ${res.status}`;
      const comics = this.parseItems(res.body, ".mult-body li, .item-data > div", this.parseCard);
      return { comics: comics, maxPage: 1 };
    },
    optionList: [],
    enableTagsSuggestions: false,
  };

  // ---- 单本漫画 ----

  comic = {
    loadInfo: async (id) => {
      const html = await this.getHtml(`${this.baseUrl}/${id}/`);
      const doc = new HtmlDocument(html);

      const nameEl = doc.querySelector(".book-name h1.name");
      const title = nameEl ? nameEl.text.trim() : id;

      const coverImg = doc.querySelector(".book-cover img");
      let cover = coverImg ? coverImg.attributes["data-src"] || coverImg.attributes["src"] || "" : "";
      if (!cover) {
        const bg = doc.querySelector(".comic-detail");
        const style = bg ? bg.attributes["style"] || "" : "";
        const sm = style.match(/url\(['"]?([^'")]+)/);
        if (sm) cover = sm[1];
      }

      let author = "";
      let status = "";
      let latest = "";
      for (const p of doc.querySelectorAll(".comic-info-detail p")) {
        const t = p.text.trim();
        if (t.startsWith("作者：")) author = t.replace("作者：", "").trim();
        else if (t.startsWith("状态：")) status = t.replace("状态：", "").trim();
        else if (t.startsWith("最新：")) latest = t.replace("最新：", "").trim();
      }

      const tags = [];
      for (const s of doc.querySelectorAll(".comic-tags span")) {
        const t = s.text.trim();
        if (t) tags.push(t);
      }

      const descEl = doc.querySelector(".cartoon-introduction p") || doc.querySelector(".cartoon-introduction");
      const description = descEl ? descEl.text.trim() : "";

      // 章节：站点默认倒序（最新在前），阅读器需要正序（第一话在前）
      const list = [];
      const seen = {};
      for (const a of doc.querySelectorAll(".chaplist-box ul li a")) {
        const href = a.attributes["href"] || "";
        const m = href.match(/^\/([A-Za-z0-9]+)\/([A-Za-z0-9]+)\.html$/);
        if (!m || seen[m[2]]) continue;
        seen[m[2]] = true;
        list.push({ id: m[2], name: a.text.trim() });
      }
      // 详情页只给 20 话；有"下一批"标记时走 /morechapter 接口补齐（POST id=漫画ID）
      if (doc.querySelector(".chaplist-more") && list.length >= 20) {
        try {
          const res = await Network.post(
            `${this.baseUrl}/morechapter`,
            { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest", ...this.headers },
            `id=${id}`
          );
          const json = res.status === 200 ? JSON.parse(res.body) : null;
          if (json && String(json.code) === "200" && Array.isArray(json.data)) {
            for (const c of json.data) {
              if (!c.chapterid || seen[c.chapterid]) continue;
              seen[c.chapterid] = true;
              list.push({ id: c.chapterid, name: c.chaptername || c.chapterid });
            }
          }
        } catch (e) { }
      }

      list.reverse();
      const chapters = new Map();
      for (const c of list) chapters.set(c.id, c.name);
      if (chapters.size === 0) throw "未解析到章节列表";

      return new ComicDetails({
        title: title,
        subtitle: author,
        cover: cover,
        description: description,
        tags: {
          "作者": author ? [author] : [],
          "状态": status ? [status] : [],
          "标签": tags,
          "最新": latest ? [latest] : [],
        },
        chapters: chapters,
      });
    },

    loadEp: async (comicId, epId) => {
      const html = await this.getHtml(`${this.baseUrl}/${comicId}/${epId}.html`);
      const images = extractImages(html);
      if (images.length === 0) throw "章节图片解析失败（站点结构可能已变化）";
      return { images: images };
    },

    // 调试：把页面与每个 key 的解密结果拼成文本，方便把真实编码贴回来
    debugChapter: async (comicId, epId) => {
      const html = await this.getHtml(`${this.baseUrl}/${comicId}/${epId}.html`);
      const scriptEl = html.match(/<script[^>]*>(?:(?!<\/script>)[\s\S])*eval\(function\(p,a,c,k,e,d\)[\s\S]*?<\/script>/);
      const payload = unpackChapterScript(scriptEl ? scriptEl[0] : html) || "";
      const lines = ["payloadLen=" + payload.length, "payloadHead=" + payload.slice(0, 200)];
      for (const key of XOR_KEYS) {
        let once;
        try { once = xorDecode(payload, key); } catch (e) { lines.push(key + "=decode-error"); continue; }
        const ascii = bytesToLatin1(once).replace(/[^\x20-\x7e]/g, ".");
        lines.push(key + "=" + ascii.slice(0, 300));
      }
      return lines.join("\n");
    },

    onImageLoad: (url) => {
      return {
        url: url.startsWith("//") ? "http:" + url : url,
        headers: {
          Referer: this.baseUrl + "/",
          "User-Agent": this.headers["User-Agent"],
          Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
          "Accept-Language": "zh-CN,zh;q=0.9",
        },
      };
    },

    link: {
      domains: ["rumanhua2.com", "m.rumanhua2.com"],
      linkToId: (url) => {
        const m = url.match(/rumanhua2\.com\/([A-Za-z0-9]+)/);
        return m ? m[1] : null;
      },
    },
  };
}