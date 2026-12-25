/**
 * Артефакт нұсқасы: PDF кітапханасы (≈1 МБ) бір файлдық демоға қосылмайды.
 * Сертификат бетте көрінеді, ал PDF сайттың толық нұсқасында жүктеледі.
 */
import type { certPdf as Real } from "@/lib/cert-pdf";

export const PDF_READY = false;

export const certPdf: typeof Real = async () => { throw new Error("PDF демо нұсқада жасалмайды"); };
