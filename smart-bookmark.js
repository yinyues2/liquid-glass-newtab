/**
 * Smart Bookmark Engine — Local Instant Classifier + Optional OpenAI-Compatible LLM Boost
 * + Chrome Bookmark Tree Flattening + Smart Deduplication + Expired/Dead Link Detection
 * + Real Favicon Acquisition & Canvas Dominant Color Extraction.
 */

export const EXPIRED_CATEGORY_ID = 'expired';
export const EXPIRED_CATEGORY_DEF = {
  id: EXPIRED_CATEGORY_ID,
  name: '待清理 · 疑似过期',
  accent: '#EF4444',
  optional: true,
};

const CATEGORY_RULES = [
  {
    cat: 'ai',
    defaultSub: '主力对话',
    hostPatterns: [
      /(^|\.)(bailian\.console\.aliyun\.com|openai\.com|chatgpt\.com|claude\.ai|anthropic\.com|gemini\.google\.com|aistudio\.google\.com|notebooklm\.google\.com|deepseek\.com|grok\.com|x\.ai|kimi\.com|moonshot\.cn|perplexity\.ai|poe\.com|openrouter\.ai|civitai\.|huggingface\.co|replicate\.com|midjourney\.com|runwayml\.com|klingai\.|jimeng\.jianying\.com|suno\.com|elevenlabs\.io|fish\.audio|siliconflow|together\.ai|groq\.com|mistral\.ai|cohere\.com|firecrawl|jina\.ai|exa\.ai|manus\.im|yuanbao\.tencent|autodl|vast\.ai|runpod|opencode\.ai|muse\.ai|dify\.ai|coze\.com|coze\.cn|lmarena\.ai)/i,
    ],
    subRules: [
      { sub: 'API 与模型', re: /(api\.|platform\.|openrouter|aistudio|bailian|siliconflow|together|groq|firecrawl|jina|exa|huggingface|replicate|中转|token|key|api\s*platform)/i },
      { sub: '创作与算力', re: /(midjourney|runway|kling|jimeng|suno|elevenlabs|fish\.audio|civitai|autodl|runpod|vast\.ai|comfyui|gpu|生图|绘画|音频|视频生成|数字人|digitalpeople)/i },
      { sub: '编码与 Agent', re: /(codex|opencode|agent|hermes|manus|cursor|claude|dify|coze|mcp|工作流)/i },
    ],
  },
  {
    cat: 'cloud',
    defaultSub: '云厂商与域名',
    hostPatterns: [
      /^(localhost|127\.\d+\.\d+\.\d+|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|\d{1,3}(?:\.\d{1,3}){3})$/i,
      /(^|\.)(cloudflare\.com|nodeseek\.com|hostloc\.com|lowendtalk\.com|bandwagonhost|bwh81|racknerd|vultr\.com|digitalocean\.com|hetzner\.com|linode\.com|oracle\.com|aws\.amazon\.com|console\.cloud\.google\.com|aliyun\.com|cloud\.tencent\.com|tencentcloud\.com|huaweicloud\.com|volcengine\.com|namesilo|namecheap|porkbun|spaceship\.com|godaddy\.com|dynadot\.com|dmit\.io|vmiss\.com|greencloudvps\.com|ovhcloud\.com|spartanhost\.org|wap\.ac|vps\.hosting|ip\.sb|ipinfo\.io|ipqualityscore\.com|ipsuper\.com|ipfinal\.com|ip\.net\.coffee|speedtest\.net|fast\.com|ping\.pe|itdog\.cn|tcptest\.cn|t\.bt\.cn|bgp\.he\.net|tailscale\.com|syncthing|portainer|zstaticcdn\.com|miqingju\.com|pickmyvps\.com|meowvps\.com|vps\.gripe|who\.1ms\.dog)/i,
      /^(status|monitor|probe)\./i,
      /\/clientarea\.php\b/i,
    ],
    subRules: [
      { sub: '局域网与自建', re: /^(192\.168\.|10\.|localhost|127\.|100\.|\d{1,3}(?:\.\d{1,3}){3})|(路由器|光猫|nas|docker|portainer|syncthing|openwrt|面板|探针|monitor|status\.)/i },
      { sub: '测速与网络诊断', re: /(speed|ping|ip\.sb|ipinfo|ipquality|ipsuper|ipfinal|net\.coffee|dns|bgp|itdog|tcptest|zstatic|fast\.com|who\.1ms|测速|拨测|延迟|检测|纯净度|指纹|路由|骨干网)/i },
      { sub: '机场与代理', re: /(机场|梯子|翻墙|科学上网|代理|vpn|socks5|ikuuu)/i },
      { sub: '节点与 VPS', re: /(nodeseek|hostloc|lowendtalk|vps|vds|家宽|住宅|isp|主机|服务器|dmit|vmiss|greencloud|ovh|spartan|wap\.ac|clientarea)/i },
    ],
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
  },
  {
    cat: 'tools',
    defaultSub: '效率与工具',
    hostPatterns: [
      /^mail\./i,
      /(^|\.)(notion\.so|obsidian\.md|feishu\.cn|larksuite\.com|yuque\.com|figma\.com|canva\.com|google\.com|mail\.google\.com|drive\.google\.com|docs\.google\.com|translate\.google\.com|deepl\.com|excalidraw\.com|miro\.com|trello\.com|linear\.app|icloud\.com|outlook\.|proton\.me|generator\.email|temp-mail\.org|bitwarden|1password|tinypng|tinify\.cn|squoosh|remove\.bg|ilovepdf|cobalt\.tools|regex101|jsoncrack|transform\.tools|bing\.com|baidu\.com|yandex\.ru|ya\.ru|wikipedia\.org|filehelper\.weixin\.qq\.com)/i,
    ],
    subRules: [
      { sub: '邮箱与传输', re: /(^mail\.|gmail|outlook|proton|email|mail|drive\.|icloud|pan\.|filehelper|文件传输|网盘|邮箱)/i },
      { sub: '设计与媒体工具', re: /(figma|canva|excalidraw|tinypng|tinify|squoosh|remove\.bg|ilovepdf|pdf|cobalt|compressor|downloader|视频压缩|视频下载|去水印|转换|压缩|修图|剪辑)/i },
      { sub: '搜索与文档', re: /(google\.com|bing\.com|baidu\.com|yandex|ya\.ru|wikipedia|notion|obsidian|feishu|docs\.|translate|deepl|笔记|翻译|文档)/i },
    ],
  },
  {
    cat: 'media',
    defaultSub: '视频与音乐',
    hostPatterns: [
      /(^|\.)(youtube\.com|youtu\.be|music\.youtube\.com|bilibili\.com|x\.com|twitter\.com|reddit\.com|xiaohongshu\.com|douyin\.com|weibo\.com|zhihu\.com|v2ex\.com|linux\.do|52pojie\.cn|deepflood\.com|discord\.com|telegram\.org|web\.telegram\.org|whatsapp\.com|web\.whatsapp\.com|twitch\.tv|spotify\.com|netflix\.com|pixiv\.net|pinterest\.com|instagram\.com|facebook\.com|threads\.net|tiktok\.com|nga\.cn|tieba\.baidu\.com|douban\.com|music\.163\.com|y\.qq\.com)/i,
    ],
    subRules: [
      { sub: '视频与音乐', re: /(youtube|bilibili|douyin|twitch|spotify|netflix|music\.|tiktok|emby|plex|jellyfin|追剧|番剧|视频|音乐|播客)/i },
      { sub: '即时通讯', re: /(telegram|discord|whatsapp|weixin|wechat|slack)/i },
      { sub: '资讯与社交', re: /(x\.com|twitter|reddit|v2ex|linux\.do|52pojie|deepflood|zhihu|weibo|xiaohongshu|douban|nga|tieba|pixiv|pinterest|社区|论坛)/i },
    ],
  },
  {
    cat: 'other',
    defaultSub: '生活与常用',
    hostPatterns: [
      /(^|\.)(taobao\.com|jd\.com|tmall\.com|amazon\.|pinduoduo\.com|1688\.com|alibaba\.com|ctrip\.com|12306\.cn|amap\.com|maps\.google\.com)/i,
    ],
    subRules: [
      { sub: '电商与平台', re: /(taobao|jd\.com|tmall|amazon|pinduoduo|1688|alibaba|商家|店铺|商城)/i },
      { sub: '出行与生活', re: /(12306|ctrip|amap|maps\.|快递|地图|天气)/i },
    ],
  },
];

