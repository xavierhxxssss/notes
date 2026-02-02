import React, { useState, useRef, useEffect } from 'react';
import { MessageCircle, X, Send, Search, Sparkles, Loader2, ExternalLink } from 'lucide-react';
import { ChatMessage } from '../types';
import * as GeminiService from '../services/geminiService';

const ChatWidget: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: 'init', role: 'model', text: 'Hi there! I\'m ready to help you analyze your slides. Ask me anything or enable Search to check facts.' }
  ]);
  const [input, setInput] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isOpen]);

  const handleSend = async () => {
    if (!input.trim() || loading) return;
    const userText = input;
    setInput('');
    setLoading(true);

    const newMsg: ChatMessage = { id: Date.now().toString(), role: 'user', text: userText };
    setMessages(prev => [...prev, newMsg]);

    try {
      if (isSearching) {
        // Use Flash + Google Search
        const result = await GeminiService.searchAndVerify(userText);
        setMessages(prev => [...prev, {
          id: (Date.now() + 1).toString(),
          role: 'model',
          text: result.text,
          groundingUrls: result.urls
        }]);
      } else {
        // Use Pro Chat
        // Convert internal message format to API format
        const history = messages.filter(m => m.role !== 'model' || m.id !== 'init').map(m => ({
          role: m.role,
          parts: [{ text: m.text }]
        }));
        
        const result = await GeminiService.sendChatMessage(history, userText);
        setMessages(prev => [...prev, {
          id: (Date.now() + 1).toString(),
          role: 'model',
          text: result.text
        }]);
      }
    } catch (e) {
      setMessages(prev => [...prev, {
        id: (Date.now() + 1).toString(),
        role: 'model',
        text: "Sorry, I encountered an error connecting to Gemini.",
        isError: true
      }]);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) {
    return (
      <button 
        onClick={() => setIsOpen(true)}
        className="fixed bottom-8 right-8 bg-gradient-to-tr from-primary-600 to-primary-500 hover:from-primary-500 hover:to-primary-400 text-white p-4 rounded-full shadow-2xl shadow-primary-500/30 transition-all hover:scale-110 active:scale-95 z-50 group border border-white/20"
      >
        <MessageCircle className="w-7 h-7 group-hover:-rotate-12 transition-transform duration-300" />
      </button>
    );
  }

  return (
    <div className="fixed bottom-8 right-8 w-80 md:w-96 h-[600px] glass rounded-[2rem] shadow-2xl flex flex-col z-50 overflow-hidden font-sans ring-1 ring-white/50 animate-in slide-in-from-bottom-10 fade-in duration-300">
      {/* Header */}
      <div className="bg-white/80 border-b border-white/50 p-5 flex justify-between items-center backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="bg-gradient-to-tr from-primary-100 to-white p-2.5 rounded-2xl shadow-inner">
             <Sparkles className="w-5 h-5 text-primary-600" />
          </div>
          <div>
            <h3 className="font-bold text-slate-800 text-sm tracking-tight">AI Companion</h3>
            <p className="text-[10px] text-slate-500 font-semibold uppercase tracking-wide">Gemini 3 Pro</p>
          </div>
        </div>
        <button onClick={() => setIsOpen(false)} className="hover:bg-slate-100 p-2 rounded-full transition-colors text-slate-400 hover:text-slate-600">
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-6 bg-slate-50/30">
        {messages.map((msg) => (
          <div key={msg.id} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
            <div 
              className={`max-w-[85%] p-4 text-sm leading-relaxed shadow-sm ${
                msg.role === 'user' 
                  ? 'bg-gradient-to-tr from-primary-600 to-primary-500 text-white rounded-2xl rounded-br-sm shadow-primary-500/20' 
                  : msg.isError 
                    ? 'bg-red-50 text-red-800 border border-red-100 rounded-2xl rounded-bl-sm' 
                    : 'bg-white border border-slate-100 text-slate-700 rounded-2xl rounded-bl-sm shadow-sm'
              }`}
            >
              <div className="whitespace-pre-wrap">{msg.text}</div>
            </div>
            {msg.groundingUrls && msg.groundingUrls.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2 max-w-[90%]">
                {msg.groundingUrls.map((url, i) => (
                  <a key={i} href={url.uri} target="_blank" rel="noopener noreferrer" 
                     className="flex items-center gap-1.5 bg-white/80 border border-primary-100 px-3 py-1.5 rounded-xl text-xs font-medium text-primary-700 hover:bg-primary-50 hover:border-primary-200 transition-all">
                    <ExternalLink className="w-3 h-3" />
                    {url.title}
                  </a>
                ))}
              </div>
            )}
          </div>
        ))}
        {loading && (
          <div className="flex items-center gap-3 text-slate-400 text-xs ml-4 bg-white/60 px-4 py-2 rounded-full w-fit shadow-sm border border-white/40">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-primary-500" />
            <span className="font-medium bg-clip-text text-transparent bg-gradient-to-r from-primary-500 to-primary-600">
                {isSearching ? 'Browsing the web...' : 'Thinking...'}
            </span>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Controls */}
      <div className="p-4 bg-white/80 backdrop-blur-md border-t border-white/50">
        <div className="flex items-center justify-between mb-3 px-1">
            <button 
              onClick={() => setIsSearching(!isSearching)}
              className={`text-[10px] font-bold tracking-wide flex items-center gap-1.5 px-3 py-1.5 rounded-full transition-all border ${isSearching ? 'bg-emerald-50 text-emerald-600 border-emerald-200 shadow-emerald-100' : 'bg-slate-50 text-slate-400 border-slate-200 hover:bg-slate-100'}`}
            >
              <Search className="w-3 h-3" />
              {isSearching ? 'WEB SEARCH ACTIVE' : 'WEB SEARCH OFF'}
            </button>
        </div>
        <div className="flex items-center gap-2 relative">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder={isSearching ? "Search specifically..." : "Ask me anything..."}
            className="flex-1 bg-slate-50/50 border border-slate-200 rounded-2xl px-5 py-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-300 focus:bg-white transition-all text-slate-800 placeholder:text-slate-400 shadow-inner"
          />
          <button 
            onClick={handleSend}
            disabled={!input.trim() || loading}
            className="absolute right-2 p-2 bg-primary-600 text-white rounded-xl hover:bg-primary-700 disabled:opacity-0 disabled:scale-75 transition-all shadow-lg shadow-primary-500/30"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default ChatWidget;