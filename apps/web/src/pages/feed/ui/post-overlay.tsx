'use client';

import { useEffect, useRef } from 'react';
import { Button } from '@/shared/ui';
import { PostDetails } from '@/widgets/post-details';
import { closePost } from '../model/open-post';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled])';

/** Tab goes round inside the dialog: the feed behind it is not reachable while it is open. */
const keepFocusInside = (dialog: HTMLElement, event: KeyboardEvent): void => {
  const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (item) => item.getClientRects().length > 0,
  );
  const first = items[0];
  const last = items.at(-1);
  if (!first || !last) return;
  const active = document.activeElement;
  const outside = !dialog.contains(active) || active === dialog;
  if (event.shiftKey && (outside || active === first)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (outside || active === last)) {
    event.preventDefault();
    first.focus();
  }
};

export const PostOverlay = ({ id }: { readonly id: string }) => {
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const before = document.activeElement;
    dialog.current?.focus({ preventScroll: true });
    return () => {
      // The feed has not moved, so the focus goes back to where it was.
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closePost();
      if (event.key === 'Tab' && dialog.current) keepFocusInside(dialog.current, event);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label="Post"
      tabIndex={-1}
      className="fixed inset-0 z-30 overflow-y-auto overscroll-contain bg-white outline-none"
    >
      <div className="mx-auto max-w-[632px] px-4 pt-3 pb-24">
        <Button variant="secondary" data-testid="back" onClick={closePost}>
          ← Back
        </Button>
        <PostDetails id={id} />
      </div>
    </div>
  );
};
