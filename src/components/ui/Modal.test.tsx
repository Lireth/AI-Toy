// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { Modal } from './Modal';

afterEach(() => {
  cleanup();
  document.body.style.overflow = '';
});

describe('Modal 组件交互', () => {
  it('多层弹窗按 Esc 只关闭栈顶弹窗，并保持滚动锁直到全部关闭', () => {
    const closeBase = vi.fn();
    const closeTop = vi.fn();
    const { rerender } = render(
      <>
        <Modal open onClose={closeBase} title="底层弹窗">
          <p>base</p>
        </Modal>
        <Modal open onClose={closeTop} title="顶层弹窗">
          <p>top</p>
        </Modal>
      </>,
    );
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(closeTop).toHaveBeenCalledTimes(1);
    expect(closeBase).not.toHaveBeenCalled();

    rerender(
      <>
        <Modal open onClose={closeBase} title="底层弹窗">
          <p>base</p>
        </Modal>
        <Modal open={false} onClose={closeTop} title="顶层弹窗">
          <p>top</p>
        </Modal>
      </>,
    );
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(closeBase).toHaveBeenCalledTimes(1);

    rerender(
      <>
        <Modal open={false} onClose={closeBase} title="底层弹窗">
          <p>base</p>
        </Modal>
        <Modal open={false} onClose={closeTop} title="顶层弹窗">
          <p>top</p>
        </Modal>
      </>,
    );
    expect(document.body.style.overflow).toBe('');
  });
});
