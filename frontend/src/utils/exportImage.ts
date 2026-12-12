import { toBlob } from "html-to-image";

export async function createReportImageBlob(element: HTMLElement): Promise<Blob> {
  const blob = await toBlob(element, {
    backgroundColor: "#ffffff",
    pixelRatio: 2.5,
    cacheBust: true,
    style: {
      margin: "0",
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
