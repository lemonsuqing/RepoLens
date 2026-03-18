/**
 * 设置管理模块
 * 
 * 管理用户设置，支持环境变量和 localStorage 持久化
 * 优先级：环境变量 > localStorage > 默认值
 */

/**
 * 设置项定义
 */
export interface AppSettings {
  // AI 配置
  aiBaseUrl: string;
  aiApiKey: string;
  aiModel: string;
  
  // GitHub 配置
  githubToken: string;
  
  // 分析配置
  maxRecursionDepth: number;
  maxSubFunctions: number;
}

/**
 * 环境变量配置（从 Vite 环境变量读取）
 */
export interface EnvConfig {
  aiBaseUrl?: string;
  aiApiKey?: string;
  aiModel?: string;
  githubToken?: string;
  maxRecursionDepth?: number;
}

/**
 * 默认设置值
 */
export const DEFAULT_SETTINGS: AppSettings = {
  aiBaseUrl: 'https://api.longcat.chat/openai',
  aiApiKey: '',
  aiModel: 'LongCat-Flash-Chat',
  githubToken: '',
  maxRecursionDepth: 2,
  maxSubFunctions: 10,
};

/**
 * 从环境变量读取配置
 */
export function getEnvConfig(): EnvConfig {
  const envConfig: EnvConfig = {};
  
  // Vite 环境变量需要 VITE_ 前缀
  const aiBaseUrl = import.meta.env.VITE_OPENAI_BASE_URL;
  const aiApiKey = import.meta.env.VITE_OPENAI_API_KEY;
  const aiModel = import.meta.env.VITE_OPENAI_MODEL;
  const githubToken = import.meta.env.VITE_GITHUB_TOKEN;
  const maxRecursionDepth = import.meta.env.VITE_MAX_RECURSION_DEPTH;
  
  if (aiBaseUrl) envConfig.aiBaseUrl = aiBaseUrl;
  if (aiApiKey) envConfig.aiApiKey = aiApiKey;
  if (aiModel) envConfig.aiModel = aiModel;
  if (githubToken) envConfig.githubToken = githubToken;
  if (maxRecursionDepth) {
    const parsed = parseInt(maxRecursionDepth, 10);
    if (!isNaN(parsed)) envConfig.maxRecursionDepth = parsed;
  }
  
  return envConfig;
}

/**
 * 检查环境变量是否有值
 */
export function hasEnvValue(key: keyof EnvConfig): boolean {
  const envConfig = getEnvConfig();
  return envConfig[key] !== undefined && envConfig[key] !== '';
}

/**
 * 设置存储键名
 */
const STORAGE_KEY = 'repolens_settings';

/**
 * 从 localStorage 读取设置
 */
function loadFromStorage(): Partial<AppSettings> | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      return JSON.parse(stored);
    }
  } catch (e) {
    console.error('Failed to load settings from storage:', e);
  }
  return null;
}

/**
 * 保存设置到 localStorage
 */
function saveToStorage(settings: AppSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch (e) {
    console.error('Failed to save settings to storage:', e);
  }
}

/**
 * 获取有效设置（合并环境变量、存储和默认值）
 * 优先级：环境变量 > localStorage > 默认值
 */
export function getSettings(): AppSettings {
  const envConfig = getEnvConfig();
  const storedSettings = loadFromStorage();
  
  const settings: AppSettings = { ...DEFAULT_SETTINGS };
  
  // 应用 localStorage 设置
  if (storedSettings) {
    if (storedSettings.aiBaseUrl) settings.aiBaseUrl = storedSettings.aiBaseUrl;
    if (storedSettings.aiApiKey) settings.aiApiKey = storedSettings.aiApiKey;
    if (storedSettings.aiModel) settings.aiModel = storedSettings.aiModel;
    if (storedSettings.githubToken) settings.githubToken = storedSettings.githubToken;
    if (typeof storedSettings.maxRecursionDepth === 'number') {
      settings.maxRecursionDepth = storedSettings.maxRecursionDepth;
    }
    if (typeof storedSettings.maxSubFunctions === 'number') {
      settings.maxSubFunctions = storedSettings.maxSubFunctions;
    }
  }
  
  // 环境变量覆盖（最高优先级）
  if (envConfig.aiBaseUrl) settings.aiBaseUrl = envConfig.aiBaseUrl;
  if (envConfig.aiApiKey) settings.aiApiKey = envConfig.aiApiKey;
  if (envConfig.aiModel) settings.aiModel = envConfig.aiModel;
  if (envConfig.githubToken) settings.githubToken = envConfig.githubToken;
  if (envConfig.maxRecursionDepth !== undefined) {
    settings.maxRecursionDepth = envConfig.maxRecursionDepth;
  }
  
  return settings;
}

