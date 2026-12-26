let state, menuOpen = false, filter = '', mode = 'all', last = '';
$('qi').append(icon('search'));

function render() {
  if (!state || state.section === 'auth') { last = filter = ''; menuOpen = false; $('list').replaceChildren(); return; }
  const snap = JSON.stringify([state.section, state.name, state.avatar, state.links, state.rows, state.labels, state.active, filter, menuOpen, mode, $('q').value]);
  if (snap === last) return; // không vẽ lại khi không có gì đổi, tránh mất focus và nháy
  last = snap;
  if (!state.links.some((l) => 'link:' + l.id === filter) && !state.labels.some((l) => 'label:' + l === filter)) filter = '';
  const count = (test) => state.rows.filter((r) => r.unread && test(r)).length;
  const options = [
    ['', icon('chat'), 'Tất cả tài khoản', count(() => true)],
    ...state.links.map((l) => ['link:' + l.id, icon(l.platform), l.label, count((r) => r.link === l.id)]),
    ...state.labels.map((l, i) => ['label:' + l, el('i.sq.c' + i % 6), l, count((r) => r.labels.includes(l))]),
  ];
  const [, mark, name] = options.find(([v]) => v === filter);
  $('pf').replaceChildren(mark.cloneNode(true), el('span', {}, name), icon('down'));
  $('pf').setAttribute('aria-expanded', menuOpen);
  $('menu').hidden = !menuOpen;
  $('menu').replaceChildren(...options.flatMap(([v, pic, text, n]) => [
    v === 'label:' + state.labels[0] && el('p', {}, 'Nhãn'),
    el('button', { type: 'button', 'aria-current': String(v === filter), onclick: () => { filter = v; toggleMenu(false); $('pf').focus(); } }, pic, el('span', {}, text), n > 0 && el('b', {}, String(n))),
  ]).filter(Boolean));
  const unread = state.rows.filter((r) => r.unread).length;
  const item = (id, label, n) => el('button', { type: 'button', title: label, 'aria-current': String(state.section === id), onclick: () => api.section(id) },
    icon(id), el('span', {}, label), n > 0 && el('b.badge', {}, n > 99 ? '99+' : String(n)));
  $('rail').replaceChildren(
    item('chat', 'Tin nhắn', unread), item('overview', 'Tổng quan'), item('contacts', 'Danh bạ'), item('templates', 'Câu mẫu'), item('auto', 'Tự động'), item('home', 'Kết nối'),
    el('button.lock', { type: 'button', title: 'Khóa ngay', onclick: () => api.lock() }, icon('lock'), el('span', {}, 'Khóa')),
    el('button.me', { type: 'button', title: 'Tài khoản', 'aria-label': 'Tài khoản', 'aria-current': String(state.section === 'account'), onclick: () => api.section('account') }, avatar(state.name, state.avatar)));
  for (const m of ['all', 'unread', 'star']) $(m).setAttribute('aria-pressed', mode === m);
  const q = fold($('q').value.trim());
  const rows = state.rows.filter((r) => (!filter || filter === 'link:' + r.link || r.labels.some((l) => filter === 'label:' + l)) && (mode === 'all' || r[mode]) && fold([r.name, r.preview, ...r.labels].join('\n')).includes(q));
  $('list').replaceChildren(...rows.map((r) => el('li', {}, el('button.row' + (r.unread ? '.unread' : ''),
    { type: 'button', 'aria-current': String(state.active?.id === r.id), onclick: () => api.open(r.id), oncontextmenu: (e) => { e.preventDefault(); api.rowMenu(r.id); } },
    avatar(r.name, r.avatar, r.faces), el('span.name', {}, r.name), el('span.time', {}, r.pin && icon('pin'), r.star && icon('star'), r.time),
    el('span.pre', {}, r.labels.map((l) => el('i.sq.c' + state.labels.indexOf(l) % 6, { title: l, role: 'img', 'aria-label': 'Nhãn ' + l })), r.preview), el('span.via', { title: state.links.find((l) => l.id === r.link)?.label || LABELS[r.platform] }, el('span', {}, via(state.links, r.link)), icon(r.platform))))));
  if (!rows.length) $('list').append(el('li.empty', {}, state.rows.length ? 'Không có hội thoại phù hợp.' : 'Chưa đọc được hội thoại nào. Vào Kết nối để thêm tài khoản.'));
  // App chỉ biết tin mới nhất của mỗi hội thoại; tin cũ hơn thì nhờ ô tìm kiếm của chính nền tảng.
  const on = state.links.filter((l) => l.on), text = $('q').value.trim();
  if (text && on.length) $('list').append(el('li.more', {}, el('p', {}, 'Tìm trong tin nhắn cũ'), on.map((l) => el('button', { type: 'button', onclick: () => api.searchIn({ link: l.id, q: text }) }, icon(l.platform), el('span', {}, l.label)))));
}
$('q').oninput = render;
for (const m of ['all', 'unread', 'star']) $(m).onclick = () => { mode = m; render(); };
function toggleMenu(open) {
  if (menuOpen === open) return;
  menuOpen = open;
  render();
}
$('pf').onclick = () => toggleMenu(!menuOpen);
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#menu, #pf')) toggleMenu(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menuOpen) { toggleMenu(false); $('pf').focus(); } });
window.addEventListener('blur', () => toggleMenu(false)); // bấm sang vùng khác của app
api.onState((s) => { state = s; render(); });
api.refresh();
