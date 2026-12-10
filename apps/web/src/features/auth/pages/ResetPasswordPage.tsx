import { ErrorAlert } from '../../../components/feedback/ErrorAlert';
import { FloppyDiskIcon } from '@phosphor-icons/react';
import { Anchor, Stack } from '@mantine/core';
import { resetPasswordFormSchema, type ResetPasswordFormValues } from '@ordo/shared';
import { Link, useNavigate } from 'react-router';

import { useAppForm } from '../../../hooks/use-app-form';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { useResetPassword } from '../api';
import { AuthHeader } from '../components/AuthLayout';
import { NewPasswordFields } from '../components/NewPasswordFields';
import { useSearchParam } from '../../../hooks/use-search-params';
import { AUTH_PATHS } from '../../../app/pages';
import { ActionButton } from '../../../components/actions/ActionButton';

/**
 * Sets a new password from the link received by email.
 * @returns {JSX.Element} Reset password page.
 */
export function ResetPasswordPage() {
  const [token] = useSearchParam('token');
  const navigate = useNavigate();
  const resetPassword = useResetPassword();
  const form = useAppForm<ResetPasswordFormValues>({
    initialValues: { password: '', confirmation: '' },
    schema: resetPasswordFormSchema,
  });

  const handleSubmit = form.onSubmit(({ password }) => {
    if (!token) return;
    resetPassword.mutate(
      { token, password },
      formCallbacks(form, 'Mot de passe modifié. Vous pouvez vous connecter.', () => navigate(AUTH_PATHS.login, { replace: true })),
    );
  });

  return (
    <>
      <AuthHeader title="Nouveau mot de passe" />
      {token ? (
        <form onSubmit={handleSubmit} noValidate>
          <Stack gap="md">
            <NewPasswordFields form={form} autoFocus />
            <ActionButton type="submit" icon={<FloppyDiskIcon aria-hidden />} loading={resetPassword.isPending} fullWidth>
              Enregistrer
            </ActionButton>
          </Stack>
        </form>
      ) : (
        <ErrorAlert title="Lien invalide">Ce lien de réinitialisation est incomplet. Demandez-en un nouveau.</ErrorAlert>
      )}
      <Anchor component={Link} to={AUTH_PATHS.forgotPassword} size="sm">
        Demander un nouveau lien
      </Anchor>
    </>
  );
}
