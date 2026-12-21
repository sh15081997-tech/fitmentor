// A photo from the camera or the gallery → JPEG with the long side at most 1280 px (as PhotoUtil.kt).
const MAX_SIDE = 1280;

export interface Photo { /** base64 without the «data:» prefix */ base64: string; /** for <img src> */ url: string }

export async function loadPhoto(file: File): Promise<Photo> {
  const img = await decode(file);
  const w = img.width, h = img.height;
  const k = Math.min(1, MAX_SIDE / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * k));
  canvas.height = Math.max(1, Math.round(h * k));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  if ("close" in img && typeof img.close === "function") img.close();
  const url = canvas.toDataURL("image/jpeg", 0.85);
  return { url, base64: url.slice(url.indexOf(",") + 1) };
}

/** Decodes with the photo's own rotation applied (iPhone photos are often stored sideways). */
async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      // Older Safari: fall back to <img>, which also respects the rotation.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
