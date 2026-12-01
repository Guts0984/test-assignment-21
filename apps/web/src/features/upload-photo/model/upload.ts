import { PHOTO_MAX_BYTES } from '@app/shared/limits';
import { useQuery } from '@tanstack/react-query';
import { api, ApiError, authorizedFetch, unwrap } from '@/shared/api';
import { errorText } from '@/shared/lib';

/** The file is the request body; the server decides its type from the content. */
export const uploadPhoto = async (file: File, purpose: 'post' | 'avatar'): Promise<string> => {
  if (file.size > PHOTO_MAX_BYTES) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', []);
  const response = await authorizedFetch(
    new Request(`${window.location.origin}/api/photos?purpose=${purpose}`, {
      method: 'POST',
      headers: { 'content-type': file.type || 'application/octet-stream' },
      body: file,
    }),
  );
  const body = (await response.json()) as {
    id?: string;
    error?: { code: ApiError['code'] };
  };
  if (!response.ok || !body.id) {
    throw new ApiError(response.status, body.error?.code ?? 'SERVICE_UNAVAILABLE', []);
  }
  return body.id;
};

export const uploadError = (error: unknown): string =>
  errorText(error instanceof ApiError ? error.code : 'SERVICE_UNAVAILABLE');

/** Follows a photo until the worker has finished with it. */
export const usePhotoStatus = (id: string) =>
  useQuery({
    queryKey: ['photo', id],
    queryFn: () => unwrap(api.GET('/api/photos/{id}', { params: { path: { id } } })),
    refetchInterval: (query) => (query.state.data?.status === 'processing' ? 700 : false),
  });
