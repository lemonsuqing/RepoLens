/**
 * GitHub API 模块（向后兼容层）
 * 
 * 这个文件现在从 datasource 模块重新导出 GitHub 相关功能
 * 新代码应该直接从 '../lib/datasource' 导入
 */

// 从 datasource 模块重新导出
export { 
  GitHubDataSource, 
  checkRateLimit 
} from './datasource';

// 导出类型
export type { 
  FileNode, 
} from './datasource';

// 向后兼容：RepoInfo 类型
export interface RepoInfo {
  owner: string;
  repo: string;
}

// 导入需要的类型和类
import { GitHubDataSource, parseGithubUrl as parseUrl } from './datasource';

/**
 * 解析 GitHub URL（向后兼容）
 */
export function parseGithubUrl(url: string): RepoInfo | null {
  return parseUrl(url);
}

/**
 * 获取仓库文件树（向后兼容）
 */
export async function fetchRepoTree(owner: string, repo: string) {
  const ds = new GitHubDataSource({
    owner,
    repo,
    githubUrl: `https://github.com/${owner}/${repo}`,
  });
  return ds.fetchTree();
}

/**
 * 获取文件内容（向后兼容）
 */
export async function fetchFileContent(owner: string, repo: string, path: string): Promise<string> {
  const ds = new GitHubDataSource({
    owner,
    repo,
    githubUrl: `https://github.com/${owner}/${repo}`,
  });
  return ds.fetchFileContent(path);
}