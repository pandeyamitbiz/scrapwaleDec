const LIMIT = 280 * 1024;

/** Makes a KYC file fit the server limits: pictures become a JPG under 280 KB, a PDF is sent as it is (5 MB at most). */
export async function prepareKycFile(file: File): Promise<Blob> {
  if (file.type === 'application/pdf') {
    if (file.size > 5 * 1024 * 1024) throw new Error('This PDF is over 5 MB. Use a smaller one.');
    return file;
  }
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('This file cannot be read. Use a JPG, PNG or PDF.'); }
  for (const side of [1600, 1200, 900]) {
    const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    for (const q of [0.85, 0.7, 0.55]) {
      const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q));
      if (b && b.size <= LIMIT) return b;
    }
  }
  throw new Error('This picture is too large. Take a smaller photo.');
}
