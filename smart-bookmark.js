/**
 * Smart Bookmark Engine — Local Instant Classifier + Optional OpenAI-Compatible LLM Boost
 * + Chrome Bookmark Tree Flattening + Real Favicon Acquisition & Canvas Dominant Color Extraction.
 */

const CATEGORY_RULES = [
  {
    cat: 'ai',
    defaultSub: '主力对话',
    hostPatterns: [
      /(openai\.com|chatgpt\.com|claude\.ai|anthropic\.com|gemini\.google\.com|aistudio\.google\.com|deepseek\.com|grok\.com|x\.ai|kimi\.com|moonshot\.cn|perplexity\.ai|poe\.com|openrouter\.ai|civitai\.|huggingface\.co|replicate\.com|midjourney\.com|runwayml\.com|klingai\.|jimeng\.jianying\.com|suno\.com|elevenlabs\.io|fish\.audio|siliconflow|together\.ai|groq\.com|mistral\.ai|cohere\.com|firecrawl|jina\.ai|exa\.ai|manus\.im|yuanbao\.tencent|autodl|vast\.ai|runpod)/i,
    ],
    subRules: [
      { sub: 'API 与模型', re: /(api\.|platform\.|openrouter|aistudio|siliconflow|together|groq|firecrawl|jina|exa|huggingface|replicate|token|key)/i },
      { sub: '创作与算力', re: /(midjourney|runway|kling|jimeng|suno|elevenlabs|fish\.audio|civitai|autodl|runpod|vast\.ai|gpu|生图|绘画|音频|视频生成)/i },
    ],
    keywords: /(ai|llm|gpt|claude|gemini|deepseek|大模型|提示词|prompt|agent|智能体|工作流|lora|stable\s*diffusion|flux|生图|配音|tts|asr)/i,
  },
  {
    cat: 'dev',
    defaultSub: '开源社区',
    hostPatterns: [
      /(^|\.)(github\.com|github\.io|gist\.github\.com|gitlab\.com|gitee\.com|codeberg\.org|npmjs\.com|pypi\.org|crates\.io|pkg\.go\.dev|docker\.com|hub\.docker\.com|vercel\.com|netlify\.com|supabase\.com|stackoverflow\.com|developer\.mozilla\.org|docs\.rs|reactjs\.org|vuejs\.org|vitejs\.dev|tailwindcss\.com|shaders\.paper\.design|codepen\.io|codesandbox\.io|jetbrains\.com|visualstudio\.com)/i,
    ],
    subRules: [
      { sub: '开发文档', re: /(docs\.|developer\.|mdn|npmjs|pypi|crates\.io|stackoverflow|guide|manual|wiki)/i },
      { sub: '部署与托管', re: /(vercel|netlify|supabase|docker|render\.com|railway\.app|fly\.io)/i },
    ],
    keywords: /(github|git|开源|repository|repo|sdk|cli|npm|pypi|shader|webgl|glsl|文档|api\s*docs|编程|代码)/i,
  },
  {
    cat: 'cloud',
    defaultSub: '云厂商与域名',
    hostPatterns: [
      /^(localhost|127\.0\.0\.1|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/i,
      /(^|\.)(cloudflare\.com|nodeseek\.com|hostloc\.com|lowendtalk\.com|bandwagonhost|bwh81|racknerd|vultr\.com|digitalocean\.com|hetzner\.com|linode\.com|oracle\.com|aws\.amazon\.com|console\.cloud\.google\.com|aliyun\.com|cloud\.tencent\.com|namesilo|namecheap|porkbun|spaceship\.com|ip\.sb|ipinfo\.io|speedtest\.net|fast\.com|ping\.pe|itdog\.cn|bgp\.he\.net|tailscale\.com|syncthing|portainer)/i,
    ],
    subRules: [
      { sub: '局域网与自建', re: /^(192\.168\.|10\.|localhost|127\.0\.0\.1|100\.)|(路由器|光猫|nas|docker|portainer|syncthing|openwrt|面板|探针)/i },
      { sub: '测速与网络诊断', re: /(speed|ping|ip\.sb|ipinfo|dns|bgp|itdog|fast\.com|测速|延迟|检测|路由)/i },
      { sub: '节点与社区', re: /(nodeseek|hostloc|lowendtalk|vps|主机|服务器)/i },
    ],
    keywords: /(vps|服务器|云服务器|域名|dns|cdn|ssl|证书|测速|探针|ip查询|路由器|nas|docker|监控|控制台)/i,
  },
  {
    cat: 'media',
    defaultSub: '视频与音乐',
    hostPatterns: [
      /(^|\.)(youtube\.com|youtu\.be|music\.youtube\.com|bilibili\.com|x\.com|twitter\.com|reddit\.com|xiaohongshu\.com|douyin\.com|weibo\.com|zhihu\.com|v2ex\.com|discord\.com|telegram\.org|web\.telegram\.org|twitch\.tv|spotify\.com|netflix\.com|pixiv\.net|instagram\.com|facebook\.com|threads\.net|tiktok\.com|nga\.cn|tieba\.baidu\.com|douban\.com|music\.163\.com|y\.qq\.com)/i,
    ],
    subRules: [
      { sub: '视频与音乐', re: /(youtube|bilibili|douyin|twitch|spotify|netflix|music\.|tiktok|番剧|视频|音乐|播客)/i },
      { sub: '即时通讯', re: /(telegram|discord|whatsapp|weixin|wechat|slack)/i },
      { sub: '资讯与社交', re: /(x\.com|twitter|reddit|v2ex|zhihu|weibo|xiaohongshu|douban|nga|tieba|pixiv|社区|论坛)/i },
    ],
    keywords: /(视频|直播|社区|论坛|播客|音乐|番剧|推特|小红书|哔哩哔哩|b站|知乎|贴吧|动漫|壁纸)/i,
  },
  {
    cat: 'tools',
    defaultSub: '效率与工具',
    hostPatterns: [
      /(^|\.)(notion\.so|figma\.com|canva\.com|google\.com|mail\.google\.com|drive\.google\.com|docs\.google\.com|translate\.google\.com|deepl\.com|excalidraw\.com|miro\.com|trello\.com|linear\.app|icloud\.com|outlook\.|proton\.me|bitwarden|1password|tinypng|squoosh|remove\.bg|ilovepdf|cobalt\.tools|regex101|jsoncrack|transform\.tools|bing\.com|baidu\.com|wikipedia\.org)/i,
    ],
    subRules: [
      { sub: '邮箱与云盘', re: /(mail\.|gmail|outlook|proton|drive\.|icloud|pan\.|网盘|邮箱)/i },
      { sub: '设计与媒体工具', re: /(figma|canva|excalidraw|tinypng|squoosh|remove\.bg|ilovepdf|cobalt|转换|压缩|修图|剪辑)/i },
      { sub: '搜索与文档', re: /(google\.com|bing\.com|baidu\.com|wikipedia|notion|docs\.|translate|deepl|笔记|翻译)/i },
    ],
    keywords: /(工具|在线|转换|翻译|邮箱|网盘|笔记|文档|设计|压缩|计算器|办公)/i,
  },
  {
    cat: 'other',
    defaultSub: '生活与常用',
    hostPatterns: [
      /(^|\.)(taobao\.com|jd\.com|tmall\.com|amazon\.|pinduoduo\.com|ctrip\.com|12306\.cn|amap\.com|maps\.google\.com)/i,
    ],
    subRules: [
      { sub: '购物与出行', re: /(taobao|jd\.com|tmall|amazon|12306|ctrip|amap|maps\.|购物|快递|地图|天气)/i },
    ],
    keywords: /(购物|商城|快递|出行|天气|金融|银行|新闻|阅读)/i,
  },
];

const GENERIC_SUBDOMAINS = new Set([
  'www', 'm', 'mobile', 'web', 'app', 'chat', 'dash', 'dashboard', 'console', 'panel',
  'admin', 'api', 'docs', 'doc', 'mail', 'my', 'studio', 'portal', 'hub', 'account',
  'accounts', 'login', 'auth', 'cloud', 'play', 'music', 'video', 'blog', 'news',
  'shop', 'store', 'status', 'sub', 'ai', 'dev', 'beta', 'v2', 'cn', 'en', 'zh', 'jp',
]);

const BRAND_CASING = {
  deepseek: 'DeepSeek',
  github: 'GitHub',
  gitlab: 'GitLab',
  chatgpt: 'ChatGPT',
  openai: 'OpenAI',
  claude: 'Claude',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
  grok: 'Grok',
  youtube: 'YouTube',
  bilibili: '哔哩哔哩',
  cloudflare: 'Cloudflare',
  pixiv: 'Pixiv',
  notion: 'Notion',
  figma: 'Figma',
  vercel: 'Vercel',
  supabase: 'Supabase',
  reddit: 'Reddit',
  discord: 'Discord',
  telegram: 'Telegram',
  huggingface: 'Hugging Face',
  openrouter: 'OpenRouter',
  midjourney: 'Midjourney',
  perplexity: 'Perplexity',
  nodeseek: 'NodeSeek',
  v2ex: 'V2EX',
  zhihu: '知乎',
  xiaohongshu: '小红书',
  douyin: '抖音',
  taobao: '淘宝',
  jd: '京东',
};

const GENERIC_CHROME_FOLDERS = new Set([
  '', '书签栏', '其他书签', '移动设备书签', 'bookmarks bar', 'other bookmarks', 'mobile bookmarks', 'synced bookmarks',
]);

function getRootDomain(hostname) {
  const parts = hostname.toLowerCase().replace(/^www\./, '').split('.');
  if (parts.length <= 2) return parts.join('.');
  const tld2 = parts.slice(-2).join('.');
  if (/^(co\.uk|com\.cn|org\.cn|net\.cn|edu\.cn|co\.jp|com\.hk|com\.tw)$/i.test(tld2)) {
    return parts.slice(-3).join('.');
  }
  return tld2;
}

/**
 * Flattens Chrome's chrome.bookmarks.getTree() hierarchy into a clean deduplicated list,
 * carrying each bookmark's nearest custom folder name as a sub-category hint.
 */
export function flattenChromeBookmarkTree(nodes, folderName = '', out = []) {
  for (const node of nodes || []) {
    if (!node) continue;
    if (node.url && /^https?:\/\//i.test(node.url)) {
      const cleanFolder = GENERIC_CHROME_FOLDERS.has(String(folderName || '').trim().toLowerCase())
        ? ''
        : String(folderName || '').trim().slice(0, 14);
      out.push({
        id: node.id,
        url: node.url,
        title: node.title || '',
        folder: cleanFolder,
        dateAdded: node.dateAdded || 0,
      });
    } else if (Array.isArray(node.children)) {
      const nextFolder = node.title ? String(node.title).trim() : folderName;
      flattenChromeBookmarkTree(node.children, nextFolder, out);
    }
  }
  return out;
}

export function cleanBookmarkTitle(rawTitle, url) {
  let title = String(rawTitle || '').trim();
  if (title) {
    title = title
      .replace(/\s*[-–—|·•]\s*(首页|官网|官方网站|Home|Homepage|Official Site|Dashboard|Login|Sign In).*$/i, '')
      .trim();
    if (title.length > 22) {
      const split = title.split(/\s*[-–—|·:]\s*/)[0].trim();
      if (split.length >= 2 && split.length <= 22) title = split;
      else title = title.slice(0, 20).trim();
    }
    return title;
  }
  try {
    const u = new URL(url);
    const parts = u.hostname.toLowerCase().split('.').filter(Boolean);
    if (/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)) return u.hostname;
    const rootParts = getRootDomain(u.hostname).split('.');
    let brand = rootParts[0] || parts[0] || 'site';
    if (parts.length > rootParts.length && !GENERIC_SUBDOMAINS.has(parts[0])) {
      brand = parts[0];
    }
    if (BRAND_CASING[brand]) return BRAND_CASING[brand];
    return brand.charAt(0).toUpperCase() + brand.slice(1);
  } catch {
    return '新书签';
  }
}