// Layer 3 keyword rules run strictly on URL + title + description (NEVER on Chrome folder name)
// and use word boundaries for short ASCII terms so substrings like "mail", "detail", "main", "clientarea", "digital" never false-match.
const KEYWORD_RULES = [
  {
    cat: 'cloud',
    re: /(?<![a-z0-9])(vps|vds|idc|cdn|dns|ssl|bgp|asn|nas|vpn|openwrt|portainer|syncthing|lighthouse|firewall)(?![a-z0-9])|(云服务器|轻量云|云主机|轻量镜像面板|服务器|住宅\s*ip|家宽|双\s*isp|原生\s*ip|跨境.*专线|测速|拨测|探针|ip\s*查询|ip\s*风险|ip\s*纯净|纯净度|浏览器指纹|路由器|防火墙|家庭网络|骨干网|机场|翻墙|科学上网|代理软件|节点列表|域名注册|主机管理|\/store\/[a-z0-9-]*(?:pulse|vps|vds|isp|ip|bgp|cloud|server|lax|tyo|hkg|jp|us|uk|de|sg|tw|hk))/i,
  },
  {
    cat: 'tools',
    re: /(?<![a-z0-9])(pdf|compressor|downloader|converter|generator|translate|translator|email|webmail|notepad|markdown)(?![a-z0-9])|(视频压缩|视频下载|图片压缩|格式转换|去水印|生成器|地址证明|临时邮箱|电子邮件|文件传输|在线工具|工具箱|翻译|邮箱|网盘|笔记|修图|计算器|接收数据|接码|验证码)/i,
  },
  {
    cat: 'ai',
    re: /(?<![a-z0-9.])(ai|llm|gpt|claude|gemini|deepseek|opencode|comfyui|open-?webui|ollama|dify|prompt|agent|lora|flux|tts|asr|mcp|rag)(?![a-z0-9])|(?<![a-z0-9])codex|codex(?![a-z0-9])|(大模型|人工智能|提示词|智能体|工作流|数字人|digitalpeople|生图|绘画|音频生成|视频生成|配音|模型指纹|中转站)/i,
  },
  {
    cat: 'dev',
    re: /(?<![a-z0-9])(github|gitlab|git|repo|repository|sdk|cli|npm|pypi|shader|webgl|glsl|docker|kubernetes|k8s|graphql|typescript|webpack|vite)(?![a-z0-9])|(开源项目|开源仓库|编程|开发文档|api\s*docs|代码托管)/i,
  },
  {
    cat: 'media',
    re: /(?<![a-z0-9])(emby|plex|jellyfin|podcast|bilibili|youtube|spotify|netflix|discord|telegram|whatsapp)(?![a-z0-9])|(追剧|视频|直播|社区|论坛|播客|音乐|番剧|推特|小红书|哔哩哔哩|b站|知乎|贴吧|动漫|壁纸)/i,
  },
  {
    cat: 'other',
    re: /(购物(?!车)|商城|寄售|发卡|自动发货|点卡|礼品卡|充值|epin|gift\s*card|top-?up|快递|出行|天气|金融|银行|新闻|阅读|\/wp-admin\b|wordpress)/i,
  },
];

