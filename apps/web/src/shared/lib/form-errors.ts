import type { ApiError } from '../api/error';

/** What a person reads under each field. The API's own messages are for developers. */
const FIELD_TEXT: Readonly<Record<string, string>> = {
  email: 'Enter a valid email',
  password: 'Password: 8 to 128 characters',
  username: 'Username: 3 to 30 letters, digits or _',
  name: 'Name: 1 to 60 characters',
  bio: 'No more than 300 characters',
  text: 'Write a text of an allowed length',
  photoIds: 'Upload the photo again',
  avatarPhotoId: 'Upload the photo again',
};

const CODE_TEXT: Readonly<Record<string, string>> = {
  VALIDATION_FAILED: 'Check the form',
  UNAUTHENTICATED: 'Wrong email or password',
  FORBIDDEN: 'This action is not allowed',
  NOT_FOUND: 'Not found',
  CONFLICT: 'Something changed meanwhile, try again',
  PAYLOAD_TOO_LARGE: 'The file is over 10 MB',
  UNSUPPORTED_MEDIA_TYPE: 'Only JPEG, PNG and HEIC photos are accepted',
  RATE_LIMITED: 'Too many requests. Wait a minute',
  MALFORMED_REQUEST: 'The request could not be sent',
  SERVICE_UNAVAILABLE: 'The service is temporarily unavailable',
};

export const fieldText = (field: string): string => FIELD_TEXT[field] ?? 'Invalid value';

export const errorText = (code: string): string => CODE_TEXT[code] ?? 'Something went wrong';

export type FormProblem = {
  /** Messages to put at their fields. */
  readonly fields: readonly { readonly field: string; readonly message: string }[];
  /** A message about the form as a whole, when no field can carry it. */
  readonly form: string | undefined;
};

export const toFormProblem = (
  error: Pick<ApiError, 'code' | 'fields'>,
  known: readonly string[],
): FormProblem => {
  const fields = error.fields
    .map(({ path }) => path.split('.')[0] ?? '')
    .filter((field) => known.includes(field))
    .map((field) => ({
      field,
      message:
        error.code === 'CONFLICT' && field === 'username'
          ? 'This username is taken'
          : fieldText(field),
    }));
  return { fields, form: fields.length > 0 ? undefined : errorText(error.code) };
};
