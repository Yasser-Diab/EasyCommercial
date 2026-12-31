// Focus belongs to the latest user interaction, never to a previous screen.
let intent = 0
export const focusIntent = () => intent
export function isEditableFocusTarget(node) {
  return node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement ||
    node instanceof HTMLSelectElement || (node instanceof HTMLElement && node.isContentEditable)
}
export function available(node) {
  return !!node?.isConnected && !node.matches(':disabled') &&
    !node.closest('[hidden],[inert],[aria-hidden="true"]') && !!node.getClientRects().length
}
export function restoreInputInteractivity() {
  // A DOM focus cannot repair the native Chromium view. Only ask a foreground
  // host to repair it. Never move the caret, unlock a modal or activate EC.
  if (document.visibilityState === 'visible' && !document.hasFocus())
    window.priceOfferDesktop?.restoreInputFocus?.()?.catch?.(()=>{})
}
// Capture the selection before a toolbar button takes focus. Only the
// confirmation started by that same interaction may put it back.
let previous
export function confirmationFocus(){
  const node=document.activeElement
  const prior=previous
  previous=null
  const snap=selectionOf(node)||(prior&&prior.button===node?prior:null)
  if(!snap)return ()=>{}
  return ()=>{
    const {field,start,end,direction}=snap
    if(!available(field)||field.readOnly)return
    field.focus({preventScroll:true})
    if(start!==null)field.setSelectionRange(start,end,direction)
    field.scrollIntoView({block:'nearest',inline:'nearest'})
  }
}
function selectionOf(field){
  if(!(field instanceof HTMLTextAreaElement||field instanceof HTMLInputElement))return
  if(field.selectionStart===null)return
  return {field,start:field.selectionStart,end:field.selectionEnd,direction:field.selectionDirection}
}
export function installInputFocus() {
  const desktop = window.priceOfferDesktop
  const track = () => { intent++ }
  const pointer = e => {
    track()
    previous=null
    if (!e.isTrusted || e.button !== 0 || !e.target.closest?.('input,textarea,select,[contenteditable],button,[tabindex]')) return
    const button=e.target.closest('button')
    const snapshot=button&&selectionOf(document.activeElement)
    if(snapshot)previous={...snapshot,button}
    restoreInputInteractivity()
  }
  document.addEventListener('pointerdown',pointer,true)
  document.addEventListener('keydown',()=>{track();previous=null},true)
  document.addEventListener('focusin',e=>{track();if(previous?.button!==e.target)previous=null},true)
  document.addEventListener('click',()=>{previous=null})
  for (const kind of ['confirm','alert']) {
    const original=window[kind].bind(window)
    window[kind] = message => {
      const restore=confirmationFocus()
      track()
      const answer = desktop?.messageBox
        ? desktop.messageBox(kind, String(message ?? ''), document.documentElement.lang !== 'en')
        : original(message)
      restoreInputInteractivity()
      if (kind === 'confirm'){
        if(!answer)restore()
        return answer===true
      }
    }
  }
}
