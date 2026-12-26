// Danh bạ đa nền tảng: một người (contact) có thể gắn với nhiều tài khoản (account).
const { randomUUID } = require('node:crypto');
const DETAILS = ['phone', 'email', 'address', 'social', 'work', 'birthday'];
const FIELDS = ['name', ...DETAILS, 'note'];

const create = (name, accounts = []) => ({ id: randomUUID(), name, ...Object.fromEntries(DETAILS.map((f) => [f, ''])), note: '', banks: [], accounts });
// Ngân hàng và số tài khoản luôn đi thành cặp, thiếu một nửa thì không lưu.
const pairs = (list) => list.map((b) => ({ bank: String(b.bank).trim(), number: String(b.number).trim() })).filter((b, i, all) => b.bank && b.number && all.findIndex((o) => o.bank === b.bank && o.number === b.number) === i);
const linkId = (accountId) => accountId.split(':')[0]; // tài khoản mạng xã hội của bạn mà liên hệ này nhắn tới
const owner = (list, accountId) => list.find((c) => c.accounts.some((a) => a.id === accountId));

// Không tự thêm ai vào danh bạ. Chỉ nối mã cũ sang mã mới khi người đã biết đổi ảnh đại diện (trang không có mã người dùng thì mã gồm tên và ảnh).
// known: { id, name } của mọi người đang có trong danh bạ, dấu và lịch hẹn. seen: các dòng đã thấy từ lúc mở app.
// moved(từ, đến, chắc chắn): chắc chắn khi tin gần nhất cũng khớp, không chỉ trùng tên.
function relink(rows, known, seen, moved) {
  const present = new Set(rows.map((r) => r.person)), ids = new Set(known.map((k) => k.id));
  for (const r of rows) {
    if (r.platform === 'gmail' || !r.person.includes('|') || ids.has(r.person)) continue;
    const same = [...new Set(known.filter((k) => k.name === r.name && k.id.includes('|') && linkId(k.id) === linkId(r.person) && !present.has(k.id)).map((k) => k.id))];
    const old = same.length === 1 && seen.get(same[0]);
    if (same.length !== 1 || (old && old.preview !== r.preview)) continue;
    // shortcut: mã cũ chưa thấy trong phiên này thì chỉ dựa vào tên, hai người trùng tên có thể nhầm; cần mã người dùng thật của nền tảng mới hết
    moved(same[0], r.person, !!old && !!r.preview);
  }
}

function save(list, row) {
  if (!owner(list, row.person)) list.push({ ...create(row.name, [{ id: row.person, platform: row.platform, name: row.name }]), email: row.email || '' });
}

function update(list, { id, ...patch }) {
  const c = list.find((x) => x.id === id);
  if (!c) return;
  for (const f of FIELDS) if (typeof patch[f] === 'string') c[f] = patch[f].trim();
  if (Array.isArray(patch.banks)) c.banks = pairs(patch.banks);
  c.name ||= c.accounts[0]?.name || 'Chưa đặt tên';
}

// a (id) là gốc: giữ tên và thông tin của a, b chỉ điền vào ô a còn trống.
function join(list, { id, other }) {
  const a = list.find((c) => c.id === id), b = list.find((c) => c.id === other);
  if (!a || !b || a === b) return;
  a.accounts.push(...b.accounts);
  a.banks = pairs([...(a.banks || []), ...(b.banks || [])]);
  for (const f of DETAILS) a[f] ||= b[f] || '';
  // Hai giá trị khác nhau thì giữ giá trị bị thay trong ghi chú, không để mất.
  const lost = DETAILS.filter((f) => b[f] && b[f] !== a[f]).map((f) => b[f]);
  if (b.name !== a.name && !b.accounts.some((x) => x.name === b.name)) lost.push(b.name); // tên bạn tự đặt cho b
  a.note = [a.note, b.note, ...lost].filter(Boolean).join('\n');
  list.splice(list.indexOf(b), 1);
}

function split(list, { id, account }) {
  const c = list.find((x) => x.id === id);
  if (!c || c.accounts.length < 2) return;
  const i = c.accounts.findIndex((a) => a.id === account);
  if (i >= 0) { const [a] = c.accounts.splice(i, 1); list.push(create(a.name, [a])); }
}

function remove(list, id) {
  const i = list.findIndex((c) => c.id === id);
  if (i >= 0) list.splice(i, 1);
}

// Các bản trước 1.4 ghép nhầm giờ vào tên ("Lan 6 giờ"). Bỏ các liên hệ hỏng chưa được sửa tay, còn lại thì sửa tên.
const AGO = / \d+ (giây|phút|giờ|ngày|tuần|tháng|năm)(?=\||$)/;
const tidy = (text) => text.replace(AGO, '');
function repair(list) {
  return list.filter((c) => !(AGO.test(c.name) && c.accounts.length === 1 && !DETAILS.some((f) => c[f]) && !c.note))
    .map((c) => ({ ...c, name: tidy(c.name), accounts: c.accounts.map((a) => ({ ...a, id: tidy(a.id), name: tidy(a.name) })) }));
}

module.exports = { tidy, repair, create, relink, save, update, join, split, remove };
