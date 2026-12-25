import Login from '@/app/auth/login';

export default function State() {
  return (
    <Login
      invitation={{
        returnTo: '/plans/hope',
        title: 'Join Ana’s plan',
        subtitle: 'Log in, or create a free account',
        note: 'You’re in Ana’s plan of Hope as soon as you’re signed in.',
      }}
    />
  );
}
