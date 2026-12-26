let state, drawn = {}, picks = null, known = new Set(), contactId = '', ticked = new Set(), query = '', contactFilter = '', mergeQuery = '', mergeLink = '', mergeFor = '', mergePicks = new Set(), syncQuery = '', syncLink = '', syncTicks = new Set(), autoTab = 'jobs', jobId = '', jobLink = '', picking = ''; // picking: hội thoại đang mở danh sách câu mẫu

// Chỉ vẽ lại một vùng khi dữ liệu của vùng đó đổi, để không mất chữ đang gõ.
function draw(node, deps, build) {
  const key = JSON.stringify(deps);
  if (drawn[node.id] === key) return;
  drawn[node.id] = key;
  node.replaceChildren(...[build()].flat(Infinity).filter(Boolean));
}
const title = (h, sub, ...right) => el('div.title', {}, el('div', {}, el('h1', {}, h), el('p', {}, sub)), el('div.pills', {}, right));
const field = (label, input) => el('label.field', {}, el('span', {}, label), input);
const live = () => state.contacts;
const contactOf = (person) => live().find((c) => c.accounts.some((a) => a.id === person));
const rowOf = (person) => state.rows.find((r) => r.person === person);

const pinInput = (props) => el('input', { type: 'password', inputMode: 'numeric', pattern: '[0-9]{4,8}', title: '4 đến 8 chữ số', ...props });

// Ô nhập mật khẩu mới kèm danh sách yêu cầu, tự đánh dấu khi gõ.
function newPassword(props) {
  const input = el('input', { type: 'password', ...props });
  const items = PASSWORD_RULES.map(([label]) => el('li', {}, label));
  const check = () => {
    const bad = PASSWORD_RULES.filter(([, ok], i) => { const good = ok(input.value); items[i].className = good ? 'ok' : ''; return !good; });
    input.setCustomValidity(bad.length && (input.required || input.value) ? 'Còn thiếu: ' + bad.map(([l]) => l.toLowerCase()).join(', ') : '');
  };
  input.addEventListener('input', check);
  check();
  return { input, rules: el('ul.rules', { 'aria-label': 'Yêu cầu mật khẩu' }, items) };
}

// Chọn ảnh, cắt vuông 256px ngay trên máy.
function avatarPicker(name, src, onpick) {
  const holder = el('span', {}, avatar(name, src));
  const file = el('input', { type: 'file', accept: 'image/*', onchange: async () => {
    if (!file.files[0]) return;
    try {
      const img = await createImageBitmap(file.files[0]);
      const side = Math.min(img.width, img.height), c = el('canvas', { width: 256, height: 256 });
      c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
      const data = c.toDataURL('image/jpeg', 0.85);
      holder.replaceChildren(avatar(name, data));
      onpick(data);
    } catch { alert('Không đọc được ảnh này, hãy chọn ảnh khác.'); }
  } });
  return el('label.pick', {}, holder, el('span', {}, 'Chọn ảnh đại diện'), file);
}

// Ba cách đăng nhập, dùng ở màn đăng ký và màn tài khoản.
function idInputs(required) {
  const username = el('input', { required, value: state.username || '', pattern: '[A-Za-z0-9._]{3,30}', title: '3 đến 30 ký tự: chữ không dấu, số, dấu chấm hoặc gạch dưới' });
  const email = el('input', { type: 'email', placeholder: 'Không bắt buộc', value: state.email || '' }), phone = el('input', { type: 'tel', placeholder: 'Không bắt buộc', value: state.phone || '' });
  return { fields: [field('Tên đăng nhập', username), field('Email', email), field('Số điện thoại', phone)], values: () => ({ username: username.value, email: email.value, phone: phone.value }) };
}

function forgotForm(back) {
  const code = el('input', { autocomplete: 'off', placeholder: 'XXXX-XXXX-XXXX-XXXX' });
  const { input: pass, rules } = newPassword({ required: true });
  const again = el('input', { type: 'password', required: true });
  const pin = pinInput({ placeholder: 'Để trống nếu không đổi' });
  const send = (touch) => {
    code.required = !touch;
    again.setCustomValidity(again.value === pass.value ? '' : 'Hai mật khẩu chưa giống nhau.');
    if (form.reportValidity()) api.recover({ touch, code: code.value, password: pass.value, pin: pin.value });
  };
  again.oninput = () => again.setCustomValidity('');
  const form = el('form.auth', { hidden: true, noValidate: true, onsubmit: (e) => { e.preventDefault(); send(false); } },
    el('h1', {}, 'Đặt lại mật khẩu'),
    el('p.dim', {}, state.bio ? 'Đặt mật khẩu mới rồi xác nhận bằng mã khôi phục hoặc Touch ID.' : 'Nhập mã khôi phục bạn đã cất và đặt mật khẩu mới.'),
    field('Mã khôi phục', code), field('Mật khẩu mới', pass), rules, field('Nhập lại mật khẩu mới', again), field('Mã PIN mới', pin),
    el('p.error.autherr', { role: 'alert' }),
    el('button.primary', { type: 'submit' }, 'Đặt lại bằng mã khôi phục'),
    state.bio && btn('Đặt lại bằng Touch ID', () => send(true), '.ghost'),
    btn('Quay lại đăng nhập', back, '.link'));
  return form;
}

function codeView() {
  const copy = btn('Sao chép', async () => { await navigator.clipboard.writeText(state.code); copy.textContent = 'Đã sao chép'; }, '.ghost');
  return el('div.sheet', {}, title('Mã khôi phục', 'Dùng để đặt lại mật khẩu khi bạn quên'), el('div.settings', {},
    el('p', {}, 'Hãy chép mã này và cất ở nơi an toàn ngoài app. Mã chỉ hiện một lần. Ai có mã này và dùng máy của bạn đều mở được hộp thư.'),
    el('code.recovery', {}, state.code), el('div.pills', {}, copy, btn('Tôi đã cất mã', () => api.codeSaved(), '.primary'))));
}

function authView() {
  const fresh = !state.hasAccount, byPin = !fresh && state.need === 'pin';
  const name = el('input', { required: true });
  const strong = fresh && newPassword({ required: true });
  const pass = fresh ? strong.input : byPin ? pinInput({ required: true }) : el('input', { type: 'password', required: true });
  let picture;
  const login = el('input', { required: true, value: state.login || '', autocomplete: 'username' });
  const ids = fresh && idInputs(true);
  const again = el('input', { type: 'password', required: true });
  const pin = pinInput({ required: true });
  const form = el('form.auth', {
    onsubmit: async (e) => {
      e.preventDefault();
      if (!fresh) { const text = pass.value; pass.value = ''; return api.unlock({ id: login.value, text }); }
      again.setCustomValidity(again.value === pass.value ? '' : 'Hai mật khẩu chưa giống nhau.');
      if (form.reportValidity()) api.signup({ name: name.value, ...ids.values(), password: pass.value, pin: pin.value, avatar: picture });
    },
  },
  el('h1', {}, fresh ? 'Đăng ký tài khoản' : byPin ? 'Nhập mã PIN' : 'Đăng nhập'),
  byPin && el('div.whoami', {}, avatar(state.name, state.avatar), el('b', {}, state.name)),
  el('p.dim', {}, fresh ? 'Tài khoản này chỉ lưu trên máy của bạn.' : byPin ? 'Hộp thư đang khóa.' : 'Nhập mật khẩu để mở hộp thư của bạn.'),
  fresh && avatarPicker('', '', (d) => { picture = d; }), fresh && el('div.pair', {}, field('Tên của bạn', name), ids.fields), !fresh && !byPin && field('Tên đăng nhập, email hoặc số điện thoại', login), field(byPin ? 'Mã PIN' : 'Mật khẩu', pass), fresh && strong.rules, fresh && field('Nhập lại mật khẩu', again),
  fresh && field('Mã PIN (4 đến 8 số, để mở khóa nhanh)', pin),
  el('p.error.autherr', { role: 'alert' }),
  el('button.primary', { type: 'submit' }, fresh ? 'Đăng ký' : byPin ? 'Mở khóa' : 'Đăng nhập'),
  state.touchID && btn('Mở bằng Touch ID', () => api.touch(), '.ghost'),
  byPin && btn('Dùng mật khẩu', () => api.usePassword(), '.link'),
  !fresh && !byPin && btn('Quên mật khẩu?', () => forget(true), '.link'));
  again.oninput = () => again.setCustomValidity('');
  // Mỗi máy có một tài khoản, nên chỉ một trong hai thẻ có biểu mẫu; thẻ kia nói rõ vì sao và chỉ đường quay lại.
  const info = el('div.auth', { hidden: true }, el('h1', {}, fresh ? 'Đăng nhập' : 'Đăng ký tài khoản'),
    el('p', {}, fresh ? 'Máy này chưa có tài khoản Hộp Thư Chung nào. Tài khoản chỉ lưu trên từng máy, không lưu trên mạng, nên bạn cần đăng ký một lần trên mỗi máy.' : `Máy này đã có tài khoản ${state.name}. Mỗi máy dùng một tài khoản, bạn đăng nhập để tiếp tục nhé.`),
    btn(fresh ? 'Đăng ký trên máy này' : `Đăng nhập với tên ${state.name}`, () => pickTab(!fresh), '.primary'));
  const tabs = el('div.gatetabs', { role: 'tablist' }, ['Đăng nhập', 'Đăng ký'].map((t, i) => el('button', { type: 'button', role: 'tab', onclick: () => pickTab(!i) }, t)));
  const pickTab = (login) => {
    [...tabs.children].forEach((b, i) => b.setAttribute('aria-selected', String(!i === login)));
    form.hidden = login === fresh;
    info.hidden = !form.hidden;
  };
  const reset = !fresh && !byPin && forgotForm(() => forget(false));
  const forget = (yes) => {
    form.hidden = tabs.hidden = yes;
    reset.hidden = !yes;
    document.querySelectorAll('.autherr').forEach((p) => { p.textContent = ''; });
    (yes ? reset : form).querySelector('input').focus();
  };
  pickTab(!fresh);
  setTimeout(() => (fresh ? name : pass).focus());
  return el('div.split', {}, el('div.brand', {}, el('img', { src: 'assets/logo-mark.svg', alt: 'Hộp Thư Chung' }), el('h1', {}, 'Mọi tin nhắn, một màn hình'),
    el('p', {}, 'Messenger, Zalo, WhatsApp, Telegram, Instagram, TikTok, Teams, Zoom, Slack, Gmail, Outlook và nhiều nền tảng khác.')), el('div.gate', {}, !byPin && tabs, form, info, reset));
}

