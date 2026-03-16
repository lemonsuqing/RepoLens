import React, { useState } from 'react';
import { ChevronRight, ChevronDown, Terminal, CheckCircle, XCircle, Cpu, Info, Maximize, X, Zap } from 'lucide-react';

export interface LogEntry {
  id: string;
  timestamp: Date;
  title: string;
  message: string;
  details?: any;
  type: 'info' | 'success' | 'error' | 'ai';
}

export interface AIStats {
  totalCalls: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  cacheHits?: number;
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

export const ActivityLog: React.FC<{ logs: LogEntry[]; aiStats?: AIStats }> = ({ logs, aiStats }) => {
  const [isFullscreen, setIsFullscreen] = useState(false);

  return (
    <>
      <div className="flex flex-col border border-zinc-800/50 rounded-xl bg-zinc-900/20 overflow-hidden mt-4 shrink-0 max-h-80">
        <div className="flex items-center justify-between px-3 py-2 border-b border-zinc-800/50 bg-zinc-900/50">
          <div className="flex items-center space-x-2">
            <Terminal size={14} className="text-zinc-400" />
            <h2 className="font-semibold text-xs uppercase tracking-wider text-zinc-300">工作日志</h2>
          </div>
          <div className="flex items-center space-x-2">
            <button onClick={() => setIsFullscreen(true)} className="text-zinc-400 hover:text-zinc-100 transition-colors">
              <Maximize size={14} />
            </button>
          </div>
        </div>
        
        {/* AI 统计信息 */}
        {aiStats && aiStats.totalCalls > 0 && (
          <div className="px-3 py-2 border-b border-zinc-800/50 bg-purple-500/5">
            <div className="flex items-center space-x-1 mb-1">
              <Zap size={12} className="text-purple-400" />
              <span className="text-[10px] font-semibold text-purple-400 uppercase">AI 调用统计</span>
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-zinc-400">
              <span>调用: <span className="text-zinc-200 font-mono">{aiStats.totalCalls}</span> 次</span>
              <span>输入: <span className="text-zinc-200 font-mono">{aiStats.totalInputTokens.toLocaleString()}</span> tokens</span>
              <span>输出: <span className="text-zinc-200 font-mono">{aiStats.totalOutputTokens.toLocaleString()}</span> tokens</span>
              {aiStats.cacheHits !== undefined && aiStats.cacheHits > 0 && (
                <span className="text-emerald-400">缓存命中: <span className="font-mono">{aiStats.cacheHits}</span> 次</span>
              )}
            </div>
          </div>
        )}
        
        <div className="flex-1 overflow-y-auto p-2 max-h-48">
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
            
            {/* AI 统计信息 (全屏模式) */}
            {aiStats && aiStats.totalCalls > 0 && (
              <div className="px-4 py-2 border-b border-zinc-800/50 bg-purple-500/5">
                <div className="flex items-center space-x-1 mb-1">
                  <Zap size={12} className="text-purple-400" />
                  <span className="text-xs font-semibold text-purple-400 uppercase">AI 调用统计</span>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
                  <span>调用: <span className="text-zinc-200 font-mono">{aiStats.totalCalls}</span> 次</span>
                  <span>输入: <span className="text-zinc-200 font-mono">{aiStats.totalInputTokens.toLocaleString()}</span> tokens</span>
                  <span>输出: <span className="text-zinc-200 font-mono">{aiStats.totalOutputTokens.toLocaleString()}</span> tokens</span>
                  {aiStats.cacheHits !== undefined && aiStats.cacheHits > 0 && (
                    <span className="text-emerald-400">缓存命中: <span className="font-mono">{aiStats.cacheHits}</span> 次</span>
                  )}
                </div>
              </div>
            )}
            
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
