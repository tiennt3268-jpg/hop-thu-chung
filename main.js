const { app, BaseWindow, WebContentsView, ipcMain, shell, session, Notification, Menu, dialog, systemPreferences, nativeImage, nativeTheme } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const merge = require('./merge'), mergeKeep = merge.keep;
const contactsLib = require('./contacts');
const accountLib = require('./account');
const autoLib = require('./auto');
const templatesLib = require('./templates');

const PLATFORMS = {
  facebook: 'https://www.facebook.com/messages/',
  zalo: 'https://chat.zalo.me/',
  whatsapp: 'https://web.whatsapp.com/',
  telegram: 'https://web.telegram.org/a/',
  wechat: 'https://wx.qq.com/',
  instagram: 'https://www.instagram.com/direct/inbox/',
  threads: 'https://www.threads.com/messages',
  tiktok: 'https://www.tiktok.com/messages',
  teams: 'https://teams.microsoft.com/v2/',
  zoom: 'https://app.zoom.us/wc/team-chat',
  slack: 'https://app.slack.com/client',
  gchat: 'https://accounts.google.com/ServiceLogin?continue=https%3A%2F%2Fchat.google.com%2F',
  lark: 'https://www.larksuite.com/messenger/',
  outlook: 'https://outlook.office.com/mail/',
  gmail: 'https://accounts.google.com/ServiceLogin?service=mail&continue=https%3A%2F%2Fmail.google.com%2Fmail%2Fu%2F0%2F%23inbox',
};
const { LABELS, MAIL } = require('./platforms');
const HEADER_H = 56, RAIL_W = 72, LIST_W = 340, PANEL_W = 310; // khớp với style.css
const SCAN = fs.readFileSync(path.join(__dirname, 'scan.js'), 'utf8');

let win, side, bar, main; // side: thanh bên + danh sách chat (luôn trên cùng); main: các màn hình còn lại
let section = 'auth'; // auth (đang khóa) | home | overview | chat | page (trang gốc của một nền tảng) | contacts | templates | auto | account
let active = null; // { link, id }
let panel = true, notice = '';
let locked = true, need = 'password', resume = ['home', null]; // need: cách mở khóa; resume: màn hình quay lại sau khi mở khóa
let passAt = 0, usedAt = 0, fails = 0, waitUntil = 0;
// Ghost: mở hội thoại thì chỉ xem các tin app đã đọc được từ danh sách, không mở trên nền tảng nên không báo đã xem.
const history = new Map(); // mã hội thoại -> [{ text, at }], chỉ giữ trong bộ nhớ
let revealed = ''; // hội thoại Ghost mà bạn đã chủ động mở trên nền tảng
// Hội thoại đặt mật khẩu riêng: khi khóa thì không hiện nội dung ở bất cứ đâu trong app.
let unlocked = ''; // hội thoại vừa được mở khóa, khóa lại ngay khi rời đi
const isShut = (id) => !!marks.rows[id]?.lock && unlocked !== id;
const isGhost = (id) => !!marks.rows[id]?.ghost;
const covered = (next = section, target = active) => next === 'chat' && !!target && (isShut(target.id) || (isGhost(target.id) && revealed !== target.id));
// Facebook tự mở hội thoại mới nhất ở trang tin nhắn; khi có người để Ghost thì vào trang soạn tin mới.
const homeOf = (link) => (linkOf(link).platform === 'facebook' && Object.keys(marks.rows).some((id) => linkIdOf(id) === link && isGhost(id)) ? 'https://www.facebook.com/messages/new' : PLATFORMS[linkOf(link).platform]);
// Đưa nền tảng về trang chưa mở hội thoại nào, để tin đến sau không bị tính là đã xem.
function park(link) {
  if (!views[link]) return;
  if (linkOf(link).platform === 'gmail') return void inPage(link, "openMail('#inbox')").catch(() => {});
  state[link].hold = Date.now() + 20e3;
  views[link].webContents.loadURL(homeOf(link)).catch(() => {});
}
function remember(rows) {
  for (const r of rows) {
    const list = history.get(r.id) || [];
    if (r.preview && list.at(-1)?.text !== r.preview && !/đang (soạn|nhập)|typing/i.test(r.preview)) history.set(r.id, [...list, { text: r.preview, at: r.ts || Date.now() }].slice(-50));
  }
}
let merging = null; // { id: liên hệ đang tìm người để gộp, back: màn hình quay lại }
let sent = ''; // trạng thái đã gửi cho giao diện lần cuối
let code = ''; // mã khôi phục đang hiện, chỉ lưu bản băm khi người dùng báo đã cất
// Khóa của views/state là mã tài khoản đã kết nối (link), một nền tảng có thể có nhiều link.
const views = {}, state = {}, seen = new Map();
const people = new Map(); // người thấy khi cuộn danh sách cũ; để riêng, nếu trộn vào seen thì mất thông báo tin mới
const walking = new Set(); // tài khoản đang được cuộn danh sách, lúc đó tạm dừng quét
let harvest = null; // { link, found, stop }: đang quét thêm hội thoại cũ ở màn Đồng bộ liên hệ

const dataFile = (name) => path.join(app.getPath('userData'), name + '.json');
function load(name, fallback) {
  const file = dataFile(name);
  if (!fs.existsSync(file)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    const kept = `${file}.hong-${Date.now()}`;
    fs.copyFileSync(file, kept);
    dialog.showErrorBox('Không đọc được dữ liệu', `File ${name}.json bị hỏng. Bản cũ được giữ tại:\n${kept}`);
    return fallback;
  }
}
function store(name, data) {
  fs.writeFileSync(dataFile(name) + '.tmp', JSON.stringify(data, null, 2));
  fs.renameSync(dataFile(name) + '.tmp', dataFile(name));
}
let account, contacts, templates, links; // links: [{ id, platform, base: tên tạm, user: tên đọc từ nền tảng, label: tên tự đặt }]
let marks; // { labels: [tên nhãn], rows: { <mã hội thoại>: { name, pin, star, unread, labels } } }
let schedule, auto, autoSent; // schedule: [{ id, to, name, text, at, status: wait|sending|sent|missed|failed, error }]
const linkIdOf = (id) => id.split(':')[0];
const linkOf = (id) => links.find((l) => l.id === id);
const nameOf = (l) => l.label || (l.user ? `${LABELS[l.platform]} · ${l.user}` : l.base);
const personOf = (row) => (row.email ? row.link + ':' + row.email : row.id);
const storeLinks = () => store('settings', { links, tidied: 2 });
const touchID = () => process.platform === 'darwin' && systemPreferences.canPromptTouchID();

const inPage = (link, call) =>
  views[link].webContents.executeJavaScriptInIsolatedWorld(999, [{ code: `(() => { ${SCAN}\n return ${call}; })()` }], true);

function layout() {
  const { width, height } = win.getContentBounds();
  const h = height - HEADER_H, left = RAIL_W + LIST_W;
  const top = section === 'auth' ? 0 : HEADER_H;
  bar.setBounds({ x: 0, y: 0, width, height: top });
  main.setBounds({ x: 0, y: top, width, height: height - top });
  side.setBounds({ x: 0, y: HEADER_H, width: section === 'auth' ? 0 : section === 'chat' ? left : RAIL_W, height: h });
  for (const p in views) {
    if (section === 'page' && active?.link === p) views[p].setBounds({ x: RAIL_W, y: HEADER_H, width: width - RAIL_W, height: h });
    // Đẩy cột danh sách gốc của nền tảng xuống dưới danh sách chung.
    // Chưa biết cột đó rộng bao nhiêu thì cứ cấp dư, vì khung hẹp làm Facebook thu danh sách thành cột ảnh và không đọc được.
    // Thanh trên cùng của nền tảng cũng được đẩy lên, nằm khuất sau thanh tiêu đề của app.
    else views[p].setBounds({ x: left - state[p].right, y: HEADER_H - state[p].top, width: width - left - (panel ? PANEL_W : 0) + (state[p].right || 420), height: h + state[p].top });
  }
}

// Màn hình chờ của app che trang nền tảng khi trang đang tải hoặc đang chuyển hội thoại.
let opening = ''; // hội thoại vừa bấm, chưa xác nhận nền tảng đã chuyển sang
const waiting = () => ['chat', 'page'].includes(section) && !!active && !!views[active.link] && !covered()
  && (section === 'page' ? state[active.link].loading === 'page' : !!state[active.link].loading || (!!opening && opening === active.id));
