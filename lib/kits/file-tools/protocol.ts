export type FileToolRequest =
  | { kind: 'open'; file: File; mode: 'zip' | 'hex' }
  | { kind: 'hex'; file?: File; options: Record<string, string> }
  | { kind: 'extract'; file?: File; names: string[] }
  | { kind: 'create' | 'folder'; files: File[]; paths?: string[] }
