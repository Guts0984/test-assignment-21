import Link from 'next/link';
import { LoginForm } from '@/features/auth';

export const LoginPage = () => (
  <div className="mx-auto max-w-sm py-10">
    <h1 className="mb-6 text-2xl font-bold">Log in</h1>
    <LoginForm />
    <p className="mt-4 text-sm">
      No account?{' '}
      <Link href="/register" className="underline">
        Sign up
      </Link>
    </p>
  </div>
);
