'use client';

import { Button } from '@/shared/ui';
import { PostDetails } from '@/widgets/post-details';
import { closePost } from '../model/open-post';

export const PostOverlay = ({ id }: { readonly id: string }) => (
  <div
    role="dialog"
    aria-label="Пост"
    className="fixed inset-0 z-30 overflow-y-auto overscroll-contain bg-white"
  >
    <div className="mx-auto max-w-[632px] px-4 pt-3 pb-24">
      <Button variant="secondary" data-testid="back" onClick={closePost}>
        ← Назад
      </Button>
      <PostDetails id={id} />
    </div>
  </div>
);
