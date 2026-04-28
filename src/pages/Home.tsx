import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Github, Search, AlertCircle, History, Trash2, Clock, Code2, FolderOpen, Loader2, Server, CheckCircle, XCircle, Settings } from 'lucide-react';
import { parseGithubUrl } from '../lib/datasource';
import { LocalServerAPI, serializeDataSourceConfig } from '../lib/datasource';
import { getAllProjects, deleteProject, ProjectRecord } from '../lib/storage';
import { SettingsModal } from '../components/SettingsModal';
import { AppSettings, getSettings } from '../lib/settings';

type AnalysisMode = 'github' | 'local';

export const Home: React.FC = () => {
  const [mode, setMode] = useState<AnalysisMode>('github');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [historyRecords, setHistoryRecords] = useState<ProjectRecord[]>([]);
  
  // 本地模式状态
  const [localPath, setLocalPath] = useState('');
  const [isServerRunning, setIsServerRunning] = useState<boolean | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSelectingFolder, setIsSelectingFolder] = useState(false);
  
  // 设置弹窗
  const [showSettings, setShowSettings] = useState(false);
  
  const navigate = useNavigate();

  useEffect(() => {
    loadHistory();
    checkServerStatus();
  }, []);

  const loadHistory = () => {
    const records = getAllProjects();
    setHistoryRecords(records);
  };

  const checkServerStatus = async () => {
    const running = await LocalServerAPI.checkHealth();
    setIsServerRunning(running);
  };

  const handleAnalyze = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (mode === 'github') {
      if (!url.trim()) {
        setError('请输入 GitHub 仓库 URL');
        return;
      }

      const repoInfo = parseGithubUrl(url);
      if (!repoInfo) {
        setError('无效的 GitHub URL。格式: https://github.com/owner/repo');
        return;
      }

      const config = serializeDataSourceConfig({
        type: 'github',
        githubUrl: url,
        owner: repoInfo.owner,
        repo: repoInfo.repo,
      });
      navigate(`/analyze?ds=${config}`);
    }
  };

  const handleSelectFolder = async () => {
    if (!isServerRunning) {
      setError('本地服务未运行，请先启动服务: npm run dev:server');
      return;
    }

    setIsSelectingFolder(true);
    setError('');

    try {
      const result = await LocalServerAPI.selectFolder();
      
      if (result.success && result.sessionId) {
        navigate(`/analyze?ds=${encodeURIComponent(JSON.stringify({
          type: 'local',
          sessionId: result.sessionId,
          projectName: result.projectName,
          basePath: result.basePath,
        }))}`);
      } else {
        // 对话框失败，提示用户使用手动输入
        setError('文件夹选择对话框不可用，请在下方手动输入项目路径');
        // 自动聚焦到输入框
        const pathInput = document.querySelector('input[placeholder*="my-project"]') as HTMLInputElement;
        if (pathInput) {
          pathInput.focus();
        }
      }
    } catch (err: any) {
      setError('无法打开文件夹选择对话框，请手动输入路径');
    } finally {
      setIsSelectingFolder(false);
    }
  };

  const handleSetFolderPath = async () => {
    if (!localPath.trim()) {
      setError('请输入本地项目路径');
      return;
    }

    if (!isServerRunning) {
      setError('本地服务未运行，请先启动服务: npm run dev:server');
      return;
    }

    setIsConnecting(true);
    setError('');

    try {
      const result = await LocalServerAPI.setFolder(localPath);
      
      if (result.success && result.sessionId) {
        const config = serializeDataSourceConfig({
          type: 'local',
          localPath: result.basePath,
        });
        
        navigate(`/analyze?ds=${encodeURIComponent(JSON.stringify({
          type: 'local',
          sessionId: result.sessionId,
          projectName: result.projectName,
          basePath: result.basePath,
        }))}`);
      } else {
        setError(result.error || '设置目录失败');
      }
    } catch (err: any) {
      setError(err.message || '设置目录时出错');
    } finally {
      setIsConnecting(false);
    }
  };

  const handleLoadHistory = (record: ProjectRecord) => {
    if (record.type === 'local') {
      // 本地项目：需要重新连接本地服务
      navigate(`/analyze?ds=${encodeURIComponent(JSON.stringify({
        type: 'local',
        localPath: record.localPath,
        projectName: record.projectName,
        fromHistory: 'true',
      }))}`);
    } else {
      // GitHub 项目 - 确保 owner/repo 存在
      let owner = record.owner;
      let repo = record.repo;
      let githubUrl = record.githubUrl;
      
      // 如果缺少 owner/repo，尝试从 githubUrl 解析
      if ((!owner || !repo) && githubUrl) {
        const parsed = parseGithubUrl(githubUrl);
        if (parsed) {
          owner = parsed.owner;
          repo = parsed.repo;
        }
      }
      
      // 如果还是没有，无法加载
      if (!owner || !repo) {
        setError('无法加载该项目：缺少仓库信息');
        return;
      }
      
      const config = serializeDataSourceConfig({
        type: 'github',
        githubUrl: githubUrl || `https://github.com/${owner}/${repo}`,
        owner,
        repo,
      });
      navigate(`/analyze?ds=${config}&fromHistory=true`);
    }
  };

  const handleDeleteHistory = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    deleteProject(id);
    loadHistory();
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return '刚刚';
    if (diffMins < 60) return `${diffMins} 分钟前`;
    if (diffHours < 24) return `${diffHours} 小时前`;
    if (diffDays < 7) return `${diffDays} 天前`;
    return date.toLocaleDateString('zh-CN');
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col items-center p-6">
      {/* 设置按钮 - 右上角 */}
      <div className="fixed top-4 right-4 z-10">
        <button
          onClick={() => setShowSettings(true)}
          className="p-2.5 bg-zinc-900 border border-zinc-800 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
          title="设置"
        >
          <Settings size={20} />
        </button>
      </div>
      
      <div className="max-w-3xl w-full space-y-8 text-center">
        {/* Logo & Title */}
        <div className="flex flex-col items-center justify-center space-y-4 pt-8">
          <div className="w-20 h-20 bg-zinc-900 rounded-2xl flex items-center justify-center border border-zinc-800 shadow-2xl">
            <Github size={40} className="text-zinc-100" />
          </div>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight text-white">
            RepoLens
          </h1>
          <p className="text-lg text-zinc-400 max-w-md mx-auto">
            可视化分析和探索代码仓库。支持 GitHub 项目和本地项目。
          </p>
        </div>

        {/* Mode Tabs */}
        <div className="flex justify-center">
          <div className="inline-flex bg-zinc-900 rounded-xl p-1 border border-zinc-800">
            <button
              onClick={() => { setMode('github'); setError(''); }}
              className={`px-6 py-2.5 rounded-lg font-medium transition-all flex items-center space-x-2 ${
                mode === 'github'
                  ? 'bg-blue-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Github size={18} />
              <span>GitHub 项目</span>
            </button>
            <button
              onClick={() => { setMode('local'); setError(''); checkServerStatus(); }}
              className={`px-6 py-2.5 rounded-lg font-medium transition-all flex items-center space-x-2 ${
                mode === 'local'
                  ? 'bg-emerald-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <FolderOpen size={18} />
              <span>本地项目</span>
            </button>
          </div>
        </div>

        {/* GitHub Mode */}
        {mode === 'github' && (
          <form onSubmit={handleAnalyze} className="mt-6 relative">
            <div className="relative flex items-center">
              <div className="absolute left-4 text-zinc-500">
                <Search size={20} />
              </div>
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://github.com/facebook/react"
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl py-4 pl-12 pr-32 text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 transition-all shadow-lg"
              />
              <button
                type="submit"
                className="absolute right-2 top-2 bottom-2 bg-blue-600 hover:bg-blue-500 text-white px-6 rounded-lg font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 focus:ring-offset-zinc-900"
              >
                分析
              </button>
            </div>
            
            {error && (
              <div className="absolute -bottom-8 left-0 right-0 flex items-center justify-center text-red-400 text-sm mt-2">
                <AlertCircle size={14} className="mr-1.5" />
                {error}
              </div>
            )}
          </form>
        )}

        {/* Local Mode */}
        {mode === 'local' && (
          <div className="mt-6 space-y-4">
            {/* Server Status */}
            <div className="flex items-center justify-center space-x-2 text-sm">
              <Server size={16} className="text-zinc-400" />
              <span className="text-zinc-400">本地服务状态:</span>
              {isServerRunning === null ? (
                <Loader2 size={16} className="animate-spin text-zinc-500" />
              ) : isServerRunning ? (
                <>
                  <CheckCircle size={16} className="text-emerald-400" />
                  <span className="text-emerald-400">运行中</span>
                </>
              ) : (
                <>
                  <XCircle size={16} className="text-red-400" />
                  <span className="text-red-400">未运行</span>
                </>
              )}
            </div>

            {/* Select Folder Button (Windows) */}
            <div className="flex justify-center">
              <button
                onClick={handleSelectFolder}
                disabled={!isServerRunning || isSelectingFolder}
                className="flex items-center space-x-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-700 disabled:cursor-not-allowed text-white px-8 py-3 rounded-xl font-medium transition-colors"
              >
                {isSelectingFolder ? (
                  <Loader2 size={20} className="animate-spin" />
                ) : (
                  <FolderOpen size={20} />
                )}
                <span>{isSelectingFolder ? '选择中...' : '选择本地项目目录'}</span>
              </button>
            </div>

            {/* Manual Path Input */}
            <div className="text-zinc-500 text-sm">或手动输入路径</div>
            <div className="relative flex items-center">
              <div className="absolute left-4 text-zinc-500">
                <FolderOpen size={20} />
              </div>
              <input
                type="text"
                value={localPath}
                onChange={(e) => setLocalPath(e.target.value)}
                placeholder="D:\projects\my-project 或 /home/user/my-project"
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl py-4 pl-12 pr-28 text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500 transition-all shadow-lg"
              />
              <button
                onClick={handleSetFolderPath}
                disabled={!isServerRunning || isConnecting || !localPath.trim()}
                className="absolute right-2 top-2 bottom-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-700 disabled:cursor-not-allowed text-white px-4 rounded-lg font-medium transition-colors"
              >
                {isConnecting ? <Loader2 size={18} className="animate-spin" /> : '连接'}
              </button>
            </div>

            {error && (
              <div className="flex items-center justify-center text-red-400 text-sm mt-2">
                <AlertCircle size={14} className="mr-1.5" />
                {error}
              </div>
            )}

            {/* Server Instructions */}
            {!isServerRunning && (
              <div className="mt-4 bg-zinc-900/50 border border-zinc-800 rounded-xl p-4 text-left">
                <p className="text-zinc-300 text-sm mb-2">
                  <strong>启动本地服务：</strong>
                </p>
                <code className="block bg-zinc-800 rounded-lg p-3 text-emerald-400 text-sm">
                  npm run dev:server
                </code>
                <p className="text-zinc-500 text-xs mt-2">
                  或同时启动前端和服务: <code className="text-zinc-400">npm run dev:all</code>
                </p>
              </div>
            )}
          </div>
        )}

        {/* History Records */}
        {historyRecords.length > 0 && (
          <div className="mt-16 text-left">
            <div className="flex items-center space-x-2 mb-4">
              <History size={18} className="text-zinc-400" />
              <h2 className="text-lg font-semibold text-zinc-200">历史分析记录</h2>
              <span className="text-sm text-zinc-500">({historyRecords.length})</span>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {historyRecords.map((record) => (
                <div
                  key={record.id}
                  onClick={() => handleLoadHistory(record)}
                  className="group bg-zinc-900/50 border border-zinc-800/50 rounded-xl p-4 cursor-pointer hover:bg-zinc-900 hover:border-zinc-700 transition-all"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1 min-w-0">
                      {/* Project Name */}
                      <div className="flex items-center space-x-2 mb-2">
                        {record.type === 'local' ? (
                          <FolderOpen size={16} className="text-emerald-400 shrink-0" />
                        ) : (
                          <Github size={16} className="text-zinc-400 shrink-0" />
                        )}
                        <span className="font-semibold text-zinc-100 truncate">
                          {record.type === 'local' 
                            ? record.projectName || '本地项目'
                            : (() => {
                                // 如果 owner/repo 存在，直接显示
                                if (record.owner && record.repo) {
                                  return `${record.owner}/${record.repo}`;
                                }
                                // 否则尝试从 githubUrl 解析
                                if (record.githubUrl) {
                                  const parsed = parseGithubUrl(record.githubUrl);
                                  if (parsed) {
                                    return `${parsed.owner}/${parsed.repo}`;
                                  }
                                }
                                // 都没有，显示默认值
                                return 'GitHub 项目';
                              })()}
                        </span>
                        {record.type === 'local' && (
                          <span className="px-2 py-0.5 bg-emerald-500/10 text-emerald-400 text-xs rounded-full border border-emerald-500/20">
                            本地
                          </span>
                        )}
                      </div>
                      
                      {/* Summary */}
                      <p className="text-sm text-zinc-400 line-clamp-2 mb-3">
                        {record.summary || '暂无简介'}
                      </p>
                      
                      {/* Tags */}
                      <div className="flex flex-wrap gap-1.5 mb-3">
                        {record.mainLanguages.slice(0, 3).map(lang => (
                          <span
                            key={lang}
                            className="px-2 py-0.5 bg-blue-500/10 text-blue-400 text-xs rounded border border-blue-500/20"
                          >
                            {lang}
                          </span>
                        ))}
                        {record.techStackTags.slice(0, 2).map(tag => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 bg-emerald-500/10 text-emerald-400 text-xs rounded border border-emerald-500/20"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                      
                      {/* Time */}
                      <div className="flex items-center text-xs text-zinc-500">
                        <Clock size={12} className="mr-1" />
                        {formatDate(record.analyzedAt)}
                        {record.confirmedEntryFile && (
                          <>
                            <span className="mx-2">·</span>
                            <Code2 size={12} className="mr-1" />
                            <span className="truncate max-w-[120px]">
                              {record.confirmedEntryFile.path.split('/').pop()}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    
                    {/* Actions */}
                    <div className="flex items-center space-x-1 ml-2 shrink-0">
                      <button
                        onClick={(e) => handleDeleteHistory(e, record.id)}
                        className="p-1.5 text-zinc-600 hover:text-red-400 hover:bg-red-500/10 rounded transition-colors opacity-0 group-hover:opacity-100"
                        title="删除记录"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Features Preview */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-16 text-left">
          <div className="bg-zinc-900/50 p-6 rounded-xl border border-zinc-800/50">
            <div className="w-10 h-10 bg-blue-500/10 text-blue-400 rounded-lg flex items-center justify-center mb-4">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
              </svg>
            </div>
            <h3 className="font-semibold text-zinc-200 mb-2">文件树可视化</h3>
            <p className="text-sm text-zinc-500">直观的文件树结构浏览，快速定位代码文件。</p>
          </div>
          <div className="bg-zinc-900/50 p-6 rounded-xl border border-zinc-800/50">
            <div className="w-10 h-10 bg-emerald-500/10 text-emerald-400 rounded-lg flex items-center justify-center mb-4">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
              </svg>
            </div>
            <h3 className="font-semibold text-zinc-200 mb-2">语法高亮</h3>
            <p className="text-sm text-zinc-500">漂亮的代码高亮显示，支持多种编程语言。</p>
          </div>
          <div className="bg-zinc-900/50 p-6 rounded-xl border border-zinc-800/50">
            <div className="w-10 h-10 bg-purple-500/10 text-purple-400 rounded-lg flex items-center justify-center mb-4">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>
            <h3 className="font-semibold text-zinc-200 mb-2">AI 智能分析</h3>
            <p className="text-sm text-zinc-500">AI 驱动的代码分析，自动识别入口和调用链。</p>
          </div>
        </div>
      </div>
      
      {/* Settings Modal */}
      <SettingsModal
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
      />
    </div>
  );
};
