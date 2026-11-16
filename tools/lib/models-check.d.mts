export function parseGlbJson(buf: Buffer): any;
export function expectedShelfNames(config: any, style: any): Set<string>;
export function expectedUiNames(style: any): Set<string>;
export function checkModels(d: {
  config: any;
  style: any;
  files: { name: string; glb: any; catalog: any }[];
  fileExists: (rel: string) => boolean;
}): string[];
export function glbBoundsU(json: any, nodeName: string, unit: number): { min: number[]; max: number[] } | null;
