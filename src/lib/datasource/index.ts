/**
 * 数据源模块
 * 
 * 提供统一的数据源接口，支持 GitHub 和本地文件系统
 */

// 类型定义
export type { 
  DataSourceType, 
  FileNode, 
  DataSourceMeta, 
  IDataSource,
  SearchOptions,
  SearchResult,
  DataSourceConfig,
} from './types';

export { 
  parseDataSourceConfig, 
  serializeDataSourceConfig 
} from './types';

// GitHub 数据源
export { 
  GitHubDataSource, 
  parseGithubUrl,
  checkRateLimit 
} from './github';
export type { GitHubDataSourceConfig } from './github';

// 本地文件系统数据源
export { 
  LocalDataSource, 
  LocalServerAPI,
} from './local';
export type { LocalDataSourceConfig } from './local';

import { IDataSource, DataSourceConfig, DataSourceType } from './types';
import { GitHubDataSource, parseGithubUrl } from './github';
import { LocalDataSource, LocalServerAPI } from './local';

/**
 * 创建数据源实例
 */
export function createDataSource(config: DataSourceConfig): IDataSource | null {
  switch (config.type) {
    case 'github':
      if (config.githubUrl) {
        return GitHubDataSource.fromUrl(config.githubUrl);
      }
      return null;
      
    case 'local':
      // 本地数据源需要先通过 API 创建会话
      return null;
      
    default:
      return null;
  }
}

/**
 * 从序列化字符串恢复数据源
 */
export async function restoreDataSource(serialized: string): Promise<IDataSource | null> {
  try {
    const config = JSON.parse(decodeURIComponent(serialized));
    
    if (config.type === 'github') {
      return new GitHubDataSource({
        owner: config.owner,
        repo: config.repo,
        githubUrl: config.githubUrl,
      });
    }
    
    if (config.type === 'local') {
      return new LocalDataSource({
        sessionId: config.sessionId,
        projectName: config.projectName,
        basePath: config.basePath,
      });
    }
    
    return null;
  } catch {
    return null;
  }
}
