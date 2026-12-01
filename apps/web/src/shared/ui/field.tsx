import { useId, type ComponentPropsWithRef } from 'react';

type Props = {
  readonly label: string;
  readonly error?: string | undefined;
  readonly multiline?: boolean;
} & ComponentPropsWithRef<'input'>;

const BOX = 'w-full rounded-lg border bg-white px-3 py-2 text-base';

/** A labelled input with its error right under it. */
export const Field = ({ label, error, multiline = false, ...input }: Props) => {
  const id = useId();
  const shared = {
    id,
    'aria-invalid': error !== undefined,
    'aria-describedby': error ? `${id}-error` : undefined,
    className: `${BOX} ${error ? 'border-red-500' : 'border-neutral-300'}`,
  };
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {multiline ? (
        <textarea rows={4} {...shared} {...(input as ComponentPropsWithRef<'textarea'>)} />
      ) : (
        <input {...input} {...shared} />
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
};
