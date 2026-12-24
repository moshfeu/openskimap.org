const JPEG_QUALITY = 0.92;
// Some iPhones cannot draw on a canvas with more pixels than about this
const MAX_PIXELS = 16_000_000;

export interface JpegFile {
  blob: Blob;
  fileName: string;
  // True when the picture was made again, which drops the details in the file
  converted: boolean;
}

const isJpeg = (file: File) =>
  file.type === "image/jpeg" || /\.jpe?g$/i.test(file.name);

const isHeic = (file: File) =>
  /^image\/hei[cf]/.test(file.type) || /\.hei[cf]$/i.test(file.name);

// Safari can read HEIC by itself. Other browsers need a decoder, which is
// large, so it loads only when used.
async function decode(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file);
  } catch {
    const { heicTo } = await import("heic-to");
    return heicTo({ blob: file, type: "bitmap" });
  }
}

// Draws the picture, made smaller when it is too large for a canvas
function encode(bitmap: ImageBitmap): Promise<Blob> {
  const scale = Math.min(
    1,
    Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(bitmap.width * scale);
  canvas.height = Math.floor(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("Could not read the photo.")),
      "image/jpeg",
      JPEG_QUALITY,
    ),
  );
}

// Gives the photo as a JPEG, which every browser can show
export async function toJpeg(file: File): Promise<JpegFile> {
  if (isJpeg(file)) {
    return { blob: file, fileName: file.name, converted: false };
  }
  if (!isHeic(file)) {
    throw new Error("Choose a JPEG or HEIC photo.");
  }
  const blob = await encode(await decode(file));
  return {
    blob,
    fileName: file.name.replace(/\.hei[cf]$/i, "") + ".jpg",
    converted: true,
  };
}
