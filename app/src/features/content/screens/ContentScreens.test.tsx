import { fireEvent, screen } from '@testing-library/react-native';
import { useRouter } from 'expo-router';

import { ApiProblem } from '@/shared/api/problem';
import { pl } from '@/shared/i18n/pl';
import { renderWithProviders } from '@/shared/testing/renderWithProviders';

import { NotFoundScreen } from './NotFoundScreen';
import { TermsScreen } from './TermsScreen';

let mockTermsHtml: string | null = null;
jest.mock('../components/TermsDocument', () => ({
  TermsDocument: ({ html }: { html: string }) => {
    mockTermsHtml = html;
    return null;
  },
}));

describe('TermsScreen', () => {
  beforeEach(() => {
    mockTermsHtml = null;
  });

  it('shows the terms from the repository in the locked-down viewer, with their version', async () => {
    await renderWithProviders(<TermsScreen />);

    expect(await screen.findByText(pl.terms.versionInfo('demo-1', '2026-11-17'))).toBeOnTheScreen();
    expect(mockTermsHtml).toContain('Regulamin S-Bank');
  });

  it('shows a Polish error when the terms cannot be loaded', async () => {
    await renderWithProviders(<TermsScreen />, {
      mockOptions: { failWith: new ApiProblem({ status: 500 }) },
    });

    expect(await screen.findByText(pl.errors.server)).toBeOnTheScreen();
  });
});

describe('NotFoundScreen', () => {
  it('explains the problem and links back to the start page', async () => {
    await renderWithProviders(<NotFoundScreen />);

    expect(screen.getByText(pl.common.notFoundTitle)).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: pl.common.notFoundBack }));

    expect(useRouter().replace).toHaveBeenCalledWith('/');
  });
});
