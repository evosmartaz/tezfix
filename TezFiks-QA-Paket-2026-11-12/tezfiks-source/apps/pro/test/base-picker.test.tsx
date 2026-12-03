import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { createMemoryStorage, initI18n } from '@tezfiks/mobile';
import { BasePicker } from '../src/components/BasePicker';
import type { LatLngValue } from '../src/lib/onboarding';

beforeAll(async () => {
  await initI18n({ appNamespace: 'pro', storage: createMemoryStorage(), language: 'az' });
});

function Harness() {
  const [value, setValue] = useState<LatLngValue | null>({ lat: 40.4093, lng: 49.8671 });
  return <BasePicker value={value} onChange={setValue} label="Baza" />;
}

describe('BasePicker', () => {
  it('a tap on the map moves the base there at once and glides the map to it keeping the zoom (Bolt-style)', async () => {
    const { easeTo } = jest.requireMock('@maplibre/maplibre-react-native').mapCamera as { easeTo: jest.Mock };
    easeTo.mockClear();
    await render(<Harness />);
    expect(screen.getByTestId('base-picker-coords').props.children).toBe('Seçilən nöqtə: 40.40930, 49.86710');

    await fireEvent(screen.getByTestId('tf-map'), 'press', { nativeEvent: { lngLat: [49.9002, 40.3801], point: [100, 110] } });
    expect(screen.getByTestId('base-picker-coords').props.children).toBe('Seçilən nöqtə: 40.38010, 49.90020');
    expect(easeTo).toHaveBeenCalledWith({ center: [49.9002, 40.3801], duration: 300 });
  });
});
