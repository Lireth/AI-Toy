import { describe, expect, it } from 'vitest';
import { isTopModal, pushModal, removeModal } from './modalStack';

describe('弹窗栈管理', () => {
  it('只有最后打开的弹窗是栈顶，关闭后回退到下层弹窗', () => {
    const first = Symbol('first');
    const second = Symbol('second');
    pushModal(first);
    pushModal(second);
    expect(isTopModal(first)).toBe(false);
    expect(isTopModal(second)).toBe(true);

    removeModal(second);
    expect(isTopModal(first)).toBe(true);

    removeModal(first);
    expect(isTopModal(first)).toBe(false);
  });
});
