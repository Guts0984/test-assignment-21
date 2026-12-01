import { FeedPage } from '@/pages/feed';
import { firstFeedPage } from '@/shared/api/server';

export default async function Page() {
  return <FeedPage initial={await firstFeedPage()} />;
}
