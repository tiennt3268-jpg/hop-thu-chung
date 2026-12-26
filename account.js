// Tài khoản của app, chỉ nằm trên máy này. Mật khẩu và mã PIN lưu dạng băm scrypt.
const { randomBytes, scryptSync, timingSafeEqual } = require('node:crypto');
const PASSWORD_RULES = require('./password');

const digest = (text, salt) => scryptSync(String(text || ''), salt, 32);
function secret(text) {
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: digest(text, salt).toString('hex') };
}
const check = (s, text) => timingSafeEqual(digest(text, s.salt), Buffer.from(s.hash, 'hex'));

// Tạo mới (acc rỗng) hoặc sửa; trường để trống thì giữ nguyên. pinAfter tính bằng phút, passAfter bằng giờ, 0 là tắt.
function change(acc, { name, password, pin, pinAfter, passAfter, avatar }) {
  const out = { pinAfter: 5, passAfter: 8, ...acc };
  out.name = String(name || '').trim() || out.name;
  if (!out.name) throw new Error('Hãy nhập tên của bạn.');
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

module.exports = { change, check, due };
