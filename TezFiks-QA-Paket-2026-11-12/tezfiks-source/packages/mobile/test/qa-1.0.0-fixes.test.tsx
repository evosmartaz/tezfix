import React from 'react';
import { Keyboard, StyleSheet, Text } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { MapTopBar } from '../src/map/MapChrome';
import { BottomSheet, closeKeyboardFirst } from '../src/ui/BottomSheet';
import { HIDDEN_FROM_SCREEN_READERS, hideIconsFromScreenReaders } from '../src/ui/iconA11y';
import { OtpInput } from '../src/ui/OtpInput';
import { TAB_BAR_MIN_HEIGHT, tabBarMinHeight } from '../src/ui/TabBar';
import { ToastProvider } from '../src/ui/Toast';

// Fixes for the findings of the manual QA report of TezFiks 1.0.0 (2026-12-10) that live in the shared mobile package.

const metrics = (top: number) => ({ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top, left: 0, right: 0, bottom: 0 } });

/** The keyboard as the app sees it: `visible` is what Keyboard.isVisible() answers. */
function keyboard(visible: boolean) {
  const k = Keyboard as unknown as { isVisible: () => boolean; dismiss: () => void };
  k.isVisible = jest.fn(() => visible);
  k.dismiss = jest.fn();
  return k as unknown as { isVisible: jest.Mock; dismiss: jest.Mock };
}

type Host = ReturnType<typeof screen.getByTestId>;

/** The first rendered host element that has the given prop (the native modal: the one with onRequestClose). */
function hostWith(prop: string): Host {
  const walk = (node: Host): Host | null => {
    if (typeof (node.props as Record<string, unknown> | undefined)?.[prop] === 'function') return node;
    for (const child of node.children ?? []) {
      const found = typeof child === 'string' ? null : walk(child as Host);
      if (found) return found;
    }
    return null;
  };
  const found = walk(screen.root as Host);
  if (!found) throw new Error(`no element with ${prop}`);
  return found;
}

describe('QA TZ-007: Android back with the keyboard open', () => {
  const original = { isVisible: Keyboard.isVisible, dismiss: Keyboard.dismiss };
  afterEach(() => Object.assign(Keyboard, original));

  it('closes only the keyboard; the next press closes the modal', () => {
    const close = jest.fn();
    const k = keyboard(true);
    closeKeyboardFirst(close)();
    expect(k.dismiss).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();

    const k2 = keyboard(false);
    closeKeyboardFirst(close)();
    expect(k2.dismiss).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('a bottom sheet with a text field keeps what was typed: back does not close it while the keyboard is up', async () => {
    const onClose = jest.fn();
    await render(
      <SafeAreaProvider initialMetrics={metrics(0)}>
        <ToastProvider>
          <BottomSheet visible onClose={onClose} title="Ləğv səbəbi">
            <Text>reason</Text>
          </BottomSheet>
        </ToastProvider>
      </SafeAreaProvider>,
    );
    const modal = hostWith('onRequestClose');
    keyboard(true);
    await fireEvent(modal, 'requestClose');
    expect(onClose).not.toHaveBeenCalled();
    keyboard(false);
    await fireEvent(modal, 'requestClose');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('QA TZ-012: icons are not read by a screen reader', () => {
  it('gives class icon sets silent defaults and leaves other values alone', async () => {
    class FakeIcon extends React.Component<{ name: string; testID?: string; importantForAccessibility?: 'yes' | 'no' }> {
      static defaultProps: Record<string, unknown> = { size: 12 };
      override render() {
        const { name, ...rest } = this.props;
        return <Text {...rest}>{name}</Text>;
      }
    }
    const FunctionIcon = (p: { name: string }) => <Text>{p.name}</Text>;

    hideIconsFromScreenReaders([FakeIcon, FunctionIcon, null, undefined]);

    expect(FakeIcon.defaultProps).toEqual({ size: 12, ...HIDDEN_FROM_SCREEN_READERS });
    expect((FunctionIcon as unknown as { defaultProps?: unknown }).defaultProps).toBeUndefined();

    await render(
      <>
        <FakeIcon name="star" testID="silent" />
        <FakeIcon name="alert" testID="spoken" importantForAccessibility="yes" />
      </>,
    );
    expect(screen.getByTestId('silent', { includeHiddenElements: true }).props).toMatchObject({
      accessible: false,
      importantForAccessibility: 'no',
      accessibilityElementsHidden: true,
    });
    // An icon that carries meaning on its own can still opt in.
    expect(screen.getByTestId('spoken', { includeHiddenElements: true }).props.importantForAccessibility).toBe('yes');
  });
});

describe('QA TZ-024: status bar over a full-screen map', () => {
  it('draws a light band as tall as the status bar under the floating buttons', async () => {
    await render(
      <SafeAreaProvider initialMetrics={metrics(24)}>
        <MapTopBar />
      </SafeAreaProvider>,
    );
    const scrim = StyleSheet.flatten(screen.getByTestId('map-status-scrim').props.style);
    expect(scrim).toMatchObject({ position: 'absolute', top: 0, left: 0, right: 0, height: 24 });
    expect(scrim.backgroundColor).toBeTruthy();
    expect(screen.getByTestId('map-status-scrim').props.pointerEvents).toBe('none');
  });

  it('draws no band when the map does not reach the status bar', async () => {
    await render(
      <SafeAreaProvider initialMetrics={metrics(24)}>
        <MapTopBar safeTop={false} />
      </SafeAreaProvider>,
    );
    expect(screen.queryByTestId('map-status-scrim')).toBeNull();
  });
});

describe('QA TZ-029: tab bar under a large system font', () => {
  it('keeps the default height at normal and small font scales', () => {
    expect(tabBarMinHeight(1, 0)).toBe(TAB_BAR_MIN_HEIGHT);
    expect(tabBarMinHeight(0.85, 0)).toBe(TAB_BAR_MIN_HEIGHT);
    expect(tabBarMinHeight(Number.NaN, 0)).toBe(TAB_BAR_MIN_HEIGHT);
    expect(tabBarMinHeight(1, 24)).toBe(TAB_BAR_MIN_HEIGHT + 24);
  });

  it('grows by the extra height of the label line, so the bottom of the labels is not cut', () => {
    // 15 dp line: +7.5 dp at 1.5x (rounded up), +15 dp at 2x.
    expect(tabBarMinHeight(1.5, 0)).toBe(TAB_BAR_MIN_HEIGHT + 8);
    expect(tabBarMinHeight(2, 0)).toBe(TAB_BAR_MIN_HEIGHT + 15);
    expect(tabBarMinHeight(1.5, 24)).toBe(TAB_BAR_MIN_HEIGHT + 8 + 24);
  });
});

describe('QA TZ-031: the code boxes keep the keyboard while a code is checked', () => {
  it('a disabled input stays editable (focus and keyboard stay) but ignores typing', async () => {
    const onChange = jest.fn();
    const onComplete = jest.fn();
    await render(<OtpInput value="12" onChange={onChange} onComplete={onComplete} disabled />);
    const input = screen.getByTestId('otp-input');
    expect(input.props.editable).not.toBe(false);
    expect(input.props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(input, '123456');
    expect(onChange).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('an enabled input reports the digits as before', async () => {
    const onChange = jest.fn();
    const onComplete = jest.fn();
    await render(<OtpInput value="" onChange={onChange} onComplete={onComplete} />);
    await fireEvent.changeText(screen.getByTestId('otp-input'), '123456');
    expect(onChange).toHaveBeenCalledWith('123456');
    expect(onComplete).toHaveBeenCalledWith('123456');
  });
});
