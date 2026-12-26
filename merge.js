// Gộp kết quả quét mới vào trí nhớ `seen`; trả về các dòng kèm mốc thời gian và cờ `fresh` (vừa có tin mới).
module.exports = function merge(link, rows, seen, now = Date.now()) {
  return rows.map((row0, i) => {
    const r = row0.ts === null ? row0 : { ...row0, ts: row0.ts - i * 20 }; // cùng nhãn "6 giờ" thì giữ thứ tự của nền tảng
    const id = link.id + ':' + r.key;
    const old = seen.get(id);
    const changed = !old || old.preview !== r.preview || (r.unread && !old.unread);
    // Nhãn "2 giờ" chỉ là cận trên của thời điểm thật, nên khi tin không đổi thì giữ mốc nhỏ nhất.
    const ts = changed ? r.ts ?? (old ? now : 0) : Math.min(old.ts || Infinity, r.ts ?? Infinity);
    const row = { ...r, id, link: link.id, platform: link.platform, ts: Number.isFinite(ts) ? ts : 0 };
    seen.set(id, row);
    return { ...row, fresh: changed && r.unread && row.ts > now - 10 * 60e3 };
  });
};
