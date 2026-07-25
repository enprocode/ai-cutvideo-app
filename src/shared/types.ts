export interface TranscriptionSegment {
  text: string;
  start: number;
  end: number;
}

export interface VideoCut {
  id: string;
  start: number;
  end: number;
  label?: string;
}

export interface Highlight {
  start: number;
  end: number;
  reason: string;
}

export interface TextOverlayItem {
  text: string;
  startTime: number;
  endTime: number;
  x?: number;
  y?: number;
}

export interface TextStyle {
  font?: string;
  fontSize?: number;
  fontColor?: string;
  backgroundColor?: string;
  backgroundAlpha?: number;
  outlineColor?: string;
  outlineWidth?: number;
  position?: 'top' | 'bottom' | 'center' | 'custom';
}

export interface TextOverlayConfig {
  text: TextOverlayItem[];
  style: TextStyle;
}

export interface ExportSettings {
  resolution: '1080p' | '720p' | '480p';
  bitrate: string;
  framerate: number;
  audioQuality: number;
}

export interface Template {
  id: string;
  name: string;
  textStyle: TextStyle;
  exportSettings: ExportSettings;
  createdAt: number;
}

