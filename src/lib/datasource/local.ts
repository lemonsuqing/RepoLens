/**
 * 本地文件系统数据源实现
 * 
 * 通过本地后端服务访问文件系统
 */

import { 
  DataSourceMeta, 
  DataSourceType, 
  FileNode, 
  IDataSource,
  SearchOptions,
  SearchResult 
} from './types';

/**
 * 默认的本地服务地址
 */
const LOCAL_SERVER_URL = 'http://localhost:3001';

/**
 * 本地数据源配置
 */
export interface LocalDataSourceConfig {
  sessionId: string;
  projectName: string;
  basePath: string;
}

/**
 * 本地文件系统数据源
 */
export class LocalDataSource implements IDataSource {
  private sessionId: string;
  private projectName: string;
  private basePath: string;
  private serverUrl: string;
  private cachedTree: FileNode[] | null = null;

  constructor(config: LocalDataSourceConfig, serverUrl: string = LOCAL_SERVER_URL) {
    this.sessionId = config.sessionId;
    this.projectName = config.projectName;
    this.basePath = config.basePath;
    this.serverUrl = serverUrl;
  }

  getType(): DataSourceType {
    return 'local';
  }

  getMeta(): DataSourceMeta {
    return {
      type: 'local',
      displayName: this.projectName,
      description: `本地项目: ${this.basePath}`,
      localPath: this.basePath,
      projectName: this.projectName,
    };
  }

  async fetchTree(): Promise<FileNode[]> {
    if (this.cachedTree) {
      return this.cachedTree;
    }

    const res = await fetch(`${this.serverUrl}/api/local/tree?sessionId=${encodeURIComponent(this.sessionId)}`);
    
    if (!res.ok) {
      const error = await res.json().catch(() => ({ error: 'Unknown error' }));
      throw new Error(error.error || `获取文件树失败 (HTTP ${res.status})`);
    }

    const data = await res.json();
    this.cachedTree = data.tree;
    return data.tree;
  }

  async fetchFileContent(path: string): Promise<string> {
    const res = await fetch(
      `${this.serverUrl}/api/local/file?sessionId=${encodeURIComponent(this.sessionId)}&path=${encodeURIComponent(path)}`
    );
    
    if (!res.ok) {
      const error = await res.json().catch(() => ({ error: 'Unknown error' }));
      throw new Error(error.error || `获取文件内容失败 (HTTP ${res.status})`);
    }

    const data = await res.json();
    
    if (data.isBinary) {
      return data.content;
    }
    
    return data.content || '';
  }

  async getAllFilePaths(): Promise<string[]> {
    const res = await fetch(`${this.serverUrl}/api/local/paths?sessionId=${encodeURIComponent(this.sessionId)}`);
    
    if (!res.ok) {
      const error = await res.json().catch(() => ({ error: 'Unknown error' }));
      throw new Error(error.error || `获取文件路径列表失败 (HTTP ${res.status})`);
    }

    const data = await res.json();
    return data.paths;
  }

  serialize(): string {
    return JSON.stringify({
      type: 'local',
      sessionId: this.sessionId,
      projectName: this.projectName,
      basePath: this.basePath,
    });
  }

  async dispose(): Promise<void> {
    // 关闭会话
    try {
      await fetch(`${this.serverUrl}/api/local/close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: this.sessionId }),
      });
    } catch {
      // 忽略错误
    }
    this.cachedTree = null;
  }

  getSessionId(): string {
    return this.sessionId;
  }
}

/**
 * 本地服务器 API 封装
 */
export const LocalServerAPI = {
  /**
   * 检查本地服务器是否运行
   */
  async checkHealth(serverUrl: string = LOCAL_SERVER_URL): Promise<boolean> {
    try {
      const res = await fetch(`${serverUrl}/api/health`, { 
        signal: AbortSignal.timeout(3000) 
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  /**
   * 打开文件夹选择对话框（Windows）
   */
  async selectFolder(serverUrl: string = LOCAL_SERVER_URL): Promise<{
    success: boolean;
    sessionId?: string;
    projectName?: string;
    basePath?: string;
    error?: string;
  }> {
    try {
      const res = await fetch(`${serverUrl}/api/local/select-folder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      return await res.json();
    } catch (error: any) {
      return { success: false, error: error.message || '无法连接本地服务' };
    }
  },

  /**
   * 直接设置文件夹路径（手动输入）
   */
  async setFolder(folderPath: string, serverUrl: string = LOCAL_SERVER_URL): Promise<{
    success: boolean;
    sessionId?: string;
    projectName?: string;
    basePath?: string;
    error?: string;
  }> {
    try {
      const res = await fetch(`${serverUrl}/api/local/set-folder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folderPath }),
      });
      return await res.json();
    } catch (error: any) {
      return { success: false, error: error.message || '无法连接本地服务' };
    }
  },
};
