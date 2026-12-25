/** Артефакт нұсқасында PDF жүктеу жоқ (pdf.js пен OCR тек сайтта). src/lib/ai/pdf.ts-тің орнына қолданылады. */
export type { Meta, Step } from "../src/lib/ai/pdf";

export async function ingest(...args: unknown[]): Promise<never> {
  void args;
  throw new Error("PDF жүктеу тек сайтта жұмыс істейді.");
}
export const openData = ingest;
export const openUrl = ingest;
export const drawPage = ingest;
export const stopOcr = async () => undefined;
export const highlight = () => null;
