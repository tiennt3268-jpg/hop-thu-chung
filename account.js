// Tài khoản của app, chỉ nằm trên máy này. Mật khẩu và mã PIN lưu dạng băm scrypt.
const { randomBytes, scryptSync, timingSafeEqual } = require('node:crypto');
const PASSWORD_RULES = require('./password');

const digest = (text, salt) => scryptSync(String(text || ''), salt, 32);
function secret(text) {
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: digest(text, salt).toString('hex') };
}
const check = (s, text) => timingSafeEqual(digest(text, s.salt), Buffer.from(s.hash, 'hex'));

const plain = (s) => String(s || '').normalize('NFC').trim().toLowerCase();
const phoneOf = (s) => (/^[+\d\s().-]+$/.test(s) ? String(s).replace(/\D/g, '').replace(/^(00)?84(?=\d{9}$)/, '0') : '');
// Đăng nhập bằng tên đăng nhập, email, số điện thoại, hoặc tên hiển thị (tài khoản tạo từ bản cũ chỉ có tên này).
const isMe = (acc, id) => !!plain(id) && ([acc.username, acc.email, plain(acc.name)].includes(plain(id)) || (!!acc.phone && acc.phone === phoneOf(String(id))));

// Mã khôi phục: 16 ký tự ngẫu nhiên (80 bit), bỏ các ký tự dễ nhầm I, L, O, U.
const newCode = () => [...randomBytes(16)].map((b) => '0123456789ABCDEFGHJKMNPQRSTVWXYZ'[b % 32]).join('').replace(/.{4}(?=.)/g, '$&-');
const codeText = (s) => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
const keepCode = (acc, code) => ({ ...acc, recovery: secret(codeText(code)) });
const checkCode = (acc, code) => !!acc.recovery && check(acc.recovery, codeText(code));

// Tạo mới (acc rỗng) hoặc sửa; trường để trống thì giữ nguyên. pinAfter tính bằng phút, passAfter bằng giờ, 0 là tắt.
function change(acc, { name, username, email, phone, birthday, address, work, password, pin, pinAfter, passAfter, avatar }) {
  const out = { pinAfter: 5, passAfter: 8, ...acc };
  out.name = String(name || '').trim() || out.name;
  if (!out.name) throw new Error('Hãy nhập tên của bạn.');
  for (const [k, v, ok, msg] of [
    ['username', username, /^[a-z0-9._]{3,30}$/, 'Tên đăng nhập gồm 3 đến 30 ký tự: chữ không dấu, số, dấu chấm hoặc gạch dưới.'],
    ['email', email, /^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Email chưa đúng.'],
    ['phone', phone, /^\d{8,15}$/, 'Số điện thoại chưa đúng.'],
  ]) {
    if (v === undefined) continue;
    out[k] = k === 'phone' && String(v).trim() ? phoneOf(v) || '?' : plain(v);
    if (out[k] && !ok.test(out[k])) throw new Error(msg);
  }
  for (const [k, v] of Object.entries({ birthday, address, work })) if (v !== undefined) out[k] = String(v).trim().slice(0, 200);
  if (password || !out.pass) {
    const missing = PASSWORD_RULES.filter(([, ok]) => !ok(String(password || ''))).map(([label]) => label.toLowerCase());
    if (missing.length) throw new Error(`Mật khẩu còn thiếu: ${missing.join(', ')}.`);
    out.pass = secret(password);
  }
  if (pin || !out.pin) {
    if (!/^\d{4,8}$/.test(pin || '')) throw new Error('Mã PIN gồm 4 đến 8 chữ số.');
    out.pin = secret(pin);
  }
  for (const [k, v, max] of [['pinAfter', pinAfter, 1440], ['passAfter', passAfter, 720]]) {
    if (v === undefined) continue;
    if (!Number.isInteger(v) || v < 0 || v > max) throw new Error(`Thời gian khóa phải là số nguyên từ 0 đến ${max}.`);
    out[k] = v;
  }
  if (avatar !== undefined) {
    if (avatar && !(/^data:image\/(jpeg|png);base64,[\w+/=]+$/.test(avatar) && avatar.length < 300e3)) throw new Error('Ảnh đại diện không hợp lệ.');
    out.avatar = avatar;
  }
  return out;
}

// Cần khóa kiểu gì ngay lúc này: 'password', 'pin' hoặc null.
function due(acc, passAt, usedAt, now = Date.now()) {
  if (acc.passAfter && now - passAt >= acc.passAfter * 3600e3) return 'password';
  if (acc.pinAfter && now - usedAt >= acc.pinAfter * 60e3) return 'pin';
  return null;
}

module.exports = { change, secret, check, due, isMe, newCode, keepCode, checkCode };
