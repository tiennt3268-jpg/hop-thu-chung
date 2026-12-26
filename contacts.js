// Danh bạ đa nền tảng: một người (contact) có thể gắn với nhiều tài khoản (account).
const { randomUUID } = require('node:crypto');
const DETAILS = ['phone', 'email', 'address', 'social', 'work', 'birthday'];
const FIELDS = ['name', ...DETAILS, 'note'];

const create = (name, accounts = []) => ({ id: randomUUID(), name, ...Object.fromEntries(DETAILS.map((f) => [f, ''])), note: '', accounts });
const linkId = (accountId) => accountId.split(':')[0]; // tài khoản mạng xã hội của bạn mà liên hệ này nhắn tới
const owner = (list, accountId) => list.find((c) => c.accounts.some((a) => a.id === accountId));

// Tự thêm người vừa thấy trong danh sách chat; trả về true nếu danh bạ thay đổi.
// Gmail không tự thêm, nếu không danh bạ sẽ đầy thư quảng cáo.
function absorb(list, rows, moved) {
  const present = new Set(rows.map((r) => r.person));
  let changed = false;
  for (const r of rows) {
    if (r.platform === 'gmail' || owner(list, r.person)) continue;
    // shortcut: đổi ảnh đại diện làm đổi mã ở trang không có mã người dùng, nên nối lại theo tên; hai người trùng tên có thể nhầm
    const same = list.flatMap((c) => c.accounts).filter((a) => linkId(a.id) === linkId(r.person) && a.name === r.name && !present.has(a.id));
    if (same.length === 1) { moved?.(same[0].id, r.person); same[0].id = r.person; }
    else list.push(create(r.name, [{ id: r.person, platform: r.platform, name: r.name }]));
    changed = true;
  }
  return changed;
}

function save(list, row) {
  const c = owner(list, row.person);
  if (c) delete c.hidden;
  else list.push(create(row.name, [{ id: row.person, platform: row.platform, name: row.name }]));
}

function update(list, { id, ...patch }) {
  const c = list.find((x) => x.id === id);
  if (!c) return;
  for (const f of FIELDS) if (typeof patch[f] === 'string') c[f] = patch[f].trim();
  c.name ||= c.accounts[0]?.name || 'Chưa đặt tên';
}

function join(list, { id, other }) {
  const a = list.find((c) => c.id === id), b = list.find((c) => c.id === other);
  if (!a || !b || a === b) return;
  a.accounts.push(...b.accounts);
  for (const f of DETAILS) a[f] ||= b[f] || '';
  // Hai giá trị khác nhau thì giữ giá trị bị thay trong ghi chú, không để mất.
  const lost = DETAILS.filter((f) => b[f] && b[f] !== a[f]).map((f) => b[f]);
  a.note = [a.note, b.note, ...lost].filter(Boolean).join('\n');
  list.splice(list.indexOf(b), 1);
}

function split(list, { id, account }) {
  const c = list.find((x) => x.id === id);
  if (!c || c.accounts.length < 2) return;
  const i = c.accounts.findIndex((a) => a.id === account);
  if (i >= 0) { const [a] = c.accounts.splice(i, 1); list.push(create(a.name, [a])); }
}

// Người có tài khoản chat thì chỉ ẩn, nếu xóa hẳn thì lượt quét sau sẽ tự thêm lại.
function remove(list, id) {
  const c = list.find((x) => x.id === id);
  if (c?.accounts.length) c.hidden = true;
  else if (c) list.splice(list.indexOf(c), 1);
}

// Các bản trước 1.4 ghép nhầm giờ vào tên ("Lan 6 giờ"). Bỏ các liên hệ hỏng chưa được sửa tay (lượt quét sau tự thêm lại), còn lại thì sửa tên.
const AGO = / \d+ (giây|phút|giờ|ngày|tuần|tháng|năm)(?=\||$)/;
const tidy = (text) => text.replace(AGO, '');
function repair(list) {
  return list.filter((c) => !(AGO.test(c.name) && c.accounts.length === 1 && !DETAILS.some((f) => c[f]) && !c.note))
    .map((c) => ({ ...c, name: tidy(c.name), accounts: c.accounts.map((a) => ({ ...a, id: tidy(a.id), name: tidy(a.name) })) }));
}

module.exports = { tidy, repair, create, absorb, save, update, join, split, remove };
