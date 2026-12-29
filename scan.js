// Chạy bên trong trang của từng nền tảng (isolated world) để đọc danh sách hội thoại đang hiển thị.
// Nền tảng đổi giao diện thì sửa ở đây.
const ROW_SELECTORS = {
  zalo: '.conv-item',
  facebook: 'a[href*="/messages/t/"], a[href*="/messages/e2ee/t/"]',
  tiktok: '[data-e2e="chat-list-item"]',
  whatsapp: '#pane-side [role="listitem"], #pane-side [role="row"]',
  telegram: '.chat-list .ListItem',
  wechat: '.chat_item',
  // Các trang làm việc: chưa đối chiếu được với tài khoản thật, không khớp thì guessRows tự đoán.
  teams: '[id^="chat-list-item_"], [data-tid="chat-list-item"]',
  gchat: '[data-group-id]',
  lark: '[data-feed-id], .a11y_feed_card_item',
  outlook: '[data-convid]',
};

// Trả về mốc thời gian (ms) từ nhãn như "5 phút", "2h", "Hôm qua", "10:45", "24/12"; null nếu không phải nhãn giờ.
function parseTime(raw, now = Date.now()) {
  const s = raw.replace(/[\u200b-\u200f\ufeff]/g, '').replace(/^[·•\s]+/, '').replace(/\s*(trước|ago)$/i, '').trim().toLowerCase();
  const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
  if (/^(vừa xong|vừa mới|vài giây|just now|now)$/.test(s)) return now;
  if (/^(hôm qua|yesterday)$/.test(s)) return now - DAY;
  let m = s.match(/^(\d{1,3})\s*(giây|phút|giờ|ngày|tuần|tháng|năm|secs?|mins?|hrs?|hours?|days?|weeks?|months?|years?|mo|s|m|h|d|w|y)$/);
  if (m) {
    const u = m[2];
    const unit = /^(giây|s|secs?)$/.test(u) ? 1e3 : /^(phút|m|mins?)$/.test(u) ? MIN : /^(giờ|h|hrs?|hours?)$/.test(u) ? HOUR
      : /^(ngày|d|days?)$/.test(u) ? DAY : /^(tuần|w|weeks?)$/.test(u) ? 7 * DAY : /^(tháng|mo|months?)$/.test(u) ? 30 * DAY : 365 * DAY;
    return now - m[1] * unit;
  }
  const d = new Date(now);
  m = s.match(/^(\d{1,2}):(\d{2})\s*(am|pm|sa|ch)?$/);
  if (m) {
    let h = +m[1];
    if (m[3]) h = (h % 12) + (/pm|ch/.test(m[3]) ? 12 : 0);
    if (h > 23 || m[2] > 59) return null;
    d.setHours(h, +m[2], 0, 0);
    return d > now ? d - DAY : +d;
  }
  // shortcut: ngày dạng số hiểu theo kiểu Việt (ngày/tháng), đổi khi dùng giao diện tiếng Anh-Mỹ
  m = s.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/);
  if (m) {
    let [day, mon] = [+m[1], +m[2]];
    if (mon > 12) [day, mon] = [mon, day];
    if (!day || !mon || day > 31 || mon > 12) return null;
    const t = +new Date(m[3] ? (+m[3] % 100) + 2000 : d.getFullYear(), mon - 1, day);
    return t > now && !m[3] ? +new Date(d.getFullYear() - 1, mon - 1, day) : t;
  }
  // Gmail: "24 thg 12", "dec 24"
  m = s.match(/^(\d{1,2}) (?:thg|tháng) (\d{1,2})$/);
  const en = s.match(/^([a-z]{3}) (\d{1,2})$/);
  if (en) m = [0, en[2], ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(en[1]) + 1];
  if (m && +m[2]) {
    const t = +new Date(d.getFullYear(), m[2] - 1, m[1]);
    return t > now ? +new Date(d.getFullYear() - 1, m[2] - 1, m[1]) : t;
  }
  m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/); // Telegram
  if (m && +m[1] && m[1] <= 31 && +m[2] && m[2] <= 12) return +new Date((+m[3] % 100) + 2000, m[2] - 1, m[1]);
  const full = ['chủ nhật|sunday', 'thứ hai|monday', 'thứ ba|tuesday', 'thứ tư|wednesday', 'thứ năm|thursday', 'thứ sáu|friday', 'thứ bảy|saturday'].findIndex((d) => d.split('|').includes(s));
  if (full >= 0) return now - (((d.getDay() - full + 7) % 7) || 7) * DAY;
  m = s.match(/^(?:(cn|chủ nhật|sun)|(?:t|th|thứ)\s?([2-7])|(mon|tue|wed|thu|fri|sat))$/);
  if (m) {
    const wd = m[1] ? 0 : m[2] ? m[2] - 1 : ['', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(m[3]);
    return now - (((d.getDay() - wd + 7) % 7) || 7) * DAY;
  }
  return null;
}