export function classifyBookmarkLocal(url, rawTitle = '', rawDesc = '', existingBookmarks = [], folderHint = '') {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { cat: 'other', sub: folderHint || '常用收藏', title: cleanBookmarkTitle(rawTitle, url), desc: rawDesc || '', reason: '默认归类' };
  }

  const host = parsed.hostname.toLowerCase();
  const root = getRootDomain(host);
  const fullText = `${host} ${parsed.pathname} ${rawTitle} ${rawDesc} ${folderHint}`;

  // Layer 1: Learn from existing bookmarks with exact or sibling domain
  for (const bm of existingBookmarks) {
    if (bm.isDemoStarter) continue;
    try {
      const bh = new URL(bm.url).hostname.toLowerCase();
      const sameHost = bh === host;
      if (sameHost || (root.length > 4 && getRootDomain(bh) === root && !/^(google|github|cloudflare|aliyun|tencent)\.com$/.test(root))) {
        const canReuseIcon = sameHost && bm.icon && !bm.iconIsCustomSvg && !String(bm.icon).includes('/_favicon/');
        return {
          cat: bm.cat,
          sub: bm.sub || folderHint || '常用',
          title: cleanBookmarkTitle(rawTitle, url),
          desc: rawDesc || bm.desc || `${host.replace(/^www\./, '')}`,
          reason: `匹配已有同站（${bm.title}）`,
          matchedIcon: canReuseIcon ? bm.icon : null,
          matchedColor: canReuseIcon ? (bm.color || null) : null,
        };
      }
    } catch {}
  }

  // Layer 2: Explicit host pattern rules
  for (const rule of CATEGORY_RULES) {
    if (rule.hostPatterns.some(re => re.test(host) || re.test(url))) {
      let sub = rule.defaultSub;
      for (const sr of rule.subRules || []) {
        if (sr.re.test(fullText)) { sub = sr.sub; break; }
      }
      return {
        cat: rule.cat,
        sub: folderHint || sub,
        title: cleanBookmarkTitle(rawTitle, url),
        desc: rawDesc || `${sub} · ${host.replace(/^www\./, '')}`,
        reason: '域名规则匹配',
      };
    }
  }

  // Layer 3: Keyword semantic match across title, path, description & Chrome folder name
  for (const rule of CATEGORY_RULES) {
    if (rule.keywords && rule.keywords.test(fullText)) {
      let sub = rule.defaultSub;
      for (const sr of rule.subRules || []) {
        if (sr.re.test(fullText)) { sub = sr.sub; break; }
      }
      return {
        cat: rule.cat,
        sub: folderHint || sub,
        title: cleanBookmarkTitle(rawTitle, url),
        desc: rawDesc || `${sub} · ${host.replace(/^www\./, '')}`,
        reason: '关键词匹配',
      };
    }
  }

  return {
    cat: 'other',
    sub: folderHint || '常用收藏',
    title: cleanBookmarkTitle(rawTitle, url),
    desc: rawDesc || host.replace(/^www\./, ''),
    reason: '默认归类至常用与其他',
  };
}