/**
 * 更新设置（仅更新非环境变量控制的项）
 */
export function updateSettings(newSettings: Partial<AppSettings>): AppSettings {
  const envConfig = getEnvConfig();
  const currentSettings = getSettings();
  
  // 合并新设置
  const updated: AppSettings = {
    ...currentSettings,
    ...newSettings,
  };
  
  // 如果环境变量有值，保持环境变量的值（不覆盖）
  if (envConfig.aiBaseUrl) updated.aiBaseUrl = envConfig.aiBaseUrl;
  if (envConfig.aiApiKey) updated.aiApiKey = envConfig.aiApiKey;
  if (envConfig.aiModel) updated.aiModel = envConfig.aiModel;
  if (envConfig.githubToken) updated.githubToken = envConfig.githubToken;
  if (envConfig.maxRecursionDepth !== undefined) {
    updated.maxRecursionDepth = envConfig.maxRecursionDepth;
  }
  
  // 保存到 localStorage
  saveToStorage(updated);
  
  return updated;
}

/**
 * 获取设置项的来源
 */
export function getSettingSource(key: keyof AppSettings): 'env' | 'storage' | 'default' {
  const envConfig = getEnvConfig();
  
  // 检查环境变量
  if (envConfig[key as keyof EnvConfig] !== undefined && envConfig[key as keyof EnvConfig] !== '') {
    return 'env';
  }
  
  // 检查 localStorage
  const stored = loadFromStorage();
  if (stored && stored[key] !== undefined) {
    return 'storage';
  }
  
  return 'default';
}

/**
 * 重置设置为默认值（保留环境变量控制的项）
 */
export function resetSettings(): AppSettings {
  const envConfig = getEnvConfig();
  
  const settings: AppSettings = { ...DEFAULT_SETTINGS };
  
  // 保留环境变量的值
  if (envConfig.aiBaseUrl) settings.aiBaseUrl = envConfig.aiBaseUrl;
  if (envConfig.aiApiKey) settings.aiApiKey = envConfig.aiApiKey;
  if (envConfig.aiModel) settings.aiModel = envConfig.aiModel;
  if (envConfig.githubToken) settings.githubToken = envConfig.githubToken;
  if (envConfig.maxRecursionDepth !== undefined) {
    settings.maxRecursionDepth = envConfig.maxRecursionDepth;
  }
  
  saveToStorage(settings);
  
  return settings;
}

/**
 * 检查是否已配置 API Key
 */
export function hasApiKey(): boolean {
  const settings = getSettings();
  return settings.aiApiKey.length > 0;
}

/**
 * 获取用于显示的环境变量信息（脱敏）
 */
export function getEnvDisplayInfo(): Record<string, { hasValue: boolean; source: string }> {
  const envConfig = getEnvConfig();
  
  return {
    aiBaseUrl: {
      hasValue: !!envConfig.aiBaseUrl,
      source: 'VITE_OPENAI_BASE_URL',
    },
    aiApiKey: {
      hasValue: !!envConfig.aiApiKey,
      source: 'VITE_OPENAI_API_KEY',
    },
    aiModel: {
      hasValue: !!envConfig.aiModel,
      source: 'VITE_OPENAI_MODEL',
    },
    githubToken: {
      hasValue: !!envConfig.githubToken,
      source: 'VITE_GITHUB_TOKEN',
    },
    maxRecursionDepth: {
      hasValue: envConfig.maxRecursionDepth !== undefined,
      source: 'VITE_MAX_RECURSION_DEPTH',
    },
  };
}