// Instagram thay tin gần nhất bằng trạng thái hoạt động ("Hoạt động 15 phút trước"): đây không phải tin nhắn.
const PRESENCE = /^(đang hoạt động|hoạt động (.+ trước|hôm nay|hôm qua)|vừa hoạt động|active (now|today|yesterday|.+ ago))$/i;

// Các mẩu chữ (và emoji dạng ảnh) nhìn thấy được trong một dòng hội thoại.
function tokens(row) {
  const box = row.getBoundingClientRect(), out = [];
  const w = document.createTreeWalker(row, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    let text, r, el;
    if (n.nodeType === 3) {
      text = n.data.trim();
      if (!text) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      r = range.getBoundingClientRect();
      el = n.parentElement;
      if (el.getBoundingClientRect().width <= 2) continue; // chữ chỉ dành cho trình đọc màn hình
      // React tách "6 giờ" thành hai mẩu "6" và " giờ" trong cùng một thẻ: ghép lại.
      const last = out.at(-1);
      if (last?.raw && last.el === el && Math.abs(last.top - r.top - r.height / 2) < 4) {
        last.raw += n.data;
        last.text = last.raw.replace(/\s+/g, ' ').trim();
        last.right = r.right;
        continue;
      }
    } else if (n.tagName === 'IMG' && n.alt && n.clientHeight && n.clientHeight <= 24) {
      text = n.alt; r = n.getBoundingClientRect(); el = n;
    } else continue;
    if (r.width < 1 || r.right <= box.left + (box.height < 40 ? 30 : 68)) continue; // bỏ chữ nằm trong ảnh đại diện
    const top = r.top + r.height / 2, before = out.at(-1);
    // Zalo đặt "6" và "giờ" trong hai thẻ riêng nằm sát nhau: cũng là một nhãn giờ.
    if (before && /^\d{1,3}$/.test(before.text) && Math.abs(before.top - top) < 4 && r.left - before.right < 10 && parseTime(text) === null && parseTime(before.text + ' ' + text) !== null) {
      Object.assign(before, { text: before.text + ' ' + text, raw: '', right: r.right });
      continue;
    }
    out.push({ text, raw: n.data, el, top, left: r.left, right: r.right });
  }
  return out;
}

const hasBackground = (el) => [el, el.parentElement].some((e) => !/^(transparent|rgba\(.*, 0\))$/.test(getComputedStyle(e).backgroundColor))
  && el.getBoundingClientRect().width < 40;

// Ảnh blob: chỉ đọc được trong trang này, nên đổi sang data: (Telegram, WhatsApp).
function blobData(url, row) {
  const known = globalThis.hopThuPics ||= new Map();
  if (known.has(url)) return known.get(url);
  const img = [...row.querySelectorAll('img')].find((i) => (i.currentSrc || i.src) === url);
  if (!img?.naturalWidth) return '';
  const c = Object.assign(document.createElement('canvas'), { width: 96, height: 96 });
  c.getContext('2d').drawImage(img, 0, 0, 96, 96);
  if (known.size > 500) known.clear();
  known.set(url, c.toDataURL('image/jpeg', 0.8));
  return known.get(url);
}

