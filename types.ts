
export interface Note {
  slideNumber: number;
  content: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  isError?: boolean;
  groundingUrls?: Array<{
    title: string;
    uri: string;
  }>;
}

export enum AIStatus {
  IDLE = 'IDLE',
  THINKING = 'THINKING',
  SEARCHING = 'SEARCHING',
  COMPLETED = 'COMPLETED',
  ERROR = 'ERROR'
}

export interface NotePageData {
  mode: 'text';
  rawHtml: string;
}

export interface StoredDocument {
  id: string;
  name: string;
  data: ArrayBuffer;
  notes: Record<number, string | NotePageData>; // Support legacy string and new object
  lastModified: number;
}

export interface Folder {
  id: string;
  name: string;
  documents: StoredDocument[];
  color: string;
}

export type ThemeColor = 'violet' | 'ocean' | 'emerald' | 'rose' | 'amber';
export type BackgroundStyle = 'noise' | 'mesh' | 'minimal';

export interface UserSettings {
  name: string;
  theme: ThemeColor;
  background: BackgroundStyle;
}
