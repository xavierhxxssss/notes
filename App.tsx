
import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { Upload, BookOpen, PenTool, ArrowRight, Wand2, Plus, Download, ChevronRight, X, Loader2, Folder as FolderIcon, FileText, ArrowLeft, Trash2, Pencil, AlertCircle, Bold, Italic, Underline, Type, Image as ImageIcon, Eraser, Square, Circle, Minus, Save, Table, Scissors, Grid, List, MoreVertical, Layout, Settings, User, Palette, Monitor, Paperclip, ChevronDown, AlignLeft, Move, GripHorizontal, MousePointer2, Sparkles, Undo2, Check, FileDown, Printer, Columns, Rows, FileStack, LayoutTemplate, LogOut } from 'lucide-react';
import PDFViewer, { PDFViewerHandle } from './components/PDFViewer';
import ChatWidget from './components/ChatWidget';
import * as GeminiService from './services/geminiService';
import { Note, AIStatus, Folder, StoredDocument, UserSettings, ThemeColor, BackgroundStyle, NotePageData } from './types';
import { jsPDF } from "jspdf";
import html2canvas from 'html2canvas';

// Declaration for global PDF.js library
declare const pdfjsLib: any;

// --- Constants & Data ---

const THEMES: Record<ThemeColor, Record<number, string>> = {
  violet: { 50: '#f5f3ff', 100: '#ede9fe', 200: '#ddd6fe', 300: '#c4b5fd', 400: '#a78bfa', 500: '#8b5cf6', 600: '#7c3aed', 700: '#6d28d9', 800: '#5b21b6', 900: '#4c1d95' },
  ocean: { 50: '#f0f9ff', 100: '#e0f2fe', 200: '#bae6fd', 300: '#7dd3fc', 400: '#38bdf8', 500: '#0ea5e9', 600: '#0284c7', 700: '#0369a1', 800: '#075985', 900: '#0c4a6e' },
  emerald: { 50: '#ecfdf5', 100: '#d1fae5', 200: '#a7f3d0', 300: '#6ee7b7', 400: '#34d399', 500: '#10b981', 600: '#059669', 700: '#047857', 800: '#065f46', 900: '#064e3b' },
  rose: { 50: '#fff1f2', 100: '#ffe4e6', 200: '#fecdd3', 300: '#fda4af', 400: '#fb7185', 500: '#f43f5e', 600: '#e11d48', 700: '#be123c', 800: '#9f1239', 900: '#881337' },
  amber: { 50: '#fffbeb', 100: '#fef3c7', 200: '#fde68a', 300: '#fcd34d', 400: '#fbbf24', 500: '#f59e0b', 600: '#d97706', 700: '#b45309', 800: '#92400e', 900: '#78350f' },
};

// --- Export Types ---
type ExportLayout = 'portrait_stacked' | 'landscape_side' | 'separate_pages';

interface ExportConfig {
  layout: ExportLayout;
  fontFamily: 'sans' | 'serif' | 'mono';
  fontSize: 'normal' | 'large';
  colorTheme: 'light' | 'warm';
}

// --- Helper Functions ---

const stripHtml = (html: string) => {
    const tmp = window.document.createElement("DIV");
    tmp.innerHTML = html;
    return tmp.textContent || "";
};

// --- Components ---

interface SketchPadProps {
    onClose: () => void;
    onSave: (dataUrl: string) => void;
}

