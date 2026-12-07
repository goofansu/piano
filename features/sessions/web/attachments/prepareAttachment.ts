const heifType = /^image\/(heic|heif)(-sequence)?$/i;
const heifExtension = /\.hei[cf]$/i;

export async function prepareAttachment(file: File): Promise<File> {
  if (!heifExtension.test(file.name) && !heifType.test(file.type)) return file;
  try {
    const { heicTo, isHeic } = await import("heic-to/csp");
    if (!(await isHeic(file))) throw new Error();
    const jpeg = await heicTo({ blob: file, type: "image/jpeg", quality: 0.9 });
    if (jpeg.type !== "image/jpeg") throw new Error();
    return new File([jpeg], `${file.name.replace(heifExtension, "")}.jpg`, { type: "image/jpeg" });
  } catch {
    throw new Error(
      `Could not convert ${file.name}. Try exporting it as JPEG and attaching it again.`,
    );
  }
}
