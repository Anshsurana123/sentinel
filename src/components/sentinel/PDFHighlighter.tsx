"use client";

import { useState, useCallback, useEffect } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

if (typeof window !== "undefined") {
  pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
}

interface PDFHighlighterProps {
  pdfUrl: string;
  exactSentence: string;
  pageNumber: number;
  paperId: string;
}

export default function PDFHighlighter({
  pdfUrl,
  exactSentence,
  pageNumber,
}: PDFHighlighterProps) {
  const [numPages, setNumPages] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(pageNumber || 1);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Keep currentPage in sync when the pageNumber prop changes
  useEffect(() => {
    if (pageNumber) {
      setCurrentPage(pageNumber);
    }
  }, [pageNumber]);

  const onDocumentLoadSuccess = ({ numPages }: { numPages: number }) => {
    setNumPages(numPages);
    setCurrentPage(pageNumber || 1);
    setLoadError(null);
  };

  const onDocumentLoadError = (error: Error) => {
    console.error("PDF load error:", error);
    setLoadError(error.message);
  };

  const customTextRenderer = useCallback(
    ({ str }: { str: string }): string => {
      if (!exactSentence || !str || str.trim().length < 2) return str;

      // 1. Try case-insensitive exact matching first if the entire sentence is within this text chunk
      const exactIndex = str.toLowerCase().indexOf(exactSentence.toLowerCase());
      if (exactIndex !== -1) {
        const matchText = str.slice(exactIndex, exactIndex + exactSentence.length);
        const before = str.slice(0, exactIndex);
        const after = str.slice(exactIndex + exactSentence.length);
        
        const escapeHTML = (text: string) =>
          text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        
        return `${escapeHTML(before)}<mark style="background: rgba(0, 255, 65, 0.25); color: #00ff41; border-bottom: 2px solid #00ff41; padding: 0 2px;">${escapeHTML(matchText)}</mark>${escapeHTML(after)}`;
      }

      // 2. Otherwise, perform robust word-based matching for chunks split by PDF.js
      const stopWords = new Set([
        "the", "and", "for", "are", "but", "not", "you", "all", "can", "her", "was", "one", "our", "out",
        "had", "has", "have", "that", "with", "this", "from", "they", "will", "been", "were", "said",
        "each", "which", "their", "time", "more", "very", "when", "come", "here", "just", "like", "long",
        "make", "many", "over", "such", "take", "than", "them", "well", "also", "about", "would", "there"
      ]);

      // Split the target sentence into significant words (excluding small stop words)
      const targetWords = exactSentence
        .split(/\s+/)
        .map(w => w.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, "")) // trim leading/trailing punctuation
        .filter(w => w.length >= 3 && !stopWords.has(w.toLowerCase()))
        .filter(Boolean);

      if (targetWords.length === 0) {
        return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      }

      // Sort targets longest-first to prevent greedy matching issues (e.g. Node.js before Node)
      const sortedTargets = [...targetWords].sort((a, b) => b.length - a.length);
      const escapedTargets = sortedTargets.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
      
      // Match full words at boundaries (if they start/end with an alphanumeric character)
      const patterns = escapedTargets.map(w => {
        const startBoundary = /^[a-zA-Z0-9]/.test(w) ? "\\b" : "";
        const endBoundary = /[a-zA-Z0-9]$/.test(w) ? "\\b" : "";
        return `${startBoundary}${w}${endBoundary}`;
      });

      const regex = new RegExp(`(${patterns.join("|")})`, "gi");

      const parts = str.split(regex);
      return parts
        .map((part, index) => {
          const isMatch = index % 2 === 1;
          const escapedPart = part.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
          if (isMatch && part.trim().length > 0) {
            return `<mark style="background: rgba(0, 255, 65, 0.25); color: #00ff41; border-bottom: 2px solid #00ff41; padding: 0 2px;">${escapedPart}</mark>`;
          }
          return escapedPart;
        })
        .join("");
    },
    [exactSentence]
  );

  if (loadError) {
    return (
      <div style={{ fontFamily: "monospace", color: "#ff4141", padding: "12px", border: "1px solid #ff4141" }}>
        PDF_LOAD_ERROR // {loadError}
      </div>
    );
  }

  return (
    <div style={{ fontFamily: "monospace", color: "#fff" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
        <span style={{ color: "#00ff41", fontSize: "12px" }}>
          PDF_VIEWER // PAGE_{currentPage}_OF_{numPages}
        </span>
        <div style={{ display: "flex", gap: "8px" }}>
          <button
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={currentPage <= 1}
            style={{
              fontFamily: "monospace", fontSize: "11px",
              background: "#000", color: "#00ff41",
              border: "1px solid #333", padding: "2px 8px",
              cursor: currentPage <= 1 ? "not-allowed" : "pointer",
              opacity: currentPage <= 1 ? 0.4 : 1,
            }}
          >
            ← PREV
          </button>
          <button
            onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
            disabled={currentPage >= numPages}
            style={{
              fontFamily: "monospace", fontSize: "11px",
              background: "#000", color: "#00ff41",
              border: "1px solid #333", padding: "2px 8px",
              cursor: currentPage >= numPages ? "not-allowed" : "pointer",
              opacity: currentPage >= numPages ? 0.4 : 1,
            }}
          >
            NEXT →
          </button>
        </div>
      </div>

      {/* Extracted sentence reminder */}
      <div style={{
        fontSize: "11px", color: "#666", marginBottom: "8px",
        borderLeft: "2px solid #00ff41", paddingLeft: "8px",
        fontStyle: "italic"
      }}>
        HIGHLIGHTING // &quot;{exactSentence?.slice(0, 100)}...&quot;
      </div>

      {/* PDF Document */}
      <div style={{ border: "1px solid #333", overflow: "auto", maxHeight: "500px", background: "#111" }}>
        <Document
          file={pdfUrl}
          onLoadSuccess={onDocumentLoadSuccess}
          onLoadError={onDocumentLoadError}
          loading={
            <div style={{ padding: "20px", color: "#333", fontFamily: "monospace" }}>
              LOADING_PDF▋
            </div>
          }
        >
          <Page
            key={`page_${currentPage}_${exactSentence}`}
            pageNumber={currentPage}
            customTextRenderer={customTextRenderer as any}
            renderAnnotationLayer={true}
            renderTextLayer={true}
            width={600}
            loading={
              <div style={{ padding: "20px", color: "#333", fontFamily: "monospace" }}>
                RENDERING_PAGE▋
              </div>
            }
          />
        </Document>
      </div>
    </div>
  );
}