function arrange() {
  const onTop = (section === 'chat' || section === 'page') && active && !covered() && !waiting() ? views[active.link] : main;
  const stack = win.contentView.children;
  if (stack.at(-2) === side && stack.at(-3) === onTop) return; // đúng thứ tự rồi thì không gắn lại, để không nháy
  win.contentView.addChildView(onTop);
  win.contentView.addChildView(side);
  win.contentView.addChildView(bar);
}
// loading: 'page' là chưa có nội dung, 'list' là chưa đọc được danh sách hội thoại, '' là xong.
function setLoading(link, value) {
  const s = state[link];
  if (!s || s.loading === value) return;
  s.loading = value;
  clearTimeout(s.giveUp);
  if (value) s.giveUp = setTimeout(() => setLoading(link, ''), 10e3); // không bao giờ che mãi
  if (!locked && active?.link === link) { arrange(); push(); }
}
function uncover(id) {
  if (opening !== id) return;
  opening = '';
  if (locked || active?.id !== id || section !== 'chat') return;
  arrange();
  push();
  if (!waiting() && !covered()) views[active.link].webContents.focus();
}

function go(next, target = active, text = '') {
  if (locked && next !== 'auth') return; // việc đang chạy dở không được mở khóa thay người dùng
  // Rời Gmail thì đưa về hộp thư đến để danh sách tiếp tục cập nhật (Gmail tự lưu nháp).
  const from = active?.link;
  if (next !== 'auth' && views[from] && linkOf(from)?.platform === 'gmail' && target?.link !== from) inPage(from, "/^#(inbox|search)\\/./.test(location.hash) && openMail('#inbox')").catch(() => {});
  // Rời hội thoại Ghost hoặc hội thoại có mật khẩu thì trang gốc cũng không giữ nó đang mở.
  const leaving = [revealed, unlocked].filter((id) => id && !(next === 'chat' && target?.id === id));
  if (leaving.includes(revealed)) revealed = '';
  if (leaving.includes(unlocked)) unlocked = '';
  const left = leaving.length && linkIdOf(leaving[0]);
  if (left) {
    if (target?.link !== left || !['chat', 'page'].includes(next) || covered(next, target)) park(left);
  }
  section = next;
  active = target;
  if (covered() && !isShut(active.id)) setMark(active.id, { read: seen.get(active.id)?.preview, unread: false });
  notice = text;
  arrange();
  layout();
  push();
}

// Mọi hội thoại kèm ghim, sao, nhãn. Hội thoại đã đánh dấu vẫn hiện khi nền tảng không còn liệt kê nó.
const RECENT = 30 * 864e5; // tin cũ hơn thì xem ở trang gốc; hội thoại không ghi giờ (ts = 0) vẫn hiện
const ago = (ts) => {
  const m = Math.floor((Date.now() - ts) / 60e3);
  return !ts ? '' : m < 1 ? 'vừa xong' : m < 60 ? `${m} phút` : m < 1440 ? `${Math.floor(m / 60)} giờ` : m < 10080 ? `${Math.floor(m / 1440)} ngày` : `${Math.floor(m / 10080)} tuần`;
};
function allRows() {
  const rows = Object.values(state).flatMap((s) => {
    const live = new Set(s.rows.map((r) => r.id));
    return [...s.known.values()].map((r) => (live.has(r.id) ? r : withPictures({ ...r, time: ago(r.ts) }, views[r.link].webContents.session))); // nhãn "5 phút" của dòng ngoài khung không tự đổi
  }).filter((r) => !r.ts || r.ts > Date.now() - RECENT), have = new Set(rows.map((r) => r.id));
  for (const id in marks.rows) {
    const link = linkIdOf(id);
    if (have.has(id) || !state[link]) continue;
    const old = { preview: '', time: '', ts: 0, avatar: '', ...seen.get(id), id, link, platform: linkOf(link).platform, name: marks.rows[id].name, unread: false };
    rows.push(withPictures({ ...old, person: personOf(old) }, views[link].webContents.session));
  }
  return rows.map((r) => {
    const m = marks.rows[r.id] || {};
    return { ...r, pin: !!m.pin, star: !!m.star, labels: m.labels || [], mute: !!m.mute, hide: !!m.hide, ghost: !!m.ghost, pass: !!m.lock, shut: isShut(r.id), preview: isShut(r.id) ? 'Trò chuyện đang khóa' : r.preview, marked: !!m.unread, unread: !m.hide && ((r.unread && !(m.ghost && m.read === r.preview)) || !!m.unread) };
  }).sort((a, b) => b.pin - a.pin || b.ts - a.ts);
}

// Tên trên nền tảng của một người, kể cả khi hội thoại không còn trong danh sách đang hiện.
const nameFor = (id) => (seen.get(id) || people.get(id) || contacts.flatMap((c) => c.accounts).find((a) => a.id === id) || schedule.find((s) => s.to === id))?.name;

// Mọi người app đã thấy trong các tài khoản đang mở, mới nhất trước.
function folk() {
  const byPerson = new Map(), out = new Map();
  for (const r of [...people.values(), ...seen.values()]) {
    const id = personOf(r);
    if (views[r.link] && !(byPerson.get(id)?.ts > r.ts)) byPerson.set(id, r);
  }
  // Ảnh đại diện tải xong làm đổi mã: cùng tên và cùng tin gần nhất là một người, lấy mã mới.
  for (const [id, r] of byPerson) out.set(r.email || !r.preview ? id : [r.link, r.name, r.preview].join('\n'), { id, link: r.link, platform: r.platform, name: r.name, email: r.email, time: r.time, ts: r.ts, ...pics(r) });
  return [...out.values()].sort((a, b) => b.ts - a.ts);
}
const pics = (r) => { const { avatar, faces } = withPictures(r, views[r.link].webContents.session); return { avatar, faces }; };

function setMark(id, patch) {
  const name = nameFor(id);
  if (!marks.rows[id] && (!name || !linkOf(linkIdOf(id)))) return;
  const m = Object.assign(marks.rows[id] ||= { name, labels: [] }, patch);
  if (!m.pin && !m.star && !m.unread && !m.mute && !m.hide && !m.ghost && !m.lock && !m.labels.length) delete marks.rows[id];
  store('marks', marks);
}
const toggled = (id, label) => {
  const now = marks.rows[id]?.labels || [];
  return { labels: now.includes(label) ? now.filter((l) => l !== label) : [...now, label] };
};
// Mã hội thoại đổi khi người đó đổi ảnh đại diện: dấu và lịch hẹn đi theo.
function moved(from, to, sure) {
  const mine = contacts.flatMap((c) => c.accounts).filter((a) => a.id === from);
  mine.forEach((a) => { a.id = to; });
  if (mine.length) store('contacts', contacts);
  if (marks.rows[from]) { marks.rows[to] = marks.rows[from]; delete marks.rows[from]; store('marks', marks); }
  if (!sure) return; // tin hẹn giờ thà báo lỗi còn hơn gửi nhầm người trùng tên
  const due = schedule.filter((s) => s.to === from);
  due.forEach((s) => { s.to = to; });
  if (due.length) store('schedule', schedule);
}

// quiet: lượt quét định kỳ, không có gì đổi thì không gửi lại.
function push(quiet) {
  const rows = allRows();
  app.setBadgeCount(rows.filter((r) => r.unread).length);
  if (locked) {
    sent = '';
    for (const v of [side, bar, main]) v.webContents.send('state', { section, notice, hasAccount: !!account, name: account?.name, avatar: account?.avatar, need, login: account?.login || account?.username || account?.name, touchID: need === 'pin' && touchID(), bio: touchID() });
    return;
  }
  const list = links.map((l) => ({ ...l, custom: l.label, label: nameOf(l), short: l.label || l.user || l.base, on: !!views[l.id], got: !!state[l.id]?.rows.length, ok: !!(state[l.id]?.rows.length || state[l.id]?.user) })).map((l) => ({ ...l, busy: l.on && !l.ok && state[l.id].misses < 3 }));
  const msg = { section, code: section === 'code' ? code : '', username: account.username, email: account.email, phone: account.phone, birthday: account.birthday, address: account.address, work: account.work, merge: merging?.id, name: account.name, avatar: account.avatar, avatarAuto: account.avatarAuto !== false, pinAfter: account.pinAfter, passAfter: account.passAfter, active, waiting: waiting() ? { platform: linkOf(active.link).platform, name: section === 'chat' ? seen.get(active.id)?.name : '' } : null, shut: section === 'chat' && !!active && isShut(active.id), ghost: covered() && !isShut(active.id) ? history.get(active.id) || [] : null, panel, notice, rows, links: list, contacts, templates, labels: marks.labels, schedule, auto, people: ['sync', 'auto', 'merge'].includes(section) ? folk() : [], harvest: harvest && { link: harvest.link, found: harvest.found } };
  const now = JSON.stringify(msg);
  if (quiet === true && now === sent) return;
  sent = now;
  for (const v of [side, bar, main]) if (!v.webContents.isDestroyed()) v.webContents.send('state', msg);
}

