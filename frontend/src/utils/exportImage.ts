import { toBlob } from "html-to-image";

export async function createReportImageBlob(element: HTMLElement): Promise<Blob> {
  const width = Math.max(element.scrollWidth || 0, element.offsetWidth || 0, 1024);
  const height = Math.max(element.scrollHeight || 0, element.offsetHeight || 0);

  const blob = await toBlob(element, {
    backgroundColor: "#ffffff",
    pixelRatio: 2,
    width,
    height,
    cacheBust: true,
    style: {
      margin: "0",
      width: `${width}px`,
      maxWidth: "none",
    },
  });
  if (!blob) {
    throw new Error("Could not generate PNG image from report.");
  }
  return blob;
}

export async function downloadReportImage(
  element: HTMLElement,
  accountDate: string
): Promise<void> {
  const blob = await createReportImageBlob(element);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `SSA-BUNK-ACCOUNTS-${accountDate}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
