import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { TurboModuleRegistry, UIManager } from 'react-native';
import { PdfPreview } from '@/components/documents/pdf-preview';

jest.mock('react-native-pdf', () => ({
  __esModule: true,
  default: (props: any) => {
    const { View } = require('react-native');
    return <View testID="native-pdf" {...props} />;
  },
}));

describe('native PDF preview', () => {
  afterEach(() => jest.restoreAllMocks());

  it('loads directly with certificate verification and keeps its source stable during chat rerenders', () => {
    const originalGet = TurboModuleRegistry.get;
    jest.spyOn(TurboModuleRegistry, 'get').mockImplementation((name) => name === 'ReactNativeBlobUtil' ? {} as any : originalGet(name));
    jest.spyOn(UIManager, 'getViewManagerConfig').mockReturnValue({} as any);
    const onLoad = jest.fn();
    const onError = jest.fn();
    const { rerender } = render(<PdfPreview url="https://storage.example/large.pdf" onLoad={onLoad} onError={onError} />);
    const first = screen.getByTestId('native-pdf').props;
    expect(first.source).toEqual({ uri: 'https://storage.example/large.pdf', cache: false });
    expect(first.trustAllCerts).toBe(false);
    rerender(<PdfPreview url="https://storage.example/large.pdf" onLoad={onLoad} onError={onError} />);
    expect(screen.getByTestId('native-pdf').props.source).toBe(first.source);
  });

  it('does not crash an older binary or Expo Go when native modules are missing', () => {
    const originalGet = TurboModuleRegistry.get;
    jest.spyOn(TurboModuleRegistry, 'get').mockImplementation((name) => name === 'ReactNativeBlobUtil' ? null : originalGet(name));
    render(<PdfPreview url="https://storage.example/large.pdf" onLoad={jest.fn()} onError={jest.fn()} />);
    expect(screen.getByText(/Update the app to preview PDFs here/)).toBeTruthy();
    expect(screen.queryByTestId('native-pdf')).toBeNull();
  });

  it('updates page count and supports zoom controls', () => {
    const originalGet = TurboModuleRegistry.get;
    jest.spyOn(TurboModuleRegistry, 'get').mockImplementation((name) => name === 'ReactNativeBlobUtil' ? {} as any : originalGet(name));
    jest.spyOn(UIManager, 'getViewManagerConfig').mockReturnValue({} as any);
    const onLoad = jest.fn();
    render(<PdfPreview url="https://storage.example/notes.pdf" onLoad={onLoad} onError={jest.fn()} />);
    fireEvent(screen.getByTestId('native-pdf'), 'loadComplete', 12);
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Page 1 / 12')).toBeTruthy();
    fireEvent(screen.getByTestId('native-pdf'), 'pageChanged', 4, 12);
    expect(screen.getByText('Page 4 / 12')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Zoom PDF in'));
    expect(screen.getByTestId('native-pdf').props.scale).toBe(1.25);
    fireEvent.press(screen.getByLabelText('Fit PDF to width'));
    expect(screen.getByTestId('native-pdf').props.scale).toBe(1);
  });
});
