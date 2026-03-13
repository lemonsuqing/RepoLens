import React, { useState } from 'react';
import { ChevronRight, ChevronDown, Terminal, CheckCircle, XCircle, Cpu, Info, Maximize, X } from 'lucide-react';

export interface LogEntry {
  id: string;
  timestamp: Date;
  title: string;
  message: string;
  details?: any;
  type: 'info' | 'success' | 'error' | 'ai';
}

export const truncateLongStrings = (val: any): any => {
  if (typeof val === 'string') {
    if (val.length > 500) {
      const truncated = val.substring(0, 500);
      const remainingBytes = new Blob([val.substring(500)]).size;
      return `${truncated}··· (${remainingBytes} more bytes)`;
    }
    return val;
  }
  if (Array.isArray(val)) {
    return val.map(truncateLongStrings);
  }
  if (val !== null && typeof val === 'object') {
    const newObj: any = {};
    for (const key in val) {
      newObj[key] = truncateLongStrings(val[key]);
    }
    return newObj;
  }
  return val;
};

const LogItem: React.FC<{ log: LogEntry }> = ({ log }) => {
  const [expanded, setExpanded] = useState(false);

  const getIcon = () => {
    switch (log.type) {
      case 'success': return <CheckCircle size={14} className="text-emerald-400" />;
      case 'error': return <XCircle size={14} className="text-red-400" />;
      case 'ai': return <Cpu size={14} className="text-purple-400" />;
      default: return <Info size={14} className="text-blue-400" />;
    }
  };

  return (
    <div className="border-b border-zinc-800/50 last:border-0 py-2">
      <div
        className={`flex items-start space-x-2 ${log.details ? 'cursor-pointer hover:bg-zinc-800/30' : ''} p-1 rounded transition-colors`}
        onClick={() => log.details && setExpanded(!expanded)}
      >
        <div className="mt-0.5 shrink-0">{getIcon()}</div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-300">{log.title}</span>
            <span className="text-[10px] text-zinc-500 font-mono">
              {log.timestamp.toLocaleTimeString([], { hour12: false })}
            </span>
          </div>
          <div className="text-xs text-zinc-400 mt-0.5">{log.message}</div>
        </div>
        {log.details && (
          <div className="mt-0.5 shrink-0 text-zinc-500">
            {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </div>
        )}
      </div>
      {expanded && log.details && (
        <div className="mt-2 pl-6 pr-2 pb-2">
          <div className="bg-zinc-950 border border-zinc-800 rounded-md p-2 overflow-x-auto">
            <pre className="text-[10px] text-zinc-300 font-mono leading-relaxed">
              {JSON.stringify(truncateLongStrings(log.details), null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};

export const ActivityLog: React.FC<{ logs: LogEntry[] }> = ({ logs }) => {
  const [isFullscreen, setIsFullscreen] = useState(false);

  return (
    <>
      <div className="flex flex-col border border-zinc-800/50 rounded-xl bg-zinc-900/20 overflow-hidden mt-4 shrink-0 max-h-64">
        <div className="flex items-center justify-between px-3 py-2 border-b border-zinc-800/50 bg-zinc-900/50">
          <div className="flex items-center space-x-2">
            <Terminal size={14} className="text-zinc-400" />
            <h2 className="font-semibold text-xs uppercase tracking-wider text-zinc-300">工作日志</h2>
          </div>
          <button onClick={() => setIsFullscreen(true)} className="text-zinc-400 hover:text-zinc-100 transition-colors">
            <Maximize size={14} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          {logs.length === 0 ? (
            <div className="text-xs text-zinc-500 text-center py-4">暂无日志</div>
          ) : (
            logs.map(log => <LogItem key={log.id} log={log} />)
          )}
        </div>
      </div>

      {isFullscreen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 md:p-8 backdrop-blur-sm">
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl w-full max-w-4xl h-full max-h-[80vh] flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 bg-zinc-900/50 shrink-0">
              <div className="flex items-center space-x-2">
                <Terminal size={16} className="text-zinc-400" />
                <h2 className="font-semibold text-sm uppercase tracking-wider text-zinc-300">工作日志 (全屏)</h2>
              </div>
              <button onClick={() => setIsFullscreen(false)} className="text-zinc-400 hover:text-zinc-100 p-1 rounded-md hover:bg-zinc-800 transition-colors">
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {logs.length === 0 ? (
                <div className="text-sm text-zinc-500 text-center py-8">暂无日志</div>
              ) : (
                logs.map(log => <LogItem key={log.id} log={log} />)
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
