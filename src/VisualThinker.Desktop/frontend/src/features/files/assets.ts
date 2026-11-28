// Board images: assetId -> object URL, built from the PNG payloads the host sends. Revoked when the board unloads.
const urls = new Map<string, string>();

function pngBlobUrl(base64: string): string {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
}

export function setAssets(assets: readonly { id: string; pngBase64: string }[]): void {
  clearAssets();
  for (const a of assets) urls.set(a.id, pngBlobUrl(a.pngBase64));
}

export function addAsset(id: string, base64: string): string {
  const old = urls.get(id);
  if (old) URL.revokeObjectURL(old);
  const url = pngBlobUrl(base64);
  urls.set(id, url);
  return url;
}

export const assetUrl = (id: string): string | undefined => urls.get(id);

export function clearAssets(): void {
  for (const u of urls.values()) URL.revokeObjectURL(u);
  urls.clear();
}
