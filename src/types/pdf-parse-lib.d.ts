declare module "pdf-parse/lib/pdf-parse.js" {
  interface PdfParseData {
    numpages: number;
    numrender: number;
    info: Record<string, unknown>;
    metadata: unknown;
    text: string;
    version: string;
  }

  function pdfParse(dataBuffer: Buffer | Uint8Array): Promise<PdfParseData>;
  export = pdfParse;
}