function lock(kind) {
  if (!locked) resume = section === 'code' ? ['home', null] : [section, active];
  code = '';
  locked = true;
  need = kind;
  fails = 0;
  go('auth', null);
  main.webContents.focus(); // không để phím gõ lọt vào khung chat phía sau
}
function unlock() {
  locked = false;
  fails = 0;
  usedAt = Date.now();
  // Chỉ đưa mã sau khi nhập mật khẩu, để người chỉ biết mã PIN không đổi được mật khẩu.
  if (!account.recovery && need === 'password') { code = accountLib.newCode(); return go('code', null); }
  const [next, target] = resume;
  go(next, target && views[target.link] ? target : null);
}
const touched = () => { if (!locked && !sending) usedAt = Date.now(); };
function autoLock() {
  if (!account) return;
  const kind = accountLib.due(account, passAt, usedAt);
  if (kind && !locked) lock(kind);
  else if (kind === 'password' && need === 'pin') { need = 'password'; push(); }
}

async function openChat(id, reveal) {
  if (locked) return;
  const cut = id.indexOf(':');
  const link = id.slice(0, cut), key = id.slice(cut + 1);
  if (!linkOf(link)) return go('home', null, 'Tài khoản của hội thoại này đã ngắt kết nối.');
  if (!views[link]) return go('home', null, `Hãy mở ${nameOf(linkOf(link))} trước.`);
  if (isShut(id) || (isGhost(id) && !reveal && revealed !== id)) return go('chat', { link, id });
  const { platform } = linkOf(link);
  if (harvest) harvest.stop = true;
  state[link].quit = true;
  while (sending === link || walking.has(link)) await sleep(200); // không bấm chen vào lúc app đang tự gửi hoặc đang cuộn danh sách
  if (state[link]) state[link].quit = false;
  if (!views[link] || locked) return;
  state[link].used = Date.now();
  const wc = views[link].webContents;
  if (platform === 'gmail') {
    // Mã thư mở thẳng thư; địa chỉ email (từ danh bạ) thì tìm các thư của người đó.
    const hash = key.includes('@') ? '#search/' + encodeURIComponent('from:' + key) : '#inbox/' + key;
    await inPage(link, `openMail(${JSON.stringify(hash)})`);
    if (marks.rows[id]?.unread) setMark(id, { unread: false });
    if (isGhost(id)) revealed = id;
    return go('chat', { link, id });
  }
  const spot = await inPage(link, `locate(${JSON.stringify(platform)}, ${JSON.stringify(key)}, ${JSON.stringify((seen.get(id) || people.get(id))?.preview || '')})`).catch(() => null);
  if (spot) click(wc, spot);
  else if (platform === 'facebook' && FB_CHAT.test(key)) {
    wc.loadURL('https://www.facebook.com' + key).catch(() => {});
  } else if (!await reachRow(id)) {
    if (active?.id !== id || locked) return; // bạn đã chuyển sang hội thoại khác
    await searchIn({ link, q: nameFor(id) || '' });
    notice = 'Hội thoại này không có trong danh sách đang hiện. App đã tìm theo tên, bạn chọn đúng người trong kết quả nhé.';
    return push();
  }
  if (marks.rows[id]?.unread) setMark(id, { unread: false });
  const row = state[link].known.get(id);
  if (row) state[link].known.set(id, { ...row, unread: false });
  if (isGhost(id)) revealed = id;
  opening = id;
  go('chat', { link, id });
  if (MAIL.includes(platform)) setTimeout(uncover, 700, id); // thư hiện theo tiêu đề, không có tên người ở đầu khung để đối chiếu
  else confirmOpen(id);
}

const FB_CHAT = /^\/messages\/(e2ee\/)?t\/\d+\/?$/;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
function click(wc, spot) {
  wc.sendInputEvent({ type: 'mouseMove', ...spot });
  wc.sendInputEvent({ type: 'mouseDown', ...spot, button: 'left', clickCount: 1 });
  wc.sendInputEvent({ type: 'mouseUp', ...spot, button: 'left', clickCount: 1 });
}

// ---- Tự gửi tin (hẹn giờ và trả lời tự động) ----
const jobs = []; // { id, text, done(lỗi hoặc '') }
let sending = ''; // tài khoản đang được dùng để tự gửi
const locateRow = (id) => {
  const link = linkIdOf(id);
  return inPage(link, `locate(${JSON.stringify(linkOf(link).platform)}, ${JSON.stringify(id.slice(link.length + 1))}, ${JSON.stringify((seen.get(id) || people.get(id))?.preview || '')})`);
};

const lookAt = (id) => {
  const link = linkIdOf(id), name = (nameFor(id) || '').trim();
  return inPage(link, `composer(${JSON.stringify(name)}, ${state[link].right})`);
};

// Sau khi bấm một dòng, kiểm tra nền tảng đã thật sự chuyển sang đúng người; chưa thì bấm lại một lần rồi cảnh báo.
async function confirmOpen(id) {
  const start = Date.now(), past = (ms) => Date.now() - start > ms;
  let again = false;
  while (!past(4800)) {
    await sleep(opening === id ? 120 : 400);
    if (active?.id !== id || section !== 'chat' || locked) return uncover(id);
    if ((await lookAt(id).catch(() => null))?.here) return uncover(id);
    if (past(1200)) uncover(id); // tên không khớp thì cũng không bắt chờ lâu hơn
    if (past(2000) && !again && !sending) {
      again = true;
      const spot = await locateRow(id).catch(() => null);
      if (spot && active?.id === id) click(views[linkIdOf(id)].webContents, spot);
    }
  }
  if (active?.id !== id || section !== 'chat') return;
  notice = 'Hãy kiểm tra tên ở đầu khung chat trước khi nhắn: có thể nền tảng chưa chuyển sang đúng hội thoại.';
  push();
}

// Cuộn dần danh sách hội thoại của nền tảng từ trên xuống, gọi each() ở mỗi bước cho tới khi each trả về true hoặc hết danh sách.
async function walk(link, each) {
  const scroll = (top) => inPage(link, `scrollRows(${JSON.stringify(linkOf(link).platform)}, ${top})`);
  walking.add(link);
  try {
    await scroll(true);
    // shortcut: tối đa 60 bước, khoảng 500 hội thoại; tăng số bước nếu cần quét xa hơn
    for (let i = 0, stuck = 0; i < 60 && stuck < 4; i++) {
      await sleep(600); // chờ trang vẽ thêm dòng
      if (await each()) return true;
      stuck = await scroll(false) ? 0 : stuck + 1;
    }
    return false;
  } finally {
    if (views[link]) await scroll(true).catch(() => {});
    await sleep(600);
    walking.delete(link);
  }
}

// Hội thoại nằm ngoài khung đang vẽ: cuộn tới nó rồi bấm, tối đa 20 giây.
async function reachRow(id) {
  const link = linkIdOf(id), end = Date.now() + 20e3;
  let hit = false;
  if (isGhost(id)) revealed = id;
  opening = id;
  go('chat', { link, id });
  await walk(link, async () => {
    if (active?.id !== id || locked || Date.now() > end) return true;
    const at = await locateRow(id);
    if (at) { click(views[link].webContents, at); hit = true; await sleep(300); }
    return hit;
  }).catch((e) => console.error('reach', e.message));
  return hit && active?.id === id && !locked;
}

