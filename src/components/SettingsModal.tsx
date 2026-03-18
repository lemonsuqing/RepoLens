import React, { useState, useEffect } from 'react';
import { X, Eye, EyeOff, Info, AlertTriangle, RefreshCw, ExternalLink } from 'lucide-react';
import { 
  AppSettings, 
  getSettings, 
  updateSettings, 
  resetSettings, 
  getSettingSource,
  getEnvDisplayInfo,
  DEFAULT_SETTINGS,
} from '../lib/settings';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSettingsChange?: (settings: AppSettings) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ 
  isOpen, 
  onClose,
  onSettingsChange 
}) => {
  const [settings, setSettings] = useState<AppSettings>(getSettings());
  const [showApiKey, setShowApiKey] = useState(false);
  const [showGithubToken, setShowGithubToken] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [envInfo, setEnvInfo] = useState(getEnvDisplayInfo());

  useEffect(() => {
    if (isOpen) {
      setSettings(getSettings());
      setEnvInfo(getEnvDisplayInfo());
      setHasChanges(false);
    }
  }, [isOpen]);

  const handleChange = (key: keyof AppSettings, value: string | number) => {
    setSettings(prev => ({ ...prev, [key]: value }));
    setHasChanges(true);
  };

  const handleSave = () => {
    const newSettings = updateSettings(settings);
    setSettings(newSettings);
    setHasChanges(false);
    onSettingsChange?.(newSettings);
    onClose();
  };

  const handleReset = () => {
    const defaultSettings = resetSettings();
    setSettings(defaultSettings);
    setHasChanges(false);
    onSettingsChange?.(defaultSettings);
  };

  const renderEnvBadge = (key: keyof AppSettings) => {
    const source = getSettingSource(key);
    const info = envInfo[key];
    
    if (source === 'env') {
      return (
        <span className="ml-2 px-2 py-0.5 bg-emerald-500/10 text-emerald-400 text-xs rounded-full border border-emerald-500/20 flex items-center">
          <Info size={10} className="mr-1" />
          环境变量
        </span>
      );
    }
    if (source === 'storage') {
      return (
        <span className="ml-2 px-2 py-0.5 bg-blue-500/10 text-blue-400 text-xs rounded-full border border-blue-500/20">
          已保存
        </span>
      );
    }
    return (
      <span className="ml-2 px-2 py-0.5 bg-zinc-500/10 text-zinc-400 text-xs rounded-full border border-zinc-500/20">
        默认值
      </span>
    );
  };

  const renderEnvInfo = (key: keyof AppSettings) => {
    const info = envInfo[key];
    if (info?.hasValue) {
      return (
        <p className="mt-1 text-xs text-emerald-400 flex items-center">
          <Info size={12} className="mr-1" />
          已从环境变量 <code className="mx-1 px-1 bg-zinc-800 rounded">{info.source}</code> 加载
        </p>
      );
    }
    return null;
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />
      
      {/* Modal */}
      <div className="relative bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl w-full max-w-lg mx-4 max-h-[85vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
          <h2 className="text-lg font-semibold text-white">设置</h2>
          <button
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-lg transition-colors"
          >
            <X size={20} />
          </button>
        </div>
        
        {/* Content */}
        <div className="px-6 py-4 overflow-y-auto max-h-[calc(85vh-140px)]">
          {/* AI 配置 */}
          <div className="mb-6">
            <h3 className="text-sm font-semibold text-zinc-300 mb-4 flex items-center">
              <span className="w-6 h-6 bg-purple-500/10 text-purple-400 rounded flex items-center justify-center mr-2">
                ✨
              </span>
              AI 配置
            </h3>
            
            {/* AI Base URL */}
            <div className="mb-4">
              <label className="flex items-center text-sm font-medium text-zinc-400 mb-2">
                API Base URL
                {renderEnvBadge('aiBaseUrl')}
              </label>
              <input
                type="text"
                value={settings.aiBaseUrl}
                onChange={(e) => handleChange('aiBaseUrl', e.target.value)}
                disabled={envInfo.aiBaseUrl?.hasValue}
                placeholder={DEFAULT_SETTINGS.aiBaseUrl}
                className={`w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 
                  ${envInfo.aiBaseUrl?.hasValue 
                    ? 'opacity-60 cursor-not-allowed' 
                    : 'focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500'
                  }`}
              />
              {renderEnvInfo('aiBaseUrl')}
            </div>
            
            {/* AI API Key */}
            <div className="mb-4">
              <label className="flex items-center text-sm font-medium text-zinc-400 mb-2">
                API Key
                {renderEnvBadge('aiApiKey')}
              </label>
              <div className="relative">
                <input
                  type={showApiKey ? 'text' : 'password'}
                  value={settings.aiApiKey}
                  onChange={(e) => handleChange('aiApiKey', e.target.value)}
                  disabled={envInfo.aiApiKey?.hasValue}
                  placeholder="sk-..."
                  className={`w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 pr-10 text-sm text-zinc-100 
                    ${envInfo.aiApiKey?.hasValue 
                      ? 'opacity-60 cursor-not-allowed' 
                      : 'focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500'
                    }`}
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey(!showApiKey)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-white"
                >
                  {showApiKey ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {renderEnvInfo('aiApiKey')}
              {!envInfo.aiApiKey?.hasValue && !settings.aiApiKey && (
                <p className="mt-1 text-xs text-amber-400 flex items-center">
                  <AlertTriangle size={12} className="mr-1" />
                  需要配置 API Key 才能使用 AI 分析功能
                </p>
              )}
            </div>
            
            {/* AI Model */}
            <div className="mb-4">
              <label className="flex items-center text-sm font-medium text-zinc-400 mb-2">
                模型名称
                {renderEnvBadge('aiModel')}
              </label>
              <input
                type="text"
                value={settings.aiModel}
                onChange={(e) => handleChange('aiModel', e.target.value)}
                disabled={envInfo.aiModel?.hasValue}
                placeholder={DEFAULT_SETTINGS.aiModel}
                className={`w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 
                  ${envInfo.aiModel?.hasValue 
                    ? 'opacity-60 cursor-not-allowed' 
                    : 'focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500'
                  }`}
              />
              {renderEnvInfo('aiModel')}
            </div>
          </div>
          
          {/* GitHub 配置 */}
          <div className="mb-6">
            <h3 className="text-sm font-semibold text-zinc-300 mb-4 flex items-center">
              <span className="w-6 h-6 bg-zinc-500/10 text-zinc-400 rounded flex items-center justify-center mr-2">
                🔧
              </span>
              GitHub 配置
            </h3>
            
            {/* GitHub Token */}
            <div className="mb-4">
              <label className="flex items-center text-sm font-medium text-zinc-400 mb-2">
                Personal Access Token
                {renderEnvBadge('githubToken')}
              </label>
              <div className="relative">
                <input
                  type={showGithubToken ? 'text' : 'password'}
                  value={settings.githubToken}
                  onChange={(e) => handleChange('githubToken', e.target.value)}
                  disabled={envInfo.githubToken?.hasValue}
                  placeholder="ghp_..."
                  className={`w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 pr-10 text-sm text-zinc-100 
                    ${envInfo.githubToken?.hasValue 
                      ? 'opacity-60 cursor-not-allowed' 
                      : 'focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500'
                    }`}
                />
                <button
                  type="button"
                  onClick={() => setShowGithubToken(!showGithubToken)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-white"
                >
                  {showGithubToken ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {renderEnvInfo('githubToken')}
              <p className="mt-2 text-xs text-zinc-500">
                用于提高 GitHub API 请求限额。未认证用户每小时 60 次请求，认证用户每小时 5000 次。
              </p>
              <a 
                href="https://github.com/settings/tokens/new?description=RepoLens&scopes=repo" 
                target="_blank" 
                rel="noopener noreferrer"
                className="mt-1 inline-flex items-center text-xs text-blue-400 hover:text-blue-300"
              >
                <ExternalLink size={12} className="mr-1" />
                创建 Token
              </a>
            </div>
          </div>
          
          {/* 分析配置 */}
          <div className="mb-6">
            <h3 className="text-sm font-semibold text-zinc-300 mb-4 flex items-center">
              <span className="w-6 h-6 bg-blue-500/10 text-blue-400 rounded flex items-center justify-center mr-2">
                ⚙️
              </span>
              分析配置
            </h3>
            
            {/* 最大下钻层数 */}
            <div className="mb-4">
              <label className="flex items-center text-sm font-medium text-zinc-400 mb-2">
                最大下钻层数
                {renderEnvBadge('maxRecursionDepth')}
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={settings.maxRecursionDepth}
                onChange={(e) => handleChange('maxRecursionDepth', parseInt(e.target.value, 10) || 2)}
                disabled={envInfo.maxRecursionDepth?.hasValue}
                className={`w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 
                  ${envInfo.maxRecursionDepth?.hasValue 
                    ? 'opacity-60 cursor-not-allowed' 
                    : 'focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500'
                  }`}
              />
              {renderEnvInfo('maxRecursionDepth')}
              <p className="mt-1 text-xs text-zinc-500">
                函数调用链的最大递归深度。值越大分析越深入，但耗时和 API 调用也会增加。
              </p>
            </div>
            
            {/* 关键调用子函数数量 */}
            <div className="mb-4">
              <label className="flex items-center text-sm font-medium text-zinc-400 mb-2">
                关键调用子函数数量
                {renderEnvBadge('maxSubFunctions')}
              </label>
              <input
                type="number"
                min={5}
                max={50}
                value={settings.maxSubFunctions}
                onChange={(e) => handleChange('maxSubFunctions', parseInt(e.target.value, 10) || 10)}
                className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500"
              />
              <p className="mt-1 text-xs text-zinc-500">
                每个函数最多分析的关键子函数数量。
              </p>
            </div>
          </div>
          
          {/* 环境变量提示 */}
          {Object.values(envInfo).some(v => v.hasValue) && (
            <div className="p-3 bg-emerald-500/5 border border-emerald-500/20 rounded-lg mb-4">
              <p className="text-xs text-emerald-400 flex items-center">
                <Info size={14} className="mr-2 shrink-0" />
                检测到环境变量配置，这些设置项将以环境变量为准，无法在此修改。
              </p>
            </div>
          )}
        </div>
        
        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-zinc-800 bg-zinc-900/50">
          <button
            onClick={handleReset}
            className="flex items-center px-3 py-1.5 text-sm text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-lg transition-colors"
          >
            <RefreshCw size={14} className="mr-1.5" />
            重置为默认
          </button>
          
          <div className="flex items-center space-x-3">
            <button
              onClick={onClose}
              className="px-4 py-2 text-sm text-zinc-400 hover:text-white transition-colors"
            >
              取消
            </button>
            <button
              onClick={handleSave}
              disabled={!hasChanges}
              className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
                hasChanges
                  ? 'bg-blue-600 hover:bg-blue-500 text-white'
                  : 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
              }`}
            >
              保存设置
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
