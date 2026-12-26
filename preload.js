const { contextBridge, ipcRenderer } = require('electron');
const api = { onState: (cb) => ipcRenderer.on('state', (_e, s) => cb(s)) };
for (const ch of ['refresh', 'signup', 'unlock', 'usePassword', 'recover', 'newCode', 'codeSaved', 'touch', 'lock', 'logout', 'updateAccount', 'disconnect', 'section', 'start', 'addLink', 'renameLink', 'setAvatar', 'syncAvatar', 'page', 'reload', 'open', 'insert', 'togglePanel', 'saveTemplates',
  'mark', 'reveal', 'showPage', 'addLabel', 'removeLabel', 'searchIn', 'addSchedule', 'sendNow', 'removeSchedule', 'saveAuto',
  'saveContact', 'newContact', 'updateContact', 'pickMerge', 'endMerge', 'updateProfile', 'splitContact', 'removeContact']) {
  api[ch] = (arg) => ipcRenderer.invoke(ch, arg);
}
contextBridge.exposeInMainWorld('api', api);
