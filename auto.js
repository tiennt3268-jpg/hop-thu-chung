// Quyết định có tự trả lời một tin vừa đến hay không. Việc gửi nằm ở main.js.
const { MAIL, WORK } = require('./platforms');
const HOUR = 3600e3, MAX_PER_HOUR = 20; // chặn trên để tài khoản không bị nền tảng xem là spam
const DEFAULTS = { on: false, links: [], when: 'always', from: '18:00', to: '08:00', label: '', text: '', rules: [], every: 12 };
const fold = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
const words = (s) => ` ${fold(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

function clean(c) {
  const rules = c.rules.map((r) => ({ words: String(r.words).trim(), text: String(r.text).trim() })).filter((r) => r.words || r.text);
  const out = { on: !!c.on, links: c.links.map(String), when: c.when === 'hours' ? 'hours' : 'always', from: c.from, to: c.to, label: String(c.label), text: String(c.text).trim(), rules, every: Number(c.every) };
  if (rules.some((r) => !r.words || !r.text)) throw new Error('Mỗi dòng từ khóa cần có cả từ khóa và câu trả lời.');
  if (!(out.every >= 1 && out.every <= 720)) throw new Error('Số giờ phải từ 1 đến 720.');
  if (![out.from, out.to].every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t))) throw new Error('Giờ chưa hợp lệ.');
  if (out.on && !out.links.length) throw new Error('Hãy chọn ít nhất một tài khoản.');
  if (out.on && !out.text && !rules.length) throw new Error('Hãy nhập câu trả lời chung hoặc một từ khóa.');
  return out;
}

function inHours({ when, from, to }, now) {
  if (when !== 'hours') return true;
  const d = new Date(now), t = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  return from <= to ? t >= from && t < to : t >= from || t < to; // khung giờ có thể qua nửa đêm
}

// sent: { "<tài khoản>:<tên>|<câu>": mốc gửi }. Trả về { text, key } hoặc null.
function reply(conf, row, labels, sent, now = Date.now()) {
  if (!conf.on || [...MAIL, ...WORK].includes(row.platform) || !conf.links.includes(row.link) || !inHours(conf, now)) return null;
  if (conf.label && !labels.includes(conf.label)) return null;
  // Tin trong nhóm hiện dạng "Tên: nội dung". Thà bỏ sót còn hơn tự nhắn vào nhóm.
  if (/^[^:]{1,40}:\s/.test(row.preview)) return null;
  const said = words(row.preview);
  const rule = conf.rules.find((r) => r.words.split(',').map(words).some((w) => w.trim() && said.includes(w)));
  const text = rule ? rule.text : conf.text, key = `${row.link}:${row.name}|${text}` /* mã hội thoại có thể đổi theo ảnh đại diện, tên thì không */;
  if (!text || now - (sent[key] || 0) < conf.every * HOUR) return null;
  if (Object.values(sent).filter((t) => now - t < HOUR).length >= MAX_PER_HOUR) return null;
  return { text, key };
}

module.exports = { DEFAULTS, clean, reply };
