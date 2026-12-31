// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider, useToast } from './Toast';

function Trigger() {
  const { toast } = useToast();
  return (
    <button
      type="button"
      onClick={() => {
        toast('失败提示', 'error');
        toast('成功提示', 'success');
      }}
    >
      show
    </button>
  );
}

afterEach(cleanup);

describe('Toast 组件', () => {
  it('错误提示使用 alert 角色，普通提示使用 status 角色', () => {
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'show' }));
    expect(screen.getByRole('alert').textContent).toContain('失败提示');
    expect(screen.getByRole('status').textContent).toContain('成功提示');
  });
});
