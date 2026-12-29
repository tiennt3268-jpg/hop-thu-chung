// Gộp kết quả quét mới vào trí nhớ `seen`; trả về các dòng kèm mốc thời gian và cờ `fresh` (vừa có tin mới).
module.exports = function merge(link, rows, seen, now = Date.now()) {
  const out = rows.map((row0, i) => {
    const r = row0.ts === null ? row0 : { ...row0, ts: row0.ts - i * 20 }; // cùng nhãn "6 giờ" thì giữ thứ tự của nền tảng
    const id = link.id + ':' + r.key;
    const old = seen.get(id);
    if (r.idle) return { ...r, id, link: link.id, platform: link.platform, fresh: false };
    const changed = !old || old.preview !== r.preview || (r.unread && !old.unread);
    // Nhãn "2 giờ" chỉ là cận trên của thời điểm thật, nên khi tin không đổi thì giữ mốc nhỏ nhất.
    const ts = changed ? r.ts ?? (old ? now : 0) : Math.min(old.ts || Infinity, r.ts ?? Infinity);
    const row = { ...r, id, link: link.id, platform: link.platform, ts: Number.isFinite(ts) ? ts : 0 };
    seen.set(id, row);
    return { ...row, fresh: changed && r.unread && row.ts > now - 10 * 60e3 };
  });
  // Dòng không ghi giờ hoặc chỉ có trạng thái hoạt động thì không biết giờ: xếp theo vị trí của nó trên nền tảng, ngay trên dòng có giờ liền sau.
  // shortcut: nếu nó đang được ghim ở nền tảng thì vị trí này chỉ là gần đúng
  for (let i = out.length - 1; i >= 0; i--) {
    const r = out[i], old = seen.get(r.id);
    if (!r.idle && r.ts) continue;
    const near = out[i + 1]?.ts ? out[i + 1].ts + 10 : (out.slice(0, i).findLast((o) => o.ts)?.ts || 10) - 10;
    r.ts = old && !old.idle && old.ts ? old.ts : near;
    const { fresh, ...row } = r;
    seen.set(r.id, !old || old.idle || !r.idle ? row : { ...old, unread: r.unread }); // giữ lại tin thật đã thấy
  }
  return out;
};

// Nền tảng chỉ vẽ khoảng chục dòng đang nhìn thấy, nên nhớ mọi hội thoại đã thấy (known) và cập nhật bằng các dòng vừa đọc.
// Trang không có mã người dùng thì mã gồm tên và ảnh: ảnh tải xong làm đổi mã, bỏ dòng cũ để không hiện hai lần.
// shortcut: đọc hoặc xóa hội thoại ở thiết bị khác thì dòng ngoài khung chỉ cập nhật khi mở lại tài khoản
module.exports.keep = function keep(known, rows) {
  const now = new Set(rows.map((r) => r.id));
  for (const [id, k] of known) {
    if (!now.has(id) && id.includes('|') && rows.some((r) => r.name === k.name && r.id.includes('|') && (id.endsWith('|') || (k.preview && r.preview === k.preview)))) known.delete(id);
  }
  for (const r of rows) known.set(r.id, r);
};
