import { Composer } from '@/features/create-post';

export const ComposePage = () => (
  <div className="py-4">
    <h1 className="mb-4 text-2xl font-bold">Новый пост</h1>
    <Composer />
  </div>
);