// Ảnh đại diện có thể là <img>, <image> trong SVG hoặc ảnh nền CSS.
function pictureOf(row) {
  const big = (e) => { const r = e.getBoundingClientRect(); return r.width > 24 && r.height > 24; };
  const img = [...row.querySelectorAll('img')].find((i) => big(i) && (i.currentSrc || i.src));
  if (img) return img.currentSrc || img.src;
  const svg = [...row.querySelectorAll('image')].find(big);
  if (svg) return svg.href.baseVal;
  for (const e of row.querySelectorAll('div, span, i')) {
    const url = big(e) && e.getBoundingClientRect().width < 80 && getComputedStyle(e).backgroundImage.match(/^url\("(.+)"\)$/);
    if (url) return url[1];
  }
  return '';
}

// Nhóm không có ảnh riêng thì nền tảng ghép ảnh nhỏ của vài thành viên.
function facesOf(row) {
  const left = row.getBoundingClientRect().left;
  return [...row.querySelectorAll('img')].filter((i) => { const r = i.getBoundingClientRect(); return r.width >= 12 && r.right <= left + 72 && /^https:/.test(i.currentSrc || i.src); })
    .slice(0, 4).map((i) => i.currentSrc || i.src);
}

function readRow(row) {
  let toks = tokens(row);
  const wechat = row.matches('.chat_item'); // WeChat đặt giờ trước tên, số chưa đọc nằm trên ảnh
  if (wechat) toks.sort((a, b) => (Math.abs(a.top - b.top) < 8 ? a.left - b.left : a.top - b.top));
  const badge = toks.find((t) => /^(\d{1,3}\+?|N)$/.test(t.text) && hasBackground(t.el));
  toks = toks.filter((t) => t !== badge && !/^[·•]$/.test(t.text));
  if (!toks.length) return null;
  const sameLine = (t) => Math.abs(t.top - toks[0].top) < 8;
  const isTime = (t) => parseTime(t.text) !== null;
  // Zalo để giờ ở dòng tên, các trang khác để ở cuối.
  const time = toks.slice(1).filter(sameLine).findLast(isTime) || toks.slice(1).findLast(isTime);
  const rest = toks.filter((t) => t !== time);
  const line = rest.filter(sameLine), more = rest.filter((t) => !sameLine(t));
  const join = (a) => a.map((t) => t.text).join(' ').replace(/\s+/g, ' ').trim();
  const name = join(line);
  if (!name) return null;
  const said = join(more), idle = !time && PRESENCE.test(said) ? said : '';
  const label = (row.getAttribute('aria-label') || '') + ' ' + row.textContent + ' '
    + [...row.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')).join(' ');
  const unread = !!badge || !!row.querySelector('[class*="conv-action__unread"], [class*="web_wechat_reddot"]')
    || /unread message|tin nhắn chưa đọc/i.test(label)
    || (row.matches('[data-convid]') && /^\s*(unread|chưa đọc)/i.test(row.getAttribute('aria-label')))
    || (more.length > 0 && +getComputedStyle(more[0].el).fontWeight >= 600);
  let avatar = pictureOf(row);
  const href = row.closest('a[href]')?.getAttribute('href') || row.querySelector('a[href]')?.getAttribute('href');
  const avatarId = avatar.startsWith('http') && !wechat ? new URL(avatar).pathname : '';
  if (avatar.startsWith('blob:')) avatar = blobData(avatar, row);
  const at = href && new URL(href, location.href);
  return {
    key: ownId(row) || (at ? at.pathname + at.hash : name + '|' + avatarId),
    email: row.matches('[data-convid]') ? row.querySelector('[title*="@"]')?.title.match(/[^\s<>()]+@[^\s<>()]+/)?.[0] : undefined,
    name, idle, preview: idle ? '' : said, time: time ? time.text.replace(/^[·•\s]+/, '') : '', ts: time ? parseTime(time.text) : null,
    unread, avatar: /^(https|data):/.test(avatar) ? avatar : '', faces: avatar ? [] : facesOf(row), el: row, nameEl: line[0].el,
  };
}

// Không có selector ổn định (Instagram, Threads): tìm nhóm khối cùng lề, cùng bề rộng, có ảnh đại diện và có nhãn giờ.
function guessRows() {
  const groups = new Map();
  for (const el of document.querySelectorAll('div, a, li')) {
    const r = el.getBoundingClientRect();
    if (r.height < 44 || r.height > 120 || r.width < 180 || r.width > 520 || r.left > innerWidth / 2) continue;
    if (!el.querySelector('img, canvas, svg image')) continue;
    const id = Math.round(r.left) + ':' + Math.round(r.width);
    const g = groups.get(id) || groups.set(id, []).get(id);
    if (!g.some((o) => o.contains(el))) g.push(el);
  }
  let best = [], score = 0;
  for (const g of groups.values()) {
    const rows = g.map(readRow).filter(Boolean);
    const timed = rows.filter((r) => r.ts !== null).length;
    if (timed > score) { best = rows; score = timed; }
  }
  return best;
}

// Mã riêng của hội thoại nếu trang có ghi sẵn.
const ID_ATTRS = ['data-convid', 'data-group-id', 'data-feed-id', 'data-qa-channel-sidebar-channel-id'];
function ownId(row) {
  for (const a of ID_ATTRS) { const e = row.matches(`[${a}]`) ? row : row.querySelector(`[${a}]`); if (e) return e.getAttribute(a); }
  return row.id.startsWith('chat-list-item_') ? row.id : '';
}
// Slack chỉ có tên và dấu chưa đọc ở cột bên, không có nội dung hay giờ.
function slackRows() {
  return [...document.querySelectorAll('.p-channel_sidebar__channel')].map((el) => {
    const nameEl = el.querySelector('.p-channel_sidebar__name') || el, name = nameEl.textContent.replace(/\s+/g, ' ').trim(), img = pictureOf(el);
    return name && { key: ownId(el) || name + '|', name, preview: '', time: '', ts: null, unread: el.matches('[class*="--unread"]') || !!el.querySelector('[class*="--unread"]'), avatar: /^https:/.test(img) ? img : '', faces: [], el, nameEl };
  }).filter(Boolean);
}
// Chiều cao thanh ngang trên cùng chạy suốt trang (Facebook, Teams, Outlook...); 0 nếu trang không có.
function topBar(platform) {
  const wide = [0.3, 0.6, 0.9].flatMap((x) => document.elementsFromPoint(innerWidth * x, 6)).map((e) => e.getBoundingClientRect()).filter((r) => r.left <= 2 && r.right >= innerWidth - 20);
  const own = platform === 'facebook' ? [...document.querySelectorAll('[role="banner"] *')].map((e) => e.getBoundingClientRect()) : []; // thanh của Facebook ghép từ nhiều mảnh
  return Math.round(Math.max(0, ...[...wide, ...own].filter((r) => Math.abs(r.top) <= 2 && r.height >= 36 && r.height <= 90).map((r) => r.bottom)));
}
function findRows(platform) {
  if (platform === 'slack') return slackRows();
  const sel = ROW_SELECTORS[platform];
  const rows = sel ? [...document.querySelectorAll(sel)].filter((e, _i, all) => e.getBoundingClientRect().height > (platform === 'gchat' ? 18 : 30) && !all.some((o) => o !== e && o.contains(e))).map(readRow).filter(Boolean) : [];
  return rows.length ? rows : guessRows();
}

// Gmail giữ danh sách trong DOM cả khi đang đọc thư, nên không dựa vào vị trí hiển thị.
function gmailRows() {
  const rows = new Map();
  for (const tr of document.querySelectorAll('tr.zA')) {
    const key = tr.querySelector('[data-legacy-thread-id]')?.dataset.legacyThreadId;
    if (!key) continue;
    const text = (sel) => tr.querySelector(sel)?.textContent.trim() || '';
    const time = text('td.xW span');
    rows.set(key, {
      key, name: text('.yW') || '(không rõ người gửi)', preview: [text('.bog'), text('.y2').replace(/^[\s-]+/, '')].filter(Boolean).join(' – '),
      time, ts: parseTime(time), unread: tr.classList.contains('zE'), avatar: '',
      email: tr.querySelector('.yW span[email]')?.getAttribute('email') || '',
    });
  }
  return [...rows.values()];
}

function openMail(hash) {
  location.hash = hash;
  return true;
}

// Telegram tự lưu tên và ảnh của bạn trong trang; chỉ lấy đúng ba mục này.
function telegramMe() {
  try {
    const { firstName, lastName, avatarUri } = JSON.parse(localStorage.getItem('account' + (new URLSearchParams(location.search).get('account') || 1)));
    return { firstName, lastName, avatarUri };
  } catch { return {}; }
}

// Tên tài khoản đang đăng nhập; '' nếu chưa chắc chắn, để không ghi nhầm tên người đang chat.
function whoami(platform) {
  const inScripts = (re) => {
    for (const s of document.scripts) {
      const m = s.textContent.match(re);
      if (m) return JSON.parse(`"${m[1]}"`); // tên nằm trong JSON nên có thể chứa \u1ea3
    }
    return '';
  };
  // Liên kết trang cá nhân nằm trên thanh điều hướng sát mép trái.
  const inNav = (sel, re) => {
    const a = [...document.querySelectorAll(sel)].find((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.left < 40 && re.test(x.getAttribute('href')); });
    return a ? '@' + a.getAttribute('href').match(re)[1] : '';
  };
  // Teams và Outlook giữ tài khoản Microsoft đang đăng nhập trong bộ nhớ của trang.
  const microsoft = () => {
    for (const v of Object.values(localStorage)) if (v.includes('"homeAccountId"') && v.includes('"username"')) try { return JSON.parse(v).username; } catch { /* mục khác */ }
    return '';
  };
  const user = {
    teams: microsoft,
    outlook: () => microsoft() || document.title.match(/ - (.+) - Outlook$/)?.[1],
    gchat: () => document.querySelector('a[aria-label*="@"]')?.getAttribute('aria-label').match(/[^\s()]+@[^\s()]+/)?.[0],
    slack: () => document.querySelector('[data-qa="user-button"]')?.getAttribute('aria-label')?.match(/:\s*(.+)$/)?.[1],
    gmail: () => document.title.match(/.* - (\S+@\S+) - /)?.[1],
    facebook: () => inScripts(/"CurrentUserInitialData",\[\],\{[^{}]*?"NAME":"((?:[^"\\]|\\.)+)"/),
    zalo: () => document.querySelector('.nav__tabs__zalo') && document.title.match(/^(?:\(\d+\+?\)\s*)?Zalo - (?!Đăng nhập)(.+)$/)?.[1], // trang đăng nhập cũng có tiêu đề dạng này
    whatsapp: () => { const m = localStorage.getItem('last-wid-md')?.match(/^"?(\d{6,15})[:@]/); return m && '+' + m[1]; },
    telegram: () => { const a = telegramMe(); return [a.firstName, a.lastName].filter(Boolean).join(' '); },
    wechat: () => document.querySelector('.header .display_name')?.textContent,
    instagram: () => inNav('a[href]:has(img)', /^\/([\w.]+)\/$/),
    threads: () => inNav('a[href]:has(svg)', /^\/@([\w.]+)\/?$/),
    tiktok: () => document.querySelector('[data-e2e="nav-profile"]')?.closest('a')?.getAttribute('href').match(/^\/(@[\w.]+)/)?.[1],
  }[platform]?.();
  return (user || '').trim().slice(0, 80);
}

// Ảnh đại diện của chính tài khoản đang đăng nhập; '' nếu nền tảng không hiện (Threads).
function myPicture(platform) {
  if (platform === 'telegram') return /^data:image\/(png|jpeg);/.test(telegramMe().avatarUri) ? telegramMe().avatarUri : '';
  const img = {
    zalo: () => document.querySelector('.nav__tabs__zalo [id*="avatar"] img, .nav__tabs__zalo img:not([class*="santa"])'),
    whatsapp: () => [...document.querySelectorAll('header img')].find((i) => i.getBoundingClientRect().left < 64),
    wechat: () => document.querySelector('.header .avatar img[src*="cgi-bin"]'),
    facebook: () => [...document.querySelectorAll('[role="banner"] image')].sort((a, b) => b.getBoundingClientRect().left - a.getBoundingClientRect().left)[0],
    instagram: () => [...document.querySelectorAll('a[href]:has(img)')].find((a) => { const r = a.getBoundingClientRect(); return r.width > 0 && r.left < 40; })?.querySelector('img'),
    tiktok: () => document.querySelector('[data-e2e="nav-profile"] img'),
    gmail: () => document.querySelector('a[aria-label*="@"] img'),
    gchat: () => document.querySelector('a[aria-label*="@"] img'),
  }[platform]?.();
  const url = img ? img.currentSrc || img.src || img.href?.baseVal || '' : '';
  return /^https:/.test(url) ? url : '';
}

// Đóng thanh mời tải ứng dụng ở đầu trang Zalo bằng chính nút X của nó; không có nút thì ẩn đi.
function closeAd() {
  const link = [...document.querySelectorAll('a, button, span, div')].find((e) => !e.children.length && /^(tải ngay|download now)$/i.test(e.textContent.trim()) && e.getBoundingClientRect().top < 40);
  let bar = link;
  while (bar?.parentElement && bar.parentElement.getBoundingClientRect().height <= 60) bar = bar.parentElement;
  if (!bar || bar.getBoundingClientRect().width < innerWidth * 0.9) return;
  if (bar.dataset.closed) { bar.style.display = 'none'; return; }
  bar.dataset.closed = '1';
  const x = [...bar.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); return e !== link && r.width > 0 && r.width < 48 && r.left > innerWidth * 0.8; }).at(-1);
  x?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}