export async function classifyBookmarkWithLLM(url, rawTitle, categories, llmConfig) {
  const baseUrl = String(llmConfig?.baseUrl || '').trim().replace(/\/+$/, '');
  const apiKey = String(llmConfig?.apiKey || '').trim();
  const model = String(llmConfig?.model || '').trim();
  if (!baseUrl || !apiKey || !model) {
    throw new Error('请先在设置中填写 API 地址、API Key 和模型名');
  }

  const endpoint = /\/chat\/completions$/i.test(baseUrl)
    ? baseUrl
    : (/\/v1$/i.test(baseUrl) ? `${baseUrl}/chat/completions` : `${baseUrl}/v1/chat/completions`);

  const catList = categories.map(c => `${c.id}（${c.name}）`).join('、');
  const systemPrompt =
    `你是个人浏览器书签整理助手。根据提供的网址和原始标题，严格返回一个 JSON 对象（不要包含 Markdown 代码块或多余解释），字段如下：\n` +
    `{"title":"简洁中文或英文短名称(2~12字)","desc":"一句话中文用途说明(6~16字)","cat":"大类ID","sub":"简短子分类名(2~6字)"}\n` +
    `可选大类ID仅限：${catList}。`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 14000);
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 180,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `URL: ${url}\n原始标题: ${rawTitle || '(未提供)'}` },
        ],
      }),
      signal: ctrl.signal,
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`HTTP ${resp.status}${errText ? ': ' + errText.slice(0, 80) : ''}`);
    }
    const data = await resp.json();
    const content = data?.choices?.[0]?.message?.content || '';
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('模型返回非 JSON 格式');
    const parsed = JSON.parse(jsonMatch[0]);
    const validCat = categories.some(c => c.id === parsed.cat) ? parsed.cat : 'other';
    return {
      title: String(parsed.title || cleanBookmarkTitle(rawTitle, url)).trim().slice(0, 24),
      desc: String(parsed.desc || '').trim().slice(0, 32),
      cat: validCat,
      sub: String(parsed.sub || '常用').trim().slice(0, 12),
      reason: `AI 智能归类（${model}）`,
    };
  } finally {
    clearTimeout(timer);
  }
}

