let state, drawn = {}, picks = null, known = new Set(), contactId = '', ticked = new Set(), query = '', contactFilter = '', mergeQuery = '', mergeLink = '', mergeFor = '', picking = ''; // picking: hội thoại đang mở danh sách câu mẫu

// Chỉ vẽ lại một vùng khi dữ liệu của vùng đó đổi, để không mất chữ đang gõ.
function draw(node, deps, build) {
  const key = JSON.stringify(deps);
  if (drawn[node.id] === key) return;
  drawn[node.id] = key;
  node.replaceChildren(...[build()].flat(Infinity).filter(Boolean));
}
const title = (h, sub, ...right) => el('div.title', {}, el('div', {}, el('h1', {}, h), el('p', {}, sub)), el('div.pills', {}, right));
const field = (label, input) => el('label.field', {}, el('span', {}, label), input);
const live = () => state.contacts.filter((c) => !c.hidden);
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
    el('p', {}, 'Messenger, Zalo, WhatsApp, Telegram, WeChat, Instagram, Threads, TikTok và Gmail.')), el('div.gate', {}, !byPin && tabs, form, info, reset));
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
    return [el('td', {}, box), el('td', {}, l.user ? el('b', { title: l.user }, l.user) : el('span.dim', {}, l.ok ? 'Chưa đọc được tên' : 'Chưa đăng nhập')), el('td', {}, label), el('td', {}, el('span.status' + (l.ok ? '.ok' : l.on ? '.todo' : ''), {}, l.ok ? 'Đã kết nối' : l.on ? 'Cần đăng nhập' : 'Chưa mở')), el('td' + (unreadOf(l.id) ? '' : '.dim'), {}, l.ok ? String(unreadOf(l.id)) : ''),
      el('td.right', {}, l.on && btn(l.ok ? 'Trang gốc' : 'Đăng nhập', () => api.page(l.id), l.ok ? '.link' : '.primary'), btn('Ngắt', () => api.disconnect(l.id), '.link.danger'))];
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