// Mục ghim cũ che kín khung thì tin mới nằm ngay dưới phần ghim không được vẽ: đọc thêm các trang bên dưới, nối vào rows.
async function dig(link, rows) {
  const s = state[link.id], at = (key) => s.known.get(link.id + ':' + key), live = new Set(rows.map((r) => link.id + ':' + r.key));
  const newest = [...s.known.values()].filter((r) => !live.has(r.id)).reduce((a, b) => (b.ts > (a?.ts || 0) ? b : a), null);
  const last = rows.findLast((r) => r.ts);
  if (!newest || !last || Math.min(last.ts, at(last.key)?.ts || Infinity) >= newest.ts) return;
  s.dug = Date.now();
  walking.add(link.id); // bấm mở hội thoại và gửi tin phải chờ
  const scroll = (top) => inPage(link.id, `scrollRows(${JSON.stringify(link.platform)}, ${top})`);
  try {
    // shortcut: tối đa 5 trang, khoảng 40 mục ghim
    for (let i = 0; i < 5 && !s.quit && !live.has(newest.id) && await scroll(false); i++) {
      await sleep(350);
      for (const r of (await inPage(link.id, `scan(${JSON.stringify(link.platform)})`)).rows) {
        if (!live.has(link.id + ':' + r.key)) { live.add(link.id + ':' + r.key); rows.push(r); }
      }
    }
  } finally {
    if (views[link.id]) await scroll(true).catch(() => {});
    await sleep(300);
    walking.delete(link.id);
  }
}

// Lúc vừa mở tài khoản: cuộn danh sách một lượt để thấy đủ hội thoại trong 30 ngày.
async function gather(link) {
  const s = state[link.id], begin = Date.now(), found = new Map();
  let step = 0;
  s.walked = true;
  await walk(link.id, async () => {
    if (state[link.id] !== s) return true;
    if (s.quit) { s.walked = false; return true; } // nhường khi bạn cần dùng tài khoản này, lát nữa quét lại
    const { rows } = await inPage(link.id, `scan(${JSON.stringify(link.platform)})`);
    // Nhãn "1 ngày" đọc ở bước sau phải cũ hơn nhãn "1 ngày" ở bước trước.
    const late = Date.now() - begin + ++step * 500;
    const got = merge(link, rows.map((r) => (r.ts === null ? r : { ...r, ts: r.ts - late })), found).map((r) => ({ ...r, person: personOf(r) }));
    // Để riêng trong people: trộn vào seen thì mất thông báo tin mới.
    got.filter((r) => !seen.has(r.id)).forEach((r) => people.set(r.id, r));
    mergeKeep(s.known, got.filter((r) => !s.known.has(r.id)));
    push(true);
    const timed = got.filter((r) => r.ts && !r.idle); // vài bước đầu có thể toàn mục ghim cũ
    return step > 3 && timed.length > 0 && timed.every((r) => r.ts < Date.now() - RECENT);
  }).catch((e) => console.error('gather', link.platform, e.message));
  if (state[link.id] !== s || !s.walked) return;
  // Chỉ ghi số đếm, để biết nền tảng nào quét thiếu.
  const all = [...found.values()], file = path.join(app.getPath('userData'), 'debug', 'quet.json');
  let log = {};
  try { log = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  log[link.id] = { at: new Date().toISOString(), steps: step, seconds: Math.round((Date.now() - begin) / 1000), rows: all.length, noTime: all.filter((r) => !r.time).length, old: all.filter((r) => r.ts && r.ts < Date.now() - RECENT).length };
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(log, null, 1)); } catch (e) { console.error('log', e.message); }
}

// Trả về '' khi đã gửi, hoặc lý do không gửi. Chỉ nhấn gửi khi tên ở đầu khung chat đúng người và ô nhập chỉ có đúng câu này.
const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', mp4: 'video/mp4', mov: 'video/quicktime', mp3: 'audio/mpeg', pdf: 'application/pdf', txt: 'text/plain', zip: 'application/zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
const MAX_BYTES = 25e6; // giới hạn chung thấp nhất của các nền tảng
const press = (wc) => ['keyDown', 'keyUp'].forEach((type) => wc.sendInputEvent({ type, keyCode: 'Return' }));

// Gửi file ở hội thoại đang mở. Trả về '' khi file đã rời vùng soạn tin, hoặc lý do chưa gửi.
async function sendFiles(id, files) {
  const link = linkIdOf(id), wc = views[link].webContents, names = files.map((f) => f.name);
  let packed;
  try { packed = files.map((f) => ({ name: f.name, type: TYPES[path.extname(f.name).slice(1).toLowerCase()] || 'application/octet-stream', data: fs.readFileSync(f.path).toString('base64') })); }
  catch { return 'Không đọc được file đính kèm, có thể file đã bị xóa hoặc chuyển chỗ.'; }
  if (!await inPage(link, `pasteFiles(${JSON.stringify(packed)})`)) return 'Không tìm thấy ô nhập để đính kèm file.';
  const start = Date.now();
  let taken = false, pressed = 0;
  while (Date.now() - start < 180e3) { // file lớn cần thời gian tải lên
    await sleep(500);
    const [f, c] = await Promise.all([inPage(link, `filesState(${JSON.stringify(names)})`), lookAt(id)]).catch(() => []);
    if (!f) continue;
    taken ||= f.waiting || f.landed || !c.here; // có trang thay cả khung chat bằng màn xem trước file
    if (!taken && Date.now() - start > 12e3) return 'Nền tảng không nhận file đính kèm. Chưa gửi gì, bạn hãy gửi trực tiếp trong hội thoại.';
    if (taken && !f.waiting && c.here && c.text === '' && (pressed || f.landed)) return '';
    if ((f.waiting || !c.here) && Date.now() - (pressed || start) > (pressed ? 5e3 : 1500)) { press(wc); pressed = Date.now(); }
  }
  return 'Đã đưa file vào nhưng chưa thấy nền tảng gửi đi. Hãy mở hội thoại để kiểm tra.';
}

async function send(id, text, files = [], filesDone = () => {}) {
  const link = linkIdOf(id), key = id.slice(link.length + 1), view = views[link];
  if (!view) return 'Tài khoản này chưa mở.';
  const wc = view.webContents, look = () => lookAt(id);
  const until = async (ok) => {
    for (let i = 0; i < 20; i++) {
      await sleep(400);
      const c = await look().catch(() => null); // trang có thể đang tải
      if (c && ok(c)) return true;
    }
    return false;
  };
  const spot = await locateRow(id);
  if (spot) click(wc, spot);
  else if (linkOf(link).platform === 'facebook' && FB_CHAT.test(key)) await wc.loadURL('https://www.facebook.com' + key);
  else if (!await walk(link, async () => {
    const at = await locateRow(id);
    if (at) { click(wc, at); await sleep(300); }
    return !!at;
  })) return 'Không tìm thấy hội thoại trong danh sách của nền tảng.';
  if (!await until((c) => c.here && c.text !== null)) return 'Không xác nhận được đúng người nhận.';
  if ((await look()).text) return 'Ô nhập đang có tin soạn dở.';
  if (files.length) {
    const error = await sendFiles(id, files);
    if (error) return error;
    filesDone();
    if (!text) return '';
    if (!await until((c) => c.here && c.text === '')) return 'Đã gửi file nhưng chưa gửi được phần chữ.';
  }
  const flat = text.replace(/\s+/g, '');
  await inPage(link, 'focusComposer()');
  await wc.insertText(text);
  if (!await until((c) => c.here && c.text?.replace(/\s+/g, '') === flat)) return 'Không điền được tin vào ô nhập.';
  press(wc);
  if (!await until((c) => c.text === '')) return 'Đã điền tin nhưng nền tảng chưa gửi. Hãy mở hội thoại để kiểm tra.';
  return '';
}

async function pump() {
  if (sending) return;
  // Đợi khi bạn đang dùng chính tài khoản đó, để không đổi hội thoại ngay trước mắt.
  const inUse = (link) => !locked && win.isFocused() && ['chat', 'page'].includes(section) && active?.link === link && Date.now() - usedAt < 15e3;
  const i = jobs.findIndex((j) => !inUse(linkIdOf(j.id)) && !walking.has(linkIdOf(j.id)));
  if (i < 0) return;
  const [job] = jobs.splice(i, 1);
  sending = linkIdOf(job.id);
  let error;
  try {
    error = await send(job.id, job.text, job.files, job.filesDone);
    if (isGhost(job.id) && revealed !== job.id && (active?.link !== sending || !active.id || covered())) park(sending); // vừa gửi xong thì rời hội thoại Ghost
    else if (active?.link === sending && active.id && active.id !== job.id && !covered()) { // trả lại hội thoại bạn đang mở
      const back = await locateRow(active.id);
      if (back) click(views[sending].webContents, back);
      else active = { link: sending, id: '' };
    }
  } catch (e) { error = e.message; }
  sending = '';
  job.done(error);
  push();
}

