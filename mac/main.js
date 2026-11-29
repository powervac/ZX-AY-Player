const { app, BrowserWindow, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

let win = null, pending = process.argv.slice(app.isPackaged ? 1 : 2).find(a => !a.startsWith('-') && fs.existsSync(a)) || null;

async function openFile(p) {
  if (!win) { pending = p; return; }
  try {
    const b64 = fs.readFileSync(p).toString('base64');
    const name = JSON.stringify(path.basename(p));
    await win.webContents.executeJavaScript(
      `(()=>{const s=atob("${b64}"),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return ptLoad(new File([u],${name}));})()`);
  } catch (e) { console.error(e); }
}

function createWindow() {
  win = new BrowserWindow({
    width: 570, height: 632, useContentSize: true, resizable: false, maximizable: false, fullscreenable: false,
    backgroundColor: '#14161a', title: 'ZX AY Player',
    webPreferences: { contextIsolation: true, sandbox: true }
  });
  win.loadFile(path.join(__dirname, 'pt2player.html'));
  win.webContents.once('did-finish-load', () => { if (pending) { const p = pending; pending = null; openFile(p); } });
  win.on('closed', () => { win = null; });
}

app.on('open-file', (e, p) => { e.preventDefault(); openFile(p); });
app.whenReady().then(() => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }
  ]));
  createWindow();
});
app.on('window-all-closed', () => app.quit());