const unreadOf = (id) => state.rows.filter((r) => r.unread && (!id || r.link === id)).length;

function homeView() {
  const { links } = state;
  // Chọn sẵn tài khoản mới thấy lần đầu; giữ lựa chọn của người dùng cho các tài khoản còn lại.
  picks = new Set(links.filter((l) => picks?.has(l.id) || !known.has(l.id)).map((l) => l.id));
  known = new Set(links.map((l) => l.id));
  const started = links.some((l) => l.on);
  const go = el('button.primary', { type: 'button', onclick: () => api.start([...picks]) });
  const sync = () => {
    go.textContent = started ? 'Cập nhật' : `Mở ${picks.size} tài khoản`;
    go.hidden = !links.length || links.every((l) => picks.has(l.id) === l.on);
    go.disabled = !picks.size;
  };
  const cells = (l) => {
    const box = el('input', { type: 'checkbox', checked: picks.has(l.id), 'aria-label': 'Mở ' + l.label, onchange: () => { picks[box.checked ? 'add' : 'delete'](l.id); sync(); } });
    const label = el('input.label', { value: l.custom, maxLength: 40, placeholder: 'Đặt tên', 'aria-label': 'Tên gọi của ' + l.label, onchange: () => api.renameLink({ id: l.id, label: label.value }) });
    return [el('td', {}, box), el('td', {}, l.user ? el('b', { title: l.user }, l.user) : el('span.dim', {}, l.ok ? 'Chưa đọc được tên' : l.busy ? '' : 'Chưa đăng nhập')), el('td', {}, label), el('td', {}, l.busy ? el('div.busy', { role: 'status' }, el('i.run'), 'Đang tải') : el('span.status' + (l.ok ? '.ok' : l.on ? '.todo' : ''), {}, l.ok ? 'Đã kết nối' : l.on ? (WORK.includes(l.platform) ? 'Chưa thấy hội thoại' : 'Cần đăng nhập') : 'Chưa mở')), el('td' + (unreadOf(l.id) ? '' : '.dim'), {}, l.ok ? String(unreadOf(l.id)) : ''),
      el('td.right', {}, l.on && btn(l.ok ? 'Trang gốc' : l.busy || WORK.includes(l.platform) ? 'Mở trang' : 'Đăng nhập', () => api.page(l.id), l.ok || l.busy ? '.link' : '.primary'), btn('Ngắt', () => api.disconnect(l.id), '.link.danger'))];
  };
  const body = Object.entries(LABELS).flatMap(([p, name]) => {
    const mine = links.filter((l) => l.platform === p);
    const cell = el('div', {}, icon(p), el('b', {}, name)), head = el('td.platform', { rowSpan: mine.length || 1 }, cell);
    if (!mine.length) return [el('tr', {}, head, el('td'), el('td.dim', { colSpan: 4 }, 'Chưa có tài khoản'), el('td.right', {}, btn('Kết nối', () => api.addLink(p), '.ghost')))];
    cell.append(btn('Thêm', () => api.addLink(p), '.link'));
    return mine.map((l, i) => el('tr', {}, !i && head, cells(l)));
  });
  sync();
  return el('div.sheet', {},
    title('Kết nối', links.length ? 'Đánh dấu các tài khoản muốn mở' : 'Kết nối tài khoản đầu tiên để bắt đầu', go, links.some((l) => l.ok) && btn('Vào hộp thư', () => api.section('chat'), go.hidden ? '.primary' : '.ghost')),
    el('table.links', {}, el('thead', {}, el('tr', {}, ['Nền tảng', 'Mở', 'Tài khoản', 'Tên gọi', 'Trạng thái', 'Chưa đọc', ''].map((h) => el('th', {}, h)))), el('tbody', {}, body)));
}

function overviewView() {
  const { links, rows } = state;
  const bars = links.filter((l) => l.ok).map((l) => [l.label, unreadOf(l.id), l.platform]).sort((x, y) => y[1] - x[1]);
  const all = rows.filter((r) => r.unread).sort((x, y) => x.ts - y.ts), waiting = all.slice(0, 8);
  const planned = state.schedule.filter((s) => s.status === 'wait').length;
  const kpi = (label, value) => el('div.kpi', {}, el('span', {}, label), el('b', {}, String(value)));
  return el('div.sheet', {}, title('Tổng quan', 'Người chờ lâu nhất nằm trên cùng'),
    el('div.kpis', {}, kpi('Chưa đọc', unreadOf()), kpi('Có sao', rows.filter((r) => r.star).length), kpi('Tin hẹn giờ', planned)),
    el('div.cols', {},
      el('section', {}, el('h2', {}, 'Đang chờ trả lời'), waiting.length ? [waiting.map((r) => el('button.wait', { type: 'button', onclick: () => api.open(r.id) }, avatar(r.name, r.avatar, r.faces), el('span', {}, el('b', {}, r.name), el('small', {}, r.preview)), el('small', {}, r.time), icon(r.platform))), all.length > waiting.length && el('p.rest', {}, `Còn ${all.length - waiting.length} hội thoại chưa đọc nữa ở mục Tin nhắn.`)] : el('p', {}, 'Không có tin chưa đọc.')),
      el('section', {}, el('h2', {}, 'Chưa đọc theo tài khoản'), bars.length ? bars.map(([name, n, p]) => el('div.bar', {}, icon(p), el('span', { title: name }, name), el('meter', { max: bars[0][1] || 1, value: n, 'aria-label': name }), el('b', {}, String(n)))) : el('p', {}, 'Chưa có tài khoản nào kết nối.'))));
}

const ownLabel = (a) => state.links.find((l) => l.id === a.id.split(':')[0])?.label || LABELS[a.platform];