const LATE = 10 * 60e3; // trễ hơn mức này thì hỏi lại, vì lời nhắn có thể không còn hợp lúc
function runSchedule() {
  for (const s of schedule) {
    if (s.status !== 'wait' || s.at > Date.now()) continue;
    const late = Date.now() - s.at > LATE;
    if (!views[linkIdOf(s.to)] && !late) continue; // còn chờ bạn mở tài khoản
    s.status = late ? 'missed' : 'sending';
    store('schedule', schedule);
    if (late) alertUser('Có tin hẹn giờ bị lỡ', s);
    else jobs.push({ id: s.to, text: s.text, files: s.filesSent ? [] : s.files, filesDone: () => { s.filesSent = true; store('schedule', schedule); }, done: (error) => {
      s.status = error ? 'failed' : 'sent';
      s.error = error;
      store('schedule', schedule);
      if (error) alertUser('Tin hẹn giờ chưa gửi được', s);
    } });
    push();
  }
}
function alertUser(title, s) {
  const n = new Notification({ title, body: locked ? 'Mở app để xem.' : `Gửi tới ${s.name}. ${s.error || 'Mở mục Tự động để gửi lại.'}` });
  notes.add(n);
  n.on('click', () => { win.show(); go('auto', active); notes.delete(n); });
  n.on('close', () => notes.delete(n));
  n.show();
}

function autoReply(row) {
  if (isGhost(row.id)) return; // tự trả lời phải mở hội thoại, tức là báo đã xem
  const out = autoLib.reply(auto, row, marks.rows[row.id]?.labels || [], autoSent);
  if (!out) return;
  const keep = (key, at) => {
    autoSent = Object.fromEntries(Object.entries({ ...autoSent, [key]: at }).filter(([, t]) => t && Date.now() - t < 720 * 3600e3));
    store('autosent', autoSent);
  };
  keep(out.key, Date.now()); // ghi trước khi gửi để không bao giờ gửi hai lần
  jobs.push({ id: row.id, text: out.text, done: (error) => {
    if (error) { console.error('auto', error); keep(out.key, 0); }
    else setMark(row.id, { unread: true }); // nền tảng coi là đã đọc, nhưng bạn thì chưa
  } });
}

// Tải ảnh đại diện bằng phiên đăng nhập của nền tảng, vì CDN thường chặn trang khác nhúng ảnh trực tiếp.
const pictures = new Map(); // url -> data URL ('' là đang tải hoặc không tải được)
function picture(url, ses) {
  if (!url.startsWith('https:')) return url; // ảnh data: dùng luôn
  if (!pictures.has(url)) {
    if (pictures.size > 1000) pictures.clear();
    pictures.set(url, '');
    ses.fetch(url, { credentials: 'include' }).then(async (res) => {
      const type = (res.headers.get('content-type') || '').split(';')[0].replace('image/jpg', 'image/jpeg'), buf = Buffer.from(await res.arrayBuffer());
      const ok = res.ok && /^image\/(jpeg|png|webp|gif|avif)$/.test(type);
      if (!ok) throw new Error(`${res.status} ${type}`); // Zalo ghi image/jpg, không đúng chuẩn
      const small = nativeImage.createFromBuffer(buf); // không đọc được webp/avif, khi đó giữ ảnh gốc nếu nhỏ
      if (!small.isEmpty()) {
        const img = small.resize({ width: 128 });
        pictures.set(url, type === 'image/png' ? img.toDataURL() : 'data:image/jpeg;base64,' + img.toJPEG(80).toString('base64')); // giữ nền trong suốt của PNG
      }
      else if (buf.length < 100e3) pictures.set(url, `data:${type};base64,${buf.toString('base64')}`);
    }).catch(() => setTimeout(() => pictures.delete(url), 60e3)); // chưa tải được: thử lại sau một phút
  }
  return pictures.get(url);
}
const withPictures = (r, ses) => ({ ...r, avatar: picture(r.avatar, ses), faces: (r.faces || []).map((f) => picture(f, ses)).filter(Boolean) });

// Ảnh chính của app theo tài khoản kết nối đầu tiên, trừ khi bạn đã tự chọn ảnh khác.
function syncAvatar() {
  const first = links.find((l) => l.platform !== 'threads'); // Threads không hiện ảnh của bạn trên trang tin nhắn
  const me = first && state[first.id]?.me;
  if (!me || account.avatarAuto === false) return;
  const data = picture(me, views[first.id].webContents.session);
  if (!data || data === account.avatar) return;
  account = accountLib.change(account, { avatar: data });
  store('account', account);
}

async function poll(link, view) {
  if (views[link.id] !== view) return; // nền tảng đã tắt
  if (walking.has(link.id)) return void setTimeout(poll, 1000, link, view);
  const s = state[link.id];
  try {
    // Danh sách bị cuộn xuống (mở một người ở xa) thì tin mới ở đầu không được vẽ ra: đưa về đầu trước khi đọc.
    if (link.platform !== 'gmail' && sending !== link.id && Date.now() - s.used > 5e3 && !(section === 'page' && active?.link === link.id)
      && await inPage(link.id, `scrollRows(${JSON.stringify(link.platform)}, true)`)) return void setTimeout(poll, 500, link, view);
    const res = await inPage(link.id, `scan(${JSON.stringify(link.platform)})`);
    if (views[link.id] !== view) return;
    if (s.walked && !s.quit && !sending && !walking.has(link.id) && Date.now() - (s.dug || 0) > 10e3 && Date.now() - s.used > 5e3 && !(section === 'page' && active?.link === link.id)) await dig(link, res.rows);
    if (views[link.id] !== view) return;
    if (walking.has(link.id)) return void setTimeout(poll, 1000, link, view); // vừa bắt đầu cuộn, kết quả này không phải đầu danh sách
    if (!res.rows.length && Date.now() < s.hold) return void setTimeout(poll, 700, link, view); // trang vừa được tải lại, giữ danh sách cũ
    if (res.rows.length) setLoading(link.id, '');
    else if (s.loading !== 'page') s.misses++; // vài lượt quét liền không thấy gì thì mới kết luận là chưa đăng nhập
    if (!s.user) {
      const user = await inPage(link.id, `whoami(${JSON.stringify(link.platform)})`);
      if (views[link.id] !== view) return;
      s.user = user;
      if (user && user !== link.user) { link.user = user; storeLinks(); }
    }
    if (!res.rows.length && s.user) {
      s.empty = (s.empty || 0) + 1;
      // Đăng nhập xong nền tảng có thể đưa về trang chủ (bảng tin Facebook): tự chuyển sang trang tin nhắn, chỉ một lần.
      const want = new URL(PLATFORMS[link.platform]);
      if (s.empty === 3 && !s.sent && link.platform === 'facebook' && !new URL(view.webContents.getURL()).pathname.startsWith(want.pathname)) {
        s.sent = true;
        s.empty = 0;
        view.webContents.loadURL(want.href).catch(() => {});
      }
      if (s.empty === 8) saveSkeleton(link.id).catch(() => {}); // để có dữ liệu sửa lỗi; chữ trong trang đã được che
    } else s.empty = 0;
    s.me ||= await inPage(link.id, `myPicture(${JSON.stringify(link.platform)})`);
    if (views[link.id] !== view) return;
    syncAvatar();
    const rows = merge(link, res.rows, seen).map((r) => ({ ...r, person: personOf(r) })).map((r) => withPictures(r, view.webContents.session));
    if (s.ready) rows.filter((r) => r.fresh && !(win.isFocused() && section === 'chat' && active?.id === r.id)).forEach((r) => { const m = marks.rows[r.id]; if (!m?.mute && !m?.hide) notify(r); autoReply(r); });
    const connected = !s.ready && rows.length > 0;
    s.ready ||= connected;
    s.rows = rows;
    mergeKeep(s.known, rows);
    remember(rows);
    if (covered() && active.link === link.id && !isShut(active.id)) setMark(active.id, { read: seen.get(active.id)?.preview });
    contactsLib.relink(rows, [...contacts.flatMap((c) => c.accounts), ...Object.entries(marks.rows).map(([id, m]) => ({ id, name: m.name })), ...schedule.filter((x) => x.status === 'wait').map((x) => ({ id: x.to, name: x.name }))], seen, moved);
    if (res.right && (Math.abs(res.right - s.right) > 2 || Math.abs(res.top - s.top) > 2)) { s.right = res.right; s.top = res.top; layout(); }
    if (connected && section === 'page' && active?.link === link.id) go('home', null, `Đã kết nối ${nameOf(link)}.`);
  } catch (e) {
    console.error(link.platform, e.message); // trang đang tải lại; lượt sau quét tiếp
  }
  push(true);
  if (s.ready && !s.walked && !sending && !walking.size && !harvest && active?.link !== link.id && link.platform !== 'gmail') gather(link);
  setTimeout(poll, 3000, link, view);
}

