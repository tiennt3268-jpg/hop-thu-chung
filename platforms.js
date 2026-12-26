// Danh sách nền tảng, dùng chung cho main.js và giao diện.
const LABELS = { facebook: 'Messenger', zalo: 'Zalo', whatsapp: 'WhatsApp', telegram: 'Telegram', wechat: 'WeChat', instagram: 'Instagram', threads: 'Threads', tiktok: 'TikTok', teams: 'Teams', zoom: 'Zoom', slack: 'Slack', gchat: 'Google Chat', lark: 'Lark', gmail: 'Gmail', outlook: 'Outlook' };
const MAIL = ['gmail', 'outlook']; // thư: không hẹn giờ, không tự trả lời
const WORK = ['teams', 'zoom', 'slack', 'gchat', 'lark']; // chưa phân biệt được nhóm với người nên không tự trả lời
if (typeof module !== 'undefined') module.exports = { LABELS, MAIL, WORK };