function scan(platform) {
  if (platform === 'zalo') closeAd();
  if (platform === 'gmail') {
    const main = [...document.querySelectorAll('[role="main"]')].find((e) => e.checkVisibility());
    return { right: main ? Math.round(main.getBoundingClientRect().left) : 0, top: 0, rows: gmailRows() };
  }
  const rows = findRows(platform);
  return {
    right: rows.length ? Math.round(Math.max(...rows.map((r) => r.el.getBoundingClientRect().right))) : 0,
    top: rows.length ? topBar(platform) : 0,
    rows: rows.map(({ el, nameEl, ...r }) => r),
  };
}

// Toạ độ để bấm vào đúng một hội thoại; null nếu không chắc chắn, để không bao giờ mở nhầm người.
function locate(platform, key, preview) {
  let hits = findRows(platform).filter((r) => r.key === key);
  if (hits.length > 1) hits = hits.filter((r) => r.preview === preview);
  if (hits.length !== 1) return null;
  const { el, nameEl } = hits[0];
  el.scrollIntoView({ block: 'nearest' });
  const r = nameEl.getBoundingClientRect();
  const x = Math.round(r.left + Math.min(r.width / 2, 20)), y = Math.round(r.top + r.height / 2);
  return el.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
}

function composerBox() {
  const boxes = [...document.querySelectorAll('[contenteditable="true"], textarea')]
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ el, r }) => r.width > 100 && r.height > 10 && r.bottom > innerHeight / 2 && r.top < innerHeight && el.checkVisibility());
  return boxes.sort((a, b) => b.r.bottom - a.r.bottom)[0]?.el;
}
function focusComposer() {
  const box = composerBox();
  box?.focus();
  return !!box;
}