/* ============================================================================
   REAL WEBSITE ICON ACQUISITION & LIVE CANVAS DOMINANT COLOR EXTRACTION
   ============================================================================ */
function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}

function hsvToRgb(h, s, v) {
  const i = Math.floor(h / 60) % 6;
  const f = h / 60 - Math.floor(h / 60);
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  let r = 0, g = 0, b = 0;
  if (i === 0) { r = v; g = t; b = p; }
  else if (i === 1) { r = q; g = v; b = p; }
  else if (i === 2) { r = p; g = v; b = t; }
  else if (i === 3) { r = p; g = q; b = v; }
  else if (i === 4) { r = t; g = p; b = v; }
  else { r = v; g = p; b = q; }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

function toHex(r, g, b) {
  return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function extractDominantColorFromImage(img) {
  try {
    const c = document.createElement('canvas');
    c.width = 48;
    c.height = 48;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, 48, 48);
    ctx.drawImage(img, 0, 0, 48, 48);
    const d = ctx.getImageData(0, 0, 48, 48).data;

    let opaque = 0;
    let colorful = 0;
    const bins = Array.from({ length: 36 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));

    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a < 95) continue;
      opaque++;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const [h, s, v] = rgbToHsv(r, g, b);
      if (v < 0.14 || (s < 0.18 && v > 0.85) || s < 0.22) continue;
      colorful++;
      const binIdx = Math.floor(h / 10) % 36;
      const weight = Math.pow(s, 1.5) * (0.35 + 0.65 * v) * (a / 255);
      bins[binIdx].w += weight;
      bins[binIdx].r += r * weight;
      bins[binIdx].g += g * weight;
      bins[binIdx].b += b * weight;
    }

    if (opaque === 0) return null;
    if (colorful / opaque < 0.035) {
      return { hex: '#475569', mode: 'mono' };
    }

    let bestIdx = 0;
    let bestScore = -1;
    for (let i = 0; i < 36; i++) {
      const prev = bins[(i + 35) % 36].w;
      const cur = bins[i].w;
      const next = bins[(i + 1) % 36].w;
      const score = cur + 0.45 * prev + 0.45 * next;
      if (score > bestScore) { bestScore = score; bestIdx = i; }
    }

    let tr = 0, tg = 0, tb = 0, tw = 0;
    for (const off of [-1, 0, 1]) {
      const b = bins[(bestIdx + off + 36) % 36];
      tr += b.r; tg += b.g; tb += b.b; tw += b.w;
    }
    if (tw <= 0) return { hex: '#475569', mode: 'mono' };

    let [h, s, v] = rgbToHsv(tr / tw, tg / tw, tb / tw);
    v = Math.max(0.42, Math.min(0.95, v));
    s = Math.max(0.32, Math.min(0.95, s));
    const [fr, fg, fb] = hsvToRgb(h, s, v);
    return { hex: toHex(fr, fg, fb), mode: 'color' };
  } catch {
    return null;
  }
}

