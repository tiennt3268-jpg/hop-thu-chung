// Câu mẫu: { title, text }. Bản trước 1.5 chỉ lưu nội dung dạng chữ, khi đó lấy phần đầu nội dung làm tiêu đề.
const DEFAULTS = [
  { title: 'Đã nhận tin', text: 'Chào bạn, mình nhận được tin rồi nhé!' },
  { title: 'Đang bận', text: 'Mình đang bận, lát mình trả lời bạn sau nha.' },
  { title: 'Cảm ơn', text: 'Cảm ơn bạn nhiều!' },
];
const short = (text) => { const line = text.split('\n')[0]; return line.length > 40 ? line.slice(0, 40).trim() + '…' : line; };
function clean(list) {
  return list.map((t) => (typeof t === 'string' ? DEFAULTS.find((d) => d.text === t) || { text: t } : t))
    .map((t) => ({ title: String(t.title || '').trim().slice(0, 60), text: String(t.text || '').trim() }))
    .filter((t) => t.text).map((t) => ({ ...t, title: t.title || short(t.text) }));
}
module.exports = { DEFAULTS, clean };
