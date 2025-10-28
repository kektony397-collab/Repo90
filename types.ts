
export type RideStatus = 'idle' | 'running' | 'stopped';

export interface Position {
  lat: number;
  lng: number;
  timestamp: number;
}