let chromeGlobeSigPromise = null;

function computeImageSignature16(img) {
  try {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 16;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, 16, 16);
    ctx.drawImage(img, 0, 0, 16, 16);
    const d = ctx.getImageData(0, 0, 16, 16).data;
    let sig = '';
    for (let i = 0; i < d.length; i += 8) {
      sig += ((d[i] >> 4).toString(16)) + ((d[i + 1] >> 4).toString(16)) + ((d[i + 3] >> 4).toString(16));
    }
    return sig;
  } catch {
    return null;
  }
}

function getChromeDefaultGlobeProbe() {
  if (chromeGlobeSigPromise) return chromeGlobeSigPromise;
  if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.id) {
    chromeGlobeSigPromise = Promise.resolve(null);
    return chromeGlobeSigPromise;
  }
  const probe = new URL(chrome.runtime.getURL('/_favicon/'));
  probe.searchParams.set('pageUrl', 'https://__lg_chrome_default_probe__.invalid/');
  probe.searchParams.set('size', '64');
  chromeGlobeSigPromise = loadImgElement(probe.toString(), false, 2000).then(img => {
    if (!img) return null;
    const sig = computeImageSignature16(img);
    return sig ? { sig, w: img.naturalWidth, h: img.naturalHeight } : null;
  });
  return chromeGlobeSigPromise;
}

