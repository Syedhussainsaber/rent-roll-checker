/**
 * Saves text as a file. Built in the browser, so nothing is sent to a server.
 * Starts with a byte-order mark so Excel on Windows reads it as UTF-8 (otherwise "×" shows as "Ã—").
 */
export function downloadText(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
