// npm test: thử bộ đọc trên trang giả lập bằng chính Chromium của Electron.
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { parseTime } = require('./scan');
const merge = require('./merge');
const contacts = require('./contacts');
const account = require('./account');
const auto = require('./auto');
const SCAN = fs.readFileSync(path.join(__dirname, 'scan.js'), 'utf8');
const PX = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';

const row = (tag, attrs, name, pre, time, bold) => `<${tag} ${attrs} onclick="document.title='${name}'" style="display:flex;width:320px;height:72px">
  <img src="${PX}" style="width:56px;height:56px;margin-right:16px"><div><div><span>${name}</span></div>
  <div><span style="font-weight:${bold ? 700 : 400}">${pre}</span> <span>·</span> <span>${time}</span></div></div></${tag}>`;
const zalo = (name, pre, time, badge) => `<div class="conv-item" onclick="document.title='${name}'" style="display:flex;width:320px;height:72px">
  <div style="width:56px;margin-right:16px">LN</div><div style="width:240px"><div style="display:flex;justify-content:space-between"><b>${name}</b><span>${time}</span></div>
  <div style="display:flex;justify-content:space-between"><span>${pre}</span>${badge ? `<i style="background:red;color:#fff">${badge}</i>` : ''}</div></div></div>`;
const wrap = (list) => `<body style="margin:0;display:flex;height:100vh"><div>${list}</div>
  <main style="flex:1;display:flex;flex-direction:column;justify-content:end"><div contenteditable="true" id="c" style="height:40px"></div></main>`;

