import React, { useEffect, useRef, useState, useImperativeHandle, forwardRef } from 'react';
import { ChevronLeft, ChevronRight, Loader2, FileText, ZoomIn, ZoomOut, Crop } from 'lucide-react';

// Declaration for the global library loaded via CDN in index.html
declare const pdfjsLib: any;

interface PDFViewerProps {
  fileData: ArrayBuffer | null;
  currentPage: number;
  onPageChange: (page: number) => void;
  onFileLoaded: (pageCount: number) => void;
  isSnipping: boolean;
  onSnip: (imageData: string) => void;
}

export interface PDFViewerHandle {
  captureSlide: () => Promise<string | null>;
}

const PDFViewer = forwardRef<PDFViewerHandle, PDFViewerProps>(({ fileData, currentPage, onPageChange, onFileLoaded, isSnipping, onSnip }, ref) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [numPages, setNumPages] = useState(0);
  const [scaleMultiplier, setScaleMultiplier] = useState(1);
  
  // Selection State
  const [isSelecting, setIsSelecting] = useState(false);
  const [selection, setSelection] = useState<{x: number, y: number, w: number, h: number} | null>(null);
  const startPosRef = useRef<{x: number, y: number} | null>(null);

  // Helper to compress large slides before returning
  const getCompressedImage = (canvas: HTMLCanvasElement): string => {
      // If canvas is huge, scale it down for AI processing to avoid timeouts
      const MAX_WIDTH = 1600;
      if (canvas.width > MAX_WIDTH) {
          const scale = MAX_WIDTH / canvas.width;
          const tempCanvas = document.createElement('canvas');
          tempCanvas.width = MAX_WIDTH;
          tempCanvas.height = canvas.height * scale;
          const ctx = tempCanvas.getContext('2d');
          ctx?.drawImage(canvas, 0, 0, tempCanvas.width, tempCanvas.height);
          return tempCanvas.toDataURL('image/jpeg', 0.85);
      }
      return canvas.toDataURL('image/jpeg', 0.85);
  };

  useImperativeHandle(ref, () => ({
    captureSlide: async () => {
      if (canvasRef.current) {
        return getCompressedImage(canvasRef.current);
      }
      return null;
    }
  }));

  // Load Document
  useEffect(() => {
    if (fileData) {
      setLoading(true);
      const bufferClone = fileData.slice(0);
      
      const loadingTask = pdfjsLib.getDocument(bufferClone);
      loadingTask.promise.then((pdf: any) => {
        setPdfDoc(pdf);
        setNumPages(pdf.numPages);
        onFileLoaded(pdf.numPages);
        setLoading(false);
      }, (reason: any) => {
        console.error(reason);
        setLoading(false);
      });
    }
  }, [fileData, onFileLoaded]);

  // Render Page
  useEffect(() => {
    const renderPage = async () => {
      if (!pdfDoc || !canvasRef.current) return;

      try {
        const page = await pdfDoc.getPage(currentPage);
        const canvas = canvasRef.current;
        const context = canvas.getContext('2d');
        
        const viewportRaw = page.getViewport({ scale: 1.0 });
        
        // Calculate available width with robust fallbacks
        const availableWidth = scrollContainerRef.current?.clientWidth 
            || containerRef.current?.clientWidth 
            || 800;
            
        // Subtract padding (p-6 = 48px)
        const baseScale = (availableWidth - 48) / viewportRaw.width; 
        
        const finalScale = baseScale * scaleMultiplier;
        const viewport = page.getViewport({ scale: finalScale });

        // Improve rendering quality for High DPI screens
        const outputScale = window.devicePixelRatio || 1;

        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = Math.floor(viewport.width) + "px";
        canvas.style.height = Math.floor(viewport.height) + "px";

        const transform = outputScale !== 1 
          ? [outputScale, 0, 0, outputScale, 0, 0] 
          : null;

        const renderContext = {
          canvasContext: context,
          transform: transform,
          viewport: viewport,
        };
        
        await page.render(renderContext).promise;
      } catch (err) {
        console.error("Render error", err);
      }
    };

    renderPage();
    
    // Re-render on window resize to maintain fit-to-width
    const handleResize = () => {
        renderPage();
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
    
  }, [pdfDoc, currentPage, scaleMultiplier]);

  // --- Snipping Logic ---

  const getRelativePos = (e: React.MouseEvent) => {
      if (!canvasRef.current) return { x: 0, y: 0 };
      const rect = canvasRef.current.getBoundingClientRect();
      return {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top
      };
  };

  const handleMouseDown = (e: React.MouseEvent) => {
      if (!isSnipping) return;
      e.preventDefault();
      setIsSelecting(true);
      const pos = getRelativePos(e);
      startPosRef.current = pos;
      setSelection({ x: pos.x, y: pos.y, w: 0, h: 0 });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
      if (!isSelecting || !startPosRef.current) return;
      const currentPos = getRelativePos(e);
      const newW = currentPos.x - startPosRef.current.x;
      const newH = currentPos.y - startPosRef.current.y;
      
      setSelection({
          x: newW > 0 ? startPosRef.current.x : currentPos.x,
          y: newH > 0 ? startPosRef.current.y : currentPos.y,
          w: Math.abs(newW),
          h: Math.abs(newH)
      });
  };

  const handleMouseUp = () => {
      if (!isSelecting || !selection || !canvasRef.current) {
          setIsSelecting(false);
          return;
      }
      setIsSelecting(false);
      
      // Capture the selected region
      if (selection.w > 10 && selection.h > 10) { // Increased threshold to avoid misclicks
          try {
             const canvas = canvasRef.current;
             // Calculate ratio between internal rendering resolution and CSS display size
             const rect = canvas.getBoundingClientRect();
             const scaleX = canvas.width / rect.width;
             const scaleY = canvas.height / rect.height;

             const tempCanvas = document.createElement('canvas');
             tempCanvas.width = selection.w * scaleX;
             tempCanvas.height = selection.h * scaleY;
             const ctx = tempCanvas.getContext('2d');
             
             if (ctx) {
                 ctx.drawImage(
                     canvas,
                     selection.x * scaleX, selection.y * scaleY, selection.w * scaleX, selection.h * scaleY,
                     0, 0, tempCanvas.width, tempCanvas.height
                 );
                 // Use JPEG for snipping to keep token count lower for Gemini
                 onSnip(tempCanvas.toDataURL('image/jpeg', 0.9));
             }
          } catch(e) {
              console.error("Failed to crop", e);
          }
      }
      setSelection(null);
  };

  if (!fileData) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-zinc-400/50 border-2 border-dashed border-zinc-200 rounded-3xl m-8 bg-white/40 backdrop-blur-sm">
        <div className="bg-white p-6 rounded-3xl shadow-sm mb-4">
          <FileText className="w-12 h-12 text-primary-300" />
        </div>
        <p className="text-xl font-semibold text-zinc-600">No Slides Uploaded</p>
        <p className="text-sm mt-2 text-zinc-400">Upload a PDF presentation to start focusing</p>
      </div>
    );
  }

  return (
    <div 
        className={`flex flex-col h-full bg-zinc-100/50 relative group select-none ${isSnipping ? 'cursor-crosshair' : ''}`} 
        ref={containerRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => isSelecting && handleMouseUp()}
    >
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-white/60 z-20 backdrop-blur-md transition-all duration-500">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="w-10 h-10 animate-spin text-primary-600" />
            <span className="text-sm font-medium text-primary-900">Preparing Slides...</span>
          </div>
        </div>
      )}
      
      <div 
        ref={scrollContainerRef}
        className="flex-1 overflow-auto p-8 flex justify-center items-start no-scrollbar relative"
      >
        <div className="relative shadow-2xl shadow-primary-900/10 rounded-xl bg-white ring-1 ring-black/5">
            <canvas 
            ref={canvasRef} 
            className="block rounded-lg"
            />
            {/* Selection Overlay */}
            {selection && (
                <div 
                    className="absolute border-2 border-primary-500 bg-primary-500/20 z-10 pointer-events-none rounded-sm backdrop-blur-[1px]"
                    style={{
                        left: selection.x,
                        top: selection.y,
                        width: selection.w,
                        height: selection.h
                    }}
                />
            )}
        </div>
      </div>

      {isSnipping && (
          <div className="absolute top-8 left-1/2 -translate-x-1/2 bg-primary-900/90 text-white px-6 py-2.5 rounded-full text-sm font-semibold shadow-xl shadow-primary-900/20 z-30 pointer-events-none animate-in fade-in slide-in-from-top-4 flex items-center gap-2 backdrop-blur-md border border-white/10">
              <Crop className="w-4 h-4" /> Drag to capture formula or text
          </div>
      )}

      {/* Modern Floating Controls */}
      <div className={`absolute bottom-8 left-1/2 transform -translate-x-1/2 flex items-center gap-2 bg-gray-900/85 backdrop-blur-xl border border-white/10 p-1.5 rounded-full shadow-2xl z-20 transition-all duration-300 ${isSnipping ? 'translate-y-20 opacity-0' : 'opacity-0 group-hover:opacity-100 hover:scale-105'}`}>
        
        <button 
          type="button"
          onClick={() => onPageChange(Math.max(1, currentPage - 1))}
          disabled={currentPage <= 1}
          className="p-3 rounded-full hover:bg-white/20 disabled:opacity-30 transition-all text-white"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        
        <span className="font-mono text-sm font-bold text-white min-w-[3.5rem] text-center bg-white/10 py-1.5 px-3 rounded-full border border-white/5">
          {currentPage} / {numPages}
        </span>

        <button 
          type="button"
          onClick={() => onPageChange(Math.min(numPages, currentPage + 1))}
          disabled={currentPage >= numPages}
          className="p-3 rounded-full hover:bg-white/20 disabled:opacity-30 transition-all text-white"
        >
          <ChevronRight className="w-5 h-5" />
        </button>

        <div className="w-px h-6 bg-white/20 mx-2"></div>

        <button 
          type="button"
          onClick={() => setScaleMultiplier(Math.max(0.5, scaleMultiplier - 0.2))}
          className="p-3 rounded-full hover:bg-white/20 text-white transition-all"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button 
          type="button"
          onClick={() => setScaleMultiplier(Math.min(3.0, scaleMultiplier + 0.2))}
          className="p-3 rounded-full hover:bg-white/20 text-white transition-all"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
});

export default PDFViewer;