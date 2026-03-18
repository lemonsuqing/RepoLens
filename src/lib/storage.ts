import { FileNode } from './github';
import { AIAnalysisResult, RecursiveAnalysisNode, FunctionModule } from './ai';
import { LogEntry } from '../components/ActivityLog';

/**
 * 项目类型
 */
export type ProjectType = 'github' | 'local';

/**
 * 项目分析记录
 */
export interface ProjectRecord {
  id: string;                    // 唯一标识
  type: ProjectType;             // 项目类型：github 或 local
  analyzedAt: string;            // 分析时间 ISO 字符串
  
  // GitHub 项目字段
  githubUrl?: string;            // GitHub URL
  owner?: string;                // 仓库所有者
  repo?: string;                 // 仓库名称
  
  // 本地项目字段
  localPath?: string;            // 本地路径
  projectName?: string;          // 项目名称
  
  // 基本信息
  summary: string;               // 项目简介
  
  // 分析结果
  mainLanguages: string[];       // 主要语言
  techStackTags: string[];       // 技术栈
  confirmedEntryFile: {          // 确认的入口文件
    path: string;
    reason: string;
  } | null;
  
  // 文件树（简化版，只保留路径）
  filePaths: string[];
  
  // 函数调用链
  callChainTree: RecursiveAnalysisNode | null;
  
  // 功能模块划分
  modules: FunctionModule[];              // 功能模块列表
  functionModuleMap: Record<string, string>; // 函数ID -> 模块ID 映射
  
  // 工作日志
  logs: LogEntry[];
  
  // Markdown 工程文件
  markdownReport: string;
}

const STORAGE_KEY = 'repolens_projects';
const MAX_RECORDS = 20; // 最多保存20条记录

/**
 * 生成唯一ID
 */
function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * 获取所有项目记录
 */
export function getAllProjects(): ProjectRecord[] {
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    if (!data) return [];
    return JSON.parse(data) as ProjectRecord[];
  } catch (e) {
    console.error('Failed to load projects from localStorage:', e);
    return [];
  }
}

/**
 * 根据ID获取项目记录
 */
export function getProjectById(id: string): ProjectRecord | null {
  const projects = getAllProjects();
  return projects.find(p => p.id === id) || null;
}

/**
 * 根据URL获取项目记录（最新的）- 用于 GitHub 项目
 */
export function getProjectByUrl(githubUrl: string): ProjectRecord | null {
  const projects = getAllProjects();
  const normalizedUrl = normalizeGithubUrl(githubUrl);
  return projects.find(p => p.type === 'github' && normalizeGithubUrl(p.githubUrl || '') === normalizedUrl) || null;
}

/**
 * 根据本地路径获取项目记录（最新的）- 用于本地项目
 */
export function getProjectByLocalPath(localPath: string): ProjectRecord | null {
  const projects = getAllProjects();
  const normalizedPath = localPath.toLowerCase().replace(/\\/g, '/');
  return projects.find(p => p.type === 'local' && p.localPath?.toLowerCase().replace(/\\/g, '/') === normalizedPath) || null;
}

/**
 * 标准化 GitHub URL
 */
function normalizeGithubUrl(url: string): string {
  try {
    const parsedUrl = new URL(url);
    const parts = parsedUrl.pathname.split('/').filter(Boolean);
    if (parts.length >= 2) {
      return `https://github.com/${parts[0]}/${parts[1].replace(/\.git$/, '')}`;
    }
  } catch (e) {}
  return url.toLowerCase();
}

/**
 * 保存项目记录
 */
export function saveProject(record: Omit<ProjectRecord, 'id' | 'analyzedAt'>): ProjectRecord {
  const projects = getAllProjects();
  
  let existingIndex = -1;
  
  if (record.type === 'github' && record.githubUrl) {
    // GitHub 项目：检查是否已存在相同URL的记录
    const normalizedUrl = normalizeGithubUrl(record.githubUrl);
    existingIndex = projects.findIndex(p => 
      p.type === 'github' && normalizeGithubUrl(p.githubUrl || '') === normalizedUrl
    );
  } else if (record.type === 'local' && record.localPath) {
    // 本地项目：检查是否已存在相同路径的记录
    const normalizedPath = record.localPath.toLowerCase().replace(/\\/g, '/');
    existingIndex = projects.findIndex(p => 
      p.type === 'local' && p.localPath?.toLowerCase().replace(/\\/g, '/') === normalizedPath
    );
  }
  
  const newRecord: ProjectRecord = {
    ...record,
    id: existingIndex >= 0 ? projects[existingIndex].id : generateId(),
    analyzedAt: new Date().toISOString(),
  };
  
  // 移除旧记录（如果存在）
  if (existingIndex >= 0) {
    projects.splice(existingIndex, 1);
  }
  
  // 添加到开头
  projects.unshift(newRecord);
  
  // 限制记录数量
  while (projects.length > MAX_RECORDS) {
    projects.pop();
  }
  
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
  } catch (e) {
    console.error('Failed to save project to localStorage:', e);
    // 如果存储满了，删除最旧的记录
    while (projects.length > 1) {
      projects.pop();
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
        break;
      } catch (e) {
        continue;
      }
    }
  }
  
  return newRecord;
}

/**
 * 删除项目记录
 */
export function deleteProject(id: string): void {
  const projects = getAllProjects();
  const index = projects.findIndex(p => p.id === id);
  if (index >= 0) {
    projects.splice(index, 1);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
  }
}

/**
 * 清空所有记录
 */
export function clearAllProjects(): void {
  localStorage.removeItem(STORAGE_KEY);
}

/**
 * 生成 Markdown 工程报告
 */
