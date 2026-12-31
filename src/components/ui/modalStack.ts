const modalStack: symbol[] = [];
let bodyOverflowBeforeLock: string | null = null;

function lockBodyScroll(): void {
  if (typeof document === 'undefined' || bodyOverflowBeforeLock !== null) return;
  bodyOverflowBeforeLock = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
}

function unlockBodyScroll(): void {
  if (typeof document === 'undefined' || bodyOverflowBeforeLock === null) return;
  document.body.style.overflow = bodyOverflowBeforeLock;
  bodyOverflowBeforeLock = null;
}

/** 把弹窗压入全局栈；只有栈顶弹窗响应 Esc 与焦点循环 */
export function pushModal(id: symbol): void {
  modalStack.push(id);
  if (modalStack.length === 1) lockBodyScroll();
}

export function removeModal(id: symbol): void {
  const index = modalStack.lastIndexOf(id);
  if (index >= 0) modalStack.splice(index, 1);
  if (modalStack.length === 0) unlockBodyScroll();
}

export function isTopModal(id: symbol): boolean {
  return modalStack[modalStack.length - 1] === id;
}

export function getModalStackDepth(): number {
  return modalStack.length;
}