const notes = new Set(); // giữ tham chiếu, nếu không sự kiện click bị thu hồi
function notify(row) {
  const n = new Notification(locked ? { title: 'Hộp Thư Chung', body: 'Bạn có tin nhắn mới' } : { title: `[${LABELS[row.platform]}] ${row.name}`, body: isShut(row.id) ? 'Bạn có tin nhắn mới' : row.preview });
  notes.add(n);
  n.on('click', () => { win.show(); openChat(row.id); notes.delete(n); });
  n.on('close', () => notes.delete(n));
  n.show();
}

const LOGIN = /^https:\/\/(accounts\.google\.com|login\.(microsoftonline|live)\.com|appleid\.apple\.com)\//;
function openLink(link) {
  const { id, platform } = link;
  const ses = session.fromPartition('persist:' + id);
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(['clipboard-sanitized-write', 'fullscreen', 'persistent-storage'].includes(perm)));
  const view = views[id] = new WebContentsView({ webPreferences: { session: ses, backgroundThrottling: false } });
  state[id] = { rows: [], known: new Map(), used: 0, right: 0, top: 0, misses: 0, ready: false, user: '', me: '', loading: 'page' };
  const wc = view.webContents;
  // Bỏ tên app khỏi User-Agent: tên có dấu làm Meta trả lỗi 4xx.
  wc.setUserAgent(wc.getUserAgent().replace(/(Gecko\) ).*?(Chrome\/\S+).*?( Safari)/, '$1$2$3'));
  wc.on('input-event', touched);
  wc.on('did-navigate', () => { if (views[id] === view) state[id].user = state[id].me = ''; }); // có thể vừa đăng nhập tài khoản khác
  wc.on('did-start-navigation', (d) => { if (d.isMainFrame && !d.isSameDocument && views[id] === view) { state[id].misses = 0; setLoading(id, 'page'); } });
  const loaded = () => setTimeout(() => { if (views[id] === view && state[id].loading === 'page' && !wc.isLoadingMainFrame()) setLoading(id, state[id].ready ? 'list' : ''); }, 500);
  wc.on('dom-ready', loaded);
  wc.on('did-stop-loading', loaded);
  wc.setWindowOpenHandler(({ url }) => {
    if (LOGIN.test(url)) return { action: 'allow' }; // cửa sổ đăng nhập bằng Google, Microsoft, Apple phải ở cùng phiên thì mới xong
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('render-process-gone', () => { if (views[id] === view) wc.reload(); });
  wc.on('did-fail-load', (_e, code, desc, _url, isMain) => {
    if (!isMain || code === -3) return;
    console.error(platform, desc);
    setTimeout(() => { if (views[id] === view) wc.loadURL(homeOf(id)).catch(() => {}); }, 15000);
  });
  wc.loadURL(homeOf(id)).catch(() => {}); // did-fail-load lo việc thử lại
  win.contentView.addChildView(view, 0);
  setTimeout(poll, 3000, link, view);
}

function closeLink(id) {
  const view = views[id];
  delete views[id];
  delete state[id];
  if (active?.link === id) active = null;
  win.contentView.removeChildView(view);
  view.webContents.close();
}

const open = (ch, fn) => ipcMain.handle(ch, (_e, arg) => fn(arg)); // dùng được khi đang khóa
const on = (ch, fn) => open(ch, (arg) => { if (!locked) return fn(arg); });
open('refresh', () => push());
open('signup', (form) => {
  if (account) return;
  try { account = accountLib.change({}, form); } catch (e) { notice = e.message; return push(); }
  if (form.avatar) account.avatarAuto = false;
  store('account', account);
  passAt = Date.now();
  unlock();
});
open('unlock', ({ id, text }) => {
  if (!account || !locked) return;
  if (Date.now() < waitUntil) notice = 'Bạn đã nhập sai nhiều lần, hãy đợi 30 giây rồi thử lại.';
  else if (accountLib.check(need === 'pin' ? account.pin : account.pass, text) && (need === 'pin' || accountLib.isMe(account, id))) {
    if (need === 'password') {
      passAt = Date.now();
      account.login = String(id).trim();
      store('account', account);
    }
    return unlock();
  } else {
    notice = need === 'pin' ? 'Mã PIN chưa đúng.' : 'Thông tin đăng nhập hoặc mật khẩu chưa đúng.';
    if (++fails >= 5) {
      if (need === 'pin') { need = 'password'; notice = 'Sai mã PIN 5 lần, hãy nhập mật khẩu.'; }
      else waitUntil = Date.now() + 30e3;
      fails = 0;
    }
  }
  push();
});
// Quên mật khẩu: chứng minh bằng mã khôi phục hoặc Touch ID rồi đặt mật khẩu mới.
open('recover', async ({ code: given, touch, password, pin }) => {
  if (!account || !locked) return;
  try {
    if (Date.now() < waitUntil) throw new Error('Bạn đã nhập sai nhiều lần, hãy đợi 30 giây rồi thử lại.');
    if (!password) throw new Error('Hãy nhập mật khẩu mới.');
    accountLib.change(account, { password, pin }); // báo lỗi mật khẩu mới trước khi hỏi vân tay
    if (touch) {
      if (!touchID()) return;
      try { await systemPreferences.promptTouchID('đặt lại mật khẩu Hộp Thư Chung'); } catch { throw new Error('Chưa xác nhận được Touch ID.'); }
      if (!locked) return;
    } else if (!accountLib.checkCode(account, given)) {
      if (++fails >= 5) { fails = 0; waitUntil = Date.now() + 30e3; }
      throw new Error('Mã khôi phục chưa đúng.');
    }
    account = accountLib.change(account, { password, pin });
    delete account.recovery; // mã cũ hết hiệu lực, unlock sẽ đưa mã mới
    need = 'password';
    store('account', account);
    passAt = Date.now();
    unlock();
  } catch (e) { notice = e.message; push(); }
});
on('updateProfile', ({ name, username, email, phone, birthday, address, work }) => {
  try {
    account = accountLib.change(account, { name, username, email, phone, birthday, address, work });
    if (!accountLib.isMe(account, account.login)) delete account.login; // tên điền sẵn ở màn đăng nhập phải còn đúng
    store('account', account);
    notice = 'Đã lưu thông tin cá nhân.';
  } catch (e) { notice = e.message; }
  push();
});
on('pickMerge', (id) => { merging = { id, back: [section, active] }; go('merge'); });
on('endMerge', (picks = []) => {
  if (!merging) return;
  const { id, back: [next, target] } = merging;
  merging = null;
  const root = contacts.find((c) => c.id === id), strangers = picks.length ? folk() : [];
  for (const pick of root ? picks : []) { // người chưa lưu thì lưu trước rồi nhập vào gốc
    const p = strangers.find((x) => x.id === pick);
    if (p) contactsLib.save(contacts, { ...p, person: p.id });
    contactsLib.join(contacts, { id, other: p ? contacts.find((c) => c.accounts.some((a) => a.id === pick)).id : pick });
  }
  if (picks.length) store('contacts', contacts);
  go(next, target && views[target.link] ? target : null, root && picks.length ? `Đã gộp vào ${root.name}. Muốn tách ra, bấm Tách ở mục Tài khoản của liên hệ.` : '');
});
on('newCode', (current) => {
  if (!accountLib.check(account.pass, current)) { notice = 'Mật khẩu hiện tại chưa đúng.'; return push(); }
  code = accountLib.newCode();
  go('code', null);
});
on('codeSaved', () => {
  if (!code) return;
  account = accountLib.keepCode(account, code);
  store('account', account);
  code = '';
  go('home', null);
});
open('usePassword', () => { if (locked) { need = 'password'; notice = ''; push(); } });
open('touch', async () => {
  if (!locked || need !== 'pin' || !touchID()) return;
  try { await systemPreferences.promptTouchID('mở khóa Hộp Thư Chung'); } catch { return; }
  if (locked && need === 'pin') unlock();
});
on('lock', () => lock('pin'));
on('logout', () => {
  Object.keys(views).forEach(closeLink);
  seen.clear();
  people.clear();
  lock('password');
  resume = ['home', null];
});
on('updateAccount', ({ current, ...patch }) => {
  let ok = false;
  try {
    if (!accountLib.check(account.pass, current)) throw new Error('Mật khẩu hiện tại chưa đúng.');
    account = accountLib.change(account, patch);
    store('account', account);
    notice = 'Đã lưu.';
    ok = true;
  } catch (e) { notice = e.message; }
  push();
  return ok;
});
on('setAvatar', (avatar) => {
  try { account = { ...accountLib.change(account, { avatar }), avatarAuto: false }; store('account', account); notice = 'Đã đổi ảnh đại diện.'; } catch (e) { notice = e.message; }
  push();
});
on('syncAvatar', () => {
  account.avatarAuto = true;
  store('account', account);
  syncAvatar();
  notice = 'Đã dùng ảnh của tài khoản kết nối đầu tiên.';
  push();
});
on('addLink', (platform) => {
  if (!PLATFORMS[platform]) return;
  const same = links.filter((l) => l.platform === platform).length;
  const link = { id: `${platform}-${randomUUID().slice(0, 8)}`, platform, base: LABELS[platform] + (same ? ` ${same + 1}` : ''), user: '', label: '' };
  links.push(link);
  storeLinks();
  openLink(link);
  go('page', { link: link.id, id: '' });
});
on('renameLink', ({ id, label }) => {
  const link = linkOf(id);
  if (link) link.label = String(label).trim().slice(0, 40);
  storeLinks();
  push();
});
on('disconnect', async (id) => {
  const link = linkOf(id);
  if (!link) return;
  const { response } = await dialog.showMessageBox(win, { message: `Ngắt kết nối ${nameOf(link)}?`, detail: 'App sẽ đăng xuất tài khoản này. Tin nhắn trên nền tảng không bị ảnh hưởng.', buttons: ['Ngắt kết nối', 'Hủy'], cancelId: 1 });
  if (response || !linkOf(id)) return;
  if (views[id]) closeLink(id);
  links = links.filter((l) => l.id !== id);
  storeLinks();
  for (const key in marks.rows) if (linkIdOf(key) === id) delete marks.rows[key];
  store('marks', marks);
  schedule = schedule.filter((s) => linkIdOf(s.to) !== id);
  store('schedule', schedule);
  auto.links = auto.links.filter((l) => l !== id);
  store('auto', auto);
  push();
  await session.fromPartition('persist:' + id).clearStorageData();
});
on('section', (s) => {
  if (s === 'chat' && !Object.keys(views).length) return go('home', null, 'Hãy mở ít nhất một tài khoản.');
  if (['home', 'overview', 'chat', 'contacts', 'sync', 'templates', 'auto', 'account'].includes(s)) go(s, active?.id ? active : null);
});
on('start', (ids) => {
  for (const l of links) {
    if (ids.includes(l.id) && !views[l.id]) openLink(l);
    if (!ids.includes(l.id) && views[l.id]) closeLink(l.id);
  }
  layout();
  push();
});
on('page', (id) => views[id] && go('page', { link: id, id: '' }));
on('reload', () => active && views[active.link].webContents.loadURL(PLATFORMS[linkOf(active.link).platform]).catch(() => {}));
on('open', (id) => openChat(id));
on('showPage', () => { if (!active) return; const { id, link } = active; setLoading(link, ''); uncover(id); });
on('reveal', (id) => openChat(id, true));
on('togglePanel', () => { panel = !panel; layout(); push(); });
on('insert', async (text) => {
  if (covered()) { notice = isShut(active.id) ? 'Hãy mở khóa hội thoại trước.' : 'Hãy mở hội thoại để trả lời trước khi chèn câu mẫu.'; return push(); }
  if (waiting()) { notice = 'Đợi hội thoại mở xong rồi chèn nhé.'; return push(); }
  notice = '';
  const wc = active && views[active.link].webContents;
  if (wc) wc.focus();
  if (wc && await inPage(active.link, 'focusComposer()')) await wc.insertText(text);
  else notice = 'Không tìm thấy ô nhập tin nhắn. Hãy mở một hội thoại trước (với email thì bấm Trả lời).';
  push();
});
on('mark', ({ id, label, ...patch }) => {
  setMark(id, label ? toggled(id, label) : Object.fromEntries(Object.entries(patch).filter(([k]) => ['pin', 'star', 'unread', 'mute', 'hide', 'ghost'].includes(k))));
  if ('ghost' in patch) {
    if (patch.ghost) park(linkIdOf(id)); // có thể hội thoại đang mở sẵn trên nền tảng
    if (section === 'chat' && active?.id === id) return go('chat', patch.ghost ? active : null);
  }
  push();
});
let misses = 0, tryAgain = 0; // nhập sai mật khẩu hội thoại 5 lần thì đợi 30 giây
const passFits = (id, text) => {
  if (Date.now() < tryAgain) { notice = 'Bạn đã nhập sai nhiều lần, hãy đợi 30 giây rồi thử lại.'; return false; }
  // Quên mật khẩu của hội thoại thì dùng mật khẩu đăng nhập app.
  if (accountLib.check(marks.rows[id].lock, text) || accountLib.check(account.pass, text)) { misses = 0; return true; }
  if (++misses >= 5) { misses = 0; tryAgain = Date.now() + 30e3; }
  notice = 'Mật khẩu chưa đúng.';
  return false;
};
on('setChatPass', ({ id, pass }) => {
  if (marks.rows[id]?.lock) return; // muốn đổi thì gỡ mật khẩu cũ trước
  if (String(pass).length < 4) { notice = 'Mật khẩu cần ít nhất 4 ký tự.'; return push(); }
  setMark(id, { lock: accountLib.secret(pass) });
  if (active?.id === id) unlocked = id; // đang xem thì khóa khi rời đi
  notice = 'Đã đặt mật khẩu. Hội thoại sẽ khóa khi bạn rời đi.';
  push();
});
on('openChatPass', ({ id, pass }) => {
  if (!isShut(id)) return;
  if (!passFits(id, pass)) return push();
  unlocked = id;
  return openChat(id);
});
on('removeChatPass', ({ id, pass }) => {
  if (!marks.rows[id]?.lock || !passFits(id, pass)) return push();
  setMark(id, { lock: null });
  if (unlocked === id) unlocked = '';
  notice = 'Đã gỡ mật khẩu của hội thoại này.';
  push();
});
on('shutChat', () => { if (active?.id && unlocked === active.id) go('chat', null, 'Đã khóa hội thoại.'); });
on('addLabel', (text) => {
  const name = String(text).trim().slice(0, 30);
  if (name && !marks.labels.includes(name)) { marks.labels.push(name); store('marks', marks); }
  push();
});
on('removeLabel', async (name) => {
  const { response } = await dialog.showMessageBox(win, { message: `Xóa nhãn ${name}?`, detail: 'Nhãn này sẽ được gỡ khỏi mọi hội thoại.', buttons: ['Xóa nhãn', 'Hủy'], cancelId: 1 });
  if (response) return;
  marks.labels = marks.labels.filter((l) => l !== name);
  for (const id in marks.rows) if (marks.rows[id].labels.includes(name)) setMark(id, toggled(id, name));
  if (auto.label === name) { auto.on = false; auto.label = ''; store('auto', auto); } // tắt hẳn, không tự mở rộng ra mọi người
  store('marks', marks);
  push();
});
async function searchIn({ link, q }) {
  if (!views[link]) return;
  if (linkOf(link).platform === 'gmail') {
    await inPage(link, `openMail(${JSON.stringify('#search/' + encodeURIComponent(q))})`);
    return go('page', { link, id: '' });
  }
  go('page', { link, id: '' });
  await sleep(300);
  const wc = views[link].webContents;
  wc.focus();
  if (await inPage(link, 'focusSearch()')) await wc.insertText(q);
  else { notice = 'Trang này không có ô tìm kiếm.'; push(); }
}
on('searchIn', searchIn);
on('harvest', async (only) => {
  if (harvest) { harvest.stop = true; return; }
  harvest = { link: '', found: 0, stop: false };
  const done = () => harvest.stop || locked || section !== 'sync';
  let failed = '';
  for (const l of links) {
    if (l.platform === 'gmail' || (only && only !== l.id) || !views[l.id]) continue;
    while (sending === l.id && !done()) await sleep(200);
    if (done()) break;
    harvest.link = l.id;
    push();
    await walk(l.id, async () => {
      const { rows } = await inPage(l.id, `scan(${JSON.stringify(l.platform)})`);
      for (const r of rows) {
        const id = l.id + ':' + r.key;
        if (!people.has(id) && !seen.has(id)) harvest.found++;
        people.set(id, { ...r, id, link: l.id, platform: l.platform, ts: r.ts || 0 });
      }
      push(true);
      return done();
    }).catch((e) => { console.error(l.platform, e.message); failed = nameOf(l); });
  }
  if (!locked && section === 'sync') notice = failed ? `Chưa cuộn được danh sách của ${failed}, bạn thử lại nhé.` : `Quét xong, thấy thêm ${harvest.found} hội thoại cũ.`;
  harvest = null;
  push();
});
const GAP = 30e3, MOST = 20; // gửi cho nhiều người thì giãn ra, để nền tảng không coi là gửi hàng loạt
// at = 0 là gửi ngay. Có id là sửa tin đang có, không có id là tin mới cho từng người trong `to`.
on('pickFiles', async () => {
  const { filePaths } = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'] });
  return filePaths.map((p) => ({ path: p, name: path.basename(p), size: fs.statSync(p).size }));
});
on('addSchedule', ({ id, to, text, at, files = [] }) => {
  const body = String(text).trim(), start = Number(at) || Date.now(), old = schedule.find((s) => s.id === id);
  const ids = id ? [old?.to] : [...new Set([to].flat())];
  const refuse = (why) => { notice = why; push(); return false; };
  if (id && (!old || ['sending', 'sent'].includes(old.status))) return refuse('Tin này đã gửi hoặc đang gửi nên không sửa được nữa.');
  if (!body && !files.length) return refuse('Hãy nhập nội dung hoặc đính kèm file.');
  if (files.reduce((n, f) => n + f.size, 0) > MAX_BYTES) return refuse('File đính kèm tối đa 25 MB mỗi tin.');
  const sameFiles = old && JSON.stringify(old.files || []) === JSON.stringify(files);
  if (!ids.length || ids.some((x) => !nameFor(x) || !linkOf(linkIdOf(x)) || MAIL.includes(linkOf(linkIdOf(x)).platform))) return refuse('Hãy chọn người nhận.');
  if (ids.length > MOST) return refuse(`Mỗi lần gửi tối đa ${MOST} người.`);
  if (at && !(start > Date.now())) return refuse('Hãy chọn giờ trong tương lai.');
  if (!at && ids.some((x) => !views[linkIdOf(x)])) return refuse('Hãy mở tài khoản này ở mục Kết nối trước.');
  if (old) Object.assign(old, { text: body, files, filesSent: !!old.filesSent && sameFiles, at: start, status: 'wait', error: '' });
  else ids.forEach((x, i) => schedule.push({ id: randomUUID(), to: x, name: nameFor(x), text: body, files, at: start + i * GAP, status: 'wait', error: '' }));
  store('schedule', schedule);
  notice = at ? 'Đã hẹn giờ gửi.' : 'Đang gửi. Kết quả hiện ở danh sách tin nhắn.';
  push();
  return true;
});
on('removeSchedule', (id) => {
  schedule = schedule.filter((s) => s.id !== id || s.status === 'sending');
  store('schedule', schedule);
  push();
});
on('saveAuto', (form) => {
  try { auto = autoLib.clean(form); store('auto', auto); notice = auto.on ? 'Đã bật trả lời tự động.' : 'Đã lưu. Trả lời tự động đang tắt.'; } catch (e) { notice = e.message; }
  push();
});
on('saveTemplates', (list) => { templates = templatesLib.clean(list); store('templates', templates); push(); });
for (const [ch, fn] of Object.entries({
  saveContact: (id) => { const row = seen.get(id); if (row) contactsLib.save(contacts, { ...row, person: personOf(row) }); },
  addPeople: (ids) => {
    const want = new Set(ids), found = folk().filter((p) => want.has(p.id));
    found.forEach((p) => contactsLib.save(contacts, { ...p, person: p.id }));
    notice = `Đã thêm ${found.length} liên hệ vào danh bạ.`;
  },
  newContact: () => { contacts.push(contactsLib.create('Liên hệ mới')); return contacts.at(-1).id; },
  updateContact: (c) => contactsLib.update(contacts, c),
  splitContact: (a) => contactsLib.split(contacts, a),
  removeContact: (ids) => [ids].flat().forEach((id) => contactsLib.remove(contacts, id)),
})) on(ch, (arg) => { const out = fn(arg); store('contacts', contacts); push(); return out; });

async function saveSkeleton(link) {
  const file = path.join(app.getPath('userData'), 'debug', linkOf(link).platform + '.txt');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, await inPage(link, 'location.pathname.replace(/\\d/g, "0") + " " + innerWidth + "\\n" + skeleton()'));
  return file;
}