export async function isChromeDefaultGlobeImage(img) {
  if (!img || !img.naturalWidth) return false;
  const probe = await getChromeDefaultGlobeProbe();
  if (!probe || !probe.sig) return false;
  if (img.naturalWidth > Math.max(probe.w, 64) || img.naturalHeight > Math.max(probe.h, 64)) return false;
  const imgSig = computeImageSignature16(img);
  return Boolean(imgSig && imgSig === probe.sig);
}

function normalizeSvgMarkup(svgTxt) {
  let out = String(svgTxt || '').trim();
  if (!out.includes('<svg') || /<html\b/i.test(out)) return null;
  if (!/<svg\b[^>]*\bxmlns\s*=/i.test(out)) {
    out = out.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  out = out.replace(/<svg\b([^>]*)>/i, (full, attrs) => {
    const hasPxW = /\bwidth\s*=\s*["']\s*\d+(?:\.\d+)?(?:px)?\s*["']/i.test(attrs);
    const hasPxH = /\bheight\s*=\s*["']\s*\d+(?:\.\d+)?(?:px)?\s*["']/i.test(attrs);
    if (hasPxW && hasPxH) return full;
    const cleaned = attrs
      .replace(/\s+\bwidth\s*=\s*["'][^"']*["']/ig, '')
      .replace(/\s+\bheight\s*=\s*["'][^"']*["']/ig, '');
    return `<svg width="64" height="64"${cleaned}>`;
  });
  return out;
}

function loadImgElement(src, crossOrigin = true, timeoutMs = 3500) {
  return new Promise((resolve) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), timeoutMs);
    img.onload = () => {
      clearTimeout(timer);
      if (img.naturalWidth > 0) resolve(img);
      else resolve(null);
    };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.src = src;
  });
}

async function loadImgUntainted(src, timeoutMs = 4500) {
  if (!src) return null;
  if (src.startsWith('data:image/svg+xml')) {
    try {
      const comma = src.indexOf(',');
      if (comma > 0) {
        const meta = src.slice(0, comma).toLowerCase();
        const payload = src.slice(comma + 1);
        const rawSvg = meta.includes(';base64') ? atob(payload) : decodeURIComponent(payload);
        const normalized = normalizeSvgMarkup(rawSvg);
        if (normalized) {
          const blob = new Blob([normalized], { type: 'image/svg+xml;charset=utf-8' });
          const objUrl = URL.createObjectURL(blob);
          const img = await loadImgElement(objUrl, false, timeoutMs);
          URL.revokeObjectURL(objUrl);
          if (img) return img;
        }
      }
    } catch {}
    return loadImgElement(src, false, timeoutMs);
  }
  const isRemote = /^https?:\/\//i.test(src) && !src.startsWith(location.origin);
  if (isRemote) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const resp = await fetch(src, { signal: ctrl.signal, credentials: 'omit', redirect: 'follow' });
      if (resp.ok) {
        if ((resp.headers.get('x-favicon-source') || '').toLowerCase() === 'default') {
          return null;
        }
        const ct = (resp.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('text/html') || ct.includes('application/json') || ct.includes('text/plain')) {
          return null;
        }
        let blob = await resp.blob();
        if (blob.size < 40) return null;
        const looksSvg = ct.includes('svg') || ct.includes('xml') || /\.svg(\?|$)/i.test(src);
        if (looksSvg && blob.size < 256000) {
          const rawTxt = await blob.text();
          if (rawTxt.includes('font-style="italic">f</text>')) return null;
          const normalized = normalizeSvgMarkup(rawTxt);
          if (!normalized) return null;
          blob = new Blob([normalized], { type: 'image/svg+xml;charset=utf-8' });
        }
        const objUrl = URL.createObjectURL(blob);
        const img = await loadImgElement(objUrl, false, timeoutMs);
        URL.revokeObjectURL(objUrl);
        if (img) return img;
      }
    } catch {} finally {
      clearTimeout(timer);
    }
    return null;
  }
  return loadImgElement(src, !src.startsWith('chrome-extension://'), timeoutMs);
}