// Nhãn gắn theo hội thoại; ở danh bạ thì gắn cho mọi hội thoại của người đó.
const labelsOf = (c) => [...new Set(c.accounts.flatMap((a) => rowOf(a.id)?.labels || []))];
const faceOf = (c) => avatar(c.name, c.accounts.map((a) => rowOf(a.id)?.avatar).find(Boolean), c.accounts.map((a) => rowOf(a.id)?.faces).find((f) => f?.length));
const tagChip = (l) => el('span.tag', {}, el('i.sq.c' + state.labels.indexOf(l) % 6), l);
function labelPicker(ids) {
  const has = (id, l) => state.rows.find((r) => r.id === id)?.labels.includes(l);
  const add = el('input', { maxLength: 30, placeholder: 'Nhãn mới', 'aria-label': 'Nhãn mới' });
  return el('div.labels', {}, state.labels.map((l) => {
    const all = ids.every((id) => has(id, l));
    return el('div', {}, el('label', {}, el('input', { type: 'checkbox', checked: all, onchange: () => ids.filter((id) => !!has(id, l) === all).forEach((id) => api.mark({ id, label: l })) }), tagChip(l)),
      el('button', { type: 'button', title: 'Xóa nhãn ' + l, 'aria-label': 'Xóa nhãn ' + l, onclick: () => confirm(`Xóa nhãn "${l}" khỏi mọi hội thoại?`) && api.removeLabel(l) }, '×'));
  }), el('form', { onsubmit: (e) => { e.preventDefault(); api.addLabel(add.value); } }, add, el('button.link', { type: 'submit' }, 'Thêm')));
}

// Mỗi dòng là một cặp ngân hàng và số tài khoản; chỉ lưu các cặp đã đủ cả hai.
const bankDrafts = {}; // các dòng đang nhập, giữ lại khi khung được vẽ lại
function bankRows(c) {
  const rows = el('div'), warn = el('p.error');
  const read = () => (bankDrafts[c.id] = [...rows.children].map((r) => ({ bank: r.children[0].value.trim(), number: r.children[1].value.trim() })));
  const check = (all) => { warn.textContent = all.some((b) => !b.bank !== !b.number) ? 'Cần đủ cả ngân hàng và số tài khoản mới lưu được.' : ''; };
  const save = () => {
    const all = read();
    check(all);
    if (all.every((b) => b.bank && b.number)) delete bankDrafts[c.id];
    c.banks = all.filter((b) => b.bank && b.number);
    api.updateContact({ id: c.id, banks: c.banks });
  };
  const add = (b = { bank: '', number: '' }) => {
    const row = el('div.bank', {}, el('input', { value: b.bank, placeholder: 'Ngân hàng', 'aria-label': 'Ngân hàng', oninput: read, onchange: save }), el('input', { value: b.number, placeholder: 'Số tài khoản', 'aria-label': 'Số tài khoản', inputMode: 'numeric', oninput: read, onchange: save }), btn('Xóa', () => { row.remove(); save(); }, '.link.danger'));
    rows.append(row);
    return row;
  };
  const start = bankDrafts[c.id] || c.banks || [];
  start.forEach((b) => add(b));
  check(start);
  return [rows, warn, btn('Thêm tài khoản ngân hàng', () => { const row = add(); read(); row.children[0].focus(); }, '.link.addbank')];
}
function contactForm(c, inContacts) {
  const marked = c.accounts.filter((a) => !MAIL.includes(a.platform) && rowOf(a.id)).map((a) => a.id);
  const input = (f, label, tag = 'input', more = {}) => {
    const i = el(tag, { ...more, value: c[f] || '', onchange: () => { c[f] = i.value; api.updateContact({ id: c.id, [f]: i.value }); } });
    return field(label, i);
  };
  return el('div.contact', {},
    input('name', 'Tên'), input('phone', 'Điện thoại', 'input', { type: 'tel' }), input('email', 'Email', 'input', { type: 'email' }), input('address', 'Địa chỉ'), input('social', 'MXH khác', 'input', { placeholder: 'Link hoặc tên tài khoản' }), input('work', 'Công việc'), input('birthday', 'Sinh nhật', 'input', { type: 'date' }), input('note', 'Ghi chú', 'textarea'),
    el('h3', {}, 'Tài khoản ngân hàng'), bankRows(c),
    marked.length > 0 && inContacts && [el('h3', {}, 'Nhãn'), labelPicker(marked)],
    el('h3', {}, 'Tài khoản'),
    c.accounts.map((a) => el('div.acc', {}, icon(a.platform), el('span', {}, a.name, via(state.links, a.id) && el('small', {}, 'Qua ' + via(state.links, a.id))), btn('Nhắn', () => api.open(a.id), '.link'),
      c.accounts.length > 1 && btn('Tách', () => api.splitContact({ id: c.id, account: a.id }), '.link'))),
    !c.accounts.length && el('p.dim', {}, 'Chưa gắn với nền tảng nào. Gộp tài khoản vào đây để nhắn được.'),
    btn('Gộp tài khoản khác vào đây…', () => api.pickMerge(c.id), '.ghost.wide'));
}

function waitingView() {
  const { platform, name } = state.waiting;
  return el('div.loading', { role: 'status' }, el('img', { src: 'assets/logo-app.svg', alt: '' }), el('i.run'),
    el('p', {}, name ? `Đang mở ${name}` : `Đang tải ${LABELS[platform]}`), btn('Hiện trang gốc', () => api.showPage(), '.link.slow'));
}

function ghostView() {
  const id = state.active.id, row = state.rows.find((r) => r.id === id);
  setTimeout(() => { $('view').scrollTop = $('view').scrollHeight; });
  return el('div.ghost-chat', {}, el('div.title', {}, el('div', {}, el('h1', {}, row?.name || 'Hội thoại'), el('p', {}, 'Ghost đang bật: app chưa mở hội thoại này trên nền tảng'))),
    el('ul', {}, state.ghost.length ? state.ghost.map((m) => el('li', {}, el('span', {}, m.text), el('time', {}, when(m.at)))) : el('li.dim', {}, 'Chưa đọc được tin nào.')),
    el('footer', {}, el('p.dim', {}, 'Chỉ có các tin app đọc được từ danh sách kể từ lúc mở app. Tin dài có thể bị cắt, và nhiều tin đến cùng lúc có thể thiếu.'), btn('Mở để trả lời (sẽ báo đã xem)', () => api.reveal(id), '.primary')));
}

// Chọn người từ các nền tảng để đưa vào danh bạ; app không tự thêm ai.
function syncView() {
  delete drawn.found; delete drawn.syncbar;
  const search = el('input', { type: 'search', value: syncQuery, placeholder: 'Tìm tên', 'aria-label': 'Tìm người để thêm', oninput: () => { syncQuery = search.value; render(); } });
  const sel = el('select', { 'aria-label': 'Lọc theo tài khoản', onchange: () => { syncLink = sel.value; render(); } }, el('option', { value: '' }, 'Mọi tài khoản'), state.links.filter((l) => l.on).map((l) => el('option', { value: l.id }, l.label)));
  sel.value = syncLink;
  if (sel.selectedIndex < 0) sel.value = syncLink = '';
  const all = el('input', { id: 'syncall', type: 'checkbox', 'aria-label': 'Chọn tất cả người đang hiện', onchange: () => { strangers().forEach((p) => syncTicks[all.checked ? 'add' : 'delete'](p.id)); delete drawn.found; render(); } });
  return el('div.sheet', {}, title('Đồng bộ liên hệ', 'Chọn người muốn đưa vào danh bạ', search, sel, el('div.pills', { id: 'syncbar' }), btn('Quay lại', () => api.section('contacts'), '.ghost')),
    el('table.people.sync', {}, el('thead', {}, el('tr', {}, el('th', {}, all), ['Tên', 'Nền tảng', 'Tài khoản của bạn', 'Tin gần nhất'].map((h) => el('th', {}, h)))), el('tbody', { id: 'found' })));
}
const strangers = () => state.people.filter((p) => !contactOf(p.id) && (!syncLink || p.link === syncLink) && fold(p.name + ' ' + (p.email || '')).includes(fold(syncQuery.trim())));
function syncRows() {
  const have = new Set(live().map((c) => fold(c.name)));
  const list = strangers();
  return list.length ? list.map((p) => {
    const box = el('input', { type: 'checkbox', checked: syncTicks.has(p.id), 'aria-label': 'Chọn ' + p.name, onchange: () => { syncTicks[box.checked ? 'add' : 'delete'](p.id); render(); } });
    return el('tr', {}, el('td', {}, box),
      el('td', {}, el('label.who', { onclick: () => box.click() }, avatar(p.name, p.avatar, p.faces), el('span.name', { title: p.email || p.name }, p.name), have.has(fold(p.name)) && el('small', { title: 'Danh bạ đã có người cùng tên. Thêm xong có thể gộp lại.' }, 'Trùng tên'))),
      el('td', {}, el('div.line', {}, icon(p.platform), LABELS[p.platform])), el('td', {}, state.links.find((l) => l.id === p.link)?.short), el('td.dim', {}, p.time));
  }) : el('tr', {}, el('td.dim', { colSpan: 5 }, state.people.length ? 'Không còn ai để thêm.' : 'Chưa thấy ai. Hãy mở tài khoản ở mục Kết nối rồi chờ vài giây.'));
}
function syncBar() {
  const n = syncTicks.size, h = state.harvest;
  return [btn(h ? `Dừng quét (thấy thêm ${h.found})` : 'Quét thêm hội thoại cũ', () => api.harvest(syncLink), '.ghost'),
    el('button.primary', { type: 'button', disabled: !n, onclick: () => { const ids = [...syncTicks]; syncTicks.clear(); api.addPeople(ids); } }, n ? `Thêm ${n} liên hệ` : 'Thêm liên hệ')];
}