export function generateMarkdownReport(data: {
  githubUrl: string;
  owner: string;
  repo: string;
  summary: string;
  mainLanguages: string[];
  techStackTags: string[];
  confirmedEntryFile: { path: string; reason: string } | null;
  filePaths: string[];
  callChainTree: RecursiveAnalysisNode | null;
  modules: FunctionModule[];
  functionModuleMap: Record<string, string>;
  logs: LogEntry[];
}): string {
  const lines: string[] = [];
  
  // 标题
  lines.push(`# ${data.owner}/${data.repo}`);
  lines.push('');
  lines.push(`> 分析时间: ${new Date().toLocaleString('zh-CN')}`);
  lines.push(`> 仓库地址: ${data.githubUrl}`);
  lines.push('');
  
  // 项目简介
  lines.push('## 项目简介');
  lines.push('');
  lines.push(data.summary || '暂无简介');
  lines.push('');
  
  // 主要语言
  lines.push('## 主要语言');
  lines.push('');
  if (data.mainLanguages.length > 0) {
    lines.push(data.mainLanguages.map(lang => `- ${lang}`).join('\n'));
  } else {
    lines.push('暂无数据');
  }
  lines.push('');
  
  // 技术栈
  lines.push('## 技术栈');
  lines.push('');
  if (data.techStackTags.length > 0) {
    lines.push(data.techStackTags.map(tag => `- ${tag}`).join('\n'));
  } else {
    lines.push('暂无数据');
  }
  lines.push('');
  
  // 入口文件
  lines.push('## 入口文件');
  lines.push('');
  if (data.confirmedEntryFile) {
    lines.push(`**${data.confirmedEntryFile.path}**`);
    lines.push('');
    lines.push(data.confirmedEntryFile.reason);
  } else {
    lines.push('未识别到入口文件');
  }
  lines.push('');
  
  // 功能模块
  lines.push('## 功能模块');
  lines.push('');
  if (data.modules.length > 0) {
    for (const module of data.modules) {
      lines.push(`### ${module.name}`);
      lines.push('');
      lines.push(module.description);
      lines.push('');
      lines.push(`包含 ${module.functionIds.length} 个函数`);
      lines.push('');
    }
  } else {
    lines.push('暂无模块信息');
  }
  lines.push('');
  
  // 文件列表
  lines.push('## 文件列表');
  lines.push('');
  lines.push(`共 ${data.filePaths.length} 个文件`);
  lines.push('');
  lines.push('<details>');
  lines.push('<summary>点击展开文件列表</summary>');
  lines.push('');
  lines.push('```');
  lines.push(data.filePaths.slice(0, 200).join('\n'));
  if (data.filePaths.length > 200) {
    lines.push(`... 还有 ${data.filePaths.length - 200} 个文件`);
  }
  lines.push('```');
  lines.push('</details>');
  lines.push('');
  
  // 函数调用链
  lines.push('## 函数调用链');
  lines.push('');
  if (data.callChainTree) {
    lines.push('```');
    lines.push(renderCallChainTree(data.callChainTree, 0, data.functionModuleMap, data.modules));
    lines.push('```');
  } else {
    lines.push('未进行函数调用链分析');
  }
  lines.push('');
  
  // 工作日志
  lines.push('## 分析日志');
  lines.push('');
  lines.push('<details>');
  lines.push('<summary>点击展开日志</summary>');
  lines.push('');
  for (const log of data.logs) {
    const time = new Date(log.timestamp).toLocaleTimeString('zh-CN');
    const typeIcon = {
      info: 'ℹ️',
      success: '✅',
      error: '❌',
      ai: '🤖',
    }[log.type] || 'ℹ️';
    lines.push(`[${time}] ${typeIcon} **${log.title}**: ${log.message}`);
  }
  lines.push('');
  lines.push('</details>');
  lines.push('');
  
  // 页脚
  lines.push('---');
  lines.push('');
  lines.push('*由 RepoLens 自动生成*');
  
  return lines.join('\n');
}

/**
 * 渲染调用链树为文本
 */
function renderCallChainTree(
  node: RecursiveAnalysisNode, 
  indent: number,
  functionModuleMap?: Record<string, string>,
  modules?: FunctionModule[]
): string {
  const prefix = '  '.repeat(indent);
  const statusIcon = {
    completed: '✓',
    skipped: '○',
    error: '✗',
    pending: '⏳',
    analyzing: '⏳',
  }[node.status] || '·';
  
  let line = `${prefix}${statusIcon} ${node.functionName}`;
  if (node.filePath && node.filePath !== 'unknown') {
    line += ` (${node.filePath.split('/').pop()})`;
  }
  if (node.statusReason) {
    line += ` [${node.statusReason}]`;
  }
  
  // 添加模块信息
  if (functionModuleMap && modules) {
    const moduleId = functionModuleMap[node.id];
    if (moduleId) {
      const module = modules.find(m => m.id === moduleId);
      if (module) {
        line += ` [${module.name}]`;
      }
    }
  }
  
  const lines = [line];
  
  for (const child of node.children) {
    lines.push(renderCallChainTree(child, indent + 1, functionModuleMap, modules));
  }
  
  return lines.join('\n');
}

/**
 * 从文件树提取所有文件路径
 */
export function extractFilePaths(nodes: FileNode[]): string[] {
  const paths: string[] = [];
  
  function traverse(nodeList: FileNode[]) {
    for (const node of nodeList) {
      if (node.type === 'blob') {
        paths.push(node.path);
      }
      if (node.children) {
        traverse(node.children);
      }
    }
  }
  
  traverse(nodes);
  return paths;
}
