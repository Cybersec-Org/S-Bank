import { useState } from 'react';

import { isWebPlatform } from '@/shared/config/platform';
import { pl } from '@/shared/i18n/pl';
import {
  AsyncBoundary,
  Banner,
  Box,
  Button,
  ListItem,
  Screen,
  SelectField,
  Text,
  type SelectOption,
} from '@/shared/ui';

import type { AtmQuery } from '../api/atms.repository';
import { useAtmsQuery } from '../hooks/useAtmsQuery';
import { requestApproximateLocation } from '../location/device-location';
import {
  formatDistance,
  sortByDistance,
  sortByName,
  type Atm,
  type AtmWithDistance,
  type GeoPoint,
} from '../model/atm';
import { ATM_CITIES } from '../model/cities';
import { withDistances } from '../model/geo';

type LocationStep = 'idle' | 'explaining' | 'locating' | 'located' | 'denied' | 'unavailable';

const ALL = 'all';
const NEAR = 'near';
const CITY_OPTIONS: readonly SelectOption<string>[] = [
  { value: ALL, label: pl.atms.allCities },
  ...ATM_CITIES.map((city) => ({ value: city, label: city })),
];
const NEAR_OPTION: SelectOption<string> = { value: NEAR, label: pl.atms.nearMe };

function hasDistance(atm: Atm | AtmWithDistance): atm is AtmWithDistance {
  return 'distanceMeters' in atm;
}

/**
 * FR-13 / B-30 (P-22, P-23): ATM list.
 * - Phone: location only after "Show nearest" and its explanation, approximate, once. The API is asked for the ATMs
 *   around that position (P-23 – the explanation says so); distances are computed on the phone and sort the list.
 * - Refusal or no fix → the city choice. Web: the city choice only, never a location request (SR-12).
 */
export function AtmsScreen() {
  const onPhone = !isWebPlatform();
  const [step, setStep] = useState<LocationStep>('idle');
  const [origin, setOrigin] = useState<GeoPoint | null>(null);
  const [query, setQuery] = useState<AtmQuery>({ city: null });
  const atmsQuery = useAtmsQuery(query);
  const atms = atmsQuery.data?.atms ?? [];
  const rows: readonly (Atm | AtmWithDistance)[] =
    origin === null ? sortByName(atms) : sortByDistance(withDistances(atms, origin));

  async function locate(): Promise<void> {
    setStep('locating');
    const result = await requestApproximateLocation();
    if (result.kind === 'located') {
      setOrigin(result.position);
      setQuery({ near: result.position });
      setStep('located');
      return;
    }
    setStep(result.kind);
  }

  return (
    <Screen>
      <Text tone="muted">{pl.atms.intro}</Text>

      {onPhone && step === 'idle' ? (
        <Button label={pl.atms.nearestButton} onPress={() => setStep('explaining')} />
      ) : null}
      {onPhone && step === 'explaining' ? (
        <Banner tone="info" title={pl.atms.rationaleTitle}>
          <Box gap="md">
            <Text>{pl.atms.rationaleBody}</Text>
            <Box direction="row" gap="sm" wrap>
              <Button label={pl.atms.rationaleConfirm} onPress={() => void locate()} />
              <Button
                label={pl.atms.rationaleDismiss}
                variant="secondary"
                onPress={() => setStep('idle')}
              />
            </Box>
          </Box>
        </Banner>
      ) : null}
      {step === 'locating' ? <Banner tone="info">{pl.atms.locating}</Banner> : null}
      {step === 'denied' ? <Banner tone="warning">{pl.atms.locationDenied}</Banner> : null}
      {step === 'unavailable' ? (
        <Banner tone="warning">
          <Box gap="sm">
            <Text>{pl.atms.locationUnavailable}</Text>
            <Button
              label={pl.atms.retryLocation}
              variant="secondary"
              size="small"
              onPress={() => void locate()}
            />
          </Box>
        </Banner>
      ) : null}

      <SelectField
        label={pl.atms.cityLabel}
        sheetTitle={pl.atms.citySheetTitle}
        value={'near' in query ? NEAR : (query.city ?? ALL)}
        options={origin === null ? CITY_OPTIONS : [NEAR_OPTION, ...CITY_OPTIONS]}
        onChange={(value) => {
          if (value === NEAR && origin !== null) {
            setQuery({ near: origin });
          } else {
            setQuery({ city: value === ALL ? null : value });
          }
        }}
      />
      {origin === null ? null : (
        <Text variant="caption" tone="muted">
          {'near' in query ? pl.atms.nearestNote : pl.atms.distanceNote}
        </Text>
      )}

      <AsyncBoundary
        isLoading={atmsQuery.isPending}
        error={atmsQuery.error}
        isEmpty={rows.length === 0}
        onRetry={() => void atmsQuery.refetch()}
        emptyTitle={pl.atms.emptyTitle}
        emptyMessage={pl.atms.emptyMessage}
      >
        <Box>
          {rows.map((atm) => {
            const distance = hasDistance(atm) ? formatDistance(atm.distanceMeters) : null;
            const subtitle = atm.cashAvailable ? atm.address : `${atm.address} · ${pl.atms.noCash}`;
            return (
              <ListItem
                key={atm.id}
                title={atm.name}
                subtitle={subtitle}
                trailing={distance === null ? undefined : <Text tabular>{distance}</Text>}
                accessibilityLabel={[
                  atm.name,
                  subtitle,
                  distance === null ? null : pl.atms.distance(distance),
                ]
                  .filter((part) => part !== null)
                  .join(', ')}
              />
            );
          })}
        </Box>
      </AsyncBoundary>
    </Screen>
  );
}
