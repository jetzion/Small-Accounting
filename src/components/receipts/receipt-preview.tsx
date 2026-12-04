/** PDFs, JPEGs and PNGs can be shown inline; HEIC cannot. */
export const previewable = (contentType: string) => ["application/pdf", "image/jpeg", "image/png"].includes(contentType);

/**
 * The receipt file shown inline: PDFs in a frame, JPEG and PNG as images. HEIC only opens as a file.
 * `small` gives a thumbnail-sized preview, with the PDF viewer's toolbar hidden.
 */
export function ReceiptPreview({ id, contentType, fileName, small = false }: { id: string; contentType: string; fileName: string; small?: boolean }) {
  const src = `/receipts/${id}/file`;
  if (contentType === "application/pdf") {
    return small ? (
      <iframe src={`${src}#toolbar=0&navpanes=0&view=FitH`} title={fileName} className="h-56 w-44 rounded-lg border" />
    ) : (
      <iframe src={src} title={fileName} className="h-[70vh] w-full rounded-lg border" />
    );
  }
  if (contentType === "image/jpeg" || contentType === "image/png") {
    // A private, signed-in-only file: next/image's optimizer would fetch it without the session.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={fileName} className={`${small ? "max-h-56 max-w-44" : "max-h-[70vh]"} w-auto rounded-lg border object-contain`} />;
  }
  return (
    <p className="text-sm text-muted-foreground">
      No preview for this file type.{" "}
      <a href={src} className="underline">
        Open the file
      </a>
    </p>
  );
}
