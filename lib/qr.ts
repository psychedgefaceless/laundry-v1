import QRCode from "qrcode";

/** Returns a PNG data URL for the given text, for <img> tags and Telegram. */
export async function qrDataUrl(text: string): Promise<string> {
  return QRCode.toDataURL(text, { width: 320, margin: 2 });
}

/** Returns a PNG buffer, for sending as a Telegram photo. */
export async function qrPngBuffer(text: string): Promise<Buffer> {
  return QRCode.toBuffer(text, { width: 480, margin: 2 });
}