async function discoverHtmlFavicons(pageUrl, timeoutMs = 4200) {
  if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.id) return [];
  let originUrl = pageUrl;
  try {
    originUrl = new URL(pageUrl).origin + '/';
  } catch {}
  const urlsToTry = pageUrl === originUrl ? [pageUrl] : [pageUrl, originUrl];
  const deadline = Date.now() + timeoutMs;

  for (let i = 0; i < urlsToTry.length; i++) {
    const targetUrl = urlsToTry[i];
    const remaining = deadline - Date.now();
    if (remaining < 500) break;
    const perTryTimeout = i === 0 && urlsToTry.length > 1 ? Math.min(2400, remaining) : remaining;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), perTryTimeout);
    try {
      const resp = await fetch(targetUrl, { signal: ctrl.signal, credentials: 'omit', redirect: 'follow' });
      if (!resp.ok) continue;
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (!ct.includes('html') && !ct.includes('xml')) continue;
      const html = (await resp.text()).slice(0, 72000);
      const baseHrefMatch = html.match(/<base[^>]+href\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
      const baseHrefVal = baseHrefMatch ? (baseHrefMatch[1] || baseHrefMatch[2] || baseHrefMatch[3]) : '';
      const baseUrl = baseHrefVal ? new URL(baseHrefVal, resp.url || originUrl).toString() : (resp.url || originUrl);

      const found = [];
      const linkRe = /<link\b[^>]*>/gi;
      let m;
      while ((m = linkRe.exec(html)) !== null) {
        const tag = m[0];
        const relM = tag.match(/\brel\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
        const hrefM = tag.match(/\bhref\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
        if (!relM || !hrefM) continue;
        const rel = (relM[1] || relM[2] || relM[3] || '').toLowerCase();
        if (!/\b(icon|shortcut icon|apple-touch-icon|apple-touch-icon-precomposed|fluid-icon|mask-icon)\b/.test(rel)) continue;
        const rawHref = (hrefM[1] || hrefM[2] || hrefM[3] || '').trim();
        if (!rawHref || rawHref.startsWith('javascript:')) continue;
        let absUrl;
        try {
          absUrl = rawHref.startsWith('data:') ? rawHref : new URL(rawHref, baseUrl).toString();
        } catch {
          continue;
        }
        const sizesM = tag.match(/\bsizes\s*=\s*(?:"(\d+)x\d+"|'(\d+)x\d+'|(\d+)x\d+)/i);
        const sizeNum = sizesM ? Number(sizesM[1] || sizesM[2] || sizesM[3]) : 0;
        let score = sizeNum;
        if (rel.includes('apple-touch-icon')) score += 120;
        if (/\.svg(\?|$)/i.test(absUrl) || absUrl.startsWith('data:image/svg')) score += 90;
        else if (/\.png(\?|$)/i.test(absUrl)) score += 50;
        found.push({ url: absUrl, score });
      }
      found.sort((a, b) => b.score - a.score);
      const dedup = [];
      const seen = new Set();
      for (const item of found) {
        if (seen.has(item.url)) continue;
        seen.add(item.url);
        dedup.push(item.url);
        if (dedup.length >= 4) break;
      }
      if (dedup.length) return dedup;
    } catch {} finally {
      clearTimeout(timer);
    }
  }
  return [];
}

function imageToCompactDataUrl(img) {
  try {
    const c = document.createElement('canvas');
    c.width = 48;
    c.height = 48;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, 48, 48);
    const webp = c.toDataURL('image/webp', 0.88);
    return webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/png');
  } catch {
    return null;
  }
}

