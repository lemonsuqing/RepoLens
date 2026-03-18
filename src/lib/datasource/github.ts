/**
 * GitHub 数据源实现
 */

import { 
  DataSourceMeta, 
  DataSourceType, 
  FileNode, 
  IDataSource,
  SearchOptions,
  SearchResult 
} from './types';
import { getSettings } from '../settings';

/**
 * GitHub 数据源配置
 */
export interface GitHubDataSourceConfig {
  owner: string;
  repo: string;
  githubUrl: string;
}

/**
 * 获取 GitHub Token（优先使用设置中的值，其次环境变量）
 */
function getGithubToken(): string | null {
  // 优先从设置中获取
  const settings = getSettings();
  if (settings.githubToken) {
    return settings.githubToken;
  }
  
  // 其次从环境变量获取
  return import.meta.env.VITE_GITHUB_TOKEN || null;
}

/**
 * 创建带认证的 fetch 请求
 */
async function githubFetch(url: string): Promise<Response> {
  const token = getGithubToken();
  const headers: Record<string, string> = {
    'Accept': 'application/vnd.github.v3+json',
  };
  
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  
  const res = await fetch(url, { headers });
  
  // 检查限流状态
  const rateLimitRemaining = res.headers.get('X-RateLimit-Remaining');
  const rateLimitReset = res.headers.get('X-RateLimit-Reset');
  
  if (res.status === 403 && rateLimitRemaining === '0') {
    const resetTime = rateLimitReset ? new Date(parseInt(rateLimitReset) * 1000) : null;
    const resetMsg = resetTime 
      ? `限流将在 ${resetTime.toLocaleTimeString()} 重置` 
      : '请稍后重试或配置 GitHub Token';
    throw new Error(`GitHub API 限流已触发。${resetMsg}\n\n解决方案：\n1. 在项目根目录创建 .env.local 文件\n2. 添加: VITE_GITHUB_TOKEN=your_token_here\n3. 重启开发服务器\n\n获取 Token: https://github.com/settings/tokens`);
  }
  
  return res;
}

/**
 * 解析 GitHub URL
 */
export function parseGithubUrl(url: string): { owner: string; repo: string } | null {
  try {
    const parsedUrl = new URL(url);
    if (parsedUrl.hostname !== 'github.com') return null;
    
    const parts = parsedUrl.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    
    return {
      owner: parts[0],
      repo: parts[1].replace(/\.git$/, ''),
    };
  } catch {
    return null;
  }
}

/**
 * GitHub 数据源
 */
export class GitHubDataSource implements IDataSource {
  private owner: string;
  private repo: string;
  private githubUrl: string;
  private cachedTree: FileNode[] | null = null;

  constructor(config: GitHubDataSourceConfig) {
    this.owner = config.owner;
    this.repo = config.repo;
    this.githubUrl = config.githubUrl;
  }

  getType(): DataSourceType {
    return 'github';
  }

  getMeta(): DataSourceMeta {
    return {
      type: 'github',
      displayName: `${this.owner}/${this.repo}`,
      description: 'GitHub 仓库',
      owner: this.owner,
      repo: this.repo,
      githubUrl: this.githubUrl,
    };
  }

