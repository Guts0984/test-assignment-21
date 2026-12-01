'use client';

import { useEffect, useRef } from 'react';
import { Button } from '@/shared/ui';
import { PostDetails } from '@/widgets/post-details';
import { closePost } from '../model/open-post';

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
