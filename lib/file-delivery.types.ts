/** Shared contract for the platform-specific file delivery implementations. */
export type Deliverable = {
  fileName: string;
  mimeType: string;
  dialogTitle: string;
  uti?: string;
} & ({ kind: 'bytes'; bytes: Uint8Array } | { kind: 'text'; text: string });
