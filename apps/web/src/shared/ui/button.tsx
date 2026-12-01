import type { ButtonHTMLAttributes } from 'react';

const STYLES = {
  primary: 'bg-neutral-900 text-white hover:bg-neutral-700',
  secondary: 'border border-neutral-300 bg-white text-neutral-900 hover:bg-neutral-100',
  danger: 'border border-red-300 bg-white text-red-700 hover:bg-red-50',
} as const;

export const Button = ({
  variant = 'primary',
  className = '',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { readonly variant?: keyof typeof STYLES }) => (
  <button
    type={type}
    className={`min-h-10 rounded-lg px-4 text-sm font-medium disabled:opacity-50 ${STYLES[variant]} ${className}`}
    {...props}
  />
);