// Gộp: liên hệ mà bạn bấm Gộp là gốc, những người được đánh dấu sẽ nhập vào đó.
function mergeView() {
  delete drawn.cands; delete drawn.mergeside;
  const c = live().find((x) => x.id === state.merge), back = btn('Quay lại', () => api.endMerge(), '.ghost');
  if (mergeFor !== state.merge) { mergeFor = state.merge; mergeQuery = mergeLink = ''; mergePicks = new Set(); }
  if (!c) return el('div.sheet', {}, title('Gộp liên hệ', 'Liên hệ này không còn trong danh bạ', back));
  const search = el('input', { type: 'search', value: mergeQuery, placeholder: 'Tìm tên, điện thoại, email', 'aria-label': 'Tìm người để gộp vào', oninput: () => { mergeQuery = search.value; render(); } });
  const sel = el('select', { 'aria-label': 'Lọc theo tài khoản', onchange: () => { mergeLink = sel.value; render(); } }, el('option', { value: '' }, 'Mọi tài khoản'), state.links.map((l) => el('option', { value: l.id }, l.label)));
  sel.value = mergeLink;
  setTimeout(() => search.focus());
  return el('div.sheet', {}, title(`Gộp vào ${c.name}`, 'Đánh dấu các tài khoản khác của cùng người này', search, sel, back),
    el('div.book', {}, el('div.scroll', {}, el('table.people.merge', {}, el('thead', {}, el('tr', {}, el('th'), ['Tên', 'Nền tảng', 'Tài khoản của bạn', 'Liên lạc'].map((h) => el('th', {}, h)))), el('tbody', { id: 'cands' }))),
      el('section.detail', { id: 'mergeside' })));
}
// Người có thể gộp vào gốc: liên hệ đã lưu, và người đã nhắn tin nhưng chưa lưu.
const candidates = () => [...live().filter((o) => o.id !== state.merge), ...state.people.filter((p) => !contactOf(p.id)).map((p) => ({ ...p, stranger: true, accounts: [{ id: p.id, platform: p.platform, name: p.name }] }))];
const candFace = (o) => (o.stranger ? avatar(o.name, o.avatar, o.faces) : faceOf(o));
const mineOf = (a) => state.links.find((l) => l.id === a.id.split(':')[0])?.short || 'Đã ngắt kết nối';
function mergeRows(root) {
  const q = fold(mergeQuery.trim()), same = (o) => fold(o.name) === fold(root.name);
  const list = candidates().filter((o) => (!mergeLink || o.accounts.some((a) => a.id.startsWith(mergeLink + ':'))) && fold([o.name, o.phone, o.email, ...o.accounts.map((a) => a.name)].filter(Boolean).join('\n')).includes(q))
    .sort((a, b) => same(b) - same(a) || a.name.localeCompare(b.name, 'vi')); // người trùng tên lên đầu
  // Mỗi tài khoản của một người là một dòng, cột nền tảng và cột tài khoản thẳng hàng nhau.
  const lines = (o, show) => el('td', {}, o.accounts.length ? o.accounts.map((a) => el('div.line', {}, show(a))) : el('div.line.dim', {}, 'Thêm tay'));
  return list.length ? list.map((o) => {
    const box = el('input', { type: 'checkbox', checked: mergePicks.has(o.id), 'aria-label': 'Chọn ' + o.name, onchange: () => { mergePicks[box.checked ? 'add' : 'delete'](o.id); render(); } });
    return el('tr', { 'aria-selected': String(box.checked) }, el('td', {}, box),
      el('td', {}, el('label.who', { onclick: () => box.click() }, candFace(o), el('span.name', { title: o.name }, o.name), same(o) && el('small', {}, 'Trùng tên'))),
      lines(o, (a) => [icon(a.platform), LABELS[a.platform]]), lines(o, mineOf),
      o.stranger ? el('td.dim', {}, o.email || 'Chưa lưu') : el('td', { title: [o.phone, o.email].filter(Boolean).join(' · ') }, o.phone && el('div.name', {}, o.phone), o.email && el('small.name', {}, o.email)));
  }) : el('tr', {}, el('td.dim', { colSpan: 5 }, 'Không có ai phù hợp.'));
}
function mergeSide(root, picked) {
  const accounts = (o) => o.accounts.map((a) => el('div.line', {}, icon(a.platform), el('span.name', {}, `${LABELS[a.platform]} · ${mineOf(a)}`)));
  return [el('h2', {}, 'Liên hệ gốc'), el('div.hero', {}, faceOf(root), el('div', {}, el('b', {}, root.name), el('small', {}, 'Giữ nguyên tên và thông tin'))), accounts(root),
    el('h2', {}, 'Được thêm vào gốc'),
    picked.length ? picked.map((o) => el('div.join', {}, candFace(o), el('div', {}, el('b.name', {}, o.name), accounts(o)), btn('Bỏ', () => { mergePicks.delete(o.id); delete drawn.cands; render(); }, '.link')))
      : el('p.dim', {}, 'Chưa chọn ai. Đánh dấu ở danh sách bên trái.'),
    el('button.primary.wide', { type: 'button', disabled: !picked.length, onclick: () => api.endMerge([...mergePicks]) }, picked.length ? `Gộp ${picked.length} người vào ${root.name}` : 'Gộp vào gốc'),
    el('p.dim', {}, 'Ô nào của gốc còn trống thì được điền thêm. Thông tin khác nhau được chép vào ghi chú của gốc.')];
}

