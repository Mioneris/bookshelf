export const XHTML: string;
export const DEV_MARKERS: string[];
export function listFiles(dir: string, base?: string, out?: string[]): string[];
export function allowedAssets(config: any, style: any): Set<string>;
export function checkDist(d: { dist: string; config: any; style: any; bridgeSrc: string }): { errors: string[]; bridgeUrls: string[]; files: string[]; bytes: number };