// Layer 4 fallback uses Chrome folder semantics only when URL/title didn't already classify the site.
const FOLDER_CATEGORY_RULES = [
  { cat: 'cloud', re: /(机场|梯子|代理|翻墙|科学上网|vpn|vps|节点|服务器|主机|云服|运维|网络|域名|家宽)/i },
  { cat: 'ai', re: /^(ai|ai工具|ai应用|ai对话|大模型|人工智能|llm|aigc|prompt|提示词)$/i },
  { cat: 'dev', re: /(开发|编程|代码|前端|后端|开源|技术|github|dev)/i },
  { cat: 'tools', re: /(工具|效率|软件|办公|实用|邮箱|网盘|翻译)/i },
  { cat: 'media', re: /(影音|视频|音乐|社区|论坛|娱乐|追剧|番剧|动漫|社媒|资讯)/i },
];

const TRACKING_QUERY_PARAMS = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id',
  'spm', 'srsltid', 'fbclid', 'gclid', 'yclid', 'mc_cid', 'mc_eid',
  'ref', 'msfrom', 'from', 'rand', '_t', 'ts',
]);

const EXPIRED_TITLE_ERROR_RE = /(?<![a-z0-9])(access\s+denied|403\s+forbidden|404\s+not\s+found|page\s+not\s+found|site\s+not\s+found|502\s+bad\s+gateway|503\s+service\s+unavailable|504\s+gateway\s+time-?out|500\s+internal\s+server\s+error|account\s+suspended|domain\s+(expired|for\s+sale|parked)|site\s+(can['’]?t\s+be\s+reached|suspended|closed)|error\s+40[34]|error\s+50[0234]|cloudflare\s+to\s+restrict\s+access)(?![a-z0-9])|(页面不存在|找不到页面|无法访问|访问被拒绝|禁止访问|站点已关闭|域名已过期|账号已停用|已停用|已失效|已下架|已过期|错误\s*40[34]|错误\s*50[0234])/i;
const EXPIRED_ONETIME_TITLE_RE = /(注册成功|支付成功|下单成功|提交成功|验证成功|登录超时|会话已过期|链接已失效|purchase\s+queue|order\s+confirmed|payment\s+success|session\s+expired|token\s+expired)/i;
const EXPIRED_ONETIME_URL_RE = /(\/(success|register[_-]?success|pay[_-]?success|order[_-]?complete|unsubscribe|verify[_-]?email)(\.(aspx|php|html?))?$|[?&]m=[^&]*queue\b)/i;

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
  whatsapp: 'WhatsApp',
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
 * Canonical URL key for smart duplicate detection.
 * Collapses trailing slashes, default index files (/index.php, /index.html, /default.aspx),
 * www. prefix differences, http/https scheme differences, and pure tracking query parameters,
 * while preserving distinct subpages, functional query params, and SPA hash routes (#/...).
 */
export function normalizeUrlForDedup(rawUrl) {
  try {
    const u = new URL(String(rawUrl || '').trim());
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const port = u.port && !((u.protocol === 'https:' && u.port === '443') || (u.protocol === 'http:' && u.port === '80'))
      ? `:${u.port}`
      : '';
    let pathname = u.pathname
      .replace(/\/(index|default)\.(html?|php|aspx?|jsp)$/i, '')
      .replace(/\/+$/, '');
    if (!pathname) pathname = '/';

    const keptParams = [];
    for (const [k, v] of u.searchParams.entries()) {
      const lk = k.toLowerCase();
      if (TRACKING_QUERY_PARAMS.has(lk) || lk.startsWith('utm_')) continue;
      keptParams.push([k, v]);
    }
    keptParams.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
    const search = keptParams.length
      ? '?' + keptParams.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')
      : '';

    const hashRoute = /^#\//.test(u.hash) ? u.hash.replace(/\/+$/, '') : '';
    return `${host}${port}${pathname.toLowerCase()}${search}${hashRoute.toLowerCase()}`;
  } catch {
    return String(rawUrl || '').trim().replace(/\/+$/, '').toLowerCase();
  }
}

/**
 * Deduplicates an array of bookmark-like objects by canonical URL, keeping the highest-scored entry.
 */
export function dedupeBookmarkItems(items, { getUrl = (x) => x.url, getScore = null, onDuplicate = null } = {}) {
  const byKey = new Map();
  const kept = [];
  const removed = [];

  const defaultScore = (item) => {
    const u = String(getUrl(item) || '');
    let score = 0;
    if (item.pinned) score += 1000;
    if (item.catEdited) score += 200;
    if (item.colorEdited) score += 50;
    if (/^https:\/\//i.test(u)) score += 20;
    if (!/\/(index|default)\.(html?|php|aspx?)$/i.test(u.split('?')[0])) score += 8;
    if (!detectPossiblyExpiredBookmark(u, item.title || '', item.desc || '')) score += 30;
    score -= Math.min(u.length, 200) * 0.02;
    return score;
  };

  for (const item of items || []) {
    const url = getUrl(item);
    const key = normalizeUrlForDedup(url);
    const score = getScore ? getScore(item) : defaultScore(item);
    if (!byKey.has(key)) {
      const slot = { item, score, index: kept.length };
      byKey.set(key, slot);
      kept.push(item);
    } else {
      const prev = byKey.get(key);
      if (score > prev.score) {
        if (onDuplicate) onDuplicate(item, prev.item);
        removed.push(prev.item);
        kept[prev.index] = item;
        prev.item = item;
        prev.score = score;
      } else {
        if (onDuplicate) onDuplicate(prev.item, item);
        removed.push(item);
      }
    }
  }
  return { kept, removed };
}

/**
 * Detects bookmarks whose saved title or URL strongly indicates an expired, blocked,
 * error, or one-time transient page, so they can be grouped into the optional
 * "待清理 · 疑似过期" category for user review instead of being silently deleted.
 */
export function detectPossiblyExpiredBookmark(url, rawTitle = '', rawDesc = '') {
  const title = String(rawTitle || '').trim();
  const desc = String(rawDesc || '').trim();
  const text = `${title} ${desc}`.trim();
  let host = '';
  let pathAndQuery = '';
  try {
    const u = new URL(url);
    host = u.hostname.replace(/^www\./, '');
    pathAndQuery = `${u.pathname}${u.search}`;
  } catch {}

  if (text && EXPIRED_TITLE_ERROR_RE.test(text)) {
    return {
      sub: '访问受限 / 报错',
      desc: `疑似过期或访问受限 · ${host || '建议检查后处理'}`,
      reason: '标题含异常或失效提示',
    };
  }
  if ((title && EXPIRED_ONETIME_TITLE_RE.test(title)) || (pathAndQuery && EXPIRED_ONETIME_URL_RE.test(pathAndQuery))) {
    return {
      sub: '一次性 / 临时页',
      desc: `疑似一次性或排队页面 · ${host || '建议替换为首页或清理'}`,
      reason: '疑似一次性回调或临时页',
    };
  }
  return null;
}

/**
 * On-demand live reachability probe for a single bookmark URL (used by the Settings scanner).
 * Conservatively avoids flagging login-protected dashboards (401/403/429) or private LAN hosts.
 */
export async function probeBookmarkHealth(pageUrl, timeoutMs = 6500) {
  let parsed;
  try {
    parsed = new URL(pageUrl);
  } catch {
    return { status: 'expired', sub: '无效网址', reason: 'URL 格式无效' };
  }
  const host = parsed.hostname.toLowerCase();
  const isPrivateHost = /^(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/i.test(host);
  if (isPrivateHost) {
    return { status: 'skip', reason: '局域网或本地地址' };
  }

  const attemptFetch = async (ms) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    try {
      const resp = await fetch(pageUrl, { method: 'GET', credentials: 'omit', redirect: 'follow', signal: ctrl.signal });
      const status = resp.status;
      if (status === 404 || status === 410 || status === 451) {
        return { status: 'expired', sub: '页面不存在 (404/410)', reason: `HTTP ${status}` };
      }
      if ((status >= 520 && status <= 526) || status === 530) {
        return { status: 'expired', sub: '源站异常 / 不可用', reason: `HTTP ${status}` };
      }
      // 401/403/429 are common on login-gated dashboards and Cloudflare WAF; treat as alive.
      if (status === 401 || status === 403 || status === 429) {
        return { status: 'ok', reason: `HTTP ${status}` };
      }
      if (status >= 200 && status < 400) {
        const ct = (resp.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('text/html')) {
          try {
            const reader = resp.body?.getReader?.();
            let snippet = '';
            if (reader) {
              const dec = new TextDecoder();
              while (snippet.length < 6144) {
                const { done, value } = await reader.read();
                if (done) break;
                snippet += dec.decode(value, { stream: true });
                if (/<\/title>/i.test(snippet)) break;
              }
              reader.cancel().catch(() => {});
            } else {
              snippet = (await resp.text()).slice(0, 6144);
            }
            const titleM = snippet.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
            const liveTitle = titleM ? titleM[1].replace(/\s+/g, ' ').trim() : '';
            if (liveTitle && /(404\s+not\s+found|page\s+not\s+found|domain\s+(expired|for\s+sale|parked)|account\s+suspended|网站已关闭|域名已过期|页面不存在|找不到页面)/i.test(liveTitle)) {
              return { status: 'expired', sub: '站点已失效', reason: liveTitle.slice(0, 28) };
            }
          } catch {}
        }
        return { status: 'ok', reason: `HTTP ${status}` };
      }
      return { status: 'ok', reason: `HTTP ${status}` };
    } catch (err) {
      return { status: 'error', aborted: err?.name === 'AbortError', reason: err?.message || '连接失败' };
    } finally {
      clearTimeout(timer);
    }
  };

  const first = await attemptFetch(timeoutMs);
  if (first.status !== 'error') return first;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { status: 'skip', reason: '当前离线' };
  }
  const second = await attemptFetch(Math.min(4500, timeoutMs));
  if (second.status !== 'error') return second;
  return {
    status: 'expired',
    sub: second.aborted ? '访问超时' : '无法连接 / 域名失效',
    reason: second.aborted ? '请求多次超时' : '连接失败或域名无法解析',
  };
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

function smartTruncateTitle(text, maxLen = 22) {
  if (text.length <= maxLen) return text;
  const sliced = text.slice(0, maxLen).trim();
  // Avoid cutting an English/ASCII word right in the middle
  const lastSpace = sliced.lastIndexOf(' ');
  if (/[a-zA-Z0-9]$/.test(sliced) && /[a-zA-Z0-9]/.test(text[maxLen] || '') && lastSpace >= 6) {
    return sliced.slice(0, lastSpace).trim();
  }
  return sliced;
}

const GENERIC_TITLE_SEGMENTS = /^(dashboard|home|homepage|index|login|sign\s*in|admin|console|panel|overview|portal|client\s*area|cart|checkout|首页|后台|后台管理|控制台|仪表盘|总览|概览|管理中心|客户中心|用户中心|会员中心|购物车|管理产品|选择您的方案)$/i;

export function cleanBookmarkTitle(rawTitle, url) {
  let title = String(rawTitle || '').trim();
  if (title) {
    title = title
      .replace(/\s*[-–—|·•]\s*(首页|官网|官方网站|Home|Homepage|Official Site|Dashboard|Login|Sign In).*$/i, '')
      .trim();
    if (title.length > 22) {
      const segs = title.split(/\s*[-–—|·:‹›]\s*/).map(s => s.trim()).filter(Boolean);
      const bestSeg = segs.find(s => s.length >= 2 && s.length <= 22 && !GENERIC_TITLE_SEGMENTS.test(s))
        || segs.find(s => s.length >= 2 && s.length <= 22);
      if (bestSeg) title = bestSeg;
      else title = smartTruncateTitle(title, 22);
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

function getFolderSemanticCategory(folderHint) {
  if (!folderHint) return null;
  for (const fr of FOLDER_CATEGORY_RULES) {
    if (fr.re.test(folderHint)) return fr.cat;
  }
  return null;
}

function resolveSubForCategory(catId, fullText, folderHint) {
  const rule = CATEGORY_RULES.find(r => r.cat === catId);
  let sub = rule?.defaultSub || '常用';
  for (const sr of rule?.subRules || []) {
    if (sr.re.test(fullText)) {
      sub = sr.sub;
      break;
    }
  }
  const folderCat = getFolderSemanticCategory(folderHint);
  const useFolder = Boolean(folderHint && (!folderCat || folderCat === catId));
  return { sub: useFolder ? folderHint : sub, matchedSub: sub };
}

export function classifyBookmarkLocal(url, rawTitle = '', rawDesc = '', existingBookmarks = [], folderHint = '') {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { cat: 'other', sub: folderHint || '常用收藏', title: cleanBookmarkTitle(rawTitle, url), desc: rawDesc || '', reason: '默认归类' };
  }

  // Layer 0: Static detection of clearly expired, blocked, error, or one-time transient pages
  const expiredHit = detectPossiblyExpiredBookmark(url, rawTitle, rawDesc);
  if (expiredHit) {
    return {
      cat: EXPIRED_CATEGORY_ID,
      sub: expiredHit.sub,
      title: cleanBookmarkTitle(rawTitle, url),
      desc: expiredHit.desc,
      reason: expiredHit.reason,
      isExpiredCandidate: true,
    };
  }

  const host = parsed.hostname.toLowerCase();
  const root = getRootDomain(host);
  const contentText = `${host} ${parsed.pathname}${parsed.search} ${rawTitle} ${rawDesc}`;
  const fullText = `${contentText} ${folderHint}`;

  // Layer 1: Learn from existing non-demo, non-expired bookmarks with exact or sibling domain
  for (const bm of existingBookmarks) {
    if (bm.isDemoStarter || bm.cat === EXPIRED_CATEGORY_ID) continue;
    try {
      const bh = new URL(bm.url).hostname.toLowerCase();
      const sameHost = bh === host;
      if (sameHost || (root.length > 4 && getRootDomain(bh) === root && !/^(google|github|cloudflare|aliyun|tencent|qq|feishu)\.com$|^qq\.com$|^feishu\.cn$|^aliyun\.com$/i.test(root))) {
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

  // Layer 2: Explicit host / path pattern rules
  for (const rule of CATEGORY_RULES) {
    if (rule.hostPatterns.some(re => re.test(host) || re.test(url))) {
      const { sub, matchedSub } = resolveSubForCategory(rule.cat, fullText, folderHint);
      return {
        cat: rule.cat,
        sub,
        title: cleanBookmarkTitle(rawTitle, url),
        desc: rawDesc || `${matchedSub} · ${host.replace(/^www\./, '')}`,
        reason: '域名规则匹配',
      };
    }
  }

  // Layer 3: Keyword semantic match strictly on URL + title + description (no Chrome folder pollution)
  for (const kw of KEYWORD_RULES) {
    if (kw.re.test(contentText)) {
      const { sub, matchedSub } = resolveSubForCategory(kw.cat, fullText, folderHint);
      return {
        cat: kw.cat,
        sub,
        title: cleanBookmarkTitle(rawTitle, url),
        desc: rawDesc || `${matchedSub} · ${host.replace(/^www\./, '')}`,
        reason: '关键词匹配',
      };
    }
  }

  // Layer 4: Chrome folder semantic fallback for unrecognized domains inside clear folders (e.g. 机场 / 工具 / AI)
  if (folderHint) {
    for (const fr of FOLDER_CATEGORY_RULES) {
      if (fr.re.test(folderHint)) {
        const { sub, matchedSub } = resolveSubForCategory(fr.cat, fullText, folderHint);
        return {
          cat: fr.cat,
          sub,
          title: cleanBookmarkTitle(rawTitle, url),
          desc: rawDesc || `${matchedSub} · ${host.replace(/^www\./, '')}`,
          reason: `文件夹语义归类（${folderHint}）`,
        };
      }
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
