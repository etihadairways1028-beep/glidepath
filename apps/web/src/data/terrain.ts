/**
 * Ground elevation along a route, from the same free terrain tiles the 3D map uses
 * (Mapzen/AWS "Terrarium" PNGs: height = R·256 + G + B/256 − 32768 metres).
 * Tiles are fetched once and kept for the session; a whole route needs a handful.
 */
const URL_T = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const cache = new Map<string, Promise<ImageData | null>>();

function tile(z: number, x: number, y: number): Promise<ImageData | null> {
  const k = `${z}/${x}/${y}`;
  let p = cache.get(k);
  if (!p) {
    p = new Promise<ImageData | null>((resolve) => {
      const img = new Image(); img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
          const g = c.getContext("2d", { willReadFrequently: true })!; g.drawImage(img, 0, 0);
          resolve(g.getImageData(0, 0, c.width, c.height));
        } catch { resolve(null); }
      };
      img.onerror = () => resolve(null);
      img.src = URL_T.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));
    });
    cache.set(k, p);
  }
  return p;
}

/** Elevation in feet at each point (null where the tile couldn't load). Zoom 9: about 300 m a pixel at mid latitudes. */
export async function elevationsFt(points: Array<{ lat: number; lon: number }>, z = 9): Promise<Array<number | null>> {
  const n = 2 ** z;
  return Promise.all(points.map(async ({ lat, lon }) => {
    const la = Math.max(-85, Math.min(85, lat)) * Math.PI / 180;
    const fx = ((lon + 180) / 360) * n, fy = ((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2) * n;
    const tx = Math.floor(fx), ty = Math.floor(fy);
    const im = await tile(z, ((tx % n) + n) % n, Math.max(0, Math.min(n - 1, ty)));
    if (!im) return null;
    const px = Math.min(im.width - 1, Math.floor((fx - tx) * im.width)), py = Math.min(im.height - 1, Math.floor((fy - ty) * im.height));
    const i = (py * im.width + px) * 4, d = im.data;
    const m = d[i]! * 256 + d[i + 1]! + d[i + 2]! / 256 - 32768;
    return Math.max(0, m) * 3.28084;   // sea stays at zero
  }));
}