if (process.platform === 'win32') app.setAppUserModelId('local.hopthuchung'); // Windows cần mã này để hiện thông báo
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { win?.show(); });
  app.on('window-all-closed', () => app.quit());
  nativeTheme.themeSource = 'light'; // các trang nền tảng cũng theo, dù máy đang để chế độ tối
  app.whenReady().then(() => {
    account = load('account', null);
    contacts = load('contacts', []).filter((c) => !c.hidden); // bản trước 1.6 chỉ ẩn người đã xóa
    templates = templatesLib.clean(load('templates', templatesLib.DEFAULTS));
    const settings = load('settings', {});
    links = settings.links || [];
    for (const l of links) if (/^Đăng nhập/.test(l.user)) l.user = ''; // bản 1.1 đọc nhầm tiêu đề trang đăng nhập
    marks = load('marks', { labels: ['Công việc', 'Gia đình', 'Bạn bè', 'Trả lời sau'], rows: {} });
    schedule = load('schedule', []);
    for (const s of schedule) if (s.status === 'sending') Object.assign(s, { status: 'failed', error: 'App tắt giữa lúc gửi. Hãy kiểm tra hội thoại trước khi gửi lại.' });
    if (links.length && settings.tidied !== 2) {
      contacts = contactsLib.repair(contacts);
      marks.rows = Object.fromEntries(Object.entries(marks.rows).map(([id, m]) => [contactsLib.tidy(id), { ...m, name: contactsLib.tidy(m.name) }]));
      for (const s of schedule) Object.assign(s, { to: contactsLib.tidy(s.to), name: contactsLib.tidy(s.name) });
      store('contacts', contacts); store('marks', marks); store('schedule', schedule);
      storeLinks();
    }
    auto = { ...autoLib.DEFAULTS, ...load('auto', {}) };
    autoSent = load('autosent', {});
    app.setAboutPanelOptions({ applicationName: 'Hộp Thư Chung', copyright: 'Kenneth Tien Ngo · tiennt.working@gmail.com' });
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { role: 'appMenu' }, { role: 'editMenu' },
      { label: 'Công cụ', submenu: [
        { label: 'Tải lại nền tảng đang mở', accelerator: 'CmdOrCtrl+R', click: () => active && views[active.link].webContents.reload() },
        { label: 'Lưu cấu trúc trang để sửa lỗi (đã che chữ)', click: async () => { if (active) shell.showItemInFolder(await saveSkeleton(active.link)); else dialog.showMessageBox(win, { message: 'Hãy mở trang của một nền tảng trước.' }); } },
      ] },
      { role: 'windowMenu' },
    ]));
    win = new BaseWindow({ width: 1440, height: 900, minWidth: 1240, minHeight: 680, title: 'Hộp Thư Chung', backgroundColor: '#005f69' });
    const ui = (file) => {
      const v = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false } });
      v.webContents.on('input-event', touched);
      v.webContents.loadFile(file);
      return v;
    };
    main = ui('app.html');
    side = ui('side.html');
    bar = ui('bar.html');
    win.on('resize', layout);
    go('auth', null);
    setInterval(() => { autoLock(); runSchedule(); pump(); }, 1000);
  });
}
