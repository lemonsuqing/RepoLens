import React, { useState } from 'react';
import { ChevronRight, ChevronDown, File, Folder } from 'lucide-react';
import { FileNode } from '../lib/github';

interface FileTreeProps {
  nodes: FileNode[];
  onSelectFile: (node: FileNode) => void;
  selectedPath?: string;
}

const TreeNode: React.FC<{
  node: FileNode;
  onSelectFile: (node: FileNode) => void;
  selectedPath?: string;
  level: number;
}> = ({ node, onSelectFile, selectedPath, level }) => {
  const [isOpen, setIsOpen] = useState(false);
  const isSelected = selectedPath === node.path;
  const isDir = node.type === 'tree';

  const handleClick = () => {
    if (isDir) {
      setIsOpen(!isOpen);
    } else {
      onSelectFile(node);
    }
  };

  return (
    <div>
      <div
        className={`flex items-center py-1 px-2 cursor-pointer hover:bg-zinc-800/50 rounded-md text-sm transition-colors ${
          isSelected ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400'
        }`}
        style={{ paddingLeft: `${level * 12 + 8}px` }}
        onClick={handleClick}
      >
        <span className="w-4 h-4 mr-1.5 flex items-center justify-center shrink-0">
          {isDir ? (
            isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />
          ) : (
            <File size={14} className="opacity-50" />
          )}
        </span>
        {isDir && <Folder size={14} className="mr-1.5 text-blue-400 shrink-0" />}
        <span className="truncate">{node.name}</span>
      </div>
      {isDir && isOpen && node.children && (
        <div>
          {node.children.map((child) => (
            <TreeNode
              key={child.path}
              node={child}
              onSelectFile={onSelectFile}
              selectedPath={selectedPath}
              level={level + 1}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const FileTree: React.FC<FileTreeProps> = ({ nodes, onSelectFile, selectedPath }) => {
  return (
    <div className="overflow-y-auto h-full py-2">
      {nodes.map((node) => (
        <TreeNode
          key={node.path}
          node={node}
          onSelectFile={onSelectFile}
          selectedPath={selectedPath}
          level={0}
        />
      ))}
    </div>
  );
};
