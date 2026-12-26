let state, menuOpen = false, filter = '', mode = 'all', last = '', bar = '', kept = new Map(), more = null; // more: menu … đang mở { id, y, labels }; kept: các dòng đang hiện, dòng nào không đổi thì dùng lại
// Chỉ chèn phần tử lệch chỗ: thay cả danh sách sẽ mất cú bấm đang dở và làm ảnh chớp.
function place(box, nodes) {
  nodes.forEach((n, i) => { if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null); });
  while (box.children.length > nodes.length) box.lastChild.remove();
}
$('qi').append(icon('search'));

function render() {
  if (!state || state.section === 'auth') { last = bar = filter = ''; kept = new Map(); menuOpen = false; showMore(null); $('list').replaceChildren(); return; }
  const snap = JSON.stringify([state.section, state.name, state.avatar, state.links, state.rows, state.labels, state.active, filter, menuOpen, mode, $('q').value]);
  if (snap === last) return; // không vẽ lại khi không có gì đổi, tránh mất focus và nháy
  last = snap;
  if (!state.links.some((l) => 'link:' + l.id === filter) && !state.labels.some((l) => 'label:' + l === filter) && !(filter === 'hidden' && state.rows.some((r) => r.hide))) filter = '';
  if (more) showMore({ ...more, keys: false });
  const count = (test) => state.rows.filter((r) => r.unread && test(r)).length;
  const options = [
    ['', icon('chat'), 'Tất cả tài khoản', count(() => true)],
    ...state.links.map((l) => ['link:' + l.id, icon(l.platform), l.label, count((r) => r.link === l.id)]),
    ...state.labels.map((l, i) => ['label:' + l, el('i.sq.c' + i % 6), l, count((r) => r.labels.includes(l))]),
    ...(state.rows.some((r) => r.hide) ? [['hidden', icon('lock'), 'Trò chuyện đã ẩn', 0]] : []),
  ];
  const unread = state.rows.filter((r) => r.unread).length;
  const top = JSON.stringify([state.section, state.name, state.avatar, state.links, state.labels, filter, menuOpen, unread, options.map((o) => [o[0], o[3]])]);
  if (top !== bar) { bar = top; drawTop(options, unread); }
  drawList();
}
function drawTop(options, unread) {
  const [, mark, name] = options.find(([v]) => v === filter);
  $('pf').replaceChildren(mark.cloneNode(true), el('span', {}, name), icon('down'));
  $('pf').setAttribute('aria-expanded', menuOpen);
  $('menu').hidden = !menuOpen;
  $('menu').replaceChildren(...options.flatMap(([v, pic, text, n]) => [
    v === 'label:' + state.labels[0] && el('p', {}, 'Nhãn'),
    el('button', { type: 'button', 'aria-current': String(v === filter), onclick: () => { filter = v; toggleMenu(false); $('pf').focus(); } }, pic, el('span', {}, text), n > 0 && el('b', {}, String(n))),
  ]).filter(Boolean));
  const item = (id, label, n) => el('button', { type: 'button', title: label, 'aria-current': String(state.section === id || (id === 'contacts' && ['sync', 'merge'].includes(state.section))), onclick: () => api.section(id) },
    icon(id), el('span', {}, label), n > 0 && el('b.badge', {}, n > 99 ? '99+' : String(n)));
  $('rail').replaceChildren(
    item('chat', 'Tin nhắn', unread), item('overview', 'Tổng quan'), item('contacts', 'Danh bạ'), item('templates', 'Câu mẫu'), item('auto', 'Tự động'), item('home', 'Kết nối'),
    el('button.lock', { type: 'button', title: 'Khóa ngay', onclick: () => api.lock() }, icon('lock'), el('span', {}, 'Khóa')),
    el('button.me', { type: 'button', title: 'Tài khoản', 'aria-label': 'Tài khoản', 'aria-current': String(state.section === 'account'), onclick: () => api.section('account') }, avatar(state.name, state.avatar)));
}
function drawList() {
  for (const m of ['all', 'unread', 'star']) $(m).setAttribute('aria-pressed', mode === m);
  const q = fold($('q').value.trim());
  const rows = state.rows.filter((r) => r.hide === (filter === 'hidden') && (!filter || filter === 'hidden' || filter === 'link:' + r.link || r.labels.some((l) => filter === 'label:' + l)) && (mode === 'all' || r[mode]) && fold([r.name, r.preview, ...r.labels].join('\n')).includes(q));
  const next = new Map();
  const nodes = rows.map((r) => {
    const { ts, fresh, ...shown } = r;
    const key = JSON.stringify([shown, state.active?.id === r.id, state.labels, state.links]);
    const old = kept.get(r.id), node = old?.key === key ? old.node : rowNode(r);
    next.set(r.id, { key, node });
    return node;
  });
  kept = next;
  // Tài khoản đã mở mà chưa có hội thoại nào: nói rõ, để không tưởng app bỏ sót.
  if (!filter) nodes.unshift(...state.links.filter((l) => l.on && !l.got).map((l) => el('li.wait-link', {}, icon(l.platform), el('span', {}, `Đang chờ hội thoại từ ${l.label}`), el('button', { type: 'button', onclick: () => api.page(l.id) }, 'Kiểm tra'))));
  if (!rows.length && nodes.length && !state.rows.length) nodes.push(...Array.from({ length: 6 }, () => el('li.bone', { 'aria-hidden': 'true' }, el('i'), el('span'), el('span'))));
  if (!rows.length && !nodes.length) nodes.push(el('li.empty', {}, state.rows.length ? 'Không có hội thoại phù hợp.' : 'Chưa mở tài khoản nào. Vào Kết nối để bắt đầu.'));
  // App chỉ biết tin mới nhất của mỗi hội thoại; tin cũ hơn thì nhờ ô tìm kiếm của chính nền tảng.
  const on = state.links.filter((l) => l.on), text = $('q').value.trim();
  if (text && on.length) nodes.push(el('li.more', {}, el('p', {}, 'Tìm trong tin nhắn cũ'), on.map((l) => el('button', { type: 'button', onclick: () => api.searchIn({ link: l.id, q: text }) }, icon(l.platform), el('span', {}, l.label)))));
  place($('list'), nodes);
}
const rowNode = (r) => el('li', {}, el('button.row' + (r.unread ? '.unread' : ''),
    { type: 'button', 'aria-current': String(state.active?.id === r.id), onclick: () => api.open(r.id), oncontextmenu: (e) => { e.preventDefault(); showMore({ id: r.id, y: e.clientY }); } },
    avatar(r.name, r.avatar, r.faces), el('span.name', {}, r.name), el('span.time', {}, r.pin && icon('pin'), r.star && icon('star'), r.pass && icon('lock'), r.ghost && icon('ghost'), r.mute && icon('mute'), r.time),
    el('span.pre', {}, r.labels.map((l) => el('i.sq.c' + state.labels.indexOf(l) % 6, { title: l, role: 'img', 'aria-label': 'Nhãn ' + l })), r.preview || r.idle), el('span.via', { title: state.links.find((l) => l.id === r.link)?.label || LABELS[r.platform] }, el('span', {}, via(state.links, r.link)), icon(r.platform))),
  el('button.dots', { type: 'button', title: 'Tùy chọn', 'aria-label': 'Tùy chọn cho ' + r.name, 'aria-haspopup': 'menu', onclick: (e) => showMore(more?.id === r.id ? null : { id: r.id, y: e.currentTarget.getBoundingClientRect().bottom, keys: e.detail === 0 }) }, icon('more')));

