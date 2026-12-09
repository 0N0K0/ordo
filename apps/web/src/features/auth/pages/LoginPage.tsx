import { Anchor, PasswordInput, Stack, TextInput } from '@mantine/core';
import { SignInIcon } from '@phosphor-icons/react';
import { loginFormSchema, type LoginFormValues } from '@ordo/shared';
import { Link } from 'react-router';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { useAppForm } from '../../../hooks/use-app-form';
import { useLogin } from '../api';
import { AuthHeader } from '../components/AuthLayout';
import { AUTH_PATHS } from '../../../app/pages';
import { ActionButton } from '../../../components/actions/ActionButton';

/**
 * Login with a username or an email address.
 * @returns {JSX.Element} Login page.
 */
export function LoginPage() {
  const login = useLogin();
  const form = useAppForm<LoginFormValues>({
    initialValues: { identifier: '', password: '' },
    schema: loginFormSchema,
  });

  const handleSubmit = form.onSubmit((values) => {
    login.mutate(values, formCallbacks(form, null));
  });

  return (
    <>
      <AuthHeader title="Connexion" />
      <form onSubmit={handleSubmit} noValidate>
        <Stack gap="md">
          <TextInput label="Identifiant ou adresse email" autoComplete="username" autoFocus required {...form.getInputProps('identifier')} />
          <PasswordInput label="Mot de passe" autoComplete="current-password" required {...form.getInputProps('password')} />
          <Anchor component={Link} to={AUTH_PATHS.forgotPassword} size="sm">
            Mot de passe oublié ?
          </Anchor>
          <ActionButton type="submit" icon={<SignInIcon aria-hidden />} loading={login.isPending} fullWidth>
            Se connecter
          </ActionButton>
        </Stack>
      </form>
    </>
  );
}
