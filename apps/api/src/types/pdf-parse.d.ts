declare module "pdf-parse/lib/pdf-parse.js" {
  interface PdfResult {
    text: string;
    numpages: number;
  }
  const pdfParse: (dataBuffer: Buffer) => Promise<PdfResult>;
  export default pdfParse;
}
