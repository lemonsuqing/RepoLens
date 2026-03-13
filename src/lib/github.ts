export interface RepoInfo {
  owner: string;
  repo: string;
}

export interface FileNode {
  path: string;
  name: string;
  type: 'blob' | 'tree';
  sha: string;
  url: string;
  children?: FileNode[];
}

export function parseGithubUrl(url: string): RepoInfo | null {
  try {
    const parsedUrl = new URL(url);
    if (parsedUrl.hostname !== 'github.com') return null;
    
    const parts = parsedUrl.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    
    return {
      owner: parts[0],
      repo: parts[1].replace(/\.git$/, ''),
    };
  } catch (e) {
    return null;
  }
}

export async function fetchRepoTree(owner: string, repo: string): Promise<FileNode[]> {
  // 1. Get default branch
  const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`);
  if (!repoRes.ok) throw new Error('Repository not found or API rate limit exceeded');
  const repoData = await repoRes.json();
  const defaultBranch = repoData.default_branch;

  if (!defaultBranch) throw new Error('Repository has no default branch');

  // 2. Get tree
  const treeRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/trees/${defaultBranch}?recursive=1`);
  if (!treeRes.ok) throw new Error('Failed to fetch repository tree');
  const treeData = await treeRes.json();

  if (!treeData.tree || !Array.isArray(treeData.tree)) {
    throw new Error('Invalid repository tree data');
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

  return root;
}

export async function fetchFileContent(owner: string, repo: string, path: string): Promise<string> {
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${path}`);
  if (!res.ok) throw new Error('Failed to fetch file content');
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
