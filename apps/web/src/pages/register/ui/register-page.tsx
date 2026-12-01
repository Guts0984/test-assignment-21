import Link from 'next/link';
import { RegisterForm } from '@/features/auth';

export const RegisterPage = () => (
  <div className="mx-auto max-w-sm py-10">
    <h1 className="mb-6 text-2xl font-bold">Sign up</h1>
    <RegisterForm />
    <p className="mt-4 text-sm">
      Already have an account?{' '}
      <Link href="/login" className="underline">
        Log in
      </Link>
    </p>
  </div>
);
