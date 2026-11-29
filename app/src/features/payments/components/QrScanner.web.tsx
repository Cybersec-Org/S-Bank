interface QrScannerProps {
  readonly onScanned: (data: string) => void;
}

/** Web (P-10): no camera scanner on a computer – the request id is entered by hand on the same screen. */
export function QrScanner(_props: QrScannerProps) {
  return null;
}
