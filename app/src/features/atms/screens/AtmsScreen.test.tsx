import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { ApiProblem } from '@/shared/api/problem';
import { pl } from '@/shared/i18n/pl';
import { renderWithProviders } from '@/shared/testing/renderWithProviders';

import type { DeviceLocation } from '../location/device-location';
import { formatDistance } from '../model/atm';
import { distanceMeters } from '../model/geo';
import { AtmsScreen } from './AtmsScreen';

const mockRequestLocation = jest.fn<Promise<DeviceLocation>, []>();
jest.mock('../location/device-location', () => ({
  requestApproximateLocation: () => mockRequestLocation(),
}));

/** Next to "Bankomat S-Bank Rynek" in the demo data (central Katowice). */
const USER = { latitude: 50.2595, longitude: 19.022 };
const NEAR_RYNEK: DeviceLocation = { kind: 'located', position: USER };
/** Position of "Bankomat S-Bank Rynek" in `atms.mock.ts`. */
const RYNEK_DISTANCE = formatDistance(
  distanceMeters(USER, { latitude: 50.2592, longitude: 19.0218 }),
);

function atmNames(): string[] {
  return screen.getAllByText(/^Bankomat S-Bank /).map((node) => node.props.children as string);
}

async function askForNearest(): Promise<void> {
  await screen.findByText('Bankomat S-Bank Rynek');
  await fireEvent.press(screen.getByRole('button', { name: pl.atms.nearestButton }));
  await fireEvent.press(screen.getByRole('button', { name: pl.atms.rationaleConfirm }));
}

beforeEach(() => {
  mockRequestLocation.mockReset();
});

afterEach(() => jest.restoreAllMocks());

describe('AtmsScreen on a phone (P-22)', () => {
  it('starts with the directory sorted by name, without distances or a location request', async () => {
    await renderWithProviders(<AtmsScreen />);

    expect(await screen.findByText('Bankomat S-Bank Rynek')).toBeOnTheScreen();
    expect(atmNames()).toEqual([
      'Bankomat S-Bank Dworzec',
      'Bankomat S-Bank Galeria',
      'Bankomat S-Bank Rynek',
      'Bankomat S-Bank Uczelnia',
    ]);
    expect(screen.queryByText(/\d m$|km$/)).toBeNull();
    expect(mockRequestLocation).not.toHaveBeenCalled();
  });

  it('explains why location is needed before anything is requested', async () => {
    await renderWithProviders(<AtmsScreen />);
    await screen.findByText('Bankomat S-Bank Rynek');

    await fireEvent.press(screen.getByRole('button', { name: pl.atms.nearestButton }));

    expect(screen.getByText(pl.atms.rationaleBody)).toBeOnTheScreen();
    expect(mockRequestLocation).not.toHaveBeenCalled();
  });

  it('lets the user decline and keeps the list available', async () => {
    await renderWithProviders(<AtmsScreen />);
    await screen.findByText('Bankomat S-Bank Rynek');
    await fireEvent.press(screen.getByRole('button', { name: pl.atms.nearestButton }));

    await fireEvent.press(screen.getByRole('button', { name: pl.atms.rationaleDismiss }));

    expect(screen.queryByText(pl.atms.rationaleBody)).not.toBeOnTheScreen();
    expect(screen.getByText('Bankomat S-Bank Rynek')).toBeOnTheScreen();
    expect(mockRequestLocation).not.toHaveBeenCalled();
  });

  it('after consent lists the ATMs around the user, sorted by the distance computed on the phone', async () => {
    mockRequestLocation.mockResolvedValue(NEAR_RYNEK);
    await renderWithProviders(<AtmsScreen />);

    await askForNearest();

    await waitFor(() => expect(atmNames()[0]).toBe('Bankomat S-Bank Rynek'));
    expect(atmNames()).toEqual([
      'Bankomat S-Bank Rynek',
      'Bankomat S-Bank Dworzec',
      'Bankomat S-Bank Galeria',
      'Bankomat S-Bank Uczelnia',
    ]);
    expect(screen.getByText(RYNEK_DISTANCE)).toBeOnTheScreen();
    expect(screen.getByText(pl.atms.nearestNote)).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: `${pl.atms.cityLabel}: ${pl.atms.nearMe}` }),
    ).toBeOnTheScreen();
  });

  it('on a refusal explains it and offers the city choice', async () => {
    mockRequestLocation.mockResolvedValue({ kind: 'denied' });
    await renderWithProviders(<AtmsScreen />);

    await askForNearest();

    expect(await screen.findByText(pl.atms.locationDenied)).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: `${pl.atms.cityLabel}: ${pl.atms.allCities}` }),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/\d m$|km$/)).toBeNull();
  });

  it('without a fix offers to try again', async () => {
    mockRequestLocation
      .mockResolvedValueOnce({ kind: 'unavailable' })
      .mockResolvedValueOnce(NEAR_RYNEK);
    await renderWithProviders(<AtmsScreen />);

    await askForNearest();
    await fireEvent.press(await screen.findByRole('button', { name: pl.atms.retryLocation }));

    await waitFor(() => expect(screen.getByText(RYNEK_DISTANCE)).toBeOnTheScreen());
    expect(mockRequestLocation).toHaveBeenCalledTimes(2);
  });

  it('lets the user choose a city by hand', async () => {
    await renderWithProviders(<AtmsScreen />);
    await screen.findByText('Bankomat S-Bank Rynek');

    await fireEvent.press(
      screen.getByRole('button', { name: `${pl.atms.cityLabel}: ${pl.atms.allCities}` }),
    );
    await fireEvent.press(screen.getByRole('radio', { name: 'Gliwice' }));

    expect(
      await screen.findByRole('button', { name: `${pl.atms.cityLabel}: Gliwice` }),
    ).toBeOnTheScreen();
    expect(await screen.findByText('Bankomat S-Bank Rynek')).toBeOnTheScreen();
  });

  it('shows the empty state', async () => {
    await renderWithProviders(<AtmsScreen />, { mockOptions: { empty: true } });

    expect(await screen.findByText(pl.atms.emptyTitle)).toBeOnTheScreen();
  });

  it('shows a Polish error', async () => {
    await renderWithProviders(<AtmsScreen />, {
      mockOptions: { failWith: new ApiProblem({ status: 500 }) },
    });

    expect(await screen.findByText(pl.errors.server)).toBeOnTheScreen();
  });
});

describe('AtmsScreen in the browser on a computer (P-10, P-22)', () => {
  it('offers the city choice only and never asks for the location', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    await renderWithProviders(<AtmsScreen />);

    expect(await screen.findByText('Bankomat S-Bank Rynek')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: pl.atms.nearestButton })).toBeNull();
    expect(
      screen.getByRole('button', { name: `${pl.atms.cityLabel}: ${pl.atms.allCities}` }),
    ).toBeOnTheScreen();
    expect(mockRequestLocation).not.toHaveBeenCalled();
  });
});
