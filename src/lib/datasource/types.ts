/**
 * 数据源类型
 */
export type DataSourceType = 'github' | 'local';

/**
 * 文件节点（通用）
 */
export interface FileNode {
  path: string;
  name: string;
  type: 'blob' | 'tree';
  sha?: string;
  url?: string;
  children?: FileNode[];
}

/**
 * 数据源元信息
 */
export interface DataSourceMeta {
  type: DataSourceType;
  displayName: string;
  description?: string;
  
  // GitHub 特有
  owner?: string;
  repo?: string;
  githubUrl?: string;
  
  // Local 特有
  localPath?: string;
  projectName?: string;
}

/**
 * 数据源接口
 * 
 * 抽象数据源操作，支持 GitHub 和本地文件系统
 */
export interface IDataSource {
  /**
   * 获取数据源类型
   */
  getType(): DataSourceType;
  
  /**
   * 获取数据源元信息
   */
  getMeta(): DataSourceMeta;
  
  /**
   * 获取文件树
   */
  fetchTree(): Promise<FileNode[]>;
  
  /**
   * 获取文件内容
   */
  fetchFileContent(path: string): Promise<string>;
  
  /**
   * 获取所有文件路径列表
   */
  getAllFilePaths(): Promise<string[]>;
  
  /**
   * 搜索文件内容（可选实现）
   */
  searchContent?(pattern: string, options?: SearchOptions): Promise<SearchResult[]>;
  
  /**
   * 序列化数据源信息（用于 URL 传递）
   */
  serialize(): string;
  
  /**
   * 释放资源（可选）
   */
  dispose?(): void;
}

/**
 * 搜索选项
 */
export interface SearchOptions {
  caseSensitive?: boolean;
  includePattern?: string;
  maxResults?: number;
}

/**
 * 搜索结果
 */
export interface SearchResult {
  path: string;
  line: number;
  column: number;
  content: string;
  matches: Array<{
    start: number;
    end: number;
  }>;
}

/**
 * 数据源配置
 */
export interface DataSourceConfig {
  type: DataSourceType;
  
  // GitHub 配置
  githubUrl?: string;
  owner?: string;
  repo?: string;
  
  // Local 配置
  localPath?: string;
  sessionId?: string;
  projectName?: string;
  basePath?: string;
}

/**
 * 从序列化字符串解析数据源配置
 */
export function parseDataSourceConfig(serialized: string): DataSourceConfig | null {
  try {
    return JSON.parse(decodeURIComponent(serialized));
  } catch {
    return null;
  }
}

/**
 * 序列化数据源配置
 */
export function serializeDataSourceConfig(config: DataSourceConfig): string {
  return encodeURIComponent(JSON.stringify(config));
}