async function run() {
  const now = +new Date(2026, 11, 26, 12, 0);
  const H = 3600e3;
  assert.equal(parseTime('2 giờ', now), now - 2 * H);
  assert.equal(parseTime('· 3d', now), now - 72 * H);
  assert.equal(parseTime('10:30', now), +new Date(2026, 11, 26, 10, 30));
  assert.equal(parseTime('23:30', now), +new Date(2026, 11, 25, 23, 30));
  assert.equal(parseTime('24/12', now), +new Date(2026, 11, 24));
  assert.equal(parseTime('T6', now), now - 24 * H); // 26/12/2026 là thứ Bảy
  assert.equal(parseTime('24 thg 12', now), +new Date(2026, 11, 24));
  assert.equal(parseTime('Dec 30', now), +new Date(2025, 11, 30));
  for (const s of ['ok', 'mai 5 giờ nhé', '99:99', '40/40']) assert.equal(parseTime(s, now), null);

  const seen = new Map(), base = { key: 'a', name: 'A', preview: 'hi', unread: false, ts: now - H };
  merge({ id: 'zalo', platform: 'zalo' }, [base], seen, now);
  assert.equal(merge({ id: 'zalo', platform: 'zalo' }, [{ ...base, ts: now - H + 5 }], seen, now)[0].ts, now - H);
  const [m] = merge({ id: 'zalo', platform: 'zalo' }, [{ ...base, unread: true, ts: now }], seen, now);
  assert.ok(m.fresh && m.ts === now);
  assert.ok(!merge({ id: 'zalo', platform: 'zalo' }, [{ ...base, unread: true, ts: now }], seen, now)[0].fresh);
  // Dòng trôi khỏi khung vẫn được nhớ; cùng người đổi mã thì không hiện hai lần; hai người trùng tên khác tin thì giữ cả hai.
  const K = (id, name, preview) => ({ id, name, preview }), stock = new Map();
  merge.keep(stock, [K('z:Lan|', 'Lan', 'a'), K('z:An|1', 'An', 'b'), K('z:Hà|1', 'Hà', 'c'), K('f:/t/1', 'Hoa', 'd')]);
  merge.keep(stock, [K('z:Lan|9', 'Lan', 'mới'), K('z:An|2', 'An', 'khác'), K('z:Hà|2', 'Hà', 'c'), K('f:/t/2', 'Hoa', 'd')]);
  assert.deepEqual([...stock.keys()], ['z:An|1', 'f:/t/1', 'z:Lan|9', 'z:An|2', 'z:Hà|2', 'f:/t/2']);

  const acc = account.change({}, { name: ' Lan ', password: 'Bimat#12', pin: '2468' });
  assert.ok(acc.name === 'Lan' && account.check(acc.pass, 'Bimat#12') && !account.check(acc.pass, 'Bimat#13') && account.check(acc.pin, '2468') && !account.check(acc.pin, ''));
  assert.ok(!/Bimat#12|2468"/.test(JSON.stringify(acc)));
  for (const bad of [{ name: 'A', password: '123', pin: '2468' }, { name: 'A', password: 'Bimat#12', pin: '12' }, { name: '', password: 'Bimat#12', pin: '2468' }]) assert.throws(() => account.change({}, bad));
  for (const password of ['bimat#12', 'BIMAT#12', 'Bimat##a', 'Bimat123', 'Bm#1']) assert.throws(() => account.change(acc, { password }), password);
  assert.throws(() => account.change(acc, { avatar: 'https://x.vn/a.jpg' }));
  assert.throws(() => account.change(acc, { pinAfter: -1 }));
  const me = account.change(acc, { username: 'Lan.88', email: ' Lan@X.vn ', phone: '+84 901 234 567' });
  for (const id of ['lan.88', 'LAN@x.vn', '0901234567', '+84901234567', '0901 234 567', 'lan']) assert.ok(account.isMe(me, id), id);
  for (const id of ['', ' ', 'lan.8', '0901234568', undefined]) assert.ok(!account.isMe(me, id), String(id));
  assert.ok(!account.isMe(acc, '') && account.isMe(acc, 'Lan'));
  for (const bad of [{ username: 'a b' }, { email: 'x' }, { phone: 'abc' }, { phone: '12' }]) assert.throws(() => account.change(acc, bad));
  assert.equal(account.change(me, { email: '' }).email, '');
  assert.equal(account.change(me, { avatar: '' }).phone, '0901234567');
  const code = account.newCode(), safe = account.keepCode(acc, code);
  assert.ok(/^(\w{4}-){3}\w{4}$/.test(code) && account.checkCode(safe, code.toLowerCase().replaceAll('-', ' ')) && !account.checkCode(safe, '') && !account.checkCode(acc, '') && !account.checkCode(safe, account.newCode()));
  const tpl = require('./templates');
  assert.deepEqual(tpl.clean(['Cảm ơn bạn nhiều!', 'Báo giá gửi bạn nè\ndòng 2', { title: ' Hẹn ', text: ' Mai nhé ' }, { title: 'rỗng', text: ' ' }]), [{ title: 'Cảm ơn', text: 'Cảm ơn bạn nhiều!' }, { title: 'Báo giá gửi bạn nè', text: 'Báo giá gửi bạn nè\ndòng 2' }, { title: 'Hẹn', text: 'Mai nhé' }]);
  const kept = account.change(acc, { password: '', pin: '', pinAfter: 0, passAfter: 2 });
  assert.ok(kept.pass === acc.pass && kept.pinAfter === 0 && kept.passAfter === 2);
  assert.equal(account.due(acc, now, now, now + 4 * 60e3), null);
  assert.equal(account.due(acc, now, now, now + 5 * 60e3), 'pin');
  assert.equal(account.due(acc, now, now + 8 * H, now + 8 * H), 'password');
  assert.equal(account.due(kept, now, now, now + H), null);

  const conf = auto.clean({ ...auto.DEFAULTS, on: true, links: ['z'], text: 'Lát mình trả lời', rules: [{ words: 'giá, báo giá', text: '100k' }], when: 'hours', from: '18:00', to: '08:00' });
  const night = +new Date(2026, 11, 26, 23, 0), msg = (preview, more) => ({ id: 'z:1', name: 'Lan', link: 'z', platform: 'zalo', preview, ...more });
  const say = (row, sent = {}, c = conf, at = night, labels = []) => auto.reply(c, row, labels, sent, at)?.text;
  assert.equal(say(msg('Cho mình hỏi GIÁ với')), '100k');
  assert.equal(say(msg('giáo viên ơi')), 'Lát mình trả lời'); // không khớp một phần của từ
  assert.equal(say(msg('hi'), {}, conf, +new Date(2026, 11, 26, 12, 0)), undefined);
  assert.equal(say(msg('Tuấn: hi cả nhóm')), undefined);
  assert.equal(say(msg('hi', { link: 'khac' })), undefined);
  assert.equal(say(msg('hi'), { 'z:Lan|Lát mình trả lời': night - 11 * H }), undefined);
  assert.equal(say(msg('hi'), { 'z:Lan|Lát mình trả lời': night - 13 * H }), 'Lát mình trả lời');
  assert.equal(say(msg('hi'), Object.fromEntries([...Array(20).keys()].map((i) => ['x' + i, night]))), undefined);
  assert.equal(say(msg('hi'), {}, { ...conf, label: 'Khách' }), undefined);
  assert.equal(say(msg('hi'), {}, { ...conf, label: 'Khách' }, night, ['Khách']), 'Lát mình trả lời');
  for (const bad of [{ links: [] }, { text: '', rules: [] }, { every: 0 }, { from: '25:00' }, { rules: [{ words: 'a', text: '' }] }]) assert.throws(() => auto.clean({ ...conf, ...bad }));

  const book = [], P = (platform, person, name) => ({ platform, person, name });
  for (const r of [P('zalo', 'zalo:Lan|1', 'Lan'), P('facebook', 'facebook:/t/2', 'Lan'), { ...P('gmail', 'gmail:q@c.vn', 'Q'), email: 'q@c.vn' }, P('zalo', 'zalo:Lan|1', 'Lan')]) contacts.save(book, r);
  assert.ok(book.length === 3 && book.pop().email === 'q@c.vn');
  const known = [{ id: 'zalo:Lan|1', name: 'Lan' }], L = (n, preview = '', link = 'zalo') => ({ ...P('zalo', `${link}:Lan|${n}`, 'Lan'), preview });
  const link = (rows, seen = {}) => { const out = []; contacts.relink(rows, known, new Map(Object.entries(seen)), (...a) => out.push(a)); return out; };
  assert.deepEqual(link([L(2)]), [['zalo:Lan|1', 'zalo:Lan|2', false]]); // đổi ảnh đại diện trước khi mở app
  assert.deepEqual(link([L(2, 'hi')], { 'zalo:Lan|1': { preview: 'hi' } }), [['zalo:Lan|1', 'zalo:Lan|2', true]]);
  assert.deepEqual(link([L(2, 'hi')], { 'zalo:Lan|1': { preview: 'khác' } }), []); // người khác trùng tên
  assert.deepEqual(link([L(1), L(2)]), []);
  assert.deepEqual(link([L(2, '', 'zalo-2')]), []);
  contacts.update(book, { id: book[0].id, phone: '1' });
  contacts.update(book, { id: book[1].id, phone: '2', banks: [{ bank: 'VCB', number: ' 0071 ' }, { bank: 'ACB', number: '' }] });
  contacts.update(book, { id: book[1].id, name: 'Lan kế toán', email: 'lan@c.vn' });
  contacts.join(book, { id: book[0].id, other: book[1].id }); // người thứ nhất là gốc
  assert.ok(book.length === 1 && book[0].accounts.length === 2 && book[0].name === 'Lan' && book[0].phone === '1' && book[0].email === 'lan@c.vn' && book[0].note === '2\nLan kế toán');
  assert.deepEqual(book[0].banks, [{ bank: 'VCB', number: '0071' }]);
  contacts.split(book, { id: book[0].id, account: 'facebook:/t/2' });
  assert.equal(book.length, 2);
  contacts.remove(book, book[0].id);
  assert.equal(book.length, 1);

  const w = new BrowserWindow({ width: 1100, height: 700, show: false });
  const load = (html) => w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  const run = (call) => w.webContents.executeJavaScriptInIsolatedWorld(999, [{ code: `(() => { ${SCAN}\n return ${call}; })()` }]);

  await load(wrap(zalo('Lan Nguyễn', 'Chào bạn', '5 phút', '3') + zalo('Minh', '10:30', 'Hôm qua')));
  let r = await run('scan("zalo")');
  assert.deepEqual(r.rows.map((x) => [x.name, x.preview, x.time, x.unread]), [['Lan Nguyễn', 'Chào bạn', '5 phút', true], ['Minh', '10:30', 'Hôm qua', false]]);
  assert.equal(r.right, 320);

  const face = (inner) => `<div class="conv-item" style="display:flex;width:320px;height:72px">${inner}<div><div>Lan</div><div>hi</div></div></div>`;
  await load(wrap(face('<svg width="48" height="48"><image width="48" height="48" href="https://a.invalid/1.jpg"/></svg>') + face('<div style="width:48px;height:48px;background-image:url(https://a.invalid/2.jpg)"></div>')));
  assert.deepEqual((await run('scan("zalo")')).rows.map((x) => x.avatar), ['https://a.invalid/1.jpg', 'https://a.invalid/2.jpg']);

  await load(wrap(row('a', 'href="https://www.facebook.com/messages/t/11/"', 'Hoa', 'Alo', '2 giờ', true) + row('a', 'href="https://www.facebook.com/messages/e2ee/t/22/"', 'Hoa', 'Ừ', '1 ngày')));
  r = await run('scan("facebook")');
  assert.deepEqual(r.rows.map((x) => [x.key, x.name, x.preview, x.unread]), [['/messages/t/11/', 'Hoa', 'Alo', true], ['/messages/e2ee/t/22/', 'Hoa', 'Ừ', false]]);

  // Instagram/Threads: không có selector, phải tự đoán; hai người trùng tên và trùng tin thì không được mở bừa.
  await load(wrap(row('div', 'role="button"', 'Tuấn', 'hey', '5m', true) + row('div', 'role="button"', 'An', 'ok', '2h') + row('div', 'role="button"', 'An', 'ok', '3h')));
  r = await run('scan("instagram")');
  assert.deepEqual(r.rows.map((x) => [x.name, x.preview, x.time]), [['Tuấn', 'hey', '5m'], ['An', 'ok', '2h'], ['An', 'ok', '3h']]);
  assert.equal(await run(`locate("instagram", ${JSON.stringify(r.rows[1].key)}, "ok")`), null);
  const at = await run(`locate("instagram", ${JSON.stringify(r.rows[0].key)}, "hey")`);
  w.webContents.sendInputEvent({ type: 'mouseDown', ...at, button: 'left', clickCount: 1 });
  w.webContents.sendInputEvent({ type: 'mouseUp', ...at, button: 'left', clickCount: 1 });
  await new Promise((ok) => setTimeout(ok, 300));
  assert.equal(await w.webContents.executeJavaScript('document.title'), 'Tuấn');

  // Instagram: dòng "Hoạt động 15 phút trước" không phải tin mới, giữ đúng vị trí của nó dù trạng thái đổi liên tục.
  const memory = new Map(), order = async (status) => {
    await load(wrap(row('div', 'role="button"', 'Tuấn', 'hey', '5m') + row('div', 'role="button"', 'Thảo', status, '') + row('div', 'role="button"', 'An', 'ok', '2h') + row('div', 'role="button"', 'Bình', 'ừ', '3h')));
    return merge({ id: 'i', platform: 'instagram' }, (await run('scan("instagram")')).rows, memory).sort((a, b) => b.ts - a.ts).map((x) => [x.name, x.preview, x.idle]);
  };
  for (const status of ['Hoạt động 15 phút trước', 'Hoạt động 16 phút trước', 'Active 2h ago', 'Đang hoạt động']) assert.deepEqual(await order(status), [['Tuấn', 'hey', ''], ['Thảo', '', status], ['An', 'ok', ''], ['Bình', 'ừ', '']]);
  assert.equal((await order('đang hoạt động tốt nha'))[0][0], 'Thảo'); // tin thật vừa đến thì vẫn lên đầu

  await load(`<table style="display:none"><tr class="zA zE"><td class="yW"><span>Phòng Đào tạo</span></td><td><span class="bog"><span data-legacy-thread-id="19ab">Lịch thi</span></span><span class="y2"> - Kính gửi</span></td><td class="xW"><span>10:30</span></td></tr></table>`);
  r = await run('scan("gmail")');
  assert.deepEqual(r.rows.map((x) => [x.key, x.name, x.preview, x.time, x.unread]), [['19ab', 'Phòng Đào tạo', 'Lịch thi – Kính gửi', '10:30', true]]);

  // Tên tài khoản đang đăng nhập; liên kết của người đang chat (bên phải) không được nhận nhầm.
  const nav = (href, inner) => `<a href="/${href}/" style="position:fixed;left:8px;top:9px">${inner}</a><a href="/nguoi.khac/" style="position:fixed;left:600px;top:9px">${inner}</a>`;
  for (const [p, html, want] of [
    ['gmail', '<title>Về a@b.vn - Hộp thư đến (3) - lan@gmail.com - Gmail</title>', 'lan@gmail.com'],
    ['zalo', '<title>(2) Zalo - Lan Nguyễn</title><div class="nav__tabs__zalo"></div>', 'Lan Nguyễn'], ['zalo', '<title>Zalo - Đăng nhập Zalo</title><div class="nav__tabs__zalo"></div>', ''], ['zalo', '<title>Zalo - Lan</title>', ''],
    ['facebook', '<script type="application/json">["CurrentUserInitialData",[],{"USER_ID":"1","NAME":"Lan Nguy\\u1ec5n"},1]</script>', 'Lan Nguyễn'],
    ['facebook', '<script type="application/json">["CurrentUserInitialData",[],{"USER_ID":"0","NAME":""},1]</script>', ''],
    ['instagram', nav('lan.ng', `<img src="${PX}" width="24" height="24">`), '@lan.ng'], ['threads', nav('@lan.ng', '<svg width="24" height="24"></svg>'), '@lan.ng'],
    ['wechat', '<div class="header"><span class="display_name">Lan</span></div>', 'Lan'],
    ['tiktok', '<a data-e2e="nav-profile" href="/@lan.ng?lang=vi">Hồ sơ</a>', '@lan.ng'],
  ]) {
    await load(html);
    assert.equal(await run(`whoami("${p}")`), want, p);
  }

  await load(wrap(''));
  assert.ok(await run('focusComposer()'));
  await w.webContents.insertText('Chào bạn, "mẫu" 😀');
  assert.equal(await w.webContents.executeJavaScript('c.textContent'), 'Chào bạn, "mẫu" 😀');
  assert.equal(parseTime('Thứ Hai', now), now - 5 * 24 * H);
  assert.equal(parseTime('24.12.2025', now), +new Date(2025, 11, 24));
  const line = (name, time, pre, badge) => `<div style="flex:1"><div style="display:flex;justify-content:space-between"><span>${name}</span><span>${time}</span></div><div style="display:flex;justify-content:space-between"><span>${pre}</span>${badge ? `<span style="background:green">${badge}</span>` : ''}</div></div>`;
  const pic = `<img src="${PX}" style="width:48px;height:48px;margin:0 12px">`, flex = 'style="display:flex;width:320px;height:72px"';
  await load(wrap(`<div id="pane-side"><div role="row"><div role="listitem" ${flex}>${pic}${line('Hoa', 'Thứ Hai', 'Alo', 2)}</div></div></div>`));
  assert.deepEqual((await run('scan("whatsapp")')).rows.map((x) => [x.name, x.preview, x.time, x.unread]), [['Hoa', 'Alo', 'Thứ Hai', true]]);
  await load(wrap(`<div class="chat-list">${['-100123', '456'].map((id) => `<div class="ListItem"><a href="#${id}" ${flex}>${pic}${line('Hoa', '10:45', 'Alo')}</a></div>`).join('')}</div>`));
  assert.deepEqual((await run('scan("telegram")')).rows.map((x) => x.key.split('#')[1]), ['-100123', '456']); // trùng tên vẫn phân biệt được
  await load(wrap(`<div class="chat_item" style="position:relative;width:280px;height:64px"><div style="float:right"><p style="margin:0">10:45</p></div><div style="float:left;width:80px"><img src="${PX}" width="40" height="40"><i class="icon web_wechat_reddot_middle" style="position:absolute;left:35px;top:0">2</i></div><h3 style="margin:0;font:inherit">Hoa</h3><p style="margin:0">Alo</p></div>`));
  assert.deepEqual((await run('scan("wechat")')).rows.map((x) => [x.name, x.preview, x.time, x.unread]), [['Hoa', 'Alo', '10:45', true]]);

  // Zalo thật tách "6" và " giờ" thành hai mẩu chữ.
  await load(wrap(zalo('Dad', 'Chiều nay', '6<!-- --> giờ') + zalo('Mẹ', 'Sao', '6<!-- --> giờ') + zalo('An', 'hi', '7<!-- --> phút')));
  r = await run('scan("zalo")');
  assert.deepEqual(r.rows.map((x) => [x.name, x.time]), [['Dad', '6 giờ'], ['Mẹ', '6 giờ'], ['An', '7 phút']]);
  assert.deepEqual(merge({ id: 'z', platform: 'zalo' }, r.rows, new Map()).sort((a, b) => b.ts - a.ts).map((x) => x.name), ['An', 'Dad', 'Mẹ']);
  // Hoặc đặt trong hai thẻ riêng.
  await load(wrap(zalo('Dad', 'Chiều nay', '<span>6</span><span> giờ</span>') + zalo('Lớp 12', 'Sao', '<span>12</span> <span>phút</span>')));
  assert.deepEqual((await run('scan("zalo")')).rows.map((x) => [x.name, x.time, x.ts !== null]), [['Dad', '6 giờ', true], ['Lớp 12', '12 phút', true]]);
  const bad = (name, more) => ({ id: name, name, phone: '', email: '', note: '', accounts: [{ id: `z:${name}|/a.jpg`, platform: 'zalo', name }], ...more });
  assert.deepEqual(contacts.repair([bad('Dad 6 giờ'), bad('Mẹ 13 giờ', { phone: '1' }), bad('Tour 5')]).map((c) => [c.name, c.accounts[0].id]), [['Mẹ', 'z:Mẹ|/a.jpg'], ['Tour 5', 'z:Tour 5|/a.jpg']]);

  // Ghim bên nền tảng (dòng cũ nằm trên cùng) không được ảnh hưởng thứ tự của app.
  const at2 = (name, ago) => ({ key: name, name, preview: '', unread: false, ts: now - ago });
  assert.deepEqual(merge({ id: 'z', platform: 'zalo' }, [at2('Đã ghim', 72 * H), at2('Mới', H)], new Map(), now).sort((a, b) => b.ts - a.ts).map((x) => x.name), ['Mới', 'Đã ghim']);
  const two = [{ ...contacts.create('A'), id: 'a', address: 'Quận 1' }, { ...contacts.create('A'), id: 'b', address: 'Quận 3', work: 'UEH' }];
  contacts.join(two, { id: 'a', other: 'b' });
  assert.deepEqual([two.length, two[0].address, two[0].work, two[0].note], [1, 'Quận 1', 'UEH', 'Quận 3']);

  // Nhóm ghép ảnh, ảnh của chính mình, thanh quảng cáo, tên có emoji.
  const mini = (n) => `<img src="https://a.invalid/${n}.jpg" style="width:22px;height:22px">`;
  await load(wrap(face(`<div style="width:48px;height:48px">${mini(1)}${mini(2)}</div>`)) + `<div class="nav__tabs__zalo"><div id="avatar"><img src="https://a.invalid/me.jpg"></div></div>`);
  assert.deepEqual((await run('scan("zalo")')).rows.map((x) => [x.avatar, x.faces, x.key]), [['', ['https://a.invalid/1.jpg', 'https://a.invalid/2.jpg'], 'Lan|']]);
  assert.equal(await run('myPicture("zalo")'), 'https://a.invalid/me.jpg');
  await load(`<body style="margin:0"><div id="ad" style="display:flex;height:36px"><p style="flex:1;margin:0">Lưu trữ <a>Tải ngay</a></p><i style="width:20px" onclick="ad.remove()">x</i></div><div style="position:fixed;left:400px;top:20px"><b>Lan <img alt="😀"> Nguyễn</b></div>`);
  await run('scan("zalo")');
  assert.equal(await w.webContents.executeJavaScript('!!document.getElementById("ad")'), false);
  assert.ok((await run('composer("Lan 😀 Nguyễn", 320)')).here);
  assert.ok(!(await run('composer("Lan", 320)')).here);

  // Trước khi tự gửi: tên phải nằm ở đầu khung chat, tên trong danh sách bên trái không tính.
  await load(`<body style="margin:0;height:100vh"><b style="position:fixed;left:20px;top:20px">Minh</b><b style="position:fixed;left:400px;top:20px">Lan Nguyễn</b><div contenteditable="true" style="position:fixed;left:360px;bottom:0;width:500px;height:40px">nháp</div><input placeholder="Tìm kiếm" style="position:fixed;left:20px;top:60px;width:200px;height:30px">`);
  assert.deepEqual(await run('composer("Lan Nguyễn", 320)'), { here: true, text: 'nháp' });
  assert.equal((await run('composer("Minh", 320)')).here, false);
  assert.ok(await run('focusSearch()'));
  await load(wrap(''));
  assert.ok(!(await run('skeleton()')).includes('mẫu'));

  // Trang làm việc: cấu trúc dựng theo dấu hiệu đã biết, chưa phải trang thật.
  await load(wrap(`<div role="option" data-convid="AAQ=" aria-label="Unread Lan Báo giá" style="width:340px;height:72px;padding-left:80px"><div><span title="lan@cty.vn">Lan Nguyễn</span></div><div>Báo giá tháng 1</div></div>`));
  r = (await run('scan("outlook")')).rows[0];
  assert.deepEqual([r.key, r.name, r.email, r.unread, r.preview], ['AAQ=', 'Lan Nguyễn', 'lan@cty.vn', true, 'Báo giá tháng 1']);
  await load(wrap(`<div class="p-channel_sidebar__channel p-channel_sidebar__channel--unread" data-qa-channel-sidebar-channel-id="D01" style="width:240px;height:28px"><span class="p-channel_sidebar__name">An</span></div><div class="p-channel_sidebar__channel" style="width:240px;height:28px"><span class="p-channel_sidebar__name">chung</span></div>`));
  assert.deepEqual((await run('scan("slack")')).rows.map((x) => [x.key, x.name, x.unread]), [['D01', 'An', true], ['chung|', 'chung', false]]);
  await load(wrap(`<div id="chat-list-item_19:abc" style="width:320px;height:60px;padding-left:80px"><div>Minh <span style="margin-left:90px">10:30</span></div><div>Ok anh</div></div>`));
  assert.deepEqual((await run('scan("teams")')).rows.map((x) => [x.key, x.name, x.preview]), [['chat-list-item_19:abc', 'Minh', 'Ok anh']]);

  const bar = (css) => `<div style="position:fixed;top:0;left:0;height:56px;background:#fff;${css}"></div>`;
  await load(wrap(bar('width:100%') + row('a', 'href="https://www.facebook.com/messages/t/1/"', 'Hoa', 'Alo', '2 giờ')));
  assert.equal((await run('scan("facebook")')).top, 56);
  await load(wrap(bar('left:320px;width:780px') + zalo('Lan', 'hi', '5 phút'))); // tiêu đề hội thoại, không phải thanh chung
  assert.equal((await run('scan("zalo")')).top, 0);
  await load(wrap(`<div style="height:300px;overflow-y:auto;width:320px">${Array.from({ length: 20 }, (_, i) => zalo('Người ' + i, 'hi', '5 phút')).join('')}</div>`));
  assert.deepEqual([await run('scrollRows("zalo", false)'), await run('document.querySelector("div[style*=overflow]").scrollTop'), await run('scrollRows("zalo", true)'), await run('scrollRows("zalo", true)')], [true, 240, true, false]);
  console.log('OK');
}
app.whenReady().then(run).then(() => app.exit(0), (e) => { console.error(e); app.exit(1); });
