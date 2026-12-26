// Thanh tiêu đề nằm riêng một lớp trên cùng, để che thanh ngang của trang nền tảng bên dưới.
let last = '';
api.onState((s) => {
  const key = JSON.stringify([s.section, s.panel, s.notice, s.active?.link, s.links?.map((l) => l.label)]);
  if (key === last) return;
  last = key;
  $('notice').textContent = s.section === 'auth' ? '' : s.notice;
  $('actions').replaceChildren(...(s.section === 'chat' ? [btn(s.panel ? 'Ẩn thông tin' : 'Hiện thông tin', () => api.togglePanel())]
    : s.section === 'page' ? [btn('Về hộp thư của ' + s.links.find((l) => l.id === s.active.link).label, () => api.reload()), btn('Kết nối', () => api.section('home')), btn('Vào hộp thư chung', () => api.section('chat'))] : []));
});
api.refresh();
