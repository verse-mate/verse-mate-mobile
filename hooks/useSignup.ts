import { useMutation } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import type { PostAuthSignupData } from '@/src/api/generated/types.gen';

type SignupVariables = Pick<PostAuthSignupData, 'body'>;

export function useSignup() {
  const { signup } = useAuth();

  return useMutation<void, Error, SignupVariables>({
    mutationFn: ({ body }) => signup(body.firstName, body.lastName, body.email, body.password),
  });
}