// Menu … của một hội thoại. Mọi dấu chỉ nằm trong app, không đổi gì trên nền tảng.
function showMore(next) {
  const r = next && state.rows?.find((x) => x.id === next.id), box = $('rowmenu');
  more = r ? next : null;
  box.hidden = !r;
  if (!r) return box.replaceChildren();
  const item = (text, patch, props = {}) => el('button', { type: 'button', role: 'menuitem', onclick: () => { showMore(null); api.mark({ id: r.id, ...patch }); }, ...props }, el('span', {}, text));
  const group = item('Phân loại', {}, { 'aria-expanded': String(!!more.labels), onclick: () => showMore({ ...more, keys: false, labels: !more.labels }) });
  group.append(icon('down'));
  box.replaceChildren(...[
    item(r.pin ? 'Bỏ ghim hội thoại' : 'Ghim hội thoại', { pin: !r.pin }), item(r.star ? 'Bỏ sao' : 'Gắn sao', { star: !r.star }), el('hr'),
    group, ...(more.labels ? state.labels.map((l, i) => { const b = item(l, { label: l }, { role: 'menuitemcheckbox', 'aria-checked': String(r.labels.includes(l)), onclick: () => api.mark({ id: r.id, label: l }) }); b.prepend(el('i.sq.c' + i % 6)); return b; }) : []),
    more.labels && !state.labels.length && el('p.dim', {}, 'Tạo nhãn ở khung bên phải.'),
    item(r.marked ? 'Bỏ đánh dấu chưa đọc' : 'Đánh dấu chưa đọc', { unread: !r.marked }, { disabled: r.unread && !r.marked }), el('hr'),
    item(r.ghost ? 'Tắt Ghost' : 'Bật Ghost', { ghost: !r.ghost }, { title: 'Đọc trong app mà không báo đã xem trên nền tảng' }), item(r.mute ? 'Bật thông báo' : 'Tắt thông báo', { mute: !r.mute }), item(r.hide ? 'Bỏ ẩn trò chuyện' : 'Ẩn trò chuyện', { hide: !r.hide }),
  ].filter(Boolean));
  if (next.keys) box.querySelector('button').focus(); // mở bằng bàn phím
  box.style.top = Math.max(0, Math.min(more.y, innerHeight - box.offsetHeight - 8)) + 'px';
}
$('q').oninput = render;
$('list').onscroll = () => more && showMore(null);
for (const m of ['all', 'unread', 'star']) $(m).onclick = () => { mode = m; render(); };
function toggleMenu(open) {
  if (menuOpen === open) return;
  menuOpen = open;
  render();
}
$('pf').onclick = () => toggleMenu(!menuOpen);
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#menu, #pf')) toggleMenu(false); if (more && !e.target.closest('#rowmenu, .dots')) showMore(null); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && more) showMore(null); else if (e.key === 'Escape' && menuOpen) { toggleMenu(false); $('pf').focus(); } });
window.addEventListener('blur', () => { toggleMenu(false); showMore(null); }); // bấm sang vùng khác của app
api.onState((s) => { state = s; render(); });
api.refresh();
