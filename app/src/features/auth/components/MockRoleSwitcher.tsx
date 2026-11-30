import { useState } from 'react';

import { isStaffRoleUnavailableHere } from '@/shared/auth/platform-access';
import type { Role } from '@/shared/auth/roles';
import { useIsMockMode } from '@/shared/config/ApiModeProvider';
import { useSession } from '@/shared/auth/SessionProvider';
import { pl } from '@/shared/i18n/pl';
import { Banner, Box, Button, Card, Text } from '@/shared/ui';

/**
 * Demo sign-in as a staff role. It renders only when `EXPO_PUBLIC_API_MODE` is `mock`, so a live build
 * can never offer it; the session store also refuses mock sign-in outside mock mode. On a phone it behaves like a
 * live staff sign-in there (P-10, TL-21): no session, the "panel in a browser on a computer" message instead.
 */
export function MockRoleSwitcher() {
  const isMock = useIsMockMode();
  const session = useSession();
  const [webOnly, setWebOnly] = useState(false);
  if (!isMock) {
    return null;
  }

  function signInAs(role: Role): void {
    if (isStaffRoleUnavailableHere(role)) {
      setWebOnly(true);
      return;
    }
    session.signInAsMock(role);
  }

  return (
    <Card gap="md">
      <Text variant="heading">{pl.start.devHeading}</Text>
      <Box gap="sm">
        <Button
          label={pl.start.devEmployee}
          variant="secondary"
          onPress={() => signInAs('employee')}
          fullWidth
        />
        <Button
          label={pl.start.devAdmin}
          variant="secondary"
          onPress={() => signInAs('admin')}
          fullWidth
        />
      </Box>
      {webOnly ? <Banner tone="warning">{pl.start.staffWebOnly}</Banner> : null}
    </Card>
  );
}
