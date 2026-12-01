import type { ApiError } from '../api/error';

/** What a person reads under each field. The API's own messages are for developers. */
const FIELD_TEXT: Readonly<Record<string, string>> = {
  email: 'Введите корректный email',
  password: 'Пароль — от 8 до 128 символов',
  username: 'Ник: 3–30 латинских букв, цифр или _',
  name: 'Имя — от 1 до 60 символов',
  bio: 'Не больше 300 символов',
  text: 'Напишите текст допустимой длины',
  photoIds: 'Загрузите фото заново',
  avatarPhotoId: 'Загрузите фото заново',
};

const CODE_TEXT: Readonly<Record<string, string>> = {
  VALIDATION_FAILED: 'Проверьте заполнение формы',
  UNAUTHENTICATED: 'Неверный email или пароль',
  FORBIDDEN: 'Действие запрещено',
  NOT_FOUND: 'Не найдено',
  CONFLICT: 'Конфликт данных, попробуйте ещё раз',
  PAYLOAD_TOO_LARGE: 'Файл больше 10 МБ',
  UNSUPPORTED_MEDIA_TYPE: 'Подходят только фото JPEG, PNG и HEIC',
  RATE_LIMITED: 'Слишком много запросов. Подождите минуту',
  MALFORMED_REQUEST: 'Не удалось отправить запрос',
  SERVICE_UNAVAILABLE: 'Сервис временно недоступен',
};

export const fieldText = (field: string): string => FIELD_TEXT[field] ?? 'Недопустимое значение';

export const errorText = (code: string): string => CODE_TEXT[code] ?? 'Что-то пошло не так';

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
        error.code === 'CONFLICT' && field === 'username' ? 'Этот ник уже занят' : fieldText(field),
    }));
  return { fields, form: fields.length > 0 ? undefined : errorText(error.code) };
};
