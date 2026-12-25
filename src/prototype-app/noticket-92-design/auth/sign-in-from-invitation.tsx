import Login from '@/app/auth/login';

export default function State() {
  return (
    <Login
      invitation={{
        returnTo: '/plans/hope',
        note: 'Sign in to join Ana’s plan. You’re in it as soon as you’re signed in.',
      }}
    />
  );
}
