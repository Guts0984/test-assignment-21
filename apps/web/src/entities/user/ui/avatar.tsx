type Props = {
  readonly user: { readonly name: string; readonly avatarPhotoId: string | null };
  readonly size?: number;
};

export const Avatar = ({ user, size = 40 }: Props) =>
  user.avatarPhotoId ? (
    <img
      src={`/api/media/photos/${user.avatarPhotoId}/360`}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      className="shrink-0 rounded-full object-cover"
      style={{ width: size, height: size }}
    />
  ) : (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full bg-neutral-200 font-semibold text-neutral-600"
      style={{ width: size, height: size }}
    >
      {user.name.slice(0, 1).toUpperCase()}
    </span>
  );