function contactsView() {
  const typing = document.activeElement?.type === 'search'; // vẽ lại lúc đang gõ thì trả con trỏ về ô tìm
  const search = el('input', { type: 'search', value: query, placeholder: 'Tìm trong danh bạ', 'aria-label': 'Tìm liên hệ', oninput: () => { query = search.value; fill(); } });
  const sel = el('select', { 'aria-label': 'Lọc theo nền tảng', onchange: () => { contactFilter = sel.value; fill(); } }, el('option', { value: '' }, 'Mọi nền tảng'), Object.entries(LABELS).map(([k, v]) => el('option', { value: k }, v)));
  sel.value = contactFilter;
  const body = el('tbody'), detail = el('section.detail');
  const all = el('input', { type: 'checkbox', 'aria-label': 'Chọn tất cả liên hệ đang hiện', onchange: () => { shown.forEach((c) => ticked[all.checked ? 'add' : 'delete'](c.id)); fill(); } });
  const bulk = btn('', () => { if (confirm(`Xóa ${ticked.size} liên hệ khỏi danh bạ? Tin nhắn trên nền tảng không bị ảnh hưởng.`)) { const ids = [...ticked]; ticked.clear(); api.removeContact(ids); } }, '.ghost.danger');
  let shown = [];
  ticked = new Set(live().map((c) => c.id).filter((id) => ticked.has(id)));
  const count = () => {
    bulk.hidden = !ticked.size;
    bulk.textContent = `Xóa ${ticked.size} liên hệ`;
    all.checked = shown.length > 0 && shown.every((c) => ticked.has(c.id));
  };
  const show = () => {
    const c = live().find((x) => x.id === contactId);
    detail.replaceChildren(...(c ? [el('div.hero', {}, faceOf(c), el('div', {}, el('b', {}, c.name), el('small', {}, [...new Set(c.accounts.map(ownLabel))].join(', ') || 'Thêm tay'))), contactForm(c, true), btn('Xóa khỏi danh bạ', () => { if (confirm(`Xóa ${c.name} khỏi danh bạ?`)) api.removeContact(c.id); }, '.link.danger')] : [el('p.dim', {}, 'Chọn một liên hệ để xem và sửa.')]));
  };
  const fill = () => {
    const q = fold(query);
    const list = live().filter((c) => (!contactFilter || c.accounts.some((a) => a.platform === contactFilter)) && fold([c.name, c.phone, c.email, c.address, c.social, c.work, ...(c.banks || []).flatMap((b) => [b.bank, b.number]), c.note, ...labelsOf(c)].filter(Boolean).join(' ')).includes(q)).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    // Chỉ giữ dấu chọn của người đang hiện, để không xóa nhầm người đã bị bộ lọc ẩn đi.
    shown = list;
    ticked = new Set(list.map((c) => c.id).filter((id) => ticked.has(id)));
    count();
    const tick = (c) => { const b = el('input', { type: 'checkbox', checked: ticked.has(c.id), 'aria-label': 'Chọn ' + c.name, onchange: () => { ticked[b.checked ? 'add' : 'delete'](c.id); count(); } }); return b; };
    body.replaceChildren(...list.map((c) => el('tr', { 'aria-selected': String(c.id === contactId) },
      el('td', {}, tick(c)),
      el('td', {}, el('button.who', { type: 'button', onclick: () => { contactId = c.id; fill(); show(); } }, faceOf(c), el('span.name', { title: c.name }, c.name))),
      el('td', {}, el('span.icons', { title: c.accounts.map(ownLabel).join(', ') }, [...new Set(c.accounts.map((a) => a.platform))].map(icon), el('small', {}, [...new Set(c.accounts.map((a) => state.links.find((l) => l.id === a.id.split(':')[0])?.short || 'Đã ngắt kết nối'))].join(', ') || 'Thêm tay'))),
      el('td', { title: [c.phone, c.email].filter(Boolean).join(' · ') }, c.phone && el('div.name', {}, c.phone), c.email && el('small.name', {}, c.email)), el('td', {}, labelsOf(c).map(tagChip)))));
    if (!list.length) body.append(el('tr', {}, el('td.dim', { colSpan: 5 }, live().length ? 'Không có liên hệ phù hợp.' : 'Danh bạ đang trống. Bấm Đồng bộ liên hệ để chọn người từ các nền tảng.')));
  };
  fill(); show();
  if (typing) setTimeout(() => search.focus());
  return el('div.sheet', {},
    title('Danh bạ', `${live().length} liên hệ`, bulk, search, sel, btn('Đồng bộ liên hệ', () => api.section('sync'), '.ghost'), btn('Thêm liên hệ', async () => { contactId = await api.newContact(); drawn.view = ''; render(); }, '.primary')),
    el('div.book', {}, el('div.scroll', {}, el('table.people', {}, el('thead', {}, el('tr', {}, el('th', {}, all), ['Tên', 'Tài khoản của bạn', 'Liên lạc', 'Nhãn'].map((h) => el('th', {}, h)))), body)), detail));
}

const findTemplates = (q) => state.templates.filter((t) => fold(t.title + '\n' + t.text).includes(fold(q.trim())));

function templatesView() {
  const title1 = el('input', { maxLength: 60, placeholder: 'Tiêu đề', 'aria-label': 'Tiêu đề câu mẫu mới' }), add = el('textarea', { required: true, placeholder: 'Nội dung câu mẫu mới', 'aria-label': 'Nội dung câu mẫu mới' });
  const list = el('div'), search = el('input', { type: 'search', placeholder: 'Tìm câu mẫu', 'aria-label': 'Tìm câu mẫu', oninput: () => fill() });
  const fill = () => {
    const found = findTemplates(search.value);
    list.replaceChildren(...found.map((t) => {
      const save = (patch) => api.saveTemplates(state.templates.map((o) => (o === t ? { ...t, ...patch } : o)));
      const name = el('input', { value: t.title, maxLength: 60, 'aria-label': 'Tiêu đề', onchange: () => save({ title: name.value }) });
      const box = el('textarea', { value: t.text, 'aria-label': 'Nội dung của ' + t.title, onchange: () => { if (box.value.trim()) save({ text: box.value }); else box.value = t.text; } });
      return el('div.tpl', {}, name, box, btn('Xóa', () => confirm(`Xóa câu mẫu "${t.title}"?`) && api.saveTemplates(state.templates.filter((o) => o !== t)), '.link.danger'));
    }));
    if (!found.length) list.append(el('p.empty', {}, state.templates.length ? 'Không có câu mẫu phù hợp.' : 'Chưa có câu mẫu nào.'));
  };
  fill();
  return el('div.sheet', {}, title('Câu mẫu', 'Khi chat, bấm Chèn câu mẫu ở khung bên phải để chèn', search),
    el('form.addtpl', { onsubmit: (e) => { e.preventDefault(); if (add.value.trim()) api.saveTemplates([...state.templates, { title: title1.value, text: add.value }]); } }, title1, add, el('button.primary', { type: 'submit' }, 'Thêm')), list);
}

// Danh sách câu mẫu trong khung bên phải, vì khung chat ở giữa là trang của nền tảng nên app không vẽ đè lên được.
function templatePicker() {
  const list = el('div.tpls'), use = (t) => { picking = ''; api.insert(t.text); render(); };
  const search = el('input', { type: 'search', placeholder: 'Tìm tiêu đề hoặc nội dung', 'aria-label': 'Tìm câu mẫu', oninput: () => fill(),
    onkeydown: (e) => { const [first] = findTemplates(search.value); if (e.key === 'Enter' && !e.isComposing && first) use(first); } });
  const fill = () => {
    const found = findTemplates(search.value);
    list.replaceChildren(...found.map((t) => el('button', { type: 'button', title: t.text, onclick: () => use(t) }, el('b', {}, t.title), el('span', {}, t.text))));
    if (!found.length) list.append(el('p.dim', {}, state.templates.length ? 'Không có câu mẫu phù hợp.' : 'Chưa có câu mẫu nào.'));
  };
  fill();
  setTimeout(() => search.focus());
  return [el('div.tplhead', {}, el('h2', {}, 'Câu mẫu'), btn('Sửa', () => api.section('templates'), '.link'), btn('Đóng', () => { picking = ''; render(); }, '.link')), el('div.tplfind', {}, search), list];
}

function accountView() {
  const name = el('input', { value: state.name, required: true });
  const pinAfter = el('input', { type: 'number', min: 0, max: 1440, step: 1, required: true, value: state.pinAfter });
  const passAfter = el('input', { type: 'number', min: 0, max: 720, step: 1, required: true, value: state.passAfter });
  const { input: pass, rules } = newPassword({ placeholder: 'Để trống nếu không đổi' });
  const pin = pinInput({ placeholder: 'Để trống nếu không đổi' });
  const current = el('input', { type: 'password', required: true });
  const ids = idInputs(false);
  const text = (value, more) => el('input', { value: value || '', ...more });
  const birthday = text(state.birthday, { type: 'date' }), address = text(state.address), work = text(state.work);
  return el('div.sheet', {}, title('Tài khoản', 'Chỉ lưu trên máy này', btn('Đăng xuất', () => api.logout(), '.ghost')),
    el('div.halves', {},
      el('form.settings', { onsubmit: (e) => { e.preventDefault(); api.updateProfile({ name: name.value, ...ids.values(), birthday: birthday.value, address: address.value, work: work.value }); } },
        el('h2', {}, 'Thông tin cá nhân'), avatarPicker(state.name, state.avatar, (d) => api.setAvatar(d)), state.links.length > 0 && !state.avatarAuto && btn('Dùng ảnh từ tài khoản kết nối đầu tiên', () => api.syncAvatar(), '.link'),
        field('Tên', name), field('Sinh nhật', birthday), field('Địa chỉ', address), field('Công việc', work),
        el('h2', {}, 'Thông tin đăng nhập'), ids.fields, el('button.primary', { type: 'submit' }, 'Lưu thông tin')),
      el('form.settings', { onsubmit: async (e) => {
        e.preventDefault();
        if (await api.updateAccount({ password: pass.value, pin: pin.value, pinAfter: +pinAfter.value, passAfter: +passAfter.value, current: current.value })) pass.value = pin.value = '';
        current.value = '';
      } },
        el('h2', {}, 'Tự động khóa'), field('Hỏi mã PIN khi không dùng (phút, 0 là tắt)', pinAfter), field('Hỏi lại mật khẩu sau (giờ, 0 là tắt)', passAfter),
        el('h2', {}, 'Đổi mật khẩu và mã PIN'), field('Mật khẩu mới', pass), rules, field('Mã PIN mới', pin),
        el('h2', {}, 'Xác nhận'), field('Mật khẩu hiện tại', current), el('button.primary', { type: 'submit' }, 'Lưu bảo mật'),
        btn('Tạo mã khôi phục mới', () => { if (current.reportValidity()) { api.newCode(current.value); current.value = ''; } }, '.link'))),
    el('p.credit', {}, 'Phát triển bởi Kenneth Tien Ngo · tiennt.working@gmail.com'));
}