// Dùng trước khi tự gửi: tên ở đầu khung chat có đúng người cần gửi không (here), và ô nhập đang có gì (text).
// Dán file vào ô nhập như người dùng dán bằng bàn phím. Ghi nhớ ảnh và tên file đã có sẵn để sau đó nhận ra cái mới.
const old = globalThis.oldMarks ||= new WeakSet();
const byName = (names) => { // phần tử nhỏ nhất đang ghi tên file
  const out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) if (names.some((f) => n.data.trim().length > 3 && (n.data.includes(f) || f.replace(/\.[^.]+$/, '') === n.data.trim()))) out.push(n.parentElement);
  return out;
};
const media = () => [...document.querySelectorAll('img[src^="blob:"], img[src^="data:"], video, canvas')];
function pasteFiles(files) {
  const box = composerBox();
  if (!box) return false;
  [...byName(files.map((f) => f.name)), ...media()].forEach((e) => old.add(e));
  const data = new DataTransfer();
  for (const f of files) data.items.add(new File([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], f.name, { type: f.type }));
  box.focus();
  box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  return true;
}
// waiting: file còn nằm ở vùng soạn tin hoặc trong hộp thoại. landed: tên file đã hiện trong cuộc trò chuyện.
function filesState(names) {
  let zone = composerBox();
  while (zone?.parentElement && zone.parentElement !== document.body && zone.parentElement.getBoundingClientRect().height < innerHeight * 0.45) zone = zone.parentElement;
  const inside = (e) => zone?.contains(e) || !!e.closest('[role="dialog"], [aria-modal="true"]');
  const named = byName(names).filter((e) => !old.has(e) && e.checkVisibility()), fresh = [...named, ...media().filter((e) => !old.has(e) && e.checkVisibility())];
  return { waiting: fresh.some(inside), landed: named.some((e) => !inside(e)) };
}
function composer(name, listRight) {
  const box = composerBox(), flat = (s) => s.replace(/[\u200b\ufeff]/g, '').replace(/\s+/g, ' ').trim();
  const norm = (s) => flat(s).normalize('NFC').replace(/[^\p{L}\p{N}]/gu, '') || flat(s), want = norm(name);
  let here = false;
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n && !here; n = w.nextNode()) {
    if (!norm(n.data) || !want.includes(norm(n.data))) continue;
    // Tên có emoji bị chia thành nhiều mẩu, nên so cả phần tử chứa nó.
    let box = n.parentElement;
    for (let i = 0; i < 3 && norm(box.textContent) !== want && box.parentElement; i++) box = box.parentElement;
    if (norm(box.textContent) !== want) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    here = r.width > 1 && r.left >= listRight && r.top >= 0 && r.top < 140 && n.parentElement.checkVisibility();
  }
  return { here, text: box ? flat(box.value ?? box.innerText) : null };
}

