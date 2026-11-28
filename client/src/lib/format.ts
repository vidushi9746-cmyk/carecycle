import { DateTime } from "luxon";

export type DoseStatus = "taken" | "skipped" | "missed" | "due" | "upcoming";

export function fmtTime(hhmm: string) {
  const dt = DateTime.fromFormat(hhmm, "HH:mm");
  return dt.isValid ? dt.toFormat("h:mm a") : hhmm;
}

export function fmtDate(iso: string, fmt = "ccc d LLL") {
  const dt = DateTime.fromISO(iso);
  return dt.isValid ? dt.toFormat(fmt) : iso;
}

export function relative(iso: string | Date) {
  const dt = typeof iso === "string" ? DateTime.fromISO(iso) : DateTime.fromJSDate(iso);
  return dt.toRelative() ?? "";
}

export function browserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function timezoneList(): string[] {
  try {
    // @ts-ignore - supportedValuesOf exists in modern browsers
    const list = Intl.supportedValuesOf?.("timeZone") as string[] | undefined;
    if (list?.length) return list;
  } catch {}
  return ["UTC", "Asia/Kolkata", "Europe/London", "America/New_York", "America/Los_Angeles", "Asia/Singapore"];
}

export function fmtQty(n: number | string) {
  const v = Number(n);
  return Number.isInteger(v) ? String(v) : v.toFixed(1).replace(/\.0$/, "");
}

/** Read a file as base64, downscaling large images to keep uploads small. */
export async function fileToUpload(file: File): Promise<{ dataBase64: string; mimeType: string; fileName: string }> {
  const isImage = file.type.startsWith("image/") && !/heic|heif/i.test(file.type);
  if (isImage) {
    try {
      const bitmap = await createImageBitmap(file);
      const max = 2000;
      const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
      return { dataBase64: dataUrl.split(",")[1], mimeType: "image/jpeg", fileName: file.name };
    } catch {
      /* fall back to raw upload */
    }
  }
  const buf = await file.arrayBuffer();
  let binary = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { dataBase64: btoa(binary), mimeType: file.type || "application/octet-stream", fileName: file.name };
}
