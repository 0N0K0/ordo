import { MantineProvider } from '@mantine/core';
import type { ReactNode } from 'react';

/**
 * A tree in the theme of the app.
 * @param {{ children: ReactNode }} props Content.
 * @returns {JSX.Element} Wrapped content.
 */
export function Themed({ children }: { children: ReactNode }) {
  return <MantineProvider>{children}</MantineProvider>;
}
