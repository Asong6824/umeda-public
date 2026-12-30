export type BookFinderCall = (request: Record<string, unknown>) => Promise<Record<string, unknown>>;

export interface DownloadedBook {
  vault_id: string;
  path: string;
  hash: string;
  title: string;
  deduped: boolean;
}

export interface BookFinderComponentProps {
  call: BookFinderCall;
  close(): void;
  downloaded(): Promise<void>;
  open(result: DownloadedBook): void;
  askAgent(prompt: string): Promise<void>;
}