function contactForm(c, inContacts) {
  const marked = c.accounts.filter((a) => a.platform !== 'gmail' && rowOf(a.id)).map((a) => a.id);
  const input = (f, label, tag = 'input', more = {}) => {
    const i = el(tag, { ...more, value: c[f] || '', onchange: () => { c[f] = i.value; api.updateContact({ id: c.id, [f]: i.value }); } });
    return field(label, i);
  };
  return el('div.contact', {},
    input('name', 'Tên'), input('phone', 'Điện thoại', 'input', { type: 'tel' }), input('email', 'Email', 'input', { type: 'email' }), input('address', 'Địa chỉ'), input('social', 'MXH khác', 'input', { placeholder: 'Link hoặc tên tài khoản' }), input('work', 'Công việc'), input('birthday', 'Sinh nhật', 'input', { type: 'date' }), input('note', 'Ghi chú', 'textarea'),
    marked.length > 0 && inContacts && [el('h3', {}, 'Nhãn'), labelPicker(marked)],
    el('h3', {}, 'Tài khoản'),
    c.accounts.map((a) => el('div.acc', {}, icon(a.platform), el('span', {}, a.name, via(state.links, a.id) && el('small', {}, 'Qua ' + via(state.links, a.id))), btn('Nhắn', () => api.open(a.id), '.link'),
      c.accounts.length > 1 && btn('Tách', () => api.splitContact({ id: c.id, account: a.id }), '.link'))),
    !c.accounts.length && el('p.dim', {}, 'Chưa gắn với nền tảng nào. Gộp với một liên hệ có sẵn để nhắn từ đây.'),
    live().length > 1 && btn('Gộp với liên hệ khác…', () => api.pickMerge(c.id), '.ghost.wide'));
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

function mergeView() {
  const c = state.contacts.find((x) => x.id === state.merge);
  const back = btn('Quay lại', () => api.endMerge(), '.ghost');
  const opening = mergeFor !== state.merge;
  if (opening) { mergeFor = state.merge; mergeQuery = mergeLink = ''; }
  if (!c) return el('div.sheet', {}, title('Gộp liên hệ', 'Liên hệ này không còn trong danh bạ', back));
  const typing = document.activeElement?.type === 'search', same = (o) => fold(o.name) === fold(c.name);
  const search = el('input', { type: 'search', value: mergeQuery, placeholder: 'Tìm tên, điện thoại, email', 'aria-label': 'Tìm liên hệ để gộp', oninput: () => { mergeQuery = search.value; fill(); } });
  const sel = el('select', { 'aria-label': 'Lọc theo tài khoản', onchange: () => { mergeLink = sel.value; fill(); } }, el('option', { value: '' }, 'Mọi tài khoản'), state.links.map((l) => el('option', { value: l.id }, l.label)));
  sel.value = mergeLink;
  const body = el('tbody'), linkOf = (a) => a.id.split(':')[0];
  const mine = (a) => { const l = state.links.find((x) => x.id === linkOf(a)); return l ? l.short : 'Đã ngắt kết nối'; };
  // Mỗi tài khoản của liên hệ là một dòng, cột nền tảng và cột tài khoản thẳng hàng nhau.
  const lines = (o, show) => el('td', {}, o.accounts.length ? o.accounts.map((a) => el('div.line', {}, show(a))) : el('div.line.dim', {}, 'Thêm tay'));
  const fill = () => {
    const q = fold(mergeQuery.trim());
    const list = live().filter((o) => o !== c && (!mergeLink || o.accounts.some((a) => linkOf(a) === mergeLink)) && fold([o.name, o.phone, o.email, ...o.accounts.map((a) => a.name)].filter(Boolean).join('\n')).includes(q))
      .sort((a, b) => same(b) - same(a) || a.name.localeCompare(b.name, 'vi')); // người trùng tên lên đầu
    body.replaceChildren(...list.map((o) => el('tr', {},
      el('td', {}, el('div.who', {}, faceOf(o), el('span.name', { title: o.name }, o.name), same(o) && el('small', {}, 'Trùng tên'))),
      lines(o, (a) => [icon(a.platform), LABELS[a.platform]]), lines(o, mine), el('td', {}, o.phone), el('td', { title: o.email }, o.email),
      el('td.right', {}, btn('Gộp', () => { if (confirm(`Gộp "${o.name}" vào "${c.name}"? Hai bên sẽ thành một liên hệ.`)) api.endMerge(o.id); }, '.ghost')))));
    if (!list.length) body.append(el('tr', {}, el('td.dim', { colSpan: 6 }, 'Không có liên hệ phù hợp.')));
  };
  fill();
  if (typing || opening) setTimeout(() => search.focus());
  return el('div.sheet', {}, title(`Gộp với ${c.name}`, 'Chọn liên hệ là cùng một người', search, sel, back),
    el('table.people.merge', {}, el('thead', {}, el('tr', {}, ['Tên', 'Nền tảng', 'Tài khoản của bạn', 'Điện thoại', 'Email', ''].map((h) => el('th', {}, h)))), body));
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
    const list = live().filter((c) => (!contactFilter || c.accounts.some((a) => a.platform === contactFilter)) && fold([c.name, c.phone, c.email, c.address, c.social, c.work, c.note, ...labelsOf(c)].filter(Boolean).join(' ')).includes(q)).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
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
    if (!list.length) body.append(el('tr', {}, el('td.dim', { colSpan: 5 }, live().length ? 'Không có liên hệ phù hợp.' : 'Danh bạ tự thêm người khi app đọc được hội thoại.')));
  };
  fill(); show();
  if (typing) setTimeout(() => search.focus());
  return el('div.sheet', {},
    title('Danh bạ', `${live().length} liên hệ`, bulk, search, sel, btn('Thêm liên hệ', async () => { contactId = await api.newContact(); drawn.view = ''; render(); }, '.primary')),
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
const drafts = {}; // nội dung hẹn giờ đang soạn, giữ lại khi khung được vẽ lại
function scheduleForm(row) {
  if (row.platform === 'gmail') return el('p.dim', {}, 'Gmail có sẵn Lên lịch gửi, ở mũi tên cạnh nút Gửi.');
  const d = drafts[row.id] ||= { text: '', at: '' };
  const text = el('textarea', { value: d.text, required: true, placeholder: 'Nội dung', 'aria-label': 'Nội dung hẹn giờ', oninput: () => { d.text = text.value; } });
  const at = el('input', { type: 'datetime-local', value: d.at, required: true, 'aria-label': 'Giờ gửi', oninput: () => { d.at = at.value; } });
  return el('form.later', { onsubmit: async (e) => { e.preventDefault(); const kept = drafts[row.id]; delete drafts[row.id]; if (!await api.addSchedule({ to: row.id, text: text.value, at: +new Date(at.value) })) drafts[row.id] = kept; } },
    state.schedule.filter((s) => s.to === row.id && s.status === 'wait').map((s) => el('div.acc', {}, el('span', {}), el('span', { title: s.text }, when(s.at), el('small', {}, s.text)), btn('Hủy', () => api.removeSchedule(s.id), '.link.danger'))),
    text, at, el('button.ghost', { type: 'submit' }, 'Hẹn giờ'));
}

const STATUS = { wait: 'Đang chờ', sending: 'Đang gửi', sent: 'Đã gửi', missed: 'Bị lỡ', failed: 'Chưa gửi được' };
function scheduleList() {
  const list = [...state.schedule].sort((a, b) => (b.status === 'wait') - (a.status === 'wait') || a.at - b.at);
  return [el('h2', {}, 'Tin hẹn giờ'), list.length ? list.map((s) => el('div.job', {}, el('div', {}, el('b', {}, s.name), el('p', { title: s.text }, s.text), el('small', {}, `${when(s.at)} · ${STATUS[s.status]}${s.error ? ': ' + s.error : ''}`)),
    !['sending', 'sent'].includes(s.status) && btn('Gửi ngay', () => api.sendNow(s.id), '.link'), s.status !== 'sending' && btn(s.status === 'wait' ? 'Hủy' : 'Xóa', () => api.removeSchedule(s.id), '.link.danger')))
    : el('p', {}, 'Chưa có tin nào. Mở một hội thoại rồi dùng mục Hẹn giờ gửi ở khung bên phải.')];
}

function autoForm() {
  const c = state.auto, on = el('input', { type: 'checkbox', checked: c.on });
  const links = state.links.filter((l) => l.platform !== 'gmail').map((l) => [l.id, el('input', { type: 'checkbox', checked: c.links.includes(l.id) }), l]);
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
  el('p', {}, 'Không trả lời trong nhóm và Gmail, tối đa 20 tin mỗi giờ. Nền tảng có thể hạn chế tài khoản gửi tin tự động, nên chỉ bật khi cần.'),
  el('button.primary', { type: 'submit' }, 'Lưu'));
}

function autoView() {
  delete drawn.jobs; delete drawn.autobox;
  return el('div.sheet', {}, title('Tự động', 'Chỉ chạy khi app đang mở và máy không ngủ, kể cả lúc app đang khóa'), el('div.cols.even', {}, el('section', { id: 'jobs' }), el('section', { id: 'autobox' })));
}

function panelView(row) {
  const c = contactOf(row.person);
  const act = (on, yes, no, patch, disabled) => el('button', { type: 'button', disabled: !!disabled, 'aria-pressed': String(on), onclick: () => api.mark({ id: row.id, ...patch }) }, on ? yes : no);
  return [el('div.hero', {}, avatar(row.name, row.avatar, row.faces), el('div', {}, el('b', {}, c?.name || row.name), el('small', {}, state.links.find((l) => l.id === row.link)?.label))),
    el('div.acts', {}, act(row.pin, 'Bỏ ghim', 'Ghim', { pin: !row.pin }), act(row.star, 'Bỏ sao', 'Gắn sao', { star: !row.star }), act(row.marked, 'Bỏ chưa đọc', 'Chưa đọc', { unread: !row.marked }, row.unread && !row.marked)),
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
  $('notice').textContent = locked ? '' : s.notice;
  draw($('actions'), [s.section, s.panel, s.active?.link, s.links?.map((l) => l.label)], () => s.section === 'chat' ? btn(s.panel ? 'Ẩn thông tin' : 'Hiện thông tin', () => api.togglePanel())
    : s.section === 'page' ? [btn('Về hộp thư của ' + s.links.find((l) => l.id === s.active.link).label, () => api.reload()), btn('Kết nối', () => api.section('home')), btn('Vào hộp thư chung', () => api.section('chat'))] : null);
  if (locked) {
    if (drawn.view !== JSON.stringify(['auth', s.hasAccount, s.need])) { drawn = {}; picks = null; known = new Set(); $('panel').replaceChildren(); }
    draw($('view'), ['auth', s.hasAccount, s.need], authView);
    document.querySelectorAll('.autherr').forEach((p) => { p.textContent = s.notice; });
    return;
  }
  const shape = s.contacts.map((c) => [c.id, c.hidden, c.accounts]);
  if (s.section === 'page' && s.waiting) draw($('view'), ['waiting', s.waiting], waitingView);
  else if (s.section === 'home') draw($('view'), ['home', s.links, s.rows, s.name, live().length], homeView);
  else if (s.section === 'overview') draw($('view'), ['overview', s.links, s.rows, s.schedule], overviewView);
  else if (s.section === 'contacts') draw($('view'), ['contacts', shape, s.labels, s.rows.map((r) => r.labels.length && [r.id, r.labels]), s.rows.filter((r) => r.avatar || r.faces?.length).length], contactsView);
  else if (s.section === 'merge') draw($('view'), ['merge', s.merge, shape, s.links.map((l) => [l.id, l.label])], mergeView);
  else if (s.section === 'code') draw($('view'), ['code', s.code], codeView);
  else if (s.section === 'templates') draw($('view'), ['templates', s.templates], templatesView);
  else if (s.section === 'auto') {
    draw($('view'), ['auto'], autoView);
    draw($('jobs'), s.schedule, scheduleList);
    draw($('autobox'), [s.auto, s.labels, s.links.map((l) => [l.id, l.label])], autoForm);
  } else if (s.section === 'account') draw($('view'), ['account', s.name, s.username, s.email, s.phone, s.birthday, s.address, s.work, s.avatar, s.avatarAuto, s.pinAfter, s.passAfter], accountView);
  else if (s.waiting) draw($('view'), ['waiting', s.waiting], waitingView);
  else if (s.ghost) draw($('view'), ['ghost', s.active.id, s.ghost], ghostView);
  else draw($('view'), ['chat'], () => el('div.blank', {}, icon('chat'), el('h1', {}, 'Chọn một hội thoại'), el('p', {}, 'Tin nhắn từ mọi nền tảng nằm ở danh sách bên trái.')));
  const row = withPanel && s.active && s.rows.find((r) => r.id === s.active.id);
  if (!withPanel || !s.active) draw($('panel'), ['none'], () => withPanel && el('p.dim', {}, 'Thông tin liên hệ và câu mẫu sẽ hiện ở đây.'));
  else if (row && picking === row.id) draw($('panel'), ['templates', row.id, s.templates], templatePicker);
  else if (row) draw($('panel'), [row.id, row.name, shape, s.links, s.labels, row.labels, row.pin, row.star, row.marked, row.unread, s.schedule], () => panelView(row));
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && picking) { picking = ''; render(); } });
api.onState((s) => { state = s; render(); });
api.refresh();
