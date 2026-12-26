const LABELS = { facebook: 'Messenger', zalo: 'Zalo', whatsapp: 'WhatsApp', telegram: 'Telegram', wechat: 'WeChat', instagram: 'Instagram', threads: 'Threads', tiktok: 'TikTok', gmail: 'Gmail' };
const $ = (id) => document.getElementById(id);

// el('div.card', { title: 'x', onclick }, con1, 'chữ', ...)
function el(spec, props = {}, ...kids) {
  const [tag, ...cls] = spec.split('.');
  const e = document.createElement(tag);
  e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props)) k.includes('-') ? e.setAttribute(k, v) : (e[k] = v);
  e.append(...kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false));
  return e;
}
const btn = (text, onclick, cls = '') => el('button' + cls, { type: 'button', onclick }, text);

function icon(name) {
  const s = el('span.icon' + (LABELS[name] ? '.logo.' + name : '.i-' + name), { 'aria-hidden': 'true' });
  s.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[name]}</svg>`; // ICONS là hằng số trong icons.js
  return s;
}
const loaded = new Set(); // ảnh đã hiện một lần thì vẽ lại ngay, không chớp chữ cái
function avatar(name, src, faces = []) {
  const pic = el('span.pic', {}, [...name][0] || '?');
  if (src) {
    const img = el('img', { alt: '' });
    img.onload = () => { loaded.add(src); pic.replaceChildren(img); };
    if (loaded.has(src)) { img.decoding = 'sync'; pic.replaceChildren(img); }
    img.src = src;
  }
  else if (faces.length) {
    pic.replaceChildren(...faces.map((f) => el('img', { alt: '', src: f })));
    pic.classList.add('group');
  }
  return el('span.avatar', {}, pic);
}
// Tài khoản của bạn mà hội thoại/liên hệ này thuộc về; chỉ ghi khi nền tảng đó có từ hai tài khoản.
function via(links, id) {
  const own = links.find((l) => l.id === id.split(':')[0]);
  return own && links.filter((l) => l.platform === own.platform).length > 1 ? own.short : '';
}
const fold = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd'); // tìm không cần dấu