  async fetchTree(): Promise<FileNode[]> {
    if (this.cachedTree) {
      return this.cachedTree;
    }

    // 1. Get default branch
    const repoRes = await githubFetch(`https://api.github.com/repos/${this.owner}/${this.repo}`);
    if (!repoRes.ok) {
      if (repoRes.status === 404) {
        throw new Error(`仓库 ${this.owner}/${this.repo} 不存在或为私有仓库`);
      }
      throw new Error(`获取仓库信息失败 (HTTP ${repoRes.status})`);
    }
    const repoData = await repoRes.json();
    const defaultBranch = repoData.default_branch;

    if (!defaultBranch) throw new Error('仓库没有默认分支');

    // 2. Get tree
    const treeRes = await githubFetch(
      `https://api.github.com/repos/${this.owner}/${this.repo}/git/trees/${defaultBranch}?recursive=1`
    );
    if (!treeRes.ok) {
      throw new Error(`获取仓库文件树失败 (HTTP ${treeRes.status})`);
    }
    const treeData = await treeRes.json();

    if (!treeData.tree || !Array.isArray(treeData.tree)) {
      throw new Error('无效的仓库文件树数据');
    }

    // 3. Build tree structure
    const root: FileNode[] = [];
    const map = new Map<string, FileNode>();

    treeData.tree.forEach((item: any) => {
      const lastSlashIndex = item.path.lastIndexOf('/');
      const node: FileNode = {
        path: item.path,
        name: lastSlashIndex === -1 ? item.path : item.path.substring(lastSlashIndex + 1),
        type: item.type,
        sha: item.sha,
        url: item.url,
        children: item.type === 'tree' ? [] : undefined,
      };
      map.set(item.path, node);
    });

    treeData.tree.forEach((item: any) => {
      const node = map.get(item.path);
      if (!node) return;

      const lastSlashIndex = item.path.lastIndexOf('/');
      if (lastSlashIndex === -1) {
        root.push(node);
      } else {
        const parentPath = item.path.substring(0, lastSlashIndex);
        const parent = map.get(parentPath);
        if (parent && parent.children) {
          parent.children.push(node);
        }
      }
    });

    // Sort: directories first, then files, alphabetically
    const sortNodes = (nodes: FileNode[]) => {
      nodes.sort((a, b) => {
        if (a.type === b.type) return a.name.localeCompare(b.name);
        return a.type === 'tree' ? -1 : 1;
      });
      nodes.forEach(node => {
        if (node.children) sortNodes(node.children);
      });
    };
    sortNodes(root);

    this.cachedTree = root;
    return root;
  }

  async fetchFileContent(path: string): Promise<string> {
    const res = await githubFetch(
      `https://api.github.com/repos/${this.owner}/${this.repo}/contents/${path}`
    );
    if (!res.ok) {
      if (res.status === 404) {
        throw new Error(`文件 ${path} 不存在`);
      }
      throw new Error(`获取文件内容失败 (HTTP ${res.status})`);
    }
    const data = await res.json();
    
    if (data.encoding === 'base64') {
      // Handle unicode characters properly
      const binaryString = atob(data.content.replace(/\n/g, ''));
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      return new TextDecoder('utf-8').decode(bytes);
    }
    
    return data.content || '';
  }

  async getAllFilePaths(): Promise<string[]> {
    const tree = await this.fetchTree();
    const paths: string[] = [];
    
    const traverse = (nodes: FileNode[]) => {
      for (const node of nodes) {
        if (node.type === 'blob') {
          paths.push(node.path);
        }
        if (node.children) {
          traverse(node.children);
        }
      }
    };
    
    traverse(tree);
    return paths;
  }

  serialize(): string {
    return JSON.stringify({
      type: 'github',
      owner: this.owner,
      repo: this.repo,
      githubUrl: this.githubUrl,
    });
  }

  dispose(): void {
    this.cachedTree = null;
  }

  /**
   * 从 GitHub URL 创建数据源
   */
  static fromUrl(url: string): GitHubDataSource | null {
    const parsed = parseGithubUrl(url);
    if (!parsed) return null;
    
    return new GitHubDataSource({
      owner: parsed.owner,
      repo: parsed.repo,
      githubUrl: url,
    });
  }
}

/**
 * 检查 GitHub API 限流状态
 */
export async function checkRateLimit(): Promise<{
  limit: number;
  remaining: number;
  reset: Date;
  authenticated: boolean;
}> {
  const res = await githubFetch('https://api.github.com/rate_limit');
  const data = await res.json();
  
  return {
    limit: data.rate.limit,
    remaining: data.rate.remaining,
    reset: new Date(data.rate.reset * 1000),
    authenticated: data.rate.limit > 60,
  };
}
