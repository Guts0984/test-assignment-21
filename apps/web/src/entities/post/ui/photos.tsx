import type { PostCard } from '@/shared/api';
import { PHOTO_SIZES, photoSrcSet, photoUrl } from '../model/photo';

/** Several photos share one frame and are swiped, so a card's height is known before load. */
export const Photos = ({
  photos,
  eager,
}: {
  readonly photos: PostCard['photos'];
  readonly eager: boolean;
}) => {
  const [first] = photos;
  if (!first) return null;
  const ratio = Math.min(Math.max(first.width / first.height, 0.8), 1.91);
  return (
    <div
      className="flex snap-x snap-mandatory gap-1 overflow-x-auto rounded-lg bg-neutral-100"
      style={{ aspectRatio: ratio }}
    >
      {photos.map((photo, index) => (
        <img
          key={photo.id}
          data-testid="post-photo"
          src={photoUrl(photo.id, 720)}
          srcSet={photoSrcSet(photo.id, photo.width)}
          sizes={PHOTO_SIZES}
          alt={`Photo ${index + 1} of ${photos.length}`}
          loading={eager && index === 0 ? 'eager' : 'lazy'}
          fetchPriority={eager && index === 0 ? 'high' : 'auto'}
          decoding="async"
          className="h-full w-full shrink-0 snap-center object-cover"
        />
      ))}
    </div>
  );
};
