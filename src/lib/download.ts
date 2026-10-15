/** Browser-only: save text as a file on the user's machine. Nothing is sent anywhere: the file is made in memory and handed to the browser. */

/** A UTF-8 byte-order mark makes Excel read accented and non-Latin characters in a CSV correctly. */
const UTF8_BOM = "﻿";

export function downloadText(fileName: string, mimeType: string, text: string, options: { bom?: boolean } = {}): void {
  const blob = new Blob([options.bom ? UTF8_BOM + text : text], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000); // after the browser has started the download
}
