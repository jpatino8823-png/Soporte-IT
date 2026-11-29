// Puente con el componente nativo de Android "NetScan" (ver native/android/NetScanPlugin.java).
import { Capacitor, registerPlugin } from '@capacitor/core';

export type NetInfo = { ip: string | null; prefix: number | null; gateway: string | null; dns: string[]; wifi: boolean; connected: boolean };
export type HostResult = { ip: string; alive: boolean; latencyMs: number | null; open: number[]; hostname?: string; mac?: string };

type NetScanPlugin = {
  getNetworkInfo(): Promise<NetInfo>;
  scanHosts(o: { hosts: string[]; ports: number[]; timeoutMs: number; resolveNames: boolean }): Promise<{ results: HostResult[] }>;
};

/** Devuelve el componente nativo, o null si la app corre en un navegador (donde no se puede escanear la red). */
export function nativeScan(): NetScanPlugin | null {
  try {
    if (!Capacitor.isNativePlatform()) return null;
    return registerPlugin<NetScanPlugin>('NetScan');
  } catch {
    return null;
  }
}