const SketchPad: React.FC<SketchPadProps> = ({ onClose, onSave }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const [tool, setTool] = useState<'pen' | 'rect' | 'circle' | 'line' | 'eraser' | 'graph'>('pen');
    const [color, setColor] = useState('#000000');
    const [lineWidth, setLineWidth] = useState(2);
    const [isDrawing, setIsDrawing] = useState(false);
    
    // Refs for drawing state
    const startPos = useRef({ x: 0, y: 0 });
    const lastPos = useRef({ x: 0, y: 0 });
    const [snapshot, setSnapshot] = useState<ImageData | null>(null);

    // Initialize Canvas with DPI support
    useLayoutEffect(() => {
        const canvas = canvasRef.current;
        const container = containerRef.current;
        if (canvas && container) {
            const rect = container.getBoundingClientRect();
            const dpr = window.devicePixelRatio || 1;
            
            // Set physical dimensions
            canvas.width = rect.width * dpr;
            canvas.height = rect.height * dpr;
            
            // Set CSS dimensions
            canvas.style.width = `${rect.width}px`;
            canvas.style.height = `${rect.height}px`;

            const ctx = canvas.getContext('2d');
            if (ctx) {
                ctx.scale(dpr, dpr); // Scale context to match DPI
                ctx.fillStyle = "white";
                ctx.fillRect(0, 0, rect.width, rect.height);
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
            }
        }
    }, []);

    const getMousePos = (e: React.MouseEvent) => {
        const canvas = canvasRef.current;
        if (!canvas) return { x: 0, y: 0 };
        const rect = canvas.getBoundingClientRect();
        // Since we used ctx.scale(dpr, dpr), we work in CSS pixels inside the context
        return { 
            x: e.clientX - rect.left, 
            y: e.clientY - rect.top 
        };
    };

    const startDrawing = (e: React.MouseEvent) => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;

        setIsDrawing(true);
        const pos = getMousePos(e);
        startPos.current = pos;
        lastPos.current = pos;
        
        // Save state from the backing store (physical pixels)
        setSnapshot(ctx.getImageData(0, 0, canvas.width, canvas.height));
        
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y);
    };

    const draw = (e: React.MouseEvent) => {
        if (!isDrawing) return;
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;

        const currPos = getMousePos(e);

        if (tool === 'pen' || tool === 'eraser') {
            ctx.beginPath();
            ctx.moveTo(lastPos.current.x, lastPos.current.y);
            ctx.lineTo(currPos.x, currPos.y);
            
            ctx.strokeStyle = tool === 'eraser' ? '#ffffff' : color;
            ctx.lineWidth = tool === 'eraser' ? 20 : lineWidth;
            ctx.stroke();
            
            lastPos.current = currPos;
        } else {
            // Restore snapshot to clear previous frame of the shape being dragged
            if (snapshot) {
                ctx.putImageData(snapshot, 0, 0);
            }
            ctx.beginPath();
            ctx.strokeStyle = color;
            ctx.lineWidth = lineWidth;

            if (tool === 'line') {
                ctx.moveTo(startPos.current.x, startPos.current.y);
                ctx.lineTo(currPos.x, currPos.y);
                ctx.stroke();
            } else if (tool === 'rect') {
                ctx.strokeRect(startPos.current.x, startPos.current.y, currPos.x - startPos.current.x, currPos.y - startPos.current.y);
            } else if (tool === 'circle') {
                const radius = Math.sqrt(Math.pow(currPos.x - startPos.current.x, 2) + Math.pow(currPos.y - startPos.current.y, 2));
                ctx.arc(startPos.current.x, startPos.current.y, radius, 0, 2 * Math.PI);
                ctx.stroke();
            } else if (tool === 'graph') {
                // Coordinate System Logic
                const x = Math.min(startPos.current.x, currPos.x);
                const y = Math.min(startPos.current.y, currPos.y);
                const w = Math.abs(currPos.x - startPos.current.x);
                const h = Math.abs(currPos.y - startPos.current.y);
                const midX = x + w / 2;
                const midY = y + h / 2;

                // Draw X Axis
                ctx.beginPath();
                ctx.moveTo(x, midY);
                ctx.lineTo(x + w, midY);
                ctx.stroke();

                // Draw Y Axis
                ctx.beginPath();
                ctx.moveTo(midX, y + h);
                ctx.lineTo(midX, y); // Arrow points up (y is smaller at top)
                ctx.stroke();

                // Draw Arrows
                const arrowSize = 8;
                // X Arrow (Right)
                ctx.beginPath();
                ctx.moveTo(x + w - arrowSize, midY - arrowSize/2);
                ctx.lineTo(x + w, midY);
                ctx.lineTo(x + w - arrowSize, midY + arrowSize/2);
                ctx.stroke();
                // Y Arrow (Top)
                ctx.beginPath();
                ctx.moveTo(midX - arrowSize/2, y + arrowSize);
                ctx.lineTo(midX, y);
                ctx.lineTo(midX + arrowSize/2, y + arrowSize);
                ctx.stroke();

                // Draw Ticks
                const tickSize = 4;
                const step = 20; // Distance between ticks
                
                ctx.beginPath();
                // X Ticks
                for (let i = midX + step; i < x + w; i += step) {
                    ctx.moveTo(i, midY - tickSize); ctx.lineTo(i, midY + tickSize);
                }
                for (let i = midX - step; i > x; i -= step) {
                    ctx.moveTo(i, midY - tickSize); ctx.lineTo(i, midY + tickSize);
                }
                // Y Ticks
                for (let i = midY + step; i < y + h; i += step) {
                    ctx.moveTo(midX - tickSize, i); ctx.lineTo(midX + tickSize, i);
                }
                for (let i = midY - step; i > y; i -= step) {
                    ctx.moveTo(midX - tickSize, i); ctx.lineTo(midX + tickSize, i);
                }
                ctx.stroke();
            }
        }
    };

    const stopDrawing = () => {
        setIsDrawing(false);
    };

    const handleSave = () => {
        if (canvasRef.current) {
            // Export at reasonable quality
            onSave(canvasRef.current.toDataURL('image/png'));
            onClose();
        }
    };

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
            <div className="bg-white rounded-[2rem] shadow-2xl w-full max-w-5xl h-[85vh] flex flex-col overflow-hidden ring-1 ring-white/20">
                <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-white">
                    <h3 className="font-bold text-lg text-slate-800 flex items-center gap-2">
                        <div className="p-2 bg-primary-100 rounded-lg text-primary-600"><PenTool className="w-5 h-5" /></div>
                        Sketch Canvas
                    </h3>
                    <div className="flex items-center gap-2">
                         <button onClick={onClose} className="px-4 py-2 text-slate-500 hover:bg-slate-50 rounded-xl text-sm font-medium transition-colors">Cancel</button>
                         <button onClick={handleSave} className="px-5 py-2.5 bg-primary-600 text-white hover:bg-primary-700 rounded-xl text-sm font-semibold shadow-lg shadow-primary-200 flex items-center gap-2 transition-all active:scale-95"><Save className="w-4 h-4" /> Save Sketch</button>
                    </div>
                </div>
                
                <div className="px-6 py-3 border-b border-slate-100 flex items-center gap-6 bg-slate-50/50 overflow-x-auto">
                     <div className="flex items-center gap-1 border-r border-slate-200 pr-4">
                        <button onClick={() => setTool('pen')} className={`p-2.5 rounded-xl transition-all ${tool === 'pen' ? 'bg-white shadow-sm text-primary-600 ring-1 ring-slate-200' : 'text-slate-500 hover:bg-white hover:text-slate-700'}`} title="Pen"><PenTool className="w-5 h-5" /></button>
                        <button onClick={() => setTool('eraser')} className={`p-2.5 rounded-xl transition-all ${tool === 'eraser' ? 'bg-white shadow-sm text-primary-600 ring-1 ring-slate-200' : 'text-slate-500 hover:bg-white hover:text-slate-700'}`} title="Eraser"><Eraser className="w-5 h-5" /></button>
                     </div>
                     <div className="flex items-center gap-1 border-r border-slate-200 pr-4">
                        <button onClick={() => setTool('line')} className={`p-2.5 rounded-xl transition-all ${tool === 'line' ? 'bg-white shadow-sm text-primary-600 ring-1 ring-slate-200' : 'text-slate-500 hover:bg-white hover:text-slate-700'}`} title="Line"><Minus className="w-5 h-5 -rotate-45" /></button>
                        <button onClick={() => setTool('rect')} className={`p-2.5 rounded-xl transition-all ${tool === 'rect' ? 'bg-white shadow-sm text-primary-600 ring-1 ring-slate-200' : 'text-slate-500 hover:bg-white hover:text-slate-700'}`} title="Rectangle"><Square className="w-5 h-5" /></button>
                        <button onClick={() => setTool('circle')} className={`p-2.5 rounded-xl transition-all ${tool === 'circle' ? 'bg-white shadow-sm text-primary-600 ring-1 ring-slate-200' : 'text-slate-500 hover:bg-white hover:text-slate-700'}`} title="Circle"><Circle className="w-5 h-5" /></button>
                        <button onClick={() => setTool('graph')} className={`p-2.5 rounded-xl transition-all ${tool === 'graph' ? 'bg-white shadow-sm text-primary-600 ring-1 ring-slate-200' : 'text-slate-500 hover:bg-white hover:text-slate-700'}`} title="Coordinate System"><Grid className="w-5 h-5" /></button>
                     </div>
                     <div className="flex items-center gap-4">
                        <div className="flex flex-col gap-1">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Color</span>
                            <div className="flex items-center gap-2">
                                <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="w-8 h-8 rounded-lg cursor-pointer border-none bg-transparent p-0" title="Color" />
                            </div>
                        </div>
                        <div className="w-px h-8 bg-slate-200"></div>
                        <div className="flex flex-col gap-1">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Thickness</span>
                            <input type="range" min="1" max="10" value={lineWidth} onChange={(e) => setLineWidth(parseInt(e.target.value))} className="w-24 accent-primary-600 h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer" />
                        </div>
                     </div>
                </div>

                <div className="flex-1 bg-slate-100 relative cursor-crosshair overflow-hidden" ref={containerRef}>
                    <canvas 
                        ref={canvasRef}
                        onMouseDown={startDrawing}
                        onMouseMove={draw}
                        onMouseUp={stopDrawing}
                        onMouseLeave={stopDrawing}
                        className="block touch-none"
                    />
                </div>
            </div>
        </div>
    );
};

interface LectureEditorProps {
  document: StoredDocument;
  onSave: (docId: string, notes: Record<number, NotePageData | string>) => void;
  onBack: () => void;
}