// Ô tìm kiếm của chính nền tảng; trang có nhiều ô thì lấy ô nằm thấp hơn (ô trên cùng của Facebook là tìm cả mạng).
// Cuộn danh sách hội thoại một đoạn (hoặc về đầu); trả về true nếu còn cuộn được.
function scrollRows(platform, toTop) {
  const row = findRows(platform)[0]?.el;
  let box = row?.parentElement;
  while (box && !(box.scrollHeight > box.clientHeight + 4 && box.clientHeight > row.offsetHeight * 2 && getComputedStyle(box).overflowY !== 'visible')) box = box.parentElement;
  if (!box) return false;
  const from = box.scrollTop;
  if (toTop && !from) return false;
  box.scrollTop = toTop ? 0 : from + box.clientHeight * 0.8;
  box.dispatchEvent(new Event('scroll')); // màn hình tắt thì trình duyệt không tự báo, danh sách sẽ không vẽ dòng mới
  return Math.abs(box.scrollTop - from) > 1;
}
function focusSearch() {
  const box = [...document.querySelectorAll('input, [contenteditable="true"][role="textbox"]')]
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ el, r }) => r.width > 60 && r.height > 10 && r.left < innerWidth / 2 && /tìm|search|搜索/i.test(el.placeholder + ' ' + el.getAttribute('aria-label')))
    .sort((a, b) => b.r.top - a.r.top)[0]?.el;
  box?.focus();
  box?.select ? box.select() : box && getSelection().selectAllChildren(box);
  return !!box;
}

// Khung HTML đã che hết chữ, dùng để sửa bộ đọc khi nền tảng đổi giao diện.
function skeleton() {
  const mask = (s) => s.replace(/\p{L}/gu, 'x').replace(/\d/g, '0');
  const walk = (el, depth) => {
    const r = el.getBoundingClientRect();
    if (!r.width || /^(SCRIPT|STYLE|PATH|LINK)$/i.test(el.tagName)) return '';
    const at = [...el.attributes].filter((a) => /^(id|class|role|data-e2e|data-testid)$/.test(a.name)).map((a) => ` ${a.name}="${a.name === 'id' ? a.value.replace(/\d/g, '0') : a.value.slice(0, 80)}"`).join('');
    const txt = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => mask(n.data.trim())).join('').slice(0, 40);
    return `${' '.repeat(depth)}<${el.tagName.toLowerCase()}${at}> [${[r.left, r.top, r.width, r.height].map(Math.round)}] ${txt}\n`
      + [...el.children].map((c) => walk(c, depth + 1)).join('');
  };
  return walk(document.body, 0);
}

if (typeof module !== 'undefined') module.exports = { parseTime };