export async function extractColorFromSrc(src) {
  if (!src) return null;
  const img = await loadImgUntainted(src, 3500);
  if (!img) return null;
  return extractDominantColorFromImage(img);
}

export async function resolveIconAndColorForUrl(pageUrl, localFallbackIcon = null) {
  let parsedUrl;
  try {
    parsedUrl = new URL(pageUrl);
  } catch {
    return { icon: localFallbackIcon || null, color: '#475569', mode: 'fallback', foundReal: false };
  }
  const host = parsedUrl.hostname;
  const origin = parsedUrl.origin;
  const isPrivateHost = /^(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/i.test(host);

  let realSmallBackup = null;

  const tryCandidate = async (src, { cacheAsDataUrl = true, minSize = 16, checkChromeGlobe = false, timeoutMs = 4500 } = {}) => {
    const img = await loadImgUntainted(src, timeoutMs);
    if (!img) return null;
    if (checkChromeGlobe && await isChromeDefaultGlobeImage(img)) return null;
    const dim = Math.max(img.naturalWidth, img.naturalHeight);
    const extracted = extractDominantColorFromImage(img);
    if (!extracted) return null;
    const dataUrl = cacheAsDataUrl ? imageToCompactDataUrl(img) : null;
    const iconOut = dataUrl || src;
    if (dim < minSize) {
      if (!realSmallBackup) realSmallBackup = { icon: iconOut, color: extracted.hex, mode: extracted.mode, foundReal: true };
      return null;
    }
    return { icon: iconOut, color: extracted.hex, mode: extracted.mode, foundReal: true };
  };

  if (localFallbackIcon) {
    const r = await tryCandidate(localFallbackIcon, { cacheAsDataUrl: false, minSize: 16 });
    if (r) return r;
  }

  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id) {
    const fav = new URL(chrome.runtime.getURL('/_favicon/'));
    fav.searchParams.set('pageUrl', pageUrl);
    fav.searchParams.set('size', '64');
    const r = await tryCandidate(fav.toString(), { cacheAsDataUrl: true, minSize: 24, checkChromeGlobe: true, timeoutMs: 2000 });
    if (r) return r;
  }

  const [htmlIcons, rootApple, rootSvg, rootPng, rootIco] = await Promise.all([
    discoverHtmlFavicons(pageUrl, 4200),
    tryCandidate(origin + '/apple-touch-icon.png', { cacheAsDataUrl: true, minSize: 16, timeoutMs: 4200 }),
    tryCandidate(origin + '/favicon.svg', { cacheAsDataUrl: true, minSize: 16, timeoutMs: 4200 }),
    tryCandidate(origin + '/favicon.png', { cacheAsDataUrl: true, minSize: 16, timeoutMs: 4200 }),
    tryCandidate(origin + '/favicon.ico', { cacheAsDataUrl: true, minSize: 16, timeoutMs: 4200 }),
  ]);

  for (const href of htmlIcons) {
    const r = await tryCandidate(href, { cacheAsDataUrl: true, minSize: 16, timeoutMs: 4500 });
    if (r) return r;
  }
  for (const rootHit of [rootApple, rootSvg, rootPng, rootIco]) {
    if (rootHit) return rootHit;
  }

  if (!isPrivateHost) {
    const [s2, fim, ddg] = await Promise.all([
      tryCandidate(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`, { cacheAsDataUrl: true, minSize: 24, timeoutMs: 4200 }),
      tryCandidate(`https://favicon.im/${encodeURIComponent(host)}?larger=true`, { cacheAsDataUrl: true, minSize: 20, timeoutMs: 4200 }),
      tryCandidate(`https://icons.duckduckgo.com/ip3/${encodeURIComponent(host)}.ico`, { cacheAsDataUrl: true, minSize: 16, timeoutMs: 4200 }),
    ]);
    for (const hit of [s2, fim, ddg]) {
      if (hit) return hit;
    }
  }

  if (realSmallBackup) return realSmallBackup;

  return { icon: localFallbackIcon || null, color: '#475569', mode: 'fallback', foundReal: false };
}