const LectureEditor: React.FC<LectureEditorProps> = ({ document: lectureDoc, onSave, onBack }) => {
  const [fileData] = useState<ArrayBuffer>(lectureDoc.data);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  
  // State for the current page's note content
  const [notes, setNotes] = useState<Record<number, NotePageData>>(() => {
    const initialNotes: Record<number, NotePageData> = {};
    if (lectureDoc.notes) {
        Object.entries(lectureDoc.notes).forEach(([page, content]) => {
            if (typeof content === 'string') {
                initialNotes[parseInt(page)] = {
                    mode: 'text',
                    rawHtml: content
                };
            } else {
                initialNotes[parseInt(page)] = content as NotePageData;
            }
        });
    }
    return initialNotes;
  });

  const [isEnhancing, setIsEnhancing] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [showSketchPad, setShowSketchPad] = useState(false);
  const [isExtractingTable, setIsExtractingTable] = useState(false);
  const [isSnipping, setIsSnipping] = useState(false);
  const [showExportSettings, setShowExportSettings] = useState(false);
  const [exportConfig, setExportConfig] = useState<ExportConfig>({
      layout: 'portrait_stacked',
      fontFamily: 'serif',
      fontSize: 'normal',
      colorTheme: 'light'
  });
  
  const pdfViewerRef = useRef<PDFViewerHandle>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  const getCurrentPageData = (): NotePageData => {
      return notes[currentPage] || { mode: 'text', rawHtml: '' };
  };

  useEffect(() => {
    const currentData = getCurrentPageData();
    if (editorRef.current) { 
        if (editorRef.current.innerHTML !== currentData.rawHtml) {
            editorRef.current.innerHTML = currentData.rawHtml || ""; 
        }
    }
  }, [currentPage, notes]);

  useEffect(() => {
    const timeout = setTimeout(() => { onSave(lectureDoc.id, notes); }, 1000);
    return () => clearTimeout(timeout);
  }, [notes, lectureDoc.id, onSave]);

  const handleTextModeInput = () => { 
      if (editorRef.current) { 
          const html = editorRef.current.innerHTML;
          setNotes(prev => {
              const currentData = prev[currentPage];
              return { 
                  ...prev, 
                  [currentPage]: { 
                      ...(currentData || {}),
                      mode: 'text',
                      rawHtml: html,
                  } 
              };
          }); 
      } 
  };
  
  const execCmd = (command: string, value: string | undefined = undefined) => { 
      window.document.execCommand(command, false, value); 
      editorRef.current?.focus(); 
      handleTextModeInput(); 
  };
  
  const insertImage = (url: string) => { 
      const imgHtml = `<img src="${url}" style="max-width: 100%; border-radius: 12px; box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1); margin: 16px 0;" /><br/>`; 
      execCmd('insertHTML', imgHtml); 
  };

  // --- Export Logic ---

  const handleExportClick = () => {
    setShowExportSettings(true);
  };

  const handleGeneratePDF = async () => {
    setShowExportSettings(false);
    if (!fileData || isDownloading) return;
    if (typeof pdfjsLib === 'undefined') { alert("PDF Library is not ready yet."); return; }
    
    setIsDownloading(true);
    
    try {
        const layout = exportConfig.layout;
        const isPortrait = layout === 'portrait_stacked';
        const orientation = isPortrait ? 'portrait' : 'landscape';
        
        const doc = new jsPDF({ orientation: orientation, unit: "mm", format: "a4" });
        const pageWidth = isPortrait ? 210 : 297;
        const pageHeight = isPortrait ? 297 : 210;
        const margin = 10;
        
        let dataCopy: Uint8Array;
        try { const bufferClone = fileData.slice(0); dataCopy = new Uint8Array(bufferClone); } catch (e) { throw new Error("PDF data detached."); }
        
        const loadingTask = pdfjsLib.getDocument({ data: dataCopy });
        const pdf = await loadingTask.promise;
        
        // Define Theme Colors
        const isWarm = exportConfig.colorTheme === 'warm';
        const bgColor = isWarm ? '#fdfbf7' : '#ffffff'; 
        const textColor = isWarm ? '#422006' : '#1e293b'; 
        
        // Map Fonts
        let fontFamilyCSS = "'Times New Roman', Times, serif";
        if (exportConfig.fontFamily === 'sans') fontFamilyCSS = "'Inter', 'Helvetica', 'Arial', sans-serif";
        if (exportConfig.fontFamily === 'mono') fontFamilyCSS = "'Courier New', Courier, monospace";

        // Map Size
        let fontSizeCSS = '20px';
        if (exportConfig.fontSize === 'large') fontSizeCSS = '26px';

        // Layout Dimensions Calculation
        let slideArea = { x: 0, y: 0, w: 0, h: 0 };
        let notesArea = { x: 0, y: 0, w: 0 }; // Height depends on content

        if (layout === 'portrait_stacked') {
            slideArea = { x: margin, y: margin, w: pageWidth - (margin * 2), h: (pageHeight / 2) - margin };
            notesArea = { x: margin, y: slideArea.h + margin + 10, w: pageWidth - (margin * 2) };
        } else if (layout === 'landscape_side') {
            slideArea = { x: margin, y: margin, w: (pageWidth / 2) - margin - 5, h: pageHeight - (margin * 2) };
            notesArea = { x: (pageWidth / 2) + 5, y: margin, w: (pageWidth / 2) - margin - 5 };
        } else if (layout === 'separate_pages') {
            slideArea = { x: margin, y: margin, w: pageWidth - (margin * 2), h: pageHeight - (margin * 2) };
            notesArea = { x: margin, y: margin, w: pageWidth - (margin * 2) };
        }

        // Use a persistent temporary container
        const tempContainer = document.createElement('div');
        tempContainer.style.width = '1000px'; 
        tempContainer.style.padding = '40px';
        tempContainer.style.backgroundColor = 'transparent'; 
        tempContainer.style.fontFamily = fontFamilyCSS;
        tempContainer.style.fontSize = fontSizeCSS;
        tempContainer.style.lineHeight = '1.6';
        tempContainer.style.color = textColor;
        tempContainer.style.position = 'absolute';
        tempContainer.style.left = '-9999px';
        document.body.appendChild(tempContainer);

        // Loop through slides
        for (let i = 1; i <= pdf.numPages; i++) {
            if (i > 1) doc.addPage();
            
            // Draw Page Background
            doc.setFillColor(isWarm ? 253 : 255, isWarm ? 251 : 255, isWarm ? 247 : 255);
            doc.rect(0, 0, pageWidth, pageHeight, 'F');
            
            // --- RENDER SLIDE ---
            let slideRenderH = 0;
            
            // For separate pages, slide goes on Page N, Notes on Page N+1 (if exists)
            // But if we want them "synced", maybe just Page N = Slide, Page N = Notes (new page)
            // Let's do: Layout 'separate_pages' means Slide is on the current page, and Notes start on the NEXT page.
            
            try {
                const page = await pdf.getPage(i);
                const viewport = page.getViewport({ scale: 2.0 }); 
                const canvas = document.createElement('canvas');
                canvas.width = viewport.width;
                canvas.height = viewport.height;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    await page.render({ canvasContext: ctx, viewport }).promise;
                    const slideImgData = canvas.toDataURL('image/jpeg', 0.85);
                    const imgProps = doc.getImageProperties(slideImgData);
                    const ratio = imgProps.width / imgProps.height;
                    
                    let targetW = slideArea.w;
                    let targetH = targetW / ratio;
                    
                    if (targetH > slideArea.h) {
                        targetH = slideArea.h;
                        targetW = targetH * ratio;
                    }
                    
                    // Center within slideArea
                    const finalX = slideArea.x + (slideArea.w - targetW) / 2;
                    const finalY = slideArea.y + (slideArea.h - targetH) / 2;

                    doc.addImage(slideImgData, 'JPEG', finalX, finalY, targetW, targetH);
                    slideRenderH = targetH;
                }
            } catch (e) { console.error("Slide render error", e); }

            // Header info
            doc.setTextColor(148, 163, 184);
            doc.setFontSize(9);
            doc.text(`Slide ${i}`, pageWidth - 20, margin);

            // --- RENDER NOTES ---
            const pageData = notes[i] || { mode: 'text', rawHtml: '' };
            
            if (pageData.rawHtml.trim().length > 0) {
                if (layout === 'separate_pages') {
                    doc.addPage();
                    doc.setFillColor(isWarm ? 253 : 255, isWarm ? 251 : 255, isWarm ? 247 : 255);
                    doc.rect(0, 0, pageWidth, pageHeight, 'F');
                    doc.text(`Notes for Slide ${i}`, margin, margin);
                }

                tempContainer.innerHTML = pageData.rawHtml;
                
                try {
                    const canvas = await html2canvas(tempContainer, { 
                        scale: 1.5,
                        backgroundColor: null, 
                        logging: false 
                    });
                    
                    const imgData = canvas.toDataURL('image/png');
                    const mmPerPixel = notesArea.w / canvas.width;
                    
                    // Determine start Y for notes based on layout
                    let currentY = notesArea.y;
                    if (layout === 'portrait_stacked') {
                        // Dynamically adjust to slide height + padding
                        const slideBottom = slideArea.y + (slideArea.h - slideRenderH) / 2 + slideRenderH;
                        currentY = Math.max(notesArea.y, slideBottom + 10);
                    } else if (layout === 'separate_pages') {
                        currentY = margin + 10;
                    }
                    
                    const availableH_Page1 = pageHeight - currentY - margin;
                    
                    // --- Render Chunk 1 ---
                    let cropH_px = availableH_Page1 / mmPerPixel;
                    if (cropH_px > canvas.height) cropH_px = canvas.height;
                    
                    const c1 = document.createElement('canvas');
                    c1.width = canvas.width;
                    c1.height = cropH_px;
                    c1.getContext('2d')?.drawImage(canvas, 0, 0, canvas.width, cropH_px, 0, 0, c1.width, c1.height);
                    
                    doc.addImage(c1.toDataURL('image/png'), 'PNG', notesArea.x, currentY, notesArea.w, cropH_px * mmPerPixel);
                    
                    // --- Handle Overflow ---
                    let remainingH_px = canvas.height - cropH_px;
                    let currentY_px = cropH_px;
                    
                    while (remainingH_px > 0) {
                        doc.addPage();
                        doc.setFillColor(isWarm ? 253 : 255, isWarm ? 251 : 255, isWarm ? 247 : 255);
                        doc.rect(0, 0, pageWidth, pageHeight, 'F');
                        
                        doc.setTextColor(148, 163, 184);
                        doc.setFontSize(9);
                        doc.text(`Slide ${i} (cont.)`, margin, margin);

                        // On overflow pages, we use full width (minus margins) unless it's side-by-side where we might want to keep the column?
                        // Usually overflow goes full width for readability, OR keeps layout.
                        // Let's go full width for overflow to maximize space, except maybe side-by-side if users want column continuity?
                        // Let's use layout-specific logic.
                        
                        let overflowX = margin;
                        let overflowW = pageWidth - (margin * 2);
                        let overflowY = margin + 10;
                        
                        if (layout === 'landscape_side') {
                            // Keep to the right column? Or use full page? 
                            // Using full page is usually better for reading long notes.
                            // But let's stick to the notes column for consistency if "Side by Side" implies a structure.
                            // Actually, let's use full page for overflow to be safe.
                        }

                        const availableH_Full = pageHeight - overflowY - margin;
                        let nextCropH_px = availableH_Full / mmPerPixel;
                        
                        // Recalculate mmPerPixel if width changed (e.g. going from column to full page)
                        // But we generated the canvas with a fixed width based on 'tempContainer'.
                        // We must scale the image placement width.
                        
                        // To keep it simple: Keep same width as initial notes area to preserve font size consistency.
                        // So we position it starting at margin, but width is notesArea.w.
                        overflowX = notesArea.x;
                        overflowW = notesArea.w;
                        
                        // If Layout was portrait, notesArea.w is full width.
                        // If Layout was side-by-side, notesArea.w is half width.
                        // If we move to next page, we have more height.
                        
                        if (nextCropH_px > remainingH_px) nextCropH_px = remainingH_px;
                        
                        const cNext = document.createElement('canvas');
                        cNext.width = canvas.width;
                        cNext.height = nextCropH_px;
                        cNext.getContext('2d')?.drawImage(canvas, 0, currentY_px, canvas.width, nextCropH_px, 0, 0, cNext.width, cNext.height);
                        
                        doc.addImage(cNext.toDataURL('image/png'), 'PNG', overflowX, overflowY, overflowW, nextCropH_px * mmPerPixel);
                        
                        remainingH_px -= nextCropH_px;
                        currentY_px += nextCropH_px;
                    }
                    
                } catch (err) { console.error("Notes render error", err); }
            }
        }
        document.body.removeChild(tempContainer);
        doc.save(`${lectureDoc.name}_Study_Guide.pdf`);
    } catch (err) {
        alert("Failed to export: " + (err instanceof Error ? err.message : 'Unknown'));
    } finally {
        setIsDownloading(false);
    }
  };

  const enhanceCurrentNote = async () => {
    if (!pdfViewerRef.current) return;
    try {
        const slideImage = await pdfViewerRef.current.captureSlide();
        if (!slideImage) { alert("Could not capture slide image."); return; }
        
        const currentData = getCurrentPageData();
        const currentNoteText = stripHtml(currentData.rawHtml || "");
        
        setIsEnhancing(true);
        const enhancedText = await GeminiService.enhanceNoteWithSlide(currentNoteText, slideImage);
        
        const htmlToAdd = `<br/><div style="background-color: var(--c-50); padding: 16px; border-left: 4px solid var(--c-600); border-radius: 8px; margin-top: 12px; color: var(--c-900); font-size: 0.95em; box-shadow: 0 2px 4px rgba(0,0,0,0.05);"><strong>✨ AI Enhanced:</strong><br/><br/>${enhancedText}</div><br/>`;
        execCmd('insertHTML', htmlToAdd);
        
    } catch (error) { 
        alert("Failed to enhance note."); 
        console.error(error);
    } finally { setIsEnhancing(false); }
  };

  const handleExtractTable = async () => {
    if (!pdfViewerRef.current) return;
    try {
        const slideImage = await pdfViewerRef.current.captureSlide();
        if (!slideImage) { alert("Could not capture slide image."); return; }
        setIsExtractingTable(true);
        const tableHtml = await GeminiService.extractTableFromSlide(slideImage);
        if (tableHtml === "NO_TABLE_FOUND") { alert("No table detected."); } 
        else { 
            const htmlWithBreak = `<br/>${tableHtml}<br/>`; 
            execCmd('insertHTML', htmlWithBreak); 
        }
    } catch (error) { 
        alert("Failed to extract table."); 
        console.error(error);
    } finally { setIsExtractingTable(false); }
  };
  
  const handleSnip = async (imageData: string) => {
    setIsSnipping(false); setIsEnhancing(true);
    try {
      const text = await GeminiService.convertSelectionToText(imageData);
      if (text) { 
          execCmd('insertText', text); 
      }
    } catch (error) { 
        alert("Failed to transcribe selection."); 
        console.error(error);
    } finally { setIsEnhancing(false); }
  };

  return (
    <div className="flex flex-col h-screen bg-slate-50 text-slate-900 font-sans overflow-hidden">
      {/* EXPORT MODAL */}
      {showExportSettings && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
              <div className="bg-white rounded-[24px] shadow-2xl w-full max-w-lg overflow-hidden transform scale-100 transition-all border border-white/20">
                  <div className="p-8">
                      <div className="flex justify-between items-center mb-6">
                          <h3 className="text-xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
                             <Printer className="w-5 h-5 text-primary-600" /> Export Options
                          </h3>
                          <button onClick={() => setShowExportSettings(false)}><X className="w-5 h-5 text-slate-400 hover:text-slate-600" /></button>
                      </div>

                      <div className="space-y-6">
                          {/* Layout Selection */}
                          <div>
                              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3 block">Page Layout</label>
                              <div className="grid grid-cols-3 gap-3">
                                  <button onClick={() => setExportConfig(p => ({...p, layout: 'portrait_stacked'}))} className={`group flex flex-col items-center gap-3 p-3 rounded-xl border transition-all ${exportConfig.layout === 'portrait_stacked' ? 'border-primary-600 bg-primary-50 ring-1 ring-primary-600' : 'border-slate-200 hover:border-slate-300'}`}>
                                      <div className={`w-12 h-16 rounded border-2 border-dashed flex flex-col p-1 gap-1 ${exportConfig.layout === 'portrait_stacked' ? 'border-primary-400 bg-white' : 'border-slate-300 bg-slate-50'}`}>
                                          <div className="h-1/3 bg-slate-200 w-full rounded-sm"></div>
                                          <div className="flex-1 bg-slate-200 w-full rounded-sm"></div>
                                      </div>
                                      <span className={`text-xs font-semibold ${exportConfig.layout === 'portrait_stacked' ? 'text-primary-700' : 'text-slate-600'}`}>Stacked</span>
                                  </button>
                                  
                                  <button onClick={() => setExportConfig(p => ({...p, layout: 'landscape_side'}))} className={`group flex flex-col items-center gap-3 p-3 rounded-xl border transition-all ${exportConfig.layout === 'landscape_side' ? 'border-primary-600 bg-primary-50 ring-1 ring-primary-600' : 'border-slate-200 hover:border-slate-300'}`}>
                                      <div className={`w-16 h-12 rounded border-2 border-dashed flex p-1 gap-1 ${exportConfig.layout === 'landscape_side' ? 'border-primary-400 bg-white' : 'border-slate-300 bg-slate-50'}`}>
                                          <div className="w-1/2 bg-slate-200 h-full rounded-sm"></div>
                                          <div className="w-1/2 bg-slate-200 h-full rounded-sm"></div>
                                      </div>
                                      <span className={`text-xs font-semibold ${exportConfig.layout === 'landscape_side' ? 'text-primary-700' : 'text-slate-600'}`}>Side by Side</span>
                                  </button>

                                  <button onClick={() => setExportConfig(p => ({...p, layout: 'separate_pages'}))} className={`group flex flex-col items-center gap-3 p-3 rounded-xl border transition-all ${exportConfig.layout === 'separate_pages' ? 'border-primary-600 bg-primary-50 ring-1 ring-primary-600' : 'border-slate-200 hover:border-slate-300'}`}>
                                      <div className={`w-12 h-16 rounded border-2 border-dashed flex items-center justify-center relative ${exportConfig.layout === 'separate_pages' ? 'border-primary-400 bg-white' : 'border-slate-300 bg-slate-50'}`}>
                                           <div className="w-8 h-10 bg-slate-200 rounded-sm absolute top-1 left-1 shadow-sm border border-white"></div>
                                           <div className="w-8 h-10 bg-slate-300 rounded-sm absolute bottom-1 right-1 shadow-sm border border-white"></div>
                                      </div>
                                      <span className={`text-xs font-semibold ${exportConfig.layout === 'separate_pages' ? 'text-primary-700' : 'text-slate-600'}`}>Separate</span>
                                  </button>
                              </div>
                          </div>

                          {/* Font Style */}
                          <div>
                              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3 block">Font Style</label>
                              <div className="grid grid-cols-3 gap-3">
                                  <button onClick={() => setExportConfig(p => ({...p, fontFamily: 'sans'}))} className={`p-3 rounded-xl border text-sm font-sans transition-all ${exportConfig.fontFamily === 'sans' ? 'border-primary-600 bg-primary-50 text-primary-700 font-semibold ring-1 ring-primary-600' : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}>Modern</button>
                                  <button onClick={() => setExportConfig(p => ({...p, fontFamily: 'serif'}))} className={`p-3 rounded-xl border text-sm font-serif transition-all ${exportConfig.fontFamily === 'serif' ? 'border-primary-600 bg-primary-50 text-primary-700 font-semibold ring-1 ring-primary-600' : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}>Classic</button>
                                  <button onClick={() => setExportConfig(p => ({...p, fontFamily: 'mono'}))} className={`p-3 rounded-xl border text-sm font-mono transition-all ${exportConfig.fontFamily === 'mono' ? 'border-primary-600 bg-primary-50 text-primary-700 font-semibold ring-1 ring-primary-600' : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}>Code</button>
                              </div>
                          </div>

                          {/* Paper Theme */}
                          <div>
                              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3 block">Paper Theme</label>
                              <div className="grid grid-cols-2 gap-3">
                                  <button onClick={() => setExportConfig(p => ({...p, colorTheme: 'light'}))} className={`p-3 rounded-xl border text-sm flex items-center justify-center gap-2 transition-all ${exportConfig.colorTheme === 'light' ? 'border-primary-600 bg-white text-primary-700 font-semibold ring-1 ring-primary-600 shadow-sm' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}>
                                      <div className="w-4 h-4 rounded-full border border-slate-200 bg-white"></div> Clean White
                                  </button>
                                  <button onClick={() => setExportConfig(p => ({...p, colorTheme: 'warm'}))} className={`p-3 rounded-xl border text-sm flex items-center justify-center gap-2 transition-all ${exportConfig.colorTheme === 'warm' ? 'border-amber-600 bg-[#fdfbf7] text-amber-900 font-semibold ring-1 ring-amber-600 shadow-sm' : 'border-slate-200 bg-[#fdfbf7] text-slate-600 hover:border-slate-300'}`}>
                                      <div className="w-4 h-4 rounded-full border border-amber-200 bg-[#fdfbf7]"></div> Warm Paper
                                  </button>
                              </div>
                          </div>

                          <button onClick={handleGeneratePDF} className="w-full py-3.5 bg-primary-600 text-white rounded-xl font-bold shadow-lg shadow-primary-200 hover:bg-primary-700 active:scale-95 transition-all flex items-center justify-center gap-2">
                              {isDownloading ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileDown className="w-5 h-5" />}
                              Download PDF
                          </button>
                      </div>
                  </div>
              </div>
          </div>
      )}

      {showSketchPad && (<SketchPad onClose={() => setShowSketchPad(false)} onSave={insertImage} />)}

      <header className="h-16 bg-white/80 backdrop-blur-md border-b border-slate-200/60 flex items-center justify-between px-6 z-40 relative">
        <div className="flex items-center gap-4">
            <button onClick={() => { onSave(lectureDoc.id, notes); onBack(); }} className="p-2 hover:bg-slate-100 rounded-full text-slate-500 hover:text-slate-800 transition-colors">
                <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="h-8 w-px bg-slate-200"></div>
            <div className="flex flex-col">
                 <h1 className="font-bold text-slate-900 leading-none text-lg tracking-tight">{lectureDoc.name}</h1>
                 <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest mt-1 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    Auto-saving
                 </span>
            </div>
        </div>
        <div className="flex items-center gap-3">
            <button onClick={handleExportClick} disabled={isDownloading} className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-600 hover:text-primary-700 bg-white hover:bg-primary-50 border border-slate-200 hover:border-primary-200 rounded-xl transition-all disabled:opacity-50 shadow-sm">
                <Download className="w-4 h-4" />
                Export PDF
            </button>
        </div>
      </header>

      <main className="flex-1 flex overflow-hidden relative">
        <div className="w-[55%] h-full bg-slate-100/50 border-r border-slate-200 shadow-[inset_-10px_0_20px_-10px_rgba(0,0,0,0.05)] relative">
            <div className="absolute inset-0 bg-[url('https://grainy-gradients.vercel.app/noise.svg')] opacity-20 pointer-events-none"></div>
            <PDFViewer ref={pdfViewerRef} fileData={fileData} currentPage={currentPage} onPageChange={setCurrentPage} onFileLoaded={setTotalPages} isSnipping={isSnipping} onSnip={handleSnip} />
        </div>
        
        {/* IMPROVED EDITOR UI START */}
        <div className="w-[45%] h-full bg-[#fafafa] flex flex-col z-10 relative">
            <div className="px-6 py-4 flex justify-between items-center bg-white/90 backdrop-blur-sm z-20 sticky top-0 border-b border-slate-100 shadow-sm">
                 <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold text-primary-600 uppercase tracking-wider bg-primary-50 px-2 py-0.5 rounded border border-primary-100">Slide {currentPage}</span>
                        <span className="text-xs text-slate-400">/ {totalPages}</span>
                    </div>
                 </div>
                 
                 <div className="flex items-center">
                    {/* Modularize button removed here */}
                 </div>

                 <button onClick={enhanceCurrentNote} disabled={isEnhancing} className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wide transition-all border shadow-sm active:scale-95 ${isEnhancing ? 'bg-amber-50 text-amber-600 border-amber-200 cursor-wait' : 'bg-white text-slate-600 border-slate-200 hover:border-primary-300 hover:text-primary-600 hover:shadow-md'}`}>
                    {isEnhancing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                    AI Enhance
                  </button>
            </div>
            
            <div className="flex-1 relative overflow-hidden bg-slate-50">
                    {/* TEXT MODE */}
                    <div className="h-full overflow-y-auto custom-scrollbar bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:24px_24px] bg-white cursor-text" onClick={() => editorRef.current?.focus()}>
                        <div className="max-w-3xl mx-auto min-h-full bg-white shadow-xl shadow-slate-200/40 my-8 mx-8 rounded-xl border border-slate-100 overflow-hidden">
                            <div 
                                ref={editorRef}
                                contentEditable
                                onInput={handleTextModeInput}
                                className="w-full min-h-[800px] px-12 py-12 outline-none prose prose-slate prose-lg max-w-none text-slate-700 leading-relaxed empty:before:content-['Start_typing_your_notes_here...'] empty:before:text-slate-300 empty:before:italic font-serif selection:bg-primary-100 selection:text-primary-900"
                            />
                        </div>
                    </div>
            </div>

            {/* Enhanced Floating Toolbar */}
                <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex items-center gap-1.5 p-2 bg-slate-900/90 backdrop-blur-xl border border-slate-700/50 rounded-2xl shadow-2xl shadow-slate-900/20 z-30 transition-all hover:scale-105 animate-in slide-in-from-bottom-6">
                      <div className="flex items-center px-2 border-r border-slate-700 mr-1 gap-1">
                          <button onClick={() => execCmd('bold')} className="p-2 text-slate-400 hover:bg-white/10 hover:text-white rounded-lg transition-colors" title="Bold"><Bold className="w-4 h-4" /></button>
                          <button onClick={() => execCmd('italic')} className="p-2 text-slate-400 hover:bg-white/10 hover:text-white rounded-lg transition-colors" title="Italic"><Italic className="w-4 h-4" /></button>
                          <button onClick={() => execCmd('underline')} className="p-2 text-slate-400 hover:bg-white/10 hover:text-white rounded-lg transition-colors" title="Underline"><Underline className="w-4 h-4" /></button>
                      </div>
                      <div className="flex items-center px-1 border-r border-slate-700 mr-1 gap-1">
                           <button onClick={() => execCmd('fontSize', '3')} className="p-2 text-slate-400 hover:bg-white/10 hover:text-white rounded-lg text-xs font-bold transition-colors" title="Normal">A</button>
                           <button onClick={() => execCmd('fontSize', '5')} className="p-2 text-slate-400 hover:bg-white/10 hover:text-white rounded-lg text-lg font-bold transition-colors" title="Large">A+</button>
                      </div>
                      <div className="flex items-center px-2 border-r border-slate-700 mr-1 gap-2">
                          <button onClick={() => execCmd('foreColor', '#334155')} className="w-4 h-4 rounded-full bg-slate-700 hover:scale-125 transition-transform ring-2 ring-white/20" title="Slate"></button>
                          <button onClick={() => execCmd('foreColor', '#dc2626')} className="w-4 h-4 rounded-full bg-red-500 hover:scale-125 transition-transform ring-2 ring-white/20" title="Red"></button>
                          <button onClick={() => execCmd('foreColor', '#2563eb')} className="w-4 h-4 rounded-full bg-blue-500 hover:scale-125 transition-transform ring-2 ring-white/20" title="Blue"></button>
                          <button onClick={() => execCmd('foreColor', '#16a34a')} className="w-4 h-4 rounded-full bg-green-500 hover:scale-125 transition-transform ring-2 ring-white/20" title="Green"></button>
                      </div>
                      <div className="flex items-center gap-1 pl-1">
                        <button onClick={() => setShowSketchPad(true)} className="p-2 text-primary-400 hover:bg-primary-500/20 hover:text-primary-300 rounded-lg transition-colors" title="Draw Sketch"><PenTool className="w-4 h-4" /></button>
                        <button onClick={() => setIsSnipping(!isSnipping)} className={`p-2 rounded-lg transition-all ${isSnipping ? 'bg-primary-600 text-white' : 'text-slate-400 hover:bg-white/10 hover:text-white'}`} title="Snip Slide"><Scissors className="w-4 h-4" /></button>
                        <button onClick={handleExtractTable} disabled={isExtractingTable} className="p-2 text-slate-400 hover:bg-white/10 hover:text-white rounded-lg transition-colors" title="Extract Table">{isExtractingTable ? <Loader2 className="w-4 h-4 animate-spin" /> : <Table className="w-4 h-4" />}</button>
                      </div>
                </div>
        </div>
        {/* IMPROVED EDITOR UI END */}
      </main>
      <ChatWidget />
    </div>
  );
};

// --- SETTINGS HELPER ---
interface SettingsModalContentProps {
  settings: UserSettings;
  setSettings: React.Dispatch<React.SetStateAction<UserSettings>>;
}

const SettingsModalContent: React.FC<SettingsModalContentProps> = ({ settings, setSettings }) => (
    <div className="space-y-8">
        <div>
            <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3 block flex items-center gap-2"><User className="w-3 h-3" /> Display Name</label>
            <input 
              type="text" 
              value={settings.name} 
              onChange={(e) => setSettings({...settings, name: e.target.value})} 
              className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-300 text-slate-800 font-medium" 
              placeholder="Enter your name"
              autoFocus
            />
        </div>

        <div>
             <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3 block flex items-center gap-2"><Palette className="w-3 h-3" /> Theme Color</label>
             <div className="flex gap-3">
                 {(['violet', 'ocean', 'emerald', 'rose', 'amber'] as ThemeColor[]).map(color => (
                     <button 
                       key={color} 
                       onClick={() => setSettings({...settings, theme: color})}
                       className={`w-10 h-10 rounded-full border-2 transition-all hover:scale-110 flex items-center justify-center ${settings.theme === color ? 'border-slate-800 scale-110' : 'border-transparent opacity-70 hover:opacity-100'}`}
                       style={{ backgroundColor: THEMES[color][500] }}
                     >
                         {settings.theme === color && <div className="w-2 h-2 bg-white rounded-full"></div>}
                     </button>
                 ))}
             </div>
        </div>

        <div>
            <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3 block flex items-center gap-2"><Monitor className="w-3 h-3" /> Background Style</label>
            <div className="grid grid-cols-3 gap-3">
                <button onClick={() => setSettings({...settings, background: 'noise'})} className={`p-3 rounded-xl border text-sm font-medium transition-all ${settings.background === 'noise' ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-slate-200 hover:border-slate-300 text-slate-600'}`}>Noise</button>
                <button onClick={() => setSettings({...settings, background: 'mesh'})} className={`p-3 rounded-xl border text-sm font-medium transition-all ${settings.background === 'mesh' ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-slate-200 hover:border-slate-300 text-slate-600'}`}>Mesh</button>
                <button onClick={() => setSettings({...settings, background: 'minimal'})} className={`p-3 rounded-xl border text-sm font-medium transition-all ${settings.background === 'minimal' ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-slate-200 hover:border-slate-300 text-slate-600'}`}>Minimal</button>
            </div>
        </div>
    </div>
);

type ModalType = 'create_folder' | 'rename_folder' | 'delete_folder' | 'delete_doc' | 'settings' | null;

const App: React.FC = () => {
  const [folders, setFolders] = useState<Folder[]>([
      // Add a default General folder if needed, or leave empty to prompt creation
  ]);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [currentDocId, setCurrentDocId] = useState<string | null>(null);
  const [modalType, setModalType] = useState<ModalType>(null);
  const [modalItemId, setModalItemId] = useState<string | null>(null);
  const [modalInput, setModalInput] = useState('');
  
  // Settings State
  const [settings, setSettings] = useState<UserSettings>({
      name: 'Student',
      theme: 'violet',
      background: 'noise'
  });

  const currentFolder = folders.find(f => f.id === currentFolderId);
  // Flatten documents to find currentDoc if it exists in any folder (or current folder)
  // For editing, we need to know the folder it belongs to for the save callback,
  // but let's simplify: find the folder that contains currentDocId
  let activeFolder = folders.find(f => f.documents.some(d => d.id === currentDocId));
  const currentDoc = activeFolder?.documents.find(d => d.id === currentDocId);

  // Apply Theme Effect
  useEffect(() => {
    const root = document.documentElement;
    const theme = THEMES[settings.theme];
    
    // Dynamically set CSS variables
    Object.entries(theme).forEach(([shade, color]) => {
        root.style.setProperty(`--c-${shade}`, color);
    });

  }, [settings.theme]);

  // Background Styles helper
  const getBackgroundClass = () => {
      switch(settings.background) {
          case 'mesh': return 'bg-[radial-gradient(at_top_left,_var(--c-100),_rgba(255,255,255,0))] from-primary-100 via-white to-white';
          case 'minimal': return 'bg-slate-50';
          case 'noise': default: return "bg-[url('https://grainy-gradients.vercel.app/noise.svg')] bg-slate-50";
      }
  };

  // --- Handlers ---
  const handleOpenCreateFolder = () => { setModalType('create_folder'); setModalInput(''); setModalItemId(null); };
  const handleOpenRenameFolder = (e: React.MouseEvent, folder: Folder) => { e.stopPropagation(); setModalType('rename_folder'); setModalInput(folder.name); setModalItemId(folder.id); };
  const handleOpenDeleteFolder = (e: React.MouseEvent, folderId: string) => { e.stopPropagation(); setModalType('delete_folder'); setModalItemId(folderId); };
  const handleOpenSettings = () => { setModalType('settings'); };

  const handleConfirmModal = () => {
    if (modalType === 'create_folder' && modalInput.trim()) {
       const newFolder: Folder = { id: Date.now().toString(), name: modalInput.trim(), documents: [], color: 'bg-white' };
       setFolders(prev => [...prev, newFolder]);
    } 
    else if (modalType === 'rename_folder' && modalInput.trim() && modalItemId) { setFolders(prev => prev.map(f => f.id === modalItemId ? { ...f, name: modalInput.trim() } : f)); }
    else if (modalType === 'delete_folder' && modalItemId) { 
        setFolders(prev => prev.filter(f => f.id !== modalItemId)); 
        if (currentFolderId === modalItemId) setCurrentFolderId(null); 
    }
    else if (modalType === 'delete_doc' && modalItemId) { 
        // Delete doc from whichever folder we are in
        const folderId = currentFolderId;
        if (folderId) {
             setFolders(prev => prev.map(f => { if (f.id === folderId) { return { ...f, documents: f.documents.filter(d => d.id !== modalItemId) }; } return f; }));
        }
    }
    setModalType(null); setModalInput(''); setModalItemId(null);
  };

  const handleUploadDoc = async (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!currentFolderId) return;
    const file = event.target.files?.[0];
    if (file && file.type === 'application/pdf') {
        const buffer = await file.arrayBuffer();
        const newDoc: StoredDocument = { id: Date.now().toString(), name: file.name.replace('.pdf', ''), data: buffer, notes: {}, lastModified: Date.now() };
        setFolders(prev => prev.map(f => { if (f.id === currentFolderId) { return { ...f, documents: [...f.documents, newDoc] }; } return f; }));
    }
  };

  const handleOpenDeleteDoc = (e: React.MouseEvent, docId: string) => { e.stopPropagation(); setModalType('delete_doc'); setModalItemId(docId); }
  
  const handleSaveDoc = (docId: string, notes: Record<number, string | NotePageData>) => { 
      // Need to find which folder this doc is in. `activeFolder` is derived from `currentDocId`
      if (!activeFolder) return;
      const folderId = activeFolder.id;

      setFolders(prev => prev.map(f => { 
          if (f.id === folderId) { 
              const updatedDocs = f.documents.map(d => { 
                  if (d.id === docId) { 
                      return { ...d, notes, lastModified: Date.now() }; 
                  } return d; 
              }); 
              return { ...f, documents: updatedDocs }; 
          } return f; 
      })); 
  };

  // --- Render Logic ---

  if (currentDoc && activeFolder) {
      return (
          <LectureEditor 
            key={currentDoc.id} 
            document={currentDoc} 
            onSave={handleSaveDoc} 
            onBack={() => setCurrentDocId(null)} 
          />
      );
  }

  return (
    <div className={`min-h-screen bg-slate-50 flex font-sans text-slate-900 transition-colors duration-500 ${getBackgroundClass()}`}>
        {/* MODAL */}
        {modalType && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200" onClick={() => setModalType(null)}>
                <div className="bg-white rounded-[24px] shadow-2xl w-full max-w-sm overflow-hidden transform scale-100 transition-all border border-white/20" onClick={e => e.stopPropagation()}>
                    <div className="p-8">
                        <div className="flex justify-between items-center mb-6">
                            <h3 className="text-xl font-bold text-slate-800 tracking-tight">
                                {modalType === 'create_folder' && "New Subject"}
                                {modalType === 'rename_folder' && "Rename Subject"}
                                {modalType === 'delete_folder' && "Delete Subject?"}
                                {modalType === 'delete_doc' && "Delete Lecture?"}
                                {modalType === 'settings' && "Preferences"}
                            </h3>
                            {modalType === 'settings' && <button onClick={() => setModalType(null)}><X className="w-5 h-5 text-slate-400 hover:text-slate-600" /></button>}
                        </div>

                        {modalType === 'settings' ? <SettingsModalContent settings={settings} setSettings={setSettings} /> : (
                            <>
                                {(modalType === 'create_folder' || modalType === 'rename_folder') && (
                                    <div className="mb-8">
                                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Subject Name</label>
                                        <input type="text" autoFocus value={modalInput} onChange={e => setModalInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleConfirmModal()} className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-300 text-slate-800 placeholder:text-slate-400 font-medium" placeholder="e.g. Advanced Calculus" />
                                    </div>
                                )}
                                {(modalType === 'delete_folder' || modalType === 'delete_doc') && (
                                    <div className="mb-8 p-4 bg-red-50 rounded-xl border border-red-100 flex gap-3 text-red-800">
                                        <AlertCircle className="w-5 h-5 shrink-0" />
                                        <p className="text-sm font-medium">This action cannot be undone. All data will be lost forever.</p>
                                    </div>
                                )}
                                <div className="flex gap-3 justify-end">
                                    <button onClick={() => setModalType(null)} className="px-5 py-2.5 text-slate-600 hover:bg-slate-50 rounded-xl text-sm font-semibold transition-colors">Cancel</button>
                                    <button onClick={handleConfirmModal} disabled={(modalType === 'create_folder' || modalType === 'rename_folder') && !modalInput.trim()} className={`px-6 py-2.5 text-white rounded-xl text-sm font-semibold transition-all shadow-lg shadow-primary-200 disabled:opacity-50 disabled:shadow-none ${(modalType === 'delete_folder' || modalType === 'delete_doc') ? 'bg-red-600 hover:bg-red-700 shadow-red-200' : 'bg-primary-600 hover:bg-primary-700'}`}>
                                        {(modalType === 'delete_folder' || modalType === 'delete_doc') ? 'Confirm Delete' : 'Save Changes'}
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            </div>
        )}

        <aside className="w-72 bg-slate-900 text-slate-300 flex flex-col p-4 hidden md:flex border-r border-slate-800 shadow-2xl z-20">
            <div className="flex items-center gap-3 px-2 py-4 mb-8 text-white">
                <div className="p-2 bg-primary-600 rounded-lg shadow-lg shadow-primary-900/20"><BookOpen className="w-6 h-6" /></div>
                <span className="font-bold text-xl tracking-tight">Notewise AI</span>
            </div>
            
            <nav className="space-y-1 flex-1 overflow-y-auto pr-2 custom-scrollbar">
                <button 
                  onClick={() => setCurrentFolderId(null)}
                  className={`w-full flex items-center justify-between px-4 py-3 rounded-xl font-medium transition-all group ${!currentFolderId ? 'bg-primary-600/10 text-primary-400 border border-primary-600/20 shadow-sm' : 'hover:bg-white/5 text-slate-400'}`}
                >
                    <div className="flex items-center gap-3">
                        <Grid className={`w-5 h-5 ${!currentFolderId ? 'text-primary-500' : 'text-slate-500 group-hover:text-slate-300'}`} />
                        <span>All Subjects</span>
                    </div>
                </button>
                
                <div className="pt-6 pb-2 px-4 flex justify-between items-center text-xs font-bold text-slate-500 uppercase tracking-wider">
                    <span>Your Folders</span>
                    <button onClick={handleOpenCreateFolder} className="hover:text-primary-400 transition-colors p-1"><Plus className="w-4 h-4" /></button>
                </div>

                {folders.map(folder => (
                    <button 
                      key={folder.id}
                      onClick={() => setCurrentFolderId(folder.id)}
                      className={`w-full flex items-center justify-between px-4 py-3 rounded-xl font-medium transition-all group ${currentFolderId === folder.id ? 'bg-white/10 text-white shadow-sm' : 'hover:bg-white/5 text-slate-400'}`}
                    >
                         <div className="flex items-center gap-3 truncate">
                            <FolderIcon className={`w-5 h-5 shrink-0 ${currentFolderId === folder.id ? 'text-primary-400' : 'text-slate-600 group-hover:text-slate-400'}`} />
                            <span className="truncate">{folder.name}</span>
                        </div>
                        {currentFolderId === folder.id && (
                             <div className="flex items-center">
                                 <div onClick={(e) => handleOpenRenameFolder(e, folder)} className="p-1.5 hover:bg-white/10 rounded-lg text-slate-400 hover:text-white transition-colors"><Pencil className="w-3.5 h-3.5" /></div>
                                 <div onClick={(e) => handleOpenDeleteFolder(e, folder.id)} className="p-1.5 hover:bg-white/10 rounded-lg text-slate-400 hover:text-red-400 transition-colors"><Trash2 className="w-3.5 h-3.5" /></div>
                             </div>
                        )}
                    </button>
                ))}

                {folders.length === 0 && (
                     <div className="px-4 py-8 text-center border border-dashed border-slate-800 rounded-xl bg-slate-900/50">
                        <p className="text-xs text-slate-500">No folders yet.</p>
                        <button onClick={handleOpenCreateFolder} className="text-xs text-primary-400 hover:text-primary-300 font-bold mt-2">Create one</button>
                     </div>
                )}
            </nav>

            <div className="mt-auto pt-4 border-t border-white/10">
                 <button onClick={handleOpenSettings} className="flex items-center gap-3 px-4 py-3 hover:bg-white/5 rounded-xl text-sm font-medium transition-all w-full text-slate-400 hover:text-white group">
                    <Settings className="w-5 h-5 group-hover:rotate-45 transition-transform" /> 
                    <div className="flex flex-col items-start">
                        <span>Settings</span>
                        <span className="text-[10px] text-slate-600 group-hover:text-slate-500">{settings.name}</span>
                    </div>
                 </button>
            </div>
        </aside>

        <main className="flex-1 p-8 md:p-12 overflow-y-auto">
            {!currentFolderId ? (
                // --- DASHBOARD VIEW ---
                <>
                    <header className="flex justify-between items-end mb-12 animate-in slide-in-from-top-4">
                        <div>
                            <h1 className="text-4xl font-extrabold text-slate-900 tracking-tight">Library</h1>
                            <p className="text-slate-500 mt-2 font-medium">Welcome back, {settings.name}</p>
                        </div>
                        <button onClick={handleOpenCreateFolder} className="flex items-center gap-2 px-6 py-3 bg-slate-900 text-white hover:bg-primary-600 rounded-xl font-bold shadow-xl shadow-slate-200 hover:shadow-primary-200 hover:scale-105 active:scale-95 transition-all">
                            <Plus className="w-5 h-5" />
                            <span>New Subject</span>
                        </button>
                    </header>

                    {folders.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-[50vh] border-2 border-dashed border-slate-200/60 rounded-[2.5rem] bg-white/40 backdrop-blur-sm">
                            <div className="w-24 h-24 bg-gradient-to-tr from-primary-100 to-white rounded-[2rem] flex items-center justify-center mb-8 shadow-inner ring-1 ring-white">
                                <FolderIcon className="w-10 h-10 text-primary-400" />
                            </div>
                            <h2 className="text-2xl font-bold text-slate-800 mb-2">Start Organizing</h2>
                            <p className="text-slate-500 mb-8 max-w-sm text-center">Create your first subject folder to begin uploading lectures.</p>
                            <button onClick={handleOpenCreateFolder} className="text-primary-600 font-bold hover:underline">Create Folder</button>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-6">
                            {folders.map((folder, idx) => (
                                <div 
                                    key={folder.id}
                                    onClick={() => setCurrentFolderId(folder.id)}
                                    className="group relative p-8 bg-white/80 backdrop-blur-sm rounded-[2rem] shadow-sm hover:shadow-2xl hover:shadow-primary-100/50 hover:-translate-y-1 transition-all cursor-pointer border border-white overflow-hidden animate-in fade-in slide-in-from-bottom-4 fill-mode-backwards"
                                    style={{ animationDelay: `${idx * 50}ms` }}
                                >
                                    <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-bl from-primary-50 to-transparent rounded-bl-[4rem] -mr-8 -mt-8 transition-transform group-hover:scale-110"></div>
                                    <div className="flex justify-between items-start mb-8 relative z-10">
                                        <div className="p-4 rounded-2xl bg-white shadow-sm border border-slate-50 text-primary-500">
                                            <FolderIcon className="w-8 h-8" />
                                        </div>
                                        <div className="p-2 bg-white rounded-full opacity-0 group-hover:opacity-100 transition-all shadow-sm translate-x-2 group-hover:translate-x-0">
                                            <ArrowRight className="w-4 h-4 text-slate-400" />
                                        </div>
                                    </div>
                                    <div>
                                        <h3 className="font-bold text-xl text-slate-900 mb-2 truncate pr-4">{folder.name}</h3>
                                        <p className="text-sm font-medium text-slate-400">{folder.documents.length} Lectures</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </>
            ) : (
                // --- FOLDER VIEW ---
                <>
                    <header className="flex flex-col gap-8 mb-12 animate-in slide-in-from-top-4">
                        <button onClick={() => setCurrentFolderId(null)} className="flex items-center gap-2 text-sm font-bold text-slate-400 hover:text-primary-600 transition-colors w-fit group">
                            <div className="p-1 rounded-md bg-white border border-slate-200 group-hover:border-primary-200"><ChevronRight className="w-3 h-3 rotate-180" /></div>
                            Back to Dashboard
                        </button>
                        
                        <div className="flex justify-between items-end">
                            <div className="flex items-center gap-6">
                                <div className="p-6 rounded-[2rem] bg-white shadow-lg shadow-slate-200/50 text-primary-600 border border-slate-100">
                                    <FolderIcon className="w-10 h-10" />
                                </div>
                                <div>
                                    <h1 className="text-4xl font-extrabold text-slate-900 tracking-tight">{currentFolder?.name}</h1>
                                    <p className="text-slate-500 font-medium mt-2">{currentFolder?.documents.length} documents</p>
                                </div>
                            </div>
                            <label className="cursor-pointer flex items-center gap-3 px-6 py-3 bg-primary-600 text-white hover:bg-primary-700 rounded-xl font-bold shadow-lg shadow-primary-200 transition-all hover:scale-105 active:scale-95">
                                <Upload className="w-5 h-5" />
                                <span>Upload PDF</span>
                                <input type="file" accept="application/pdf" onChange={handleUploadDoc} className="hidden" />
                            </label>
                        </div>
                    </header>

                    {currentFolder?.documents.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-24 bg-white/50 border border-slate-200 rounded-[2.5rem]">
                            <div className="bg-slate-100 p-6 rounded-full mb-6">
                                <FileStack className="w-8 h-8 text-slate-400" />
                            </div>
                            <h3 className="text-xl font-bold text-slate-800">No lectures yet</h3>
                            <p className="text-slate-500 mb-6">Upload a PDF presentation to this folder.</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            {currentFolder?.documents.map((doc, idx) => (
                                <div 
                                    key={doc.id}
                                    onClick={() => setCurrentDocId(doc.id)}
                                    className="group bg-white p-6 rounded-2xl border border-transparent shadow-sm hover:shadow-xl hover:shadow-primary-100/40 hover:border-primary-100 transition-all cursor-pointer relative overflow-hidden animate-in slide-in-from-bottom-2 fill-mode-backwards"
                                    style={{ animationDelay: `${idx * 50}ms` }}
                                >
                                     <div className="flex items-start justify-between mb-6">
                                         <div className="w-12 h-12 bg-primary-50 text-primary-600 rounded-xl flex items-center justify-center group-hover:scale-110 transition-transform shadow-inner">
                                            <FileText className="w-6 h-6" />
                                         </div>
                                         <button onClick={(e) => handleOpenDeleteDoc(e, doc.id)} className="p-2 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors opacity-0 group-hover:opacity-100">
                                            <Trash2 className="w-4 h-4" />
                                         </button>
                                     </div>
                                     <h3 className="font-bold text-lg text-slate-900 mb-2 truncate group-hover:text-primary-700 transition-colors">{doc.name}</h3>
                                     <div className="flex items-center gap-3 text-xs font-medium text-slate-400">
                                         <span>{new Date(doc.lastModified).toLocaleDateString()}</span>
                                         <span className="w-1 h-1 rounded-full bg-slate-300"></span>
                                         <span>{Object.keys(doc.notes).length} Notes</span>
                                     </div>
                                </div>
                            ))}
                        </div>
                    )}
                </>
            )}
        </main>
    </div>
  );
};

export default App;
