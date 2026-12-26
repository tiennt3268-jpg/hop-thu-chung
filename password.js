// Yêu cầu mật khẩu, dùng chung cho giao diện và phần kiểm tra khi lưu.
const PASSWORD_RULES = [
  ['Ít nhất 8 ký tự', (s) => [...s].length >= 8],
  ['Chữ hoa', (s) => /\p{Lu}/u.test(s)],
  ['Chữ thường', (s) => /\p{Ll}/u.test(s)],
  ['Số', (s) => /\d/.test(s)],
  ['Ký tự đặc biệt', (s) => /[^\p{L}\p{M}\d\s]/u.test(s)],
];
if (typeof module !== 'undefined') module.exports = PASSWORD_RULES;
