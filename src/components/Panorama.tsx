import React, { useEffect, useMemo } from 'react';
import {
  ReactFlow,
  Controls,
  Background,
  useNodesState,
  useEdgesState,
  Handle,
  Position,
  NodeProps,
  Edge,
  Node
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { RecursiveAnalysisNode } from '../lib/ai';

// Custom Node Component
const FunctionNode = ({ data }: NodeProps) => {
  const statusColors = {
    pending: 'bg-zinc-100 border-zinc-400',
    analyzing: 'bg-blue-50 border-blue-400',
    completed: 'bg-emerald-50 border-emerald-400',
    skipped: 'bg-amber-50 border-amber-400',
    error: 'bg-red-50 border-red-400',
  };

  const statusTextColors = {
    pending: 'text-zinc-600',
    analyzing: 'text-blue-600',
    completed: 'text-emerald-600',
    skipped: 'text-amber-600',
    error: 'text-red-600',
  };

  const status = (data.status as string) || 'completed';
  const depth = (data.depth as number) || 0;
  const statusReason = data.statusReason as string | undefined;
  
  return (
    <div className={`bg-white text-zinc-900 rounded-xl border-2 shadow-sm w-64 overflow-hidden font-sans ${statusColors[status as keyof typeof statusColors] || statusColors.completed}`}>
      <Handle type="target" position={Position.Left} id="left" className="w-2 h-2 bg-zinc-800 !-ml-1" />
      
      {/* Header with depth indicator */}
      <div className={`px-3 py-1.5 border-b-2 border-zinc-800 font-mono text-xs font-semibold truncate flex items-center justify-between ${
        depth === 0 ? 'bg-purple-100' : depth === 1 ? 'bg-blue-100' : 'bg-zinc-100'
      }`}>
        <span className="truncate flex-1">{data.file as string}</span>
        {depth > 0 && (
          <span className="ml-2 text-[10px] text-zinc-500 shrink-0">L{depth}</span>
        )}
      </div>
      
      <div className="p-3">
        <div className="font-bold text-sm mb-1 truncate">{data.name as string}</div>
        <div className="text-xs text-zinc-600 line-clamp-2">{data.description as string}</div>
        
        {/* Status and drillDown info */}
        <div className="mt-2 flex items-center flex-wrap gap-1">
          {status !== 'completed' && (
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${statusTextColors[status as keyof typeof statusTextColors]}`}>
              {status === 'skipped' ? '已跳过' : status === 'error' ? '错误' : status === 'analyzing' ? '分析中' : '待处理'}
            </span>
          )}
          
          {data.drillDown !== undefined && status === 'completed' && (
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
              data.drillDown === 1 ? 'bg-emerald-100 text-emerald-700' :
              data.drillDown === -1 ? 'bg-zinc-200 text-zinc-600' :
              'bg-amber-100 text-amber-700'
            }`}>
              {data.drillDown === 1 ? '需要下钻' : data.drillDown === -1 ? '无需下钻' : '不确定'}
            </span>
          )}
          
          {data.childCount !== undefined && (data.childCount as number) > 0 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700">
              {(data.childCount as number)} 个子函数
            </span>
          )}
        </div>
        
        {/* Status reason */}
        {statusReason && (
          <div className="mt-2 text-[10px] text-zinc-500 italic truncate" title={statusReason}>
            {statusReason}
          </div>
        )}
      </div>
      
      <Handle type="source" position={Position.Bottom} id="bottom" className="w-2 h-2 bg-zinc-800 !-mb-1" />
    </div>
  );
};

const nodeTypes = {
  functionNode: FunctionNode,
};

interface PanoramaProps {
  data: RecursiveAnalysisNode | null;
  entryFilePath?: string;
}

export const Panorama: React.FC<PanoramaProps> = ({ data, entryFilePath }) => {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);

  // 将树形结构转换为扁平化的节点和边
  const { flatNodes, flatEdges } = useMemo(() => {
    if (!data) {
      return { flatNodes: [], flatEdges: [] };
    }

    const newNodes: Node[] = [];
    const newEdges: Edge[] = [];
    
    // 计算每个深度的节点数量，用于布局
    const depthCounts: Record<number, number> = {};
    
    function countByDepth(node: RecursiveAnalysisNode, depth: number) {
      depthCounts[depth] = (depthCounts[depth] || 0) + 1;
      for (const child of node.children) {
        countByDepth(child, depth + 1);
      }
    }
    countByDepth(data, 0);
    
    // 跟踪每个深度的当前Y位置
    const depthYPos: Record<number, number> = {};
    const baseX = 50;
    const xSpacing = 300;
    const ySpacing = 180;
    
    function traverseTree(node: RecursiveAnalysisNode, parentId: string | null, depth: number) {
      const nodeId = node.id;
      
      // 计算位置
      const x = baseX + depth * xSpacing;
      if (!depthYPos[depth]) depthYPos[depth] = 50;
      const y = depthYPos[depth];
      depthYPos[depth] += ySpacing;
      
      // 创建节点
      newNodes.push({
        id: nodeId,
        type: 'functionNode',
        position: { x, y },
        data: {
          name: node.functionName,
          file: node.filePath,
          description: node.description,
          drillDown: node.drillDown,
          depth: node.depth,
          status: node.status,
          statusReason: node.statusReason,
          childCount: node.children.length,
        },
      });
      
      // 创建边
      if (parentId) {
        newEdges.push({
          id: `e-${parentId}-${nodeId}`,
          source: parentId,
          target: nodeId,
          type: 'step',
          sourceHandle: 'bottom',
          targetHandle: 'left',
          animated: node.status === 'analyzing',
          style: { 
            stroke: node.status === 'skipped' ? '#d4d4d8' : 
                    node.status === 'error' ? '#ef4444' : '#52525b', 
            strokeWidth: 2,
            strokeDasharray: node.status === 'skipped' ? '5 5' : undefined,
          },
        });
      }
      
      // 递归处理子节点
      for (const child of node.children) {
        traverseTree(child, nodeId, depth + 1);
      }
    }
    
    traverseTree(data, null, 0);

    return { flatNodes: newNodes, flatEdges: newEdges };
  }, [data]);

  useEffect(() => {
    if (flatNodes.length > 0) {
      setNodes(flatNodes);
      setEdges(flatEdges);
    } else {
      setNodes([]);
      setEdges([]);
    }
  }, [flatNodes, flatEdges, setNodes, setEdges]);

  if (!data) {
    return (
      <div className="h-full w-full flex items-center justify-center text-zinc-500 bg-zinc-950/50">
        <p className="text-sm">等待分析结果以生成全景图...</p>
      </div>
    );
  }

  return (
    <div className="h-full w-full bg-zinc-50">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        fitView
        minZoom={0.1}
        maxZoom={2}
        className="bg-zinc-100"
      >
        <Background color="#d4d4d8" gap={16} />
        <Controls className="bg-white border-zinc-200 fill-zinc-600" />
      </ReactFlow>
    </div>
  );
};