import { notFound } from 'next/navigation';
import { PostPage } from '@/pages/post';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d{0,18}$/.test(id)) notFound();
  return <PostPage id={id} />;
}
