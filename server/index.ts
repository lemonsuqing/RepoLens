/**
 * 本地文件系统后端服务
 * 
 * 提供本地文件系统的读取 API，用于前端分析本地项目
 */

import express, { Request, Response } from 'express';
import { exec } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';

const execAsync = promisify(exec);

const app = express();
app.use(express.json());

// CORS 支持
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// 存储打开的目录会话
const sessions = new Map<string, { path: string; projectName: string }>();

/**
 * 生成会话 ID
 */
function generateSessionId(): string {
  return `local-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * 检查路径是否安全（防止路径遍历攻击）
 */
function isPathSafe(basePath: string, targetPath: string): boolean {
  const resolvedBase = path.resolve(basePath);
  const resolvedTarget = path.resolve(basePath, targetPath);
  return resolvedTarget.startsWith(resolvedBase);
}

/**
 * 判断是否应该忽略的文件/目录
 */
function shouldIgnore(name: string): boolean {
  const ignorePatterns = [
    'node_modules',
    '.git',
    '.svn',
    '.hg',
    '__pycache__',
    '.pytest_cache',
    '.mypy_cache',
    '.venv',
    'venv',
    'env',
    '.env',
    '.idea',
    '.vscode',
    'dist',
    'build',
    'out',
    'target',
    'bin',
    'obj',
    '.next',
    '.nuxt',
    'coverage',
    '.nyc_output',
    'vendor',
    'Pods',
    '.gradle',
    '.mvn',
  ];
  
  return ignorePatterns.includes(name) || name.startsWith('.');
}

/**
 * 获取项目名称（从目录名或 package.json）
 */
async function getProjectName(dirPath: string): Promise<string> {
  try {
    const packageJsonPath = path.join(dirPath, 'package.json');
    const content = await fs.readFile(packageJsonPath, 'utf-8');
    const pkg = JSON.parse(content);
    return pkg.name || path.basename(dirPath);
  } catch {
    return path.basename(dirPath);
  }
}

/**
 * 递归构建文件树
 */
async function buildFileTree(dirPath: string, basePath: string): Promise<any[]> {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  const result: any[] = [];

  for (const entry of entries) {
    if (shouldIgnore(entry.name)) continue;

    const fullPath = path.join(dirPath, entry.name);
    const relativePath = path.relative(basePath, fullPath).replace(/\\/g, '/');
    
    if (entry.isDirectory()) {
      const children = await buildFileTree(fullPath, basePath);
      result.push({
        path: relativePath,
        name: entry.name,
        type: 'tree',
        children,
      });
    } else if (entry.isFile()) {
      result.push({
        path: relativePath,
        name: entry.name,
        type: 'blob',
      });
    }
  }

  // 排序：目录优先，然后按字母排序
  result.sort((a, b) => {
    if (a.type === b.type) return a.name.localeCompare(b.name);
    return a.type === 'tree' ? -1 : 1;
  });

  return result;
}

/**
 * API: 打开目录选择对话框（Windows 使用 PowerShell）
 */
app.post('/api/local/select-folder', async (req: Request, res: Response) => {
  try {
    let selectedPath: string | undefined;
    
    if (process.platform === 'win32') {
      // Windows: 使用 PowerShell 文件夹选择对话框
      // 使用 Base64 编码命令来避免引号和换行符问题
      const psScript = `Add-Type -AssemblyName System.Windows.Forms; $f = New-Object System.Windows.Forms.FolderBrowserDialog; $f.Description = '选择要分析的项目目录'; $f.ShowNewFolderButton = $false; if ($f.ShowDialog() -eq 'OK') { $f.SelectedPath }`;
      
      // 将脚本编码为 Base64 (UTF-16LE)
      const encodedScript = Buffer.from(psScript, 'utf16le').toString('base64');
      
      const { stdout, stderr } = await execAsync(
        `powershell -NoProfile -NonInteractive -EncodedCommand ${encodedScript}`,
        { timeout: 60000 } // 60秒超时
      );
      
      if (stderr && !stdout) {
        console.error('PowerShell stderr:', stderr);
        return res.json({ 
          success: false, 
          error: 'PowerShell 执行失败。请使用手动输入路径方式。',
          details: stderr
        });
      }
      
      selectedPath = stdout.trim();
    } else {
      // 其他平台：从请求体获取路径（需要前端使用其他方式选择）
      selectedPath = req.body.path;
    }
    
    if (!selectedPath || selectedPath.length === 0) {
      return res.json({ success: false, error: '未选择目录' });
    }

    // 验证路径存在
    const stat = await fs.stat(selectedPath);
    if (!stat.isDirectory()) {
      return res.json({ success: false, error: '选择的路径不是目录' });
    }

    const sessionId = generateSessionId();
    const projectName = await getProjectName(selectedPath);
    
    sessions.set(sessionId, {
      path: selectedPath,
      projectName,
    });

    res.json({
      success: true,
      sessionId,
      projectName,
      basePath: selectedPath,
    });
  } catch (error: any) {
    console.error('Select folder error:', error);
    res.json({ 
      success: false, 
      error: '无法打开文件夹选择对话框。请使用手动输入路径方式。',
      details: error.message 
    });
  }
});

/**
 * API: 直接设置目录路径（用于非 Windows 平台或手动输入）
 */
app.post('/api/local/set-folder', async (req: Request, res: Response) => {
  try {
    const { folderPath } = req.body;
    
    if (!folderPath) {
      return res.json({ success: false, error: '未提供目录路径' });
    }

    // 验证路径存在
    const stat = await fs.stat(folderPath);
    if (!stat.isDirectory()) {
      return res.json({ success: false, error: '提供的路径不是目录' });
    }

    const sessionId = generateSessionId();
    const projectName = await getProjectName(folderPath);
    
    sessions.set(sessionId, {
      path: folderPath,
      projectName,
    });

    res.json({
      success: true,
      sessionId,
      projectName,
      basePath: folderPath,
    });
  } catch (error: any) {
    console.error('Set folder error:', error);
    res.json({ success: false, error: error.message });
  }
});

/**
 * API: 获取文件树
 */
app.get('/api/local/tree', async (req: Request, res: Response) => {
  try {
    const sessionId = req.query.sessionId as string;
    
    if (!sessionId || !sessions.has(sessionId)) {
      return res.status(400).json({ error: '无效的会话 ID' });
    }

    const session = sessions.get(sessionId)!;
    const tree = await buildFileTree(session.path, session.path);

    res.json({ tree });
  } catch (error: any) {
    console.error('Get tree error:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * API: 获取文件内容
 */
app.get('/api/local/file', async (req: Request, res: Response) => {
  try {
    const sessionId = req.query.sessionId as string;
    const filePath = req.query.path as string;
    
    if (!sessionId || !sessions.has(sessionId)) {
      return res.status(400).json({ error: '无效的会话 ID' });
    }

    if (!filePath) {
      return res.status(400).json({ error: '未提供文件路径' });
    }

    const session = sessions.get(sessionId)!;
    
    // 安全检查
    if (!isPathSafe(session.path, filePath)) {
      return res.status(403).json({ error: '路径不安全' });
    }

    const fullPath = path.join(session.path, filePath);
    
    try {
      const content = await fs.readFile(fullPath, 'utf-8');
      res.json({ content });
    } catch (e: any) {
      if (e.code === 'ENOENT') {
        return res.status(404).json({ error: '文件不存在' });
      }
      if (e.code === 'EISDIR') {
        return res.status(400).json({ error: '路径是目录，不是文件' });
      }
      // 尝试作为二进制文件处理
      try {
        const buffer = await fs.readFile(fullPath);
        // 检查是否是文本文件（简单的启发式）
        const isText = !buffer.slice(0, 8000).some(b => b === 0);
        if (isText) {
          res.json({ content: buffer.toString('utf-8') });
        } else {
          res.json({ content: `[Binary file: ${buffer.length} bytes]`, isBinary: true });
        }
      } catch {
        throw e;
      }
    }
  } catch (error: any) {
    console.error('Get file error:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * API: 获取所有文件路径列表
 */
app.get('/api/local/paths', async (req: Request, res: Response) => {
  try {
    const sessionId = req.query.sessionId as string;
    
    if (!sessionId || !sessions.has(sessionId)) {
      return res.status(400).json({ error: '无效的会话 ID' });
    }

    const session = sessions.get(sessionId)!;
    
    // 递归获取所有文件路径
    const getAllPaths = async (dir: string, base: string): Promise<string[]> => {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      const paths: string[] = [];
      
      for (const entry of entries) {
        if (shouldIgnore(entry.name)) continue;
        
        const fullPath = path.join(dir, entry.name);
        const relativePath = path.relative(base, fullPath).replace(/\\/g, '/');
        
        if (entry.isDirectory()) {
          paths.push(...await getAllPaths(fullPath, base));
        } else if (entry.isFile()) {
          paths.push(relativePath);
        }
      }
      
      return paths;
    };

    const paths = await getAllPaths(session.path, session.path);
    res.json({ paths });
  } catch (error: any) {
    console.error('Get paths error:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * API: 关闭会话
 */
app.post('/api/local/close', async (req: Request, res: Response) => {
  const { sessionId } = req.body;
  
  if (sessionId) {
    sessions.delete(sessionId);
  }
  
  res.json({ success: true });
});

/**
 * API: 健康检查
 */
app.get('/api/health', (req: Request, res: Response) => {
  res.json({ status: 'ok', platform: process.platform });
});

// 获取端口，默认 3001
const PORT = process.env.LOCAL_SERVER_PORT || 3001;

app.listen(PORT, () => {
  console.log(`本地文件服务已启动: http://localhost:${PORT}`);
  console.log(`平台: ${process.platform}`);
});
