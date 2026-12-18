import React from 'react';

export const Tooltip = ({ text }: { text: string }) => (
  <div className="group relative inline-flex items-center justify-center ml-2 cursor-help">
    <div className="w-4 h-4 rounded-full bg-slate-700/50 border border-slate-600 flex items-center justify-center text-[10px] text-slate-300 font-bold hover:bg-brand-500/20 hover:border-brand-500/50 hover:text-brand-400 transition-colors">
      i
    </div>
    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-48 p-2 bg-noir-800 border border-slate-700 rounded-lg text-xs text-slate-300 shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50 text-center pointer-events-none">
      {text}
      <div className="absolute top-full left-1/2 -translate-x-1/2 -mt-px border-4 border-transparent border-t-slate-700"></div>
    </div>
  </div>
);
