/** Shared types for the Lineage Engine UI */

export interface PaperEntry {
  id: string;
  title: string;
  ready: boolean;
  supabaseUrl?: string | null;
  uploadedAt: string;
}

export interface ExtractionResult {
  /** Unique key for React rendering */
  _key: string;
  found: boolean;
  exact_sentence: string | null;
  page_number: number | null;
  context: string | null;
  answer?: string | null; // For learning mode
  verdict: "SUPPORTS" | "REFUTES" | "UNRELATED" | "ANSWERED" | "NOT_FOUND";
  paperTitle: string;
  paperId: string;
  /** Direct Supabase Storage URL for the PDF — bypasses Vercel */
  supabaseUrl?: string | null;
  /** The original claim text the user typed */
  claim: string;
}