const when = (at) => new Date(at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
const sizeOf = (n) => (n < 1e6 ? Math.ceil(n / 1e3) + ' KB' : (n / 1e6).toFixed(1) + ' MB');
// files: mảng { path, name, size }, được sửa tại chỗ. changed() chạy sau mỗi lần thêm hoặc bỏ file.
function filePicker(files, changed = () => {}, fixed) {
  const box = el('div.files');
  const fill = () => {
    changed();
    box.replaceChildren(...files.map((f, i) => el('div', {}, el('span', { title: f.path }, f.name), el('small', {}, sizeOf(f.size)), !fixed && btn('Bỏ', () => { files.splice(i, 1); fill(); }, '.link.danger'))),
      ...(fixed ? [] : [btn(files.length ? 'Thêm file' : 'Đính kèm file', async () => { files.push(...(await api.pickFiles() || []).filter((f) => !files.some((o) => o.path === f.path))); fill(); }, '.ghost')]));
  };
  fill();
  return box;
}
const summary = (s) => [s.files?.length && `[${s.files.length} file]`, s.text].filter(Boolean).join(' ');
const drafts = {}; // nội dung hẹn giờ đang soạn, giữ lại khi khung được vẽ lại
function scheduleForm(row) {
  if (MAIL.includes(row.platform)) return el('p.dim', {}, `${LABELS[row.platform]} có sẵn chức năng lên lịch gửi, ở mũi tên cạnh nút Gửi.`);
  const d = drafts[row.id] ||= { text: '', at: '', files: [] };
  const text = el('textarea', { value: d.text, required: true, placeholder: 'Nội dung', 'aria-label': 'Nội dung hẹn giờ', oninput: () => { d.text = text.value; } });
  const at = el('input', { type: 'datetime-local', value: d.at, required: true, 'aria-label': 'Giờ gửi', oninput: () => { d.at = at.value; } });
  return el('form.later', { onsubmit: async (e) => { e.preventDefault(); const kept = drafts[row.id]; delete drafts[row.id]; if (!await api.addSchedule({ to: row.id, text: text.value, files: kept.files, at: +new Date(at.value) })) drafts[row.id] = kept; } },
    state.schedule.filter((s) => s.to === row.id && s.status === 'wait').map((s) => el('div.acc', {}, el('span', {}), el('span', { title: summary(s) }, when(s.at), el('small', {}, summary(s))), btn('Hủy', () => api.removeSchedule(s.id), '.link.danger'))),
    text, filePicker(d.files, () => { text.required = !d.files.length; }), at, el('button.ghost', { type: 'submit' }, 'Hẹn giờ'));
}

const STATUS = { wait: 'Đang chờ', sending: 'Đang gửi', sent: 'Đã gửi', missed: 'Bị lỡ', failed: 'Chưa gửi được' };
const local = (at) => new Date(at - new Date(at).getTimezoneOffset() * 60e3).toISOString().slice(0, 16); // giá trị cho ô chọn ngày giờ
const plan = { link: '', to: new Map(), q: '', text: '', at: '', files: [] }; // tin mới đang soạn, giữ lại khi chuyển màn
const linkName = (id) => state.links.find((l) => l.id === id.split(':')[0])?.label || 'Đã ngắt kết nối';
function jobRows() {
  const live = (s) => ['wait', 'sending'].includes(s.status);
  const list = state.schedule.filter((s) => !jobLink || s.to.startsWith(jobLink + ':')).sort((a, b) => live(b) - live(a) || (live(a) ? a.at - b.at : b.at - a.at)); // sắp gửi trước, rồi tới tin đã xong mới nhất
  return list.length ? list.map((s) => el('tr', { 'aria-selected': String(s.id === jobId) },
    el('td', {}, el('button.who', { type: 'button', onclick: () => { jobId = s.id; render(); } }, icon(s.to.split(':')[0].split('-')[0]), el('span.name', { title: `${s.name} · ${linkName(s.to)}` }, s.name))),
    el('td', { title: summary(s) }, summary(s)), el('td', {}, when(s.at)), el('td', { title: s.error }, el('span.status' + (s.status === 'sent' ? '.ok' : live(s) ? '' : '.todo'), {}, STATUS[s.status]))))
    : el('tr', {}, el('td.dim', { colSpan: 4 }, state.schedule.length ? 'Không có tin nào của tài khoản này.' : 'Chưa có tin nào. Soạn tin ở khung bên phải để gửi ngay hoặc hẹn giờ.'));
}

// Câu mẫu chèn vào chỗ con trỏ của ô đang soạn.
const templateSelect = (text) => { const s = el('select', { 'aria-label': 'Chèn câu mẫu', onchange: () => { const t = state.templates[s.value]; s.value = ''; if (t) { text.setRangeText(t.text, text.selectionStart, text.selectionEnd, 'end'); text.dispatchEvent(new Event('input')); text.focus(); } } }, el('option', { value: '' }, 'Chèn câu mẫu…'), state.templates.map((t, i) => el('option', { value: i }, t.title))); return s; };
const HINT = 'Tin chỉ gửi khi app và tài khoản đó đang mở, máy không ngủ.';

function jobView() {
  const s = state.schedule.find((x) => x.id === jobId);
  return s ? openJob(s) : newJob();
}
function openJob(s) {
  const fixed = ['sending', 'sent'].includes(s.status), files = [...(s.files || [])];
  const text = el('textarea', { value: s.text, readOnly: fixed, 'aria-label': 'Nội dung' });
  const at = el('input', { type: 'datetime-local', value: local(s.at), required: true, disabled: fixed, 'aria-label': 'Giờ gửi' });
  const save = (now) => { if (text.reportValidity() && (now || at.reportValidity())) api.addSchedule({ id: s.id, text: text.value, files, at: now ? 0 : +new Date(at.value) }); };
  const p = state.people.find((x) => x.id === s.to);
  return el('form.compose', { onsubmit: (e) => { e.preventDefault(); save(false); } },
    el('div.hero', {}, avatar(s.name, p?.avatar, p?.faces), el('div', {}, el('b', {}, s.name), el('small', {}, linkName(s.to)))),
    el('p.state', {}, STATUS[s.status] + (s.error ? ': ' + s.error : '')),
    field('Nội dung', text), !fixed && templateSelect(text), (!fixed || files.length > 0) && filePicker(files, () => { text.required = !files.length; }, fixed), field('Giờ gửi', at),
    !fixed && el('div.pair', {}, el('button.primary', { type: 'submit' }, 'Lưu giờ gửi'), btn('Gửi ngay', () => { if (confirm(`Gửi ngay cho ${s.name}?`)) save(true); }, '.ghost')),
    el('div.pair', {}, btn('Mở hội thoại', () => api.open(s.to), '.ghost'), s.status !== 'sending' && btn(s.status === 'wait' ? 'Hủy tin này' : 'Xóa khỏi danh sách', () => { if (s.status !== 'wait' || confirm(`Hủy tin hẹn gửi ${s.name}?`)) { jobId = ''; api.removeSchedule(s.id); } }, '.ghost.danger')));
}
function newJob() {
  delete drawn.folk; delete drawn.chosen;
  const links = state.links.filter((l) => !MAIL.includes(l.platform));
  if (!links.some((l) => l.id === plan.link)) plan.link = (links.find((l) => l.on) || links[0])?.id || '';
  if (!links.length) return el('p.dim', {}, 'Hãy kết nối một tài khoản nhắn tin trước.');
  const via = el('select', { onchange: () => { plan.link = via.value; render(); } }, links.map((l) => el('option', { value: l.id }, l.label + (l.on ? '' : ' (đang tắt)'))));
  via.value = plan.link;
  const search = el('input', { type: 'search', value: plan.q, placeholder: 'Tìm người nhận', 'aria-label': 'Tìm người nhận', oninput: () => { plan.q = search.value; render(); }, onkeydown: (e) => { if (e.key === 'Enter') e.preventDefault(); } });
  const text = el('textarea', { value: plan.text, 'aria-label': 'Nội dung', oninput: () => { plan.text = text.value; } });
  const at = el('input', { type: 'datetime-local', value: plan.at, required: true, 'aria-label': 'Giờ gửi', oninput: () => { plan.at = at.value; } });
  const send = async (now) => {
    if (!plan.to.size) { search.setCustomValidity('Hãy đánh dấu người nhận trong danh sách.'); search.reportValidity(); search.setCustomValidity(''); return; }
    if (!text.reportValidity() || (!now && !at.reportValidity())) return;
    if (now && !confirm(`Gửi ngay cho ${[...plan.to.values()].join(', ')}?`)) return;
    if (await api.addSchedule({ to: [...plan.to.keys()], text: plan.text, files: plan.files, at: now ? 0 : +new Date(plan.at) })) { plan.to.clear(); plan.files = []; plan.text = plan.at = plan.q = ''; delete drawn.job; render(); }
  };
  return el('form.compose', { noValidate: true, onsubmit: (e) => { e.preventDefault(); send(false); } },
    el('h2', {}, 'Soạn tin mới'), field('Gửi qua', via),
    el('div.field', {}, el('span', {}, 'Người nhận'), el('div', { id: 'chosen' }), search, el('div.folk', { id: 'folk' })),
    field('Nội dung', text), state.templates.length > 0 && templateSelect(text), filePicker(plan.files, () => { text.required = !plan.files.length; }), field('Giờ gửi', at),
    el('div.pair', {}, el('button.primary', { type: 'submit' }, 'Hẹn giờ gửi'), btn('Gửi ngay', () => send(true), '.ghost')),
    el('p.dim', {}, HINT + ' Gửi nhiều người thì mỗi tin cách nhau 30 giây, tối đa 20 người.'));
}
// Người có thể nhận qua tài khoản đang chọn: hội thoại app đã thấy, rồi tới người trong danh bạ.
function reach() {
  const out = new Map(state.people.filter((p) => p.link === plan.link).map((p) => [p.id, { ...p, name: contactOf(p.id)?.name || p.name }]));
  for (const c of live()) for (const a of c.accounts) if (a.id.startsWith(plan.link + ':') && !out.has(a.id)) out.set(a.id, { id: a.id, name: c.name });
  return [...out.values()].filter((p) => fold(p.name).includes(fold(plan.q.trim()))).map(({ id, name, avatar, faces }) => ({ id, name, avatar, faces }));
}
const folkRows = () => { const list = reach(); return list.length ? list.map((p) => { const b = el('input', { type: 'checkbox', checked: plan.to.has(p.id), onchange: () => { b.checked ? plan.to.set(p.id, p.name) : plan.to.delete(p.id); render(); } }); return el('label', {}, b, avatar(p.name, p.avatar, p.faces), el('span', { title: p.name }, p.name)); }) : el('p.dim', {}, 'Không tìm thấy ai. Nếu tài khoản đang tắt, hãy mở ở mục Kết nối.'); };
const chosen = () => [...plan.to].map(([id, name]) => el('button', { type: 'button', title: 'Bỏ ' + name, onclick: () => { plan.to.delete(id); delete drawn.folk; render(); } }, icon(id.split(':')[0].split('-')[0]), el('span', {}, name), '×'));

function autoForm() {
  const c = state.auto, on = el('input', { type: 'checkbox', checked: c.on });
  const links = state.links.filter((l) => ![...MAIL, ...WORK].includes(l.platform)).map((l) => [l.id, el('input', { type: 'checkbox', checked: c.links.includes(l.id) }), l]);
  const time = el('select', { onchange: () => { hours.hidden = time.value !== 'hours'; } }, el('option', { value: 'always' }, 'Mọi lúc'), el('option', { value: 'hours' }, 'Trong khung giờ'));
  time.value = c.when;
  const from = el('input', { type: 'time', value: c.from, required: true, 'aria-label': 'Từ giờ' }), to = el('input', { type: 'time', value: c.to, required: true, 'aria-label': 'Đến giờ' });
  const hours = el('div.hours', { hidden: c.when !== 'hours' }, from, 'đến', to);
  const label = el('select', {}, el('option', { value: '' }, 'Mọi người'), state.labels.map((l) => el('option', { value: l }, 'Chỉ nhãn ' + l)));
  label.value = c.label;
  const text = el('textarea', { value: c.text, placeholder: 'Để trống nếu chỉ trả lời theo từ khóa' });
  const every = el('input', { type: 'number', min: 1, max: 720, required: true, value: c.every });
  const rules = el('div');
  const addRule = (r = { words: '', text: '' }) => {
    const line = el('div.rule', {}, el('input', { value: r.words, placeholder: 'giá, báo giá', 'aria-label': 'Từ khóa, cách nhau bằng dấu phẩy' }), el('textarea', { value: r.text, placeholder: 'Câu trả lời', 'aria-label': 'Câu trả lời' }), btn('Xóa', () => line.remove(), '.link.danger'));
    rules.append(line);
  };
  c.rules.forEach(addRule);
  return el('form.autoform', { onsubmit: (e) => {
    e.preventDefault();
    api.saveAuto({ on: on.checked, links: links.filter(([, b]) => b.checked).map(([id]) => id), when: time.value, from: from.value, to: to.value, label: label.value, text: text.value, every: every.value,
      rules: [...rules.children].map((r) => ({ words: r.children[0].value, text: r.children[1].value })) });
  } },
  el('h2', {}, 'Trả lời tự động'),
  el('label.check', {}, on, 'Bật trả lời tự động'),
  el('div.field', {}, el('span', {}, 'Tài khoản'), el('div', {}, links.length ? links.map(([, b, l]) => el('label.check', {}, b, l.label)) : el('p', {}, 'Chưa có tài khoản nào.'))),
  field('Thời gian', time), hours, field('Áp dụng cho', label), field('Câu trả lời chung', text),
  el('div.field', {}, el('span', {}, 'Theo từ khóa'), el('div', {}, rules, btn('Thêm từ khóa', () => addRule(), '.link'))),
  field('Không lặp lại cùng câu trong (giờ)', every),
  el('p', {}, 'Không trả lời trong nhóm, email và các nền tảng làm việc, tối đa 20 tin mỗi giờ. Nền tảng có thể hạn chế tài khoản gửi tin tự động, nên chỉ bật khi cần.'),
  el('button.primary', { type: 'submit' }, 'Lưu'));
}

function autoView() {
  delete drawn.jobs; delete drawn.job; delete drawn.autobox;
  const tab = (id, label) => el('button', { type: 'button', role: 'tab', 'aria-selected': String(autoTab === id), onclick: () => { autoTab = id; render(); } }, label), jobs = autoTab === 'jobs';
  const sel = el('select', { 'aria-label': 'Lọc theo tài khoản', onchange: () => { jobLink = sel.value; render(); } }, el('option', { value: '' }, 'Mọi tài khoản'), state.links.filter((l) => !MAIL.includes(l.platform)).map((l) => el('option', { value: l.id }, l.label)));
  sel.value = jobLink;
  if (sel.selectedIndex < 0) sel.value = jobLink = '';
  return el('div.sheet', {}, title('Tự động', 'Chỉ chạy khi app đang mở và máy không ngủ, kể cả lúc app đang khóa', jobs && sel, jobs && btn('Soạn tin', () => { jobId = ''; render(); }, '.primary')),
    el('div.viewtabs', { role: 'tablist' }, tab('jobs', 'Tin hẹn giờ'), tab('reply', 'Trả lời tự động')),
    jobs ? el('div.book.jobs', {}, el('div.scroll', {}, el('table.people', {}, el('thead', {}, el('tr', {}, ['Người nhận', 'Nội dung', 'Giờ gửi', 'Trạng thái'].map((h) => el('th', {}, h)))), el('tbody', { id: 'jobs' }))), el('section.detail', { id: 'job' }))
      : el('section.replybox', { id: 'autobox' }));
}

// Mật khẩu riêng của một hội thoại: đặt, khóa lại, gỡ.
let passFor = ''; // hội thoại đang mở phần nhập mật khẩu
function passBox(row) {
  const open = passFor === row.id, pass = el('input', { type: 'password', required: true, minLength: 4, maxLength: 64, placeholder: row.pass ? 'Mật khẩu hiện tại' : 'Từ 4 ký tự', 'aria-label': 'Mật khẩu của hội thoại' });
  return [el('button.ghostrow', { type: 'button', 'aria-pressed': String(row.pass), 'aria-expanded': String(open), onclick: () => { passFor = open ? '' : row.id; render(); } }, icon('lock'), el('span', {}, el('b', {}, 'Mật khẩu riêng'), el('small', {}, row.pass ? 'Khóa khi rời hội thoại' : 'Khóa hội thoại này')), el('i.switch')),
    open && el('form.passbox', { onsubmit: (e) => { e.preventDefault(); passFor = ''; row.pass ? api.removeChatPass({ id: row.id, pass: pass.value }) : api.setChatPass({ id: row.id, pass: pass.value }); } }, pass, el('button.' + (row.pass ? 'ghost' : 'primary'), { type: 'submit' }, row.pass ? 'Gỡ mật khẩu' : 'Đặt mật khẩu')),
    row.pass && el('div.quick', {}, btn('Khóa lại ngay', () => api.shutChat(), '.ghost'))];
}
function shutView() {
  const id = state.active.id, row = state.rows.find((r) => r.id === id);
  const pass = el('input', { type: 'password', required: true, 'aria-label': 'Mật khẩu của hội thoại', placeholder: 'Mật khẩu của hội thoại' });
  setTimeout(() => pass.focus());
  return el('form.auth.shut', { onsubmit: (e) => { e.preventDefault(); api.openChatPass({ id, pass: pass.value }); pass.value = ''; } },
    icon('lock'), el('h1', {}, row?.name || 'Trò chuyện đang khóa'), el('p.dim', {}, 'Nhập mật khẩu để xem. Nếu quên, dùng mật khẩu đăng nhập app.'), pass, el('p.error.autherr', { role: 'alert' }), el('button.primary', { type: 'submit' }, 'Mở khóa'));
}
function panelView(row) {
  const c = contactOf(row.person);
  const act = (on, yes, no, patch, disabled) => el('button', { type: 'button', disabled: !!disabled, 'aria-pressed': String(on), onclick: () => api.mark({ id: row.id, ...patch }) }, on ? yes : no);
  const hero = el('div.hero', {}, avatar(row.name, row.avatar, row.faces), el('div', {}, el('b', {}, c?.name || row.name), el('small', {}, state.links.find((l) => l.id === row.link)?.label)));
  if (row.shut) return [hero, el('p.dim', {}, 'Mở khóa để xem thông tin và trả lời.')];
  return [hero,
    el('div.acts', {}, act(row.pin, 'Bỏ ghim', 'Ghim', { pin: !row.pin }), act(row.star, 'Bỏ sao', 'Gắn sao', { star: !row.star }), act(row.marked, 'Bỏ chưa đọc', 'Chưa đọc', { unread: !row.marked }, row.unread && !row.marked)),
    el('button.ghostrow', { type: 'button', 'aria-pressed': String(row.ghost), onclick: () => api.mark({ id: row.id, ghost: !row.ghost }) }, icon('ghost'), el('span', {}, el('b', {}, 'Ghost'), el('small', {}, 'Đọc mà không báo đã xem')), el('i.switch')),
    passBox(row),
    el('div.quick', {}, btn('Chèn câu mẫu', () => { picking = row.id; render(); }, '.primary')),
    el('h3', {}, 'Nhãn'), labelPicker([row.id]),
    el('h3', {}, 'Hẹn giờ gửi'), scheduleForm(row),
    el('h3', {}, 'Liên hệ'),
    c ? contactForm(c) : btn('Lưu vào danh bạ', () => api.saveContact(row.id), '.primary')];
}

function render() {
  const s = state, locked = s.section === 'auth', withPanel = s.section === 'chat' && s.panel;
  document.body.dataset.section = s.section;
  document.body.classList.toggle('panel', withPanel);
  if (locked) {
    if (drawn.view !== JSON.stringify(['auth', s.hasAccount, s.need])) { drawn = {}; picks = null; known = new Set(); $('panel').replaceChildren(); }
    draw($('view'), ['auth', s.hasAccount, s.need], authView);
    document.querySelectorAll('.autherr').forEach((p) => { p.textContent = s.notice; });
    return;
  }
  const shape = s.contacts.map((c) => [c.id, c.accounts]);
  if (s.section === 'page' && s.waiting) draw($('view'), ['waiting', s.waiting], waitingView);
  else if (s.section === 'home') draw($('view'), ['home', s.links, s.rows, s.name, live().length], homeView);
  else if (s.section === 'overview') draw($('view'), ['overview', s.links, s.rows, s.schedule], overviewView);
  else if (s.section === 'contacts') draw($('view'), ['contacts', shape, s.labels, s.rows.map((r) => r.labels.length && [r.id, r.labels]), s.rows.filter((r) => r.avatar || r.faces?.length).length], contactsView);
  else if (s.section === 'sync') {
    draw($('view'), ['sync', s.links.map((l) => [l.id, l.label, l.on])], syncView);
    const list = strangers(), can = new Set(s.people.filter((p) => !contactOf(p.id)).map((p) => p.id));
    syncTicks = new Set([...syncTicks].filter((id) => can.has(id)));
    draw($('found'), [list, shape, s.links.map((l) => l.short)], syncRows);
    draw($('syncbar'), [syncTicks.size, s.harvest], syncBar);
    $('syncall').checked = list.length > 0 && list.every((p) => syncTicks.has(p.id));
  } else if (s.section === 'merge') {
    const root = live().find((c) => c.id === s.merge);
    draw($('view'), ['merge', s.merge, root?.name, s.links.map((l) => [l.id, l.label])], mergeView);
    if (root) {
      const all = candidates(), picked = all.filter((o) => mergePicks.has(o.id)); // người đã chọn vẫn giữ dù bộ lọc đang ẩn
      mergePicks = new Set(picked.map((o) => o.id));
      draw($('cands'), [all, root.name, s.links.map((l) => l.short), mergeQuery, mergeLink], () => mergeRows(root));
      draw($('mergeside'), [root, picked], () => mergeSide(root, picked));
    }
  }
  else if (s.section === 'code') draw($('view'), ['code', s.code], codeView);
  else if (s.section === 'templates') draw($('view'), ['templates', s.templates], templatesView);
  else if (s.section === 'auto') {
    const accounts = s.links.map((l) => [l.id, l.label, l.on]);
    draw($('view'), ['auto', autoTab, accounts], autoView);
    if (autoTab === 'reply') draw($('autobox'), [s.auto, s.labels, accounts], autoForm);
    else {
      const job = s.schedule.find((x) => x.id === jobId);
      if (!job) jobId = '';
      draw($('jobs'), [s.schedule, jobId, jobLink], jobRows);
      draw($('job'), [job, s.templates], jobView);
      if ($('folk')) { draw($('folk'), [reach()], folkRows); draw($('chosen'), [...plan.to], chosen); }
    }
  } else if (s.section === 'account') draw($('view'), ['account', s.name, s.username, s.email, s.phone, s.birthday, s.address, s.work, s.avatar, s.avatarAuto, s.pinAfter, s.passAfter], accountView);
  else if (s.shut) { draw($('view'), ['shut', s.active.id], shutView); document.querySelectorAll('.autherr').forEach((p) => { p.textContent = s.notice; }); }
  else if (s.waiting) draw($('view'), ['waiting', s.waiting], waitingView);
  else if (s.ghost) draw($('view'), ['ghost', s.active.id, s.ghost], ghostView);
  else draw($('view'), ['chat'], () => el('div.blank', {}, icon('chat'), el('h1', {}, 'Chọn một hội thoại'), el('p', {}, 'Tin nhắn từ mọi nền tảng nằm ở danh sách bên trái.')));
  const row = withPanel && s.active && s.rows.find((r) => r.id === s.active.id);
  if (!withPanel || !s.active) draw($('panel'), ['none'], () => withPanel && el('p.dim', {}, 'Thông tin liên hệ và câu mẫu sẽ hiện ở đây.'));
  else if (row && picking === row.id && !row.shut) draw($('panel'), ['templates', row.id, s.templates], templatePicker);
  else if (row) draw($('panel'), [row.id, row.name, shape, s.links, s.labels, row.labels, row.pin, row.star, row.marked, row.unread, row.ghost, row.pass, row.shut, passFor === row.id, s.schedule], () => panelView(row));
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && picking) { picking = ''; render(); } });
api.onState((s) => { state = s; render(); });
api.refresh();
