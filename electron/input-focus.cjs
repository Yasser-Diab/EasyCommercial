'use strict'
function register({ipcMain,dialog,windowForApp}) {
  let showing = false
  function owner(event) {
    const win = windowForApp()
    return win && !win.isDestroyed() && event.sender === win.webContents &&
      event.senderFrame && event.senderFrame === win.webContents.mainFrame ? win : null
  }
  function repair(win) {
    if (!win || win.isDestroyed() || !win.isVisible() || !win.isFocused() ||
        win.isMinimized() || !win.isEnabled() || showing || win.webContents.isDestroyed()) return false
    win.webContents.focus()
    return true
  }
  ipcMain.handle('restore-input-focus', event => repair(owner(event)))
  ipcMain.on('ec-input-dialog', (event, kind, message, ar) => {
    const win = owner(event)
    if (!win || showing || typeof message !== 'string' || !['confirm','alert'].includes(kind)) {
      event.returnValue = false
      return
    }
    const confirm = kind === 'confirm'
    const buttons = confirm ? (ar ? ['إلغاء','تأكيد'] : ['Cancel','Confirm']) : [ar ? 'موافق' : 'OK']
    showing = true
    // Chromium's JS dialogs can leave the editor unable to receive keys on
    // Windows. Keep the app's event loop live while the sender waits for a reply.
    const finish = result => {
      showing = false
      try { repair(win) } finally { event.returnValue = result }
    }
    Promise.resolve().then(() => dialog.showMessageBox(win, {
      type:confirm?'question':'info',title:'EasyCommercial',message,buttons,
      cancelId:0,defaultId:0,noLink:true
    })).then(({response})=>finish(response===1),()=>finish(false))
  })
}
module.exports = {register}
